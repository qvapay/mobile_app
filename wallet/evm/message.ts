/**
 * `personal_sign`: firmar un mensaje (EIP-191). Módulo PURO.
 *
 * Es la firma más inocente (iniciar sesión, aceptar unos términos) y por eso la que más se
 * usa para colar otra cosa. Aquí se decide qué ES lo que se pide firmar:
 *
 * - texto: se enseña entero, con lo invisible escrito;
 * - 32 bytes que no son texto: tiene toda la pinta de un resumen. Con el prefijo de EIP-191
 *   no puede ser una transacción, pero sí la autorización de algo que el usuario no ve
 *   (hay contratos que aceptan firmas así). Se avisa en rojo;
 * - otros bytes: se enseñan en hexadecimal, con aviso.
 *
 * La firma lleva SIEMPRE el prefijo `\x19Ethereum Signed Message:\n<largo>`: es lo que la
 * separa de `eth_sign`.
 */
import { bytesToHex, hashMessage, hexToBytes } from 'viem'

import { decodeUtf8Strict, encodeUtf8, hasInvisible, isPrintable } from '../dapp/text'
import { signDigest } from './sign'

/** Un mensaje de inicio de sesión ronda 1 KB; unos términos largos, algo más. */
export const MAX_MESSAGE_BYTES = 16 * 1024

export type PersonalSignRequest =
	| { ok: true, bytes: Uint8Array }
	| { ok: false, problem: 'invalid-params' | 'unauthorized' | 'too-long' }

const isAddress = (value: unknown): value is string => typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)

/**
 * Lee `[mensaje, dirección]`. Hay dApps que los mandan al revés, así que la dirección se
 * busca por serlo, no por su posición; y tiene que ser la de la wallet.
 */
export const parsePersonalSign = (params: unknown, owner: string): PersonalSignRequest => {
	if (!Array.isArray(params) || params.length < 2 || typeof params[0] !== 'string' || typeof params[1] !== 'string') return { ok: false, problem: 'invalid-params' }
	const [first, second] = params as [string, string]
	const mine = (value: string): boolean => isAddress(value) && value.toLowerCase() === owner.toLowerCase()
	// Lo normal es [mensaje, dirección]; al revés solo si lo primero es la dirección y lo segundo no
	const message = mine(second) ? first : mine(first) ? second : null
	if (message === null) return { ok: false, problem: isAddress(first) || isAddress(second) ? 'unauthorized' : 'invalid-params' }

	let bytes: Uint8Array
	if (/^0x([0-9a-fA-F]{2})*$/.test(message)) bytes = hexToBytes(message as `0x${string}`)
	// Un `0x` mal formado no se firma como si fuera el texto «0x…»
	else if (/^0x/i.test(message)) return { ok: false, problem: 'invalid-params' }
	else bytes = encodeUtf8(message)
	if (bytes.length === 0) return { ok: false, problem: 'invalid-params' }
	if (bytes.length > MAX_MESSAGE_BYTES) return { ok: false, problem: 'too-long' }
	return { ok: true, bytes }
}

export type PersonalSignView =
	/** `invisible` = lleva caracteres que no se ven. */
	| { kind: 'text', text: string, invisible: boolean }
	/** 32 bytes que no son texto: parece un resumen. */
	| { kind: 'hash', hex: `0x${string}` }
	| { kind: 'bytes', hex: `0x${string}` }

export const classifyPersonalSign = (bytes: Uint8Array): PersonalSignView => {
	const text = decodeUtf8Strict(bytes)
	if (text !== null && isPrintable(text)) return { kind: 'text', text, invisible: hasInvisible(text) }
	return { kind: bytes.length === 32 ? 'hash' : 'bytes', hex: bytesToHex(bytes) }
}

/** Lo que identifica a lo que se enseñó: se compara al confirmar. */
export const personalSignFingerprint = (bytes: Uint8Array): `0x${string}` => hashMessage({ raw: bytes })

/** Firma los bytes con el prefijo de EIP-191 y comprueba que la firma es de `owner`. */
export const signPersonalMessage = (bytes: Uint8Array, privateKey: Uint8Array, owner: string): Promise<`0x${string}`> =>
	signDigest(hashMessage({ raw: bytes }), privateKey, owner)
