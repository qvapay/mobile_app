/**
 * Claves privadas importadas: leer el formato en que las exporta cada wallet y volver a
 * escribirlas igual. Módulo PURO.
 *
 * Una clave privada es de UNA familia y la elige el usuario: los mismos 32 bytes en hex valen
 * para EVM, TRON, Bitcoin y Stacks y dan cuentas distintas, así que adivinarla sería enseñar
 * una wallet vacía. Lo que sí se sabe por el formato (WIF = Bitcoin, 64 bytes en base58 =
 * Solana) se usa para decir que la red elegida no es.
 *
 * Dentro de la app viaja y se guarda siempre como 32 bytes en hex, sin prefijo.
 */
import bs58 from 'bs58'
import { sha256 } from '@noble/hashes/sha2.js'
import { secp256k1 } from '@noble/curves/secp256k1.js'
import { ed25519 } from '@noble/curves/ed25519.js'

import type { KeyFamily } from './derive'

export const KEY_FAMILIES: readonly KeyFamily[] = ['evm', 'tron', 'btc', 'solana', 'stacks']

/**
 * - `format`: no es una clave privada de ningún formato conocido.
 * - `network`: es una clave válida, pero de otra red.
 * - `uncompressed`: WIF antiguo sin comprimir; sus fondos están en una dirección que la
 *   wallet no usa (solo `bc1q…`), y aceptarla enseñaría otra vacía.
 */
export type KeyProblem = 'format' | 'network' | 'uncompressed'
export type ParsedKey = { ok: true, key: Uint8Array } | { ok: false, problem: KeyProblem }

const HEX = /^(?:0x)?([0-9a-fA-F]+)$/
const WIF_MAINNET = 0x80
const WIF_TESTNET = 0xef

export const keyToHex = (key: Uint8Array): string => Array.from(key, b => b.toString(16).padStart(2, '0')).join('')

/** @returns Los bytes, o null si no es hex de longitud par. */
export const hexToKey = (hex: string): Uint8Array | null => {
	const body = HEX.exec(hex)?.[1]
	if (!body || body.length % 2) return null
	return Uint8Array.from({ length: body.length / 2 }, (_, i) => parseInt(body.slice(i * 2, i * 2 + 2), 16))
}

const decodeBase58 = (text: string): Uint8Array | null => {
	try { return bs58.decode(text) } catch { return null }
}

const checksum = (payload: Uint8Array): Uint8Array => sha256(sha256(payload)).slice(0, 4)
const equal = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i])

type Decoded =
	| { shape: 'secp256k1', key: Uint8Array }
	| { shape: 'stacks', key: Uint8Array }
	| { shape: 'wif', key: Uint8Array, compressed: boolean }
	| { shape: 'solana', key: Uint8Array }

/** 64 bytes de Solana = semilla + pública: si la segunda mitad no sale de la primera, está corrupta. */
const decodeSolanaPair = (bytes: Uint8Array): Decoded | null => {
	const key = bytes.slice(0, 32)
	return bytes.length === 64 && equal(ed25519.getPublicKey(key), bytes.slice(32)) ? { shape: 'solana', key } : null
}

const decode = (input: string): Decoded | null => {
	const text = input.trim()
	if (!text) return null

	// El `id.json` del CLI de Solana: [12, 34, …] con 64 números
	if (text.startsWith('[')) {
		try {
			const numbers: unknown = JSON.parse(text)
			if (!Array.isArray(numbers) || numbers.length !== 64) return null
			if (!numbers.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) return null
			return decodeSolanaPair(Uint8Array.from(numbers as number[]))
		} catch { return null }
	}

	const hex = hexToKey(text)
	if (hex) {
		const key = hex.slice(0, 32)
		if (hex.length !== 32 && !(hex.length === 33 && hex[32] === 1)) return null
		if (!secp256k1.utils.isValidSecretKey(key)) return null
		// Leather y Hiro escriben las de Stacks con un 01 al final (pública comprimida)
		return { shape: hex.length === 33 ? 'stacks' : 'secp256k1', key }
	}

	const bytes = decodeBase58(text)
	if (!bytes) return null
	if (bytes.length === 64) return decodeSolanaPair(bytes)
	const body = bytes.slice(0, -4)
	if ((body.length !== 33 && body.length !== 34) || !equal(checksum(body), bytes.slice(-4))) return null
	if (body[0] === WIF_TESTNET || body[0] !== WIF_MAINNET) return null
	const compressed = body.length === 34
	if (compressed && body[33] !== 1) return null
	const key = body.slice(1, 33)
	return secp256k1.utils.isValidSecretKey(key) ? { shape: 'wif', key, compressed } : null
}

const ACCEPTS: Record<Decoded['shape'], readonly KeyFamily[]> = {
	secp256k1: ['evm', 'tron', 'btc', 'stacks'],
	stacks: ['stacks'],
	wif: ['btc'],
	solana: ['solana'],
}

export const parsePrivateKey = (family: KeyFamily, input: string): ParsedKey => {
	const decoded = decode(input)
	if (!decoded) return { ok: false, problem: 'format' }
	if (!ACCEPTS[decoded.shape].includes(family)) return { ok: false, problem: 'network' }
	if (decoded.shape === 'wif' && !decoded.compressed) return { ok: false, problem: 'uncompressed' }
	return { ok: true, key: decoded.key }
}

/** La clave guardada (hex) en el formato que piden las demás wallets de esa red. */
export const exportPrivateKey = (family: KeyFamily, hex: string): string => {
	const key = hexToKey(hex)
	if (!key || key.length !== 32) throw new Error('privateKey: clave guardada inválida')
	if (family === 'evm') return `0x${hex}`
	if (family === 'tron') return hex
	if (family === 'stacks') return `${hex}01`
	if (family === 'solana') return bs58.encode(Uint8Array.from([...key, ...ed25519.getPublicKey(key)]))
	const payload = Uint8Array.from([WIF_MAINNET, ...key, 1])
	return bs58.encode(Uint8Array.from([...payload, ...checksum(payload)]))
}
