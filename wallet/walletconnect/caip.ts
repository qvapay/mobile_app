/**
 * Redes del registro ↔ identificadores CAIP-2 de WalletConnect. Módulo PURO.
 *
 * WalletConnect nombra cada red como `espacio:referencia` (`eip155:56`) y cada cuenta como
 * `espacio:referencia:dirección`. La app las nombra por su clave del registro (`bsc`). Este
 * módulo es el único que traduce entre las dos, y solo conoce las familias con las que la
 * wallet se conecta a dApps: EVM, Solana y TRON. Bitcoin y Stacks quedan fuera a propósito.
 */
import type { RegistryChain, RpcRegistry } from '../registry/types'

/** Familias de la wallet que hablan con dApps. */
export type WcFamily = 'evm' | 'solana' | 'tron'

/** Espacio de nombres CAIP de cada familia. */
export const WC_NAMESPACE: Record<WcFamily, string> = { evm: 'eip155', solana: 'solana', tron: 'tron' }

/** Solana mainnet-beta: los 32 primeros caracteres de su hash génesis (CAIP-30). */
export const SOLANA_CAIP = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'

/** Identificador viejo de Solana mainnet que aún mandan algunas dApps. Solo se acepta, nunca se anuncia. */
export const SOLANA_LEGACY_CAIP = 'solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ'

export const familyOfKind = (kind: RegistryChain['kind']): WcFamily | null =>
	kind === 'evm' || kind === 'solana' || kind === 'tron' ? kind : null

export const familyOfNamespace = (namespace: string): WcFamily | null => {
	const entry = (Object.entries(WC_NAMESPACE) as [WcFamily, string][]).find(([, ns]) => ns === namespace)
	return entry ? entry[0] : null
}

/** `eip155:56` → `eip155`. También vale para una clave de espacio (`eip155`). */
export const namespaceOf = (caip: string): string => caip.split(':')[0]

/** El CAIP-2 de una red del registro, o null si la wallet no la conecta a dApps. */
export const caipOfChain = (chain: RegistryChain): string | null => {
	if (chain.kind === 'evm') return Number.isSafeInteger(chain.chainId) && (chain.chainId as number) > 0 ? `eip155:${chain.chainId}` : null
	// TRON se identifica por los 4 últimos bytes de su bloque génesis, que es su `chainId`
	if (chain.kind === 'tron') return Number.isSafeInteger(chain.chainId) ? `tron:0x${(chain.chainId as number).toString(16)}` : null
	if (chain.kind === 'solana') return SOLANA_CAIP
	return null
}

/** Todas las redes conectables del registro: `[clave, CAIP-2, familia]`. */
export const wcChains = (registry: RpcRegistry): { chainKey: string, caip: string, family: WcFamily }[] => {
	const out: { chainKey: string, caip: string, family: WcFamily }[] = []
	for (const [chainKey, chain] of Object.entries(registry.chains)) {
		const caip = caipOfChain(chain)
		const family = familyOfKind(chain.kind)
		if (caip && family) out.push({ chainKey, caip, family })
	}
	return out
}

/** La clave del registro de un CAIP-2 (acepta el identificador viejo de Solana), o null. */
export const chainKeyOfCaip = (registry: RpcRegistry, caip: string): string | null => {
	const wanted = caip === SOLANA_LEGACY_CAIP ? SOLANA_CAIP : caip
	return wcChains(registry).find(entry => entry.caip === wanted)?.chainKey ?? null
}

/** Cuenta CAIP-10. */
export const accountId = (caip: string, address: string): string => `${caip}:${address}`

/** La dirección de una cuenta CAIP-10 (`eip155:1:0xabc…` → `0xabc…`). */
export const addressOfAccount = (account: string): string => account.split(':').slice(2).join(':')

/** `eip155:56` → `0x38`, lo que espera `eth_chainId`. Null si no es una red EVM. */
export const evmChainIdHex = (caip: string): string | null => {
	const match = /^eip155:(\d{1,15})$/.exec(caip)
	return match ? `0x${Number(match[1]).toString(16)}` : null
}

/** `0x38` o `56` → `eip155:56`. Null si no es un entero positivo. */
export const caipOfEvmChainId = (chainId: unknown): string | null => {
	const text = typeof chainId === 'number' ? String(chainId) : typeof chainId === 'string' ? chainId.trim() : ''
	if (!/^(0x[0-9a-fA-F]{1,13}|\d{1,15})$/.test(text)) return null
	const value = Number(text)
	return Number.isSafeInteger(value) && value > 0 ? `eip155:${value}` : null
}
