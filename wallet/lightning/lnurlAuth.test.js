/**
 * @jest-environment node
 *
 * Identidad LNURL-auth de la Lightning de la wallet. Los vectores de LUD-05 se calcularon
 * también con una implementación INDEPENDIENTE (Python, solo biblioteca estándar: PBKDF2,
 * HMAC, BIP-32 y la aritmética de secp256k1 escritas a mano) y coinciden byte a byte,
 * incluido «site.com», cuyos índices pasan de 2^31 (cuentan como endurecidos). Si esto
 * cambia, la misma frase deja de abrir la misma cuenta Lightning.
 */
import { mnemonicToSeed } from '../seed'
import {
	LIGHTNING_AUTH_DOMAIN, SIGNED_OPERATION_PREFIX, cleanComment, deriveLinkingKey, isValidK1, linkingKeyHex, lud05Indexes,
	signK1, signOperation, signableOperation, verifyK1, verifyOperation,
} from './lnurlAuth'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const toHex = (bytes) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const K1 = 'e2af6254a8df433264fa23f67eb8188635d15ce883e8fc020989d5f82ae6f11e'

describe('deriveLinkingKey (LUD-05)', () => {
	const seed = mnemonicToSeed(MNEMONIC)

	test('el dominio es fijo: qvapay.com', () => {
		expect(LIGHTNING_AUTH_DOMAIN).toBe('qvapay.com')
	})

	test('qvapay.com da la clave de los vectores', () => {
		const key = deriveLinkingKey(seed)
		expect(linkingKeyHex(key.publicKey)).toBe('03295d8776e71baa6f08a262c82c926e196fde523d3599a07ead698dafe0737010')
		expect(toHex(key.privateKey)).toBe('877cad4e4f6d82289ca182b4c80c3d3db33f11ce11eb436987910d362b75b685')
	})

	test('índices por encima de 2^31 cuentan como endurecidos (site.com)', () => {
		const key = deriveLinkingKey(seed, 'site.com')
		expect(linkingKeyHex(key.publicKey)).toBe('027da5d64331f61260eb8e2b356403446555f525bc7dc35b991ec1447e4f58991f')
		expect(toHex(key.privateKey)).toBe('0a2ab7357ca824220a4e80eb5201499340a750b098c1a81f376ff2062ffe690e')
	})

	test('los índices salen del HMAC del dominio', () => {
		const hashingKey = new Uint8Array(32).fill(0xff)
		const indexes = lud05Indexes(hashingKey, 'qvapay.com')
		expect(indexes).toHaveLength(4)
		indexes.forEach(i => { expect(Number.isInteger(i)).toBe(true); expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThan(2 ** 32) })
	})

	test('cada dominio es una identidad distinta y la misma frase da siempre la misma', () => {
		const a = linkingKeyHex(deriveLinkingKey(seed).publicKey)
		expect(linkingKeyHex(deriveLinkingKey(mnemonicToSeed(MNEMONIC)).publicKey)).toBe(a)
		expect(linkingKeyHex(deriveLinkingKey(seed, 'otro.com').publicKey)).not.toBe(a)
	})

	test('la clave devuelta es una copia que se puede borrar', () => {
		const key = deriveLinkingKey(seed)
		key.privateKey.fill(0)
		expect(toHex(deriveLinkingKey(seed).privateKey)).toBe('877cad4e4f6d82289ca182b4c80c3d3db33f11ce11eb436987910d362b75b685')
	})
})

describe('signK1 (LUD-04)', () => {
	const key = deriveLinkingKey(mnemonicToSeed(MNEMONIC))
	const pub = linkingKeyHex(key.publicKey)

	test('firma DER de k1 sin volver a hacer hash, verificable con la pública', () => {
		const sig = signK1(K1, key.privateKey)
		expect(sig.startsWith('30')).toBe(true)
		expect(verifyK1(K1, sig, pub)).toBe(true)
	})

	test('es determinista (RFC 6979)', () => {
		expect(signK1(K1, key.privateKey)).toBe(signK1(K1, key.privateKey))
	})

	test('otra k1 o otra clave no verifican', () => {
		const sig = signK1(K1, key.privateKey)
		expect(verifyK1(K1.replace(/^e2/, 'e3'), sig, pub)).toBe(false)
		expect(verifyK1(K1, sig, linkingKeyHex(deriveLinkingKey(mnemonicToSeed(MNEMONIC), 'site.com').publicKey))).toBe(false)
	})

	test('una k1 mal formada no se firma', () => {
		expect(() => signK1('abc', key.privateKey)).toThrow()
		expect(isValidK1(K1)).toBe(true)
		expect(isValidK1(K1.slice(2))).toBe(false)
		expect(isValidK1(null)).toBe(false)
	})
})

describe('operaciones firmadas', () => {
	const key = deriveLinkingKey(mnemonicToSeed(MNEMONIC))
	const pub = linkingKeyHex(key.publicKey)

	test('texto canónico con prefijo, acción, nonce y campos en orden', () => {
		expect(signableOperation('mode', K1.toUpperCase(), ['stable', 'tron:TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', 'TXYZ', 10]))
			.toBe(`${SIGNED_OPERATION_PREFIX}|mode|${K1}|stable|tron:TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t|TXYZ|10`)
	})

	test('un campo ausente es la cadena vacía', () => {
		expect(signableOperation('mode', K1, ['sats', null, undefined, ''])).toBe(`${SIGNED_OPERATION_PREFIX}|mode|${K1}|sats|||`)
	})

	test('un campo con el separador o un salto de línea no se firma', () => {
		expect(() => signableOperation('pay', K1, ['a|b'])).toThrow()
		expect(() => signableOperation('pay', K1, ['a\nb'])).toThrow()
		expect(() => signableOperation('pay', 'nonce', [])).toThrow()
	})

	test('pagar firma también el comentario, vacío si no lo hay', () => {
		expect(signableOperation('pay', K1, ['ana@example.com', 1000, 'Gracias'])).toBe(`${SIGNED_OPERATION_PREFIX}|pay|${K1}|ana@example.com|1000|Gracias`)
		expect(signableOperation('pay', K1, ['lnbc1...', null, null])).toBe(`${SIGNED_OPERATION_PREFIX}|pay|${K1}|lnbc1...||`)
	})

	test('cambiar el comentario invalida la firma', () => {
		const sig = signOperation(signableOperation('pay', K1, ['ana@example.com', 1000, 'Gracias']), key.privateKey)
		expect(verifyOperation(signableOperation('pay', K1, ['ana@example.com', 1000, 'Otra cosa']), sig, pub)).toBe(false)
		expect(verifyOperation(signableOperation('pay', K1, ['ana@example.com', 1000]), sig, pub)).toBe(false)
	})

	test('la firma cubre el texto entero: cambiar un campo la invalida', () => {
		const payload = signableOperation('pay', K1, ['lnbc1...', 1000])
		const sig = signOperation(payload, key.privateKey)
		expect(verifyOperation(payload, sig, pub)).toBe(true)
		expect(verifyOperation(signableOperation('pay', K1, ['lnbc1...', 1001]), sig, pub)).toBe(false)
	})
})

describe('cleanComment', () => {
	test.each([
		['pan | café', 'pan café'],
		['línea 1\nlínea 2', 'línea 1 línea 2'],
		['a\r\n\r\nb', 'a b'],
		['a|b||c', 'a b c'],
		['  Gracias  ', 'Gracias'],
		['dos  espacios', 'dos  espacios'],
	])('%j se queda en %j, y se puede firmar', (raw, clean) => {
		expect(cleanComment(raw)).toBe(clean)
		expect(() => signableOperation('pay', K1, ['x', 1, cleanComment(raw)])).not.toThrow()
	})

	test.each([[''], ['   '], ['|'], ['\n'], [null], [undefined]])('%j no es un comentario', (raw) => {
		expect(cleanComment(raw)).toBeNull()
	})
})
