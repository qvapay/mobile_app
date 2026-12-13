/**
 * Qué token es un contrato que nombra una dApp. Módulo PURO.
 *
 * Los del registro se conocen: símbolo y decimales salen de la app. De cualquier otro solo se
 * sabe lo que el propio contrato dice de sí mismo, que es texto de un tercero: se sanea, se
 * marca «sin verificar» y nunca lleva precio. Y si dice llamarse como uno del registro sin
 * ser su contrato, es una imitación.
 */
import { formatUnits, hexToBytes } from 'viem'

import { jsonRpc } from '../chains/http'
import type { RegistryChain, RegistryRpc } from '../registry/types'
import { decodeUtf8Strict } from './text'

export type DappToken = {
	symbol: string | null
	decimals: number | null
	/** Es un token del registro de la app. */
	verified: boolean
	/** Dice llamarse como un activo del registro y no es su contrato. */
	lookalike: boolean
}

export const MAX_SYMBOL_CHARS = 12
const MAX_DECIMALS = 36

export const UNKNOWN_TOKEN: DappToken = { symbol: null, decimals: null, verified: false, lookalike: false }

export const registryToken = (chain: RegistryChain, address: string): DappToken | null => {
	const token = (chain.tokens ?? []).find(item => item.address.toLowerCase() === address.toLowerCase())
	return token ? { symbol: token.symbol, decimals: token.decimals, verified: true, lookalike: false } : null
}

/** Solo letras, cifras y `.-_`, y corto: lo que cabe en una fila sin poder pasar por otra cosa. */
export const cleanSymbol = (raw: string): string | null => {
	const text = raw.replace(/\0+$/, '').trim()
	return /^[A-Za-z0-9._-]{1,12}$/.test(text) ? text : null
}

/** `symbol()` devuelve `string` (dinámico) o, en contratos viejos como MKR, `bytes32`. */
export const decodeSymbol = (hex: string): string | null => {
	if (!/^0x([0-9a-fA-F]{2})*$/.test(hex)) return null
	const bytes = hexToBytes(hex as `0x${string}`)
	let payload: Uint8Array
	if (bytes.length === 32) payload = bytes
	else if (bytes.length >= 96) {
		const length = Number(BigInt(`0x${hex.slice(2 + 64, 2 + 128)}`))
		if (length > 64 || 64 + length > bytes.length) return null
		payload = bytes.slice(64, 64 + length)
	} else return null
	const end = payload.indexOf(0)
	const text = decodeUtf8Strict(end === -1 ? payload : payload.slice(0, end))
	return text === null ? null : cleanSymbol(text)
}

export const decodeDecimals = (hex: string): number | null => {
	if (!/^0x[0-9a-fA-F]{1,64}$/.test(hex)) return null
	const value = BigInt(hex)
	return value <= BigInt(MAX_DECIMALS) ? Number(value) : null
}

const isLookalike = (chain: RegistryChain, symbol: string | null): boolean => {
	if (!symbol) return false
	const known = [chain.native.symbol, ...(chain.tokens ?? []).map(token => token.symbol)]
	return known.some(item => item.toLowerCase() === symbol.toLowerCase())
}

/** Lee `symbol()` y `decimals()` del contrato. Un contrato que no contesta (un NFT, algo que no es un token) da `null` en lo que falte. */
export const readDappToken = async (rpc: RegistryRpc, chain: RegistryChain, address: string, deps: { signal?: AbortSignal } = {}): Promise<DappToken> => {
	const known = registryToken(chain, address)
	if (known) return known
	const opts = { signal: deps.signal, headers: rpc.headers }
	// Que el contrato no tenga esa función (revierte) es una respuesta; que el nodo no conteste
	// o no deje preguntar no lo es, y se lanza para que el router pruebe con otro
	const read = (data: string) => jsonRpc<string>(rpc.url, 'eth_call', [{ to: address, data }, 'latest'], opts).catch((err: unknown) => {
		if (/revert/i.test((err as Error)?.message ?? '')) return null
		throw err
	})
	const [symbolHex, decimalsHex] = await Promise.all([read('0x95d89b41'), read('0x313ce567')])
	const symbol = typeof symbolHex === 'string' ? decodeSymbol(symbolHex) : null
	const decimals = typeof decimalsHex === 'string' ? decodeDecimals(decimalsHex) : null
	return { symbol, decimals, verified: false, lookalike: isLookalike(chain, symbol) }
}

/** Importe legible, o `null` si no se conocen los decimales (se enseñará en crudo). */
export const formatDappAmount = (amount: bigint, token: DappToken): string | null =>
	token.decimals === null ? null : formatUnits(amount, token.decimals)
