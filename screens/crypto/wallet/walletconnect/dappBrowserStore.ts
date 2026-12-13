/**
 * Quién contesta a una página del navegador de dApps. La página habla con `window.ethereum`
 * (`wallet/dapp/browser.ts`) y cada llamada acaba aquí con el origen que VIO la app:
 *
 * - Lecturas de cadena: se reenvían a un nodo de la red activa (`READ_METHODS`).
 * - Qué red, qué cuenta, cambiar de red: se contestan solas, con las mismas reglas que una
 *   sesión de WalletConnect (`routeRequest`).
 * - Ver la cuenta y firmar: entran en la MISMA cola y la misma pantalla que WalletConnect.
 *
 * La conexión de una página dura lo que dura el navegador abierto en ese origen: no se
 * guarda. Sin conexión no hay cuenta ni firma.
 */
import { browserTopic, isReadMethod, readParams, type BrowserCall } from '../../../../wallet/dapp/browser'
import { ChainHttpError, postJson } from '../../../../wallet/chains/http'
import { getAppRpcRouter } from '../../../../wallet/registry/appRpcRouter'
import { accountId, chainKeyOfCaip, evmChainIdHex, wcChains } from '../../../../wallet/walletconnect/caip'
import { rejection, type WcRpcError } from '../../../../wallet/walletconnect/errors'
import { ENABLED_FAMILIES, SIGN_METHODS } from '../../../../wallet/walletconnect/namespaces'
import { hostOf, isChainDisabled, isDomainBlocked } from '../../../../wallet/walletconnect/policy'
import { itemKey } from '../../../../wallet/walletconnect/queue'
import { routeRequest } from '../../../../wallet/walletconnect/routing'
import { dropLocalTopic, enqueueLocalItem, getWcContext, type LocalOutcome } from './wcStore'

export type BrowserEmit = (event: 'accountsChanged' | 'chainChanged' | 'connect' | 'disconnect', data: unknown) => void
export type BrowserAnswer = { result: unknown } | { error: WcRpcError & { data?: unknown } }

type OriginState = {
	/** CAIP-2 de la red activa de la página. */
	chain: string
	/** Dirección con la que se conectó; null = sin conectar. */
	account: string | null
	/** Hay una petición de conexión esperando al usuario. */
	connecting: boolean
}

const origins = new Map<string, OriginState>()
let counter = 0

const PENDING: WcRpcError = { code: -32002, message: 'Request already pending.' }
const fail = (reason: Parameters<typeof rejection>[0]): BrowserAnswer => ({ error: rejection(reason, 'eip155:1') })

/** Códigos JSON-RPC que son del nodo y no de la llamada: se prueba otro. */
const NODE_CODES = new Set([-32005, -32603, 429])

type RpcPayload = { result?: unknown, error?: { code?: number, message?: string, data?: unknown } }

const read = async (chainKey: string, method: string, params: unknown[]): Promise<BrowserAnswer> => {
	try {
		const payload = await getAppRpcRouter().call(chainKey, async (rpc, signal) => {
			const response = await postJson<RpcPayload>(rpc.url, { jsonrpc: '2.0', id: 1, method, params }, { signal })
			if (response?.error && NODE_CODES.has(response.error.code ?? 0)) throw new ChainHttpError(`${method}: nodo`, { retryable: true })
			if (!response || (response.error === undefined && response.result === undefined)) throw new ChainHttpError(`${method}: sin respuesta`, { retryable: true })
			return response
		}, { idempotent: true })
		if (payload.error) {
			// Un revert o un parámetro malo: la dApp lo necesita tal cual (lee `data`)
			return { error: { code: typeof payload.error.code === 'number' ? payload.error.code : -32603, message: String(payload.error.message ?? 'Request failed').slice(0, 300), data: payload.error.data } }
		}
		return { result: payload.result }
	} catch {
		return { error: { code: -32603, message: 'Network unavailable.' } }
	}
}

/**
 * Contesta una llamada de la página.
 *
 * @param origin Origen https de la página, según el WebView.
 * @param emit   Para avisar a la página de un cambio de red o de cuenta.
 */
export const handleBrowserCall = async (origin: string, call: BrowserCall, emit: BrowserEmit): Promise<BrowserAnswer> => {
	const ctx = getWcContext()
	const address = ctx?.addresses.evm
	if (!ctx || !ctx.usable || !address) return fail('wallet-unavailable')
	if (isDomainBlocked(hostOf(origin), ctx.policy)) return fail('blocked')

	const chains = wcChains(ctx.registry)
		.filter(chain => chain.family === 'evm' && ENABLED_FAMILIES.includes('evm') && !isChainDisabled(chain.chainKey, ctx.policy))
		.map(chain => chain.caip)
	if (chains.length === 0) return fail('wallet-unavailable')

	let state = origins.get(origin)
	if (!state || !chains.includes(state.chain)) {
		state = { chain: chains.includes('eip155:1') ? 'eip155:1' : chains[0], account: null, connecting: state?.connecting ?? false }
		origins.set(origin, state)
	}
	// Otra wallet importada desde que se conectó: esa conexión ya no vale
	if (state.account && state.account !== address) state.account = null
	const connected = state.account !== null
	const { method, params } = call

	if (isReadMethod(method)) {
		const list = readParams(params)
		const chainKey = chainKeyOfCaip(ctx.registry, state.chain)
		if (!list || !chainKey) return fail('invalid-params')
		return read(chainKey, method, list)
	}

	if (method === 'net_version') return { result: String(Number(state.chain.split(':')[1])) }
	if (method === 'eth_accounts') return { result: connected ? [address] : [] }
	if (method === 'wallet_revokePermissions') {
		if (connected) { state.account = null; emit('accountsChanged', []) }
		return { result: null }
	}

	if (method === 'eth_requestAccounts' || method === 'wallet_requestPermissions') {
		const granted = method === 'eth_requestAccounts' ? [address] : [{ parentCapability: 'eth_accounts' }]
		if (connected) return { result: granted }
		if (state.connecting) return { error: PENDING }
		state.connecting = true
		const id = ++counter
		const outcome = await new Promise<LocalOutcome>(resolve => enqueueLocalItem({
			key: itemKey('proposal', `b${id}`),
			kind: 'proposal',
			topic: browserTopic(origin),
			expiresAt: null,
			payload: { type: 'connect', id, origin, chains },
		}, resolve))
		const current = origins.get(origin)
		if (current) current.connecting = false
		if ('error' in outcome) return outcome
		// La wallet pudo cambiar mientras el usuario decidía
		if (!current || getWcContext()?.addresses.evm !== address) return fail('wallet-unavailable')
		current.account = address
		emit('connect', { chainId: evmChainIdHex(current.chain) })
		emit('accountsChanged', [address])
		return { result: granted }
	}

	const scope = { accounts: chains.map(chain => accountId(chain, address)), methods: [...SIGN_METHODS.evm] }
	const route = routeRequest(ctx.registry, scope, { chainId: state.chain, method, params }, ctx.policy)
	if (route.kind === 'reject') return fail(route.reason)
	if (route.kind === 'auto') {
		if (route.event?.name === 'chainChanged' && route.event.chainId !== state.chain) {
			state.chain = route.event.chainId
			emit('chainChanged', evmChainIdHex(state.chain))
		}
		return { result: route.result }
	}

	// Firmar: solo una página a la que el usuario ya le enseñó la cuenta
	if (!connected) return fail('unauthorized')
	const id = ++counter
	return new Promise<BrowserAnswer>(resolve => enqueueLocalItem({
		key: itemKey('request', `b${id}`),
		kind: 'request',
		topic: browserTopic(origin),
		expiresAt: null,
		payload: { type: 'request', id, topic: browserTopic(origin), chainId: state.chain, chainKey: route.chainKey, family: route.family, method, params, verifyContext: null, browser: { origin } },
	}, resolve))
}

/** La página dejó ese origen (navegó a otro sitio o se cerró el navegador): se olvida su conexión y lo que esperaba. */
export const leaveBrowserOrigin = (origin: string): void => {
	origins.delete(origin)
	dropLocalTopic(browserTopic(origin))
}
