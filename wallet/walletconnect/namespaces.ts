/**
 * Qué ofrece la wallet a una dApp y qué se le aprueba. Módulo PURO.
 *
 * Al conectar, la dApp propone redes, métodos y eventos: unos los exige y otros los pide
 * por si acaso. La wallet contesta con lo que de verdad soporta. Aquí se decide esa lista
 * (una dirección por familia, las redes del registro, los métodos que la app sabe LEER) y
 * se evalúa la propuesta antes de enseñarla: si la dApp exige algo que no hay, se le dice
 * al usuario qué es y se rechaza, en vez de conectarse a medias.
 *
 * `eth_sign` no está en ninguna lista y nunca lo estará: firma 32 bytes a ciegas.
 */
import type { RpcRegistry } from '../registry/types'
import { SOLANA_CAIP, SOLANA_LEGACY_CAIP, WC_NAMESPACE, accountId, familyOfNamespace, namespaceOf, wcChains, type WcFamily } from './caip'
import { isChainDisabled, isMethodDisabled, type WcPolicy } from './policy'

/**
 * Métodos que piden una firma: pasan por la pantalla de revisión. Una familia solo se
 * anuncia cuando la app sabe leer TODO lo que estos métodos pueden traer.
 */
export const SIGN_METHODS: Record<WcFamily, readonly string[]> = {
	evm: ['eth_sendTransaction', 'personal_sign', 'eth_signTypedData_v4'],
	solana: ['solana_signTransaction', 'solana_signAllTransactions', 'solana_signAndSendTransaction', 'solana_signMessage'],
	tron: ['tron_signTransaction', 'tron_signMessage'],
}

/** Métodos que se contestan solos, sin firma ni pantalla (ver `routing.ts`). */
export const AUTO_METHODS: Record<WcFamily, readonly string[]> = {
	evm: ['eth_accounts', 'eth_requestAccounts', 'eth_chainId', 'wallet_switchEthereumChain', 'wallet_addEthereumChain', 'wallet_getCapabilities'],
	solana: ['solana_getAccounts', 'solana_requestAccounts'],
	tron: [],
}

export const WC_EVENTS: Record<WcFamily, readonly string[]> = {
	evm: ['chainChanged', 'accountsChanged'],
	solana: [],
	tron: [],
}

/**
 * Familias que la wallet conecta HOY. Cada una entra cuando su fase está hecha (lectura de
 * solicitudes, firma y pruebas con vectores reales): añadirla aquí es lo último.
 */
export const ENABLED_FAMILIES: readonly WcFamily[] = ['evm']

/** Las direcciones de la wallet que una dApp puede ver: una por familia. */
export type WcAddresses = { evm?: string | null, sol?: string | null, tron?: string | null }

const addressOf = (addresses: WcAddresses, family: WcFamily): string | null =>
	(family === 'evm' ? addresses.evm : family === 'solana' ? addresses.sol : addresses.tron) || null

export type SupportedNamespace = { chains: string[], methods: string[], events: string[], accounts: string[] }
/** La forma que espera `buildApprovedNamespaces` del SDK. */
export type SupportedNamespaces = Record<string, SupportedNamespace>

/**
 * Todo lo que la wallet puede aprobar ahora mismo: redes del registro que no estén
 * apagadas, de las familias activas y con dirección; y sus métodos sin los apagados.
 */
export const supportedNamespaces = (
	registry: RpcRegistry,
	addresses: WcAddresses,
	policy: WcPolicy,
	families: readonly WcFamily[] = ENABLED_FAMILIES,
): SupportedNamespaces => {
	const out: SupportedNamespaces = {}
	if (!policy.enabled) return out
	for (const family of families) {
		const address = addressOf(addresses, family)
		if (!address) continue
		const chains = wcChains(registry)
			.filter(entry => entry.family === family && !isChainDisabled(entry.chainKey, policy))
			.map(entry => entry.caip)
		if (chains.length === 0) continue
		out[WC_NAMESPACE[family]] = {
			chains,
			methods: [...SIGN_METHODS[family], ...AUTO_METHODS[family]].filter(method => !isMethodDisabled(method, policy)),
			events: [...WC_EVENTS[family]],
			accounts: chains.map(chain => accountId(chain, address)),
		}
	}
	return out
}

/** Un espacio de nombres tal como llega en una propuesta. La clave puede ser `eip155` o `eip155:1`. */
export type ProposedNamespace = { chains?: unknown, methods?: unknown, events?: unknown }
export type ProposedNamespaces = Record<string, ProposedNamespace> | null | undefined

export type ProposalEvaluation =
	/** `chains` = redes que se aprobarían (CAIP-2 de la wallet, sin repetir). */
	| { ok: true, chains: string[], families: WcFamily[] }
	| {
		ok: false
		problem:
			/** Exige redes que la wallet no tiene. `missing` = sus CAIP-2. */
			| 'unsupported-chains'
			/** Exige métodos que la wallet no firma. `missing` = sus nombres. */
			| 'unsupported-methods'
			/** No exige nada y nada de lo que pide coincide con la wallet. `missing` = lo que pedía. */
			| 'no-overlap'
			| 'malformed'
		missing: string[]
	}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [])

/** Las redes de una entrada: su lista `chains` o, si la clave ya es una red (`eip155:1`), ella. */
const chainsOf = (key: string, ns: ProposedNamespace): string[] => {
	const listed = strings(ns?.chains)
	return listed.length > 0 ? listed : key.includes(':') ? [key] : []
}

/** El CAIP-2 con el que la wallet conoce esa red (el identificador viejo de Solana es el de siempre). */
const canonical = (caip: string): string => (caip === SOLANA_LEGACY_CAIP ? SOLANA_CAIP : caip)

const MAX_NAMESPACES = 16

/**
 * ¿Se puede aprobar esta propuesta, y con qué redes?
 *
 * @param required  `requiredNamespaces` de la propuesta.
 * @param optional  `optionalNamespaces`.
 * @param supported Lo que devuelve `supportedNamespaces`.
 */
export const evaluateProposal = (required: ProposedNamespaces, optional: ProposedNamespaces, supported: SupportedNamespaces): ProposalEvaluation => {
	const requiredEntries = Object.entries(required ?? {})
	const optionalEntries = Object.entries(optional ?? {})
	if (requiredEntries.length > MAX_NAMESPACES || optionalEntries.length > MAX_NAMESPACES) return { ok: false, problem: 'malformed', missing: [] }

	const approved = new Set<string>()
	const missingChains = new Set<string>()
	const missingMethods = new Set<string>()

	for (const [key, ns] of requiredEntries) {
		const mine = supported[namespaceOf(key)]
		const chains = chainsOf(key, ns)
		if (chains.length === 0) return { ok: false, problem: 'malformed', missing: [] }
		for (const chain of chains) {
			if (mine?.chains.includes(canonical(chain))) approved.add(canonical(chain))
			else missingChains.add(chain)
		}
		for (const method of strings(ns?.methods)) if (!mine?.methods.includes(method)) missingMethods.add(method)
		// Un evento exigido que la wallet no emite no impide firmar nada: el SDK lo valida al aprobar
	}
	if (missingChains.size > 0) return { ok: false, problem: 'unsupported-chains', missing: [...missingChains] }
	if (missingMethods.size > 0) return { ok: false, problem: 'unsupported-methods', missing: [...missingMethods] }

	const asked = new Set<string>()
	for (const [key, ns] of optionalEntries) {
		const mine = supported[namespaceOf(key)]
		for (const chain of chainsOf(key, ns)) {
			asked.add(chain)
			if (mine?.chains.includes(canonical(chain))) approved.add(canonical(chain))
		}
	}
	if (approved.size === 0) return { ok: false, problem: 'no-overlap', missing: [...asked].slice(0, 20) }

	const chains = [...approved]
	const families = [...new Set(chains.map(chain => familyOfNamespace(namespaceOf(chain))).filter((family): family is WcFamily => family !== null))]
	return { ok: true, chains, families }
}

/**
 * Lo que se le pasa a `buildApprovedNamespaces`: lo soportado, recortado a las redes que la
 * propuesta pidió. Sin esto una dApp de una sola red recibiría las cuentas de todas.
 */
export const narrowToChains = (supported: SupportedNamespaces, chains: readonly string[]): SupportedNamespaces => {
	const out: SupportedNamespaces = {}
	for (const [namespace, ns] of Object.entries(supported)) {
		const kept = ns.chains.filter(chain => chains.includes(chain))
		if (kept.length === 0) continue
		out[namespace] = { ...ns, chains: kept, accounts: ns.accounts.filter(account => kept.some(chain => account.startsWith(`${chain}:`))) }
	}
	return out
}
