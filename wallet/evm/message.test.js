/**
 * personal_sign. Las firmas se contrastan con viem (otra implementación) y con una firma
 * conocida de su documentación.
 * @jest-environment node
 */
import { Buffer } from 'buffer'

import { hexToBytes, recoverMessageAddress, verifyMessage } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

import { MAX_MESSAGE_BYTES, classifyPersonalSign, parsePersonalSign, personalSignFingerprint, signPersonalMessage } from './message'
import { signDigest } from './sign'

// Cuenta 0 de anvil/hardhat: clave pública de pruebas, sin fondos reales
const KEY_HEX = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'
const KEY = hexToBytes(KEY_HEX)
const OWNER = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'
const OTHER = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const account = privateKeyToAccount(KEY_HEX)
const hex = (text) => `0x${Buffer.from(text, 'utf8').toString('hex')}`

describe('leer la solicitud', () => {
	test('[mensaje en hex, dirección]', () => {
		const parsed = parsePersonalSign([hex('hola'), OWNER.toLowerCase()], OWNER)
		expect(parsed.ok).toBe(true)
		expect(Buffer.from(parsed.bytes).toString()).toBe('hola')
	})

	test('al revés, y con el mensaje en texto plano', () => {
		expect(Buffer.from(parsePersonalSign([OWNER, hex('hola')], OWNER).bytes).toString()).toBe('hola')
		expect(Buffer.from(parsePersonalSign(['Inicia sesión', OWNER], OWNER).bytes).toString()).toBe('Inicia sesión')
	})

	test('un mensaje que es una dirección: manda la posición habitual', () => {
		// [mensaje = otra dirección, dirección = la mía]
		const parsed = parsePersonalSign([OTHER, OWNER], OWNER)
		expect(Buffer.from(parsed.bytes).toString('hex')).toBe(OTHER.slice(2).toLowerCase())
	})

	test('la cuenta no es la de la wallet', () => {
		expect(parsePersonalSign([hex('hola'), OTHER], OWNER)).toEqual({ ok: false, problem: 'unauthorized' })
	})

	test('parámetros rotos', () => {
		for (const params of [null, [], [hex('a')], [1, OWNER], ['hola', 'no-es-direccion'], ['0x', OWNER], ['0xabc', OWNER], ['0xzz', OWNER], ['', OWNER]]) {
			expect(parsePersonalSign(params, OWNER)).toEqual({ ok: false, problem: 'invalid-params' })
		}
	})

	test('demasiado largo', () => {
		expect(parsePersonalSign(['a'.repeat(MAX_MESSAGE_BYTES + 1), OWNER], OWNER)).toEqual({ ok: false, problem: 'too-long' })
		expect(parsePersonalSign(['a'.repeat(MAX_MESSAGE_BYTES), OWNER], OWNER).ok).toBe(true)
	})
})

describe('qué es lo que se firma', () => {
	const view = (input) => classifyPersonalSign(typeof input === 'string' ? Buffer.from(input, 'utf8') : input)

	test('texto', () => {
		expect(view('Bienvenido a OpenSea\n\nNonce: 123')).toEqual({ kind: 'text', text: 'Bienvenido a OpenSea\n\nNonce: 123', invisible: false })
	})

	test('texto con caracteres que no se ven', () => {
		expect(view('Aprobar‮ 1 USDT')).toMatchObject({ kind: 'text', invisible: true })
	})

	test('32 bytes que no son texto: parece un resumen', () => {
		const digest = hexToBytes('0xbe609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2')
		expect(view(digest)).toEqual({ kind: 'hash', hex: '0xbe609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2' })
	})

	test('32 caracteres de texto no son un resumen', () => {
		expect(view('a'.repeat(32)).kind).toBe('text')
	})

	test('otros bytes', () => {
		expect(view(Uint8Array.from([0xFF, 0x00, 0x01]))).toEqual({ kind: 'bytes', hex: '0xff0001' })
		// UTF-8 válido pero con un control: no se enseña como texto
		expect(view('a\u0000b').kind).toBe('bytes')
	})
})

describe('firmar', () => {
	test('la firma conocida de «hello world»', async () => {
		const signature = await signPersonalMessage(Buffer.from('hello world'), KEY, OWNER)
		expect(signature).toBe('0xa461f509887bd19e312c0c58467ce8ff8e300d3c1a90b608a760c5b80318eaf15fe57c96f9175d6cd4daad4663763baa7e78836e067d0163e9a2ccf2ff753f5b1b')
	})

	test.each(['hola', 'Inicia sesión en QvaPay 👍', '', 'x'.repeat(5000)].filter(Boolean))('igual que viem: %#', async (text) => {
		const bytes = Buffer.from(text, 'utf8')
		const mine = await signPersonalMessage(bytes, KEY, OWNER)
		expect(mine).toBe(await account.signMessage({ message: { raw: bytes } }))
		expect(await verifyMessage({ address: OWNER, message: text, signature: mine })).toBe(true)
		expect(await recoverMessageAddress({ message: text, signature: mine })).toBe(OWNER)
	})

	test('bytes que no son texto', async () => {
		const bytes = hexToBytes('0xbe609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2')
		expect(await signPersonalMessage(bytes, KEY, OWNER)).toBe(await account.signMessage({ message: { raw: bytes } }))
	})

	test('la huella es el resumen con prefijo, no el de los bytes a secas', () => {
		const bytes = Buffer.from('hello world')
		expect(personalSignFingerprint(bytes)).toBe('0xd9eba16ed0ecae432b71fe008c98cc872bb4cc214d3220a36f365326cf807d68')
	})

	test('si la firma no es de la wallet, no se devuelve', async () => {
		await expect(signPersonalMessage(Buffer.from('hola'), KEY, OTHER)).rejects.toThrow('no es de esta wallet')
		await expect(signDigest('0x1234', KEY, OWNER)).rejects.toThrow('32 bytes')
	})
})
