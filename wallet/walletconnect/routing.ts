/**
 * Qué se hace con cada solicitud de una dApp. Módulo PURO.
 *
 * Tres salidas: contestarla sola (preguntas que no firman nada: qué red, qué cuenta),
 * rechazarla sin molestar al usuario (un método que la wallet no anuncia, una red que no
 * está en la sesión) o mandarla a la pantalla de revisión. Todo lo que firma va a revisión;
 * nada de lo que se contesta solo toca la clave.
 */
import type { RpcRegistry } from '../registry/types'
import { addressOfAccount, caipOfEvmChainId, chainKeyOfCaip, evmChainIdHex, familyOfNamespace, namespaceOf, type WcFamily } from './caip'
import type { WcRejectReason } from './errors'
import { ENABLED_FAMILIES, SIGN_METHODS } from './namespaces'
import { isChainDisabled, isMethodDisabled, type WcPolicy } from './policy'

/** Lo que la sesión aprobó. Sale de `session.namespaces`. */
export type SessionScope = {
	/** Cuentas CAIP-10 aprobadas (`eip155:56:0x…`). De ellas salen también las redes. */
	accounts: string[]
	/** Métodos aprobados, de todos los espacios. */
	methods: string[]
}

export type RouteInput = { chainId: string, method: string, params: unknown }

export type Route =
	| {
		kind: 'auto'
		result: unknown
		/** Evento que hay que emitir tras contestar (`chainChanged` al cambiar de red). */
		event?: { name: string, data: unknown, chainId: string }
	}
	| { kind: 'reject', reason: WcRejectReason }
	| { kind: 'review', family: WcFamily, chainKey: string }

const scopeChains = (scope: SessionScope): string[] => [...new Set(scope.accounts.map(account => account.split(':').slice(0, 2).join(':')))]

const accountsOn = (scope: SessionScope, chainId: string): string[] =>
	scope.accounts.filter(account => account.startsWith(`${chainId}:`)).map(addressOfAccount)

export const routeRequest = (
	registry: RpcRegistry,
	scope: SessionScope,
	input: RouteInput,
	policy: WcPolicy,
	families: readonly WcFamily[] = ENABLED_FAMILIES,
): Route => {
	if (!policy.enabled) return { kind: 'reject', reason: 'wallet-unavailable' }
	const { chainId, method, params } = input
	if (typeof chainId !== 'string' || typeof method !== 'string') return { kind: 'reject', reason: 'invalid-params' }

	const family = familyOfNamespace(namespaceOf(chainId))
	const chainKey = chainKeyOfCaip(registry, chainId)
	// La red tiene que estar en el registro, en una familia activa, sin apagar y EN LA SESIÓN:
	// una dApp conectada en Polygon no pide firmas en Ethereum
	if (!family || !chainKey || !families.includes(family) || isChainDisabled(chainKey, policy)) return { kind: 'reject', reason: 'unsupported-chain' }
	const mine = accountsOn(scope, chainId)
	if (mine.length === 0) return { kind: 'reject', reason: 'unsupported-chain' }
	if (isMethodDisabled(method, policy)) return { kind: 'reject', reason: 'unsupported-method' }

	if (family === 'evm') {
		if (method === 'eth_chainId') return { kind: 'auto', result: evmChainIdHex(chainId) }
		if (method === 'eth_accounts' || method === 'eth_requestAccounts') return { kind: 'auto', result: mine }
		// Sin capacidades declaradas la dApp no intenta `wallet_sendCalls` (EIP-5792), que no se soporta
		if (method === 'wallet_getCapabilities') return { kind: 'auto', result: {} }
		if (method === 'wallet_switchEthereumChain' || method === 'wallet_addEthereumChain') {
			const first = Array.isArray(params) ? params[0] : null
			const target = caipOfEvmChainId(first && typeof first === 'object' ? (first as { chainId?: unknown }).chainId : null)
			if (!target) return { kind: 'reject', reason: 'invalid-params' }
			// Solo se «cambia» a una red que ya está en la sesión: la wallet no añade redes que le dicte una dApp
			if (!scopeChains(scope).includes(target)) return { kind: 'reject', reason: 'chain-not-added' }
			return { kind: 'auto', result: null, event: { name: 'chainChanged', data: Number(target.split(':')[1]), chainId: target } }
		}
	}
	if (family === 'solana' && (method === 'solana_getAccounts' || method === 'solana_requestAccounts')) {
		return { kind: 'auto', result: mine.map(pubkey => ({ pubkey })) }
	}

	// Firmar exige que el método sea de los que la wallet sabe leer Y que la sesión lo aprobara
	if (!SIGN_METHODS[family].includes(method) || !scope.methods.includes(method)) return { kind: 'reject', reason: 'unsupported-method' }
	return { kind: 'review', family, chainKey }
}
