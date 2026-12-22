/**
 * Facturas BOLT11 para los E2E de Lightning (las usa `ln-test-server.mjs`). Solo pruebas.
 *
 * El formato es el de verdad (prefijo `lnbc`, bech32, campos y firma recuperable), así que la app y
 * cualquier wallet las leen. Pero las firma un nodo INVENTADO (`TEST_NODE_KEY`): ninguna red llega
 * hasta él y un pago de verdad falla por falta de ruta. Nadie puede cobrar una.
 */
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { secp256k1 } = require('@noble/curves/secp256k1.js')
const { bech32 } = require('@scure/base')

const sha256 = data => new Uint8Array(createHash('sha256').update(data).digest())
const utf8 = text => new Uint8Array(Buffer.from(text, 'utf8'))
const toHex = bytes => Buffer.from(bytes).toString('hex')
const fromHex = hex => new Uint8Array(Buffer.from(hex, 'hex'))

/** Clave del nodo inventado: pública a propósito (sale de este texto). */
const TEST_NODE_KEY = sha256(utf8('qvapay-ln-e2e: nodo de prueba, no existe en la red'))
export const TEST_NODE_ID = toHex(secp256k1.getPublicKey(TEST_NODE_KEY))

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const TAG = { p: CHARSET.indexOf('p'), s: CHARSET.indexOf('s'), d: CHARSET.indexOf('d'), x: CHARSET.indexOf('x'), c: CHARSET.indexOf('c'), 9: CHARSET.indexOf('9') }
/** Pico-BTC por sat y por multiplicador. */
const PICO_PER_SAT = 10_000n
const PICO = { '': 1_000_000_000_000n, m: 1_000_000_000n, u: 1_000_000n, n: 1_000n, p: 1n }

const intToWords = (value, length) => {
	const words = []
	for (let rest = BigInt(value); rest > 0n; rest >>= 5n) words.unshift(Number(rest & 31n))
	while (length !== undefined && words.length < length) words.unshift(0)
	return words
}
const wordsToInt = words => words.reduce((value, word) => value * 32n + BigInt(word), 0n)
const field = (tag, words) => [tag, words.length >> 5, words.length & 31, ...words]

/** Los bits de la parte de datos que se firman, rellenados con ceros hasta completar un byte. */
const wordsToSignedBytes = words => {
	const out = []
	let acc = 0, bits = 0
	for (const word of words) {
		acc = (acc << 5) | word
		bits += 5
		while (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); acc &= (1 << bits) - 1 }
	}
	if (bits > 0) out.push((acc << (8 - bits)) & 255)
	return new Uint8Array(out)
}
const digest = (hrp, words) => sha256(Buffer.concat([utf8(hrp), wordsToSignedBytes(words)]))

const amountPart = sat => {
	if (!sat) return ''
	const pico = BigInt(sat) * PICO_PER_SAT
	for (const unit of ['', 'm', 'u', 'n']) if (pico % PICO[unit] === 0n) return `${pico / PICO[unit]}${unit}`
	return `${pico}p`
}

/**
 * @param {{ sat?: number | null, description?: string, hash: string, timestamp: number, expiry?: number }} input
 *   `hash` = hash del pago en hex. `timestamp` y `expiry`, en segundos.
 */
export const encodeInvoice = ({ sat = null, description = '', hash, timestamp, expiry = 3600 }) => {
	const hrp = `lnbc${amountPart(sat)}`
	const words = [
		...intToWords(timestamp, 7),
		...field(TAG.s, bech32.toWords(sha256(`secret:${hash}`))),
		...field(TAG.p, bech32.toWords(fromHex(hash))),
		...field(TAG.d, bech32.toWords(utf8(description))),
		...field(TAG.x, intToWords(expiry)),
		...field(TAG.c, intToWords(18)),
		// Bits 8 y 14: cebolla de longitud variable y secreto de pago, obligatorios
		...field(TAG[9], [16, 8, 0]),
	]
	// noble pone delante el bit de recuperación; BOLT11 lo lleva detrás
	const [recovery, ...signature] = secp256k1.sign(digest(hrp, words), TEST_NODE_KEY, { prehash: false, format: 'recovered' })
	return bech32.encode(hrp, [...words, ...bech32.toWords(new Uint8Array([...signature, recovery]))], false)
}

/** Lee una factura de mainnet comprobando su firma; null si no lo es. */
export const decodeInvoice = (raw) => {
	try {
		const { prefix, words } = bech32.decode(String(raw).toLowerCase(), false)
		const amount = prefix.match(/^lnbc(?:(\d+)([munp]?))?$/)
		if (!amount || words.length < 7 + 104) return null
		const data = words.slice(0, -104)
		const signed = bech32.fromWords(words.slice(-104))
		const node = toHex(secp256k1.recoverPublicKey(new Uint8Array([signed[64], ...signed.slice(0, 64)]), digest(prefix, data), { prehash: false }))
		const out = { node, sat: null, timestamp: Number(wordsToInt(data.slice(0, 7))), expiry: 3600, hash: null, description: null }
		if (amount[1]) out.sat = Number((BigInt(amount[1]) * PICO[amount[2]]) / PICO_PER_SAT)
		for (let at = 7; at + 3 <= data.length;) {
			const tag = data[at], length = data[at + 1] * 32 + data[at + 2], value = data.slice(at + 3, at + 3 + length)
			if (tag === TAG.p && length === 52) out.hash = toHex(bech32.fromWords(value))
			if (tag === TAG.d) out.description = Buffer.from(bech32.fromWords(value)).toString('utf8')
			if (tag === TAG.x) out.expiry = Number(wordsToInt(value))
			at += 3 + length
		}
		return out.hash ? out : null
	} catch {
		return null
	}
}

/** LNURL (LUD-01) de una dirección web, en mayúsculas como en los QR. */
export const encodeLnurl = url => bech32.encode('lnurl', bech32.toWords(utf8(url)), false).toUpperCase()
