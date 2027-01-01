/**
 * El estado de WalletConnect en la app: la cola de lo que piden las dApps y las sesiones
 * abiertas. Vive a nivel de módulo y se lee con `useSyncExternalStore` (como
 * `ui/modalPresence`): es estado local del SDK, no de servidor, y tiene que existir aunque
 * ninguna pantalla lo esté mirando (una solicitud llega con cualquier pantalla delante).
 *
 * Es también quien decide qué pasa con cada evento del SDK: una solicitud se contesta sola,
 * se rechaza o entra en la cola (`routing.ts`), y nada de una dApp bloqueada llega a la cola.
 */
import { toast } from 'sonner-native'

import i18n from '../../../../i18n'
import { SIGN_EXPIRY_MARGIN_MS } from '../../../../wallet/walletconnect/config'
import type { WcFamily } from '../../../../wallet/walletconnect/caip'
import { proposalRejection, rejection, type WcRejectReason, type WcRpcError } from '../../../../wallet/walletconnect/errors'
import type { SupportedNamespaces, WcAddresses } from '../../../../wallet/walletconnect/namespaces'
import type { WcPolicy } from '../../../../wallet/walletconnect/policy'
import { EMPTY_QUEUE, itemKey, nextExpiry, queueReducer, type QueueAction, type QueueItem, type QueueState } from '../../../../wallet/walletconnect/queue'
import { routeRequest } from '../../../../wallet/walletconnect/routing'
import { isSessionOf, sessionView, type SessionView } from '../../../../wallet/walletconnect/sessions'
import { parseWcUri, type WcUriProblem } from '../../../../wallet/walletconnect/uri'
import { classifyOrigin, type VerifyContextLike } from '../../../../wallet/walletconnect/verify'
import type { RpcRegistry } from '../../../../wallet/registry/types'
import {
	isWalletConnectRunning, resumeWalletConnect, startWalletConnect, stopWalletConnect, wcApprove, wcDisconnect, wcEmit, wcPair, wcRejectProposal,
	wcRespond, wcSession, wcSessions, type WcClientHandlers, type WcProposalEvent, type WcRequestEvent,
} from './wcClient'
import { writeWcHasSessions, writeWcOwner } from './wcStorageBackend'

export type WcProposalPayload = { type: 'proposal', id: number, params: WcProposalEvent['params'], verifyContext: VerifyContextLike }
export type WcRequestPayload = {
	type: 'request'
	id: number
	topic: string
	/** CAIP-2. */
	chainId: string
	chainKey: string
	family: WcFamily
	method: string
	params: unknown
	verifyContext: VerifyContextLike
	/** Viene del navegador de dApps, no de WalletConnect: el origen lo vio la app. */
	browser?: { origin: string }
}
/** Una página del navegador de dApps pide ver la cuenta. */
export type WcBrowserConnectPayload = { type: 'connect', id: number, origin: string, chains: string[] }
export type WcPayload = WcProposalPayload | WcRequestPayload | WcBrowserConnectPayload
export type WcQueueItem = QueueItem<WcPayload>

export type WcStatus = 'idle' | 'starting' | 'ready' | 'failed'

export type WcSnapshot = {
	status: WcStatus
	queue: QueueState<WcPayload>
	sessions: SessionView[]
}

/** Lo que el almacén necesita saber de la app para decidir. Lo mantiene al día `WalletConnectHost`. */
export type WcContext = {
	registry: RpcRegistry
	policy: WcPolicy
	/** Las de la wallet en uso: solo ella conecta y firma. */
	addresses: WcAddresses
	/** Dirección EVM de todas las wallets del teléfono; null si de alguna no se sabe. */
	owners: string[] | null
	/** Hay una wallet legible. En recuperación o sin wallet, todo se rechaza. */
	usable: boolean
}

let snapshot: WcSnapshot = { status: 'idle', queue: EMPTY_QUEUE as QueueState<WcPayload>, sessions: [] }
let context: WcContext | null = null
let expiryTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

const set = (next: Partial<WcSnapshot>): void => {
	snapshot = { ...snapshot, ...next }
	listeners.forEach(listener => listener())
}

export const subscribeWc = (listener: () => void): (() => void) => {
	listeners.add(listener)
	return () => { listeners.delete(listener) }
}
export const getWcSnapshot = (): WcSnapshot => snapshot

const armExpiry = (): void => {
	if (expiryTimer) clearTimeout(expiryTimer)
	expiryTimer = null
	const next = nextExpiry(snapshot.queue)
	if (next === null) return
	expiryTimer = setTimeout(() => dispatch({ type: 'tick', now: Date.now() }), Math.max(0, next - Date.now()) + 50)
}

const dispatch = (action: QueueAction<WcPayload>): void => {
	const queue = queueReducer(snapshot.queue, action)
	if (queue !== snapshot.queue) set({ queue })
	armExpiry()
}

// ---------------------------------------------------------------------------
// Solicitudes que no vienen del SDK (navegador de dApps): misma cola, otra respuesta
// ---------------------------------------------------------------------------

export type LocalOutcome = { result: unknown } | { error: WcRpcError }
const localResponders = new Map<string, (outcome: LocalOutcome) => void>()

const answerLocal = (key: string, outcome: LocalOutcome): boolean => {
	const respond = localResponders.get(key)
	if (!respond) return false
	localResponders.delete(key)
	respond(outcome)
	return true
}

/** Mete en la cola algo del navegador de dApps. `respond` se llama UNA vez, con lo que decida el usuario. */
export const enqueueLocalItem = (item: Omit<WcQueueItem, 'status'>, respond: (outcome: LocalOutcome) => void): void => {
	localResponders.set(item.key, respond)
	dispatch({ type: 'enqueue', item })
}

/** La página se fue: lo suyo que esperaba se contesta con error y queda «sin dueño» en la cola. */
export const dropLocalTopic = (topic: string): void => {
	for (const item of snapshot.queue.items) {
		if (item.topic === topic) answerLocal(item.key, { error: rejection('user-rejected', 'eip155:1') })
	}
	dispatch({ type: 'topic-gone', topic })
}

/** El usuario aceptó que la página vea su cuenta. */
export const approveBrowserConnect = (item: WcQueueItem): void => {
	answerLocal(item.key, { result: true })
	settleWcItem(item.key)
}

export const rejectBrowserConnect = (item: WcQueueItem, reason: WcRejectReason = 'user-rejected'): void => {
	answerLocal(item.key, { error: rejection(reason, 'eip155:1') })
	settleWcItem(item.key)
}

/** Relee las sesiones del SDK y anota en disco si queda alguna. */
export const refreshWcSessions = (): void => {
	const all = wcSessions().map(sessionView)
	// Se enseñan las de la wallet en uso; la marca cuenta las de todas (decide si arrancar)
	set({ sessions: all.filter(view => isSessionOf(view, context?.addresses.evm)) })
	writeWcHasSessions(all.length > 0)
}

const reject = (event: WcRequestEvent, reason: WcRejectReason): void => {
	wcRespond(event.topic, event.id, { error: rejection(reason, event.params.chainId) }).catch(() => {})
}

const onRequest = (event: WcRequestEvent): void => {
	const ctx = context
	const { request, chainId } = event.params
	if (!ctx || !ctx.usable) return reject(event, 'wallet-unavailable')
	const session = wcSession(event.topic)
	if (!session) return reject(event, 'unauthorized')
	const view = sessionView(session)

	// Una dApp bloqueada después de conectarse: ni se enseña ni sigue conectada
	const origin = classifyOrigin(event.verifyContext, view.peer.url, ctx.policy)
	if (origin.state === 'blocked') {
		reject(event, 'blocked')
		wcDisconnect(event.topic).then(refreshWcSessions)
		return
	}

	// La sesión es de otra wallet del teléfono: esta no firma por ella, y se le dice al usuario
	if (!isSessionOf(view, ctx.addresses.evm)) {
		reject(event, 'unauthorized')
		toast.info(i18n.t('crypto.walletconnect.otherWallet', { host: view.peer.host ?? view.peer.name }))
		return
	}

	const route = routeRequest(ctx.registry, { accounts: view.accounts, methods: view.methods }, { chainId, method: request.method, params: request.params }, ctx.policy)
	if (route.kind === 'reject') return reject(event, route.reason)
	if (route.kind === 'auto') {
		wcRespond(event.topic, event.id, { result: route.result })
			.then(() => (route.event ? wcEmit(event.topic, { name: route.event.name, data: route.event.data }, route.event.chainId) : undefined))
			.catch(() => {})
		return
	}

	const expiry = (request as { expiryTimestamp?: number }).expiryTimestamp
	dispatch({
		type: 'enqueue',
		item: {
			key: itemKey('request', event.id),
			kind: 'request',
			topic: event.topic,
			// Se deja de ofrecer un poco antes de que caduque: una firma hecha en el último segundo llegaría tarde
			expiresAt: typeof expiry === 'number' && expiry > 0 ? expiry * 1000 - SIGN_EXPIRY_MARGIN_MS : null,
			payload: { type: 'request', id: event.id, topic: event.topic, chainId, chainKey: route.chainKey, family: route.family, method: request.method, params: request.params, verifyContext: event.verifyContext },
		},
	})
}

const onProposal = (event: WcProposalEvent): void => {
	if (!context?.usable) {
		wcRejectProposal(event.id, proposalRejection('wallet-unavailable'))
		return
	}
	const expiry = event.params.expiryTimestamp
	dispatch({
		type: 'enqueue',
		item: {
			key: itemKey('proposal', event.id),
			kind: 'proposal',
			topic: event.params.pairingTopic,
			expiresAt: typeof expiry === 'number' && expiry > 0 ? expiry * 1000 : null,
			payload: { type: 'proposal', id: event.id, params: event.params, verifyContext: event.verifyContext },
		},
	})
}

const handlers: WcClientHandlers = {
	onProposal,
	onRequest,
	onSessionDelete: topic => {
		dispatch({ type: 'topic-gone', topic })
		refreshWcSessions()
	},
	onProposalExpire: id => dispatch({ type: 'expire', key: itemKey('proposal', id) }),
	onRequestExpire: id => dispatch({ type: 'expire', key: itemKey('request', id) }),
}

/** El anfitrión lo llama cada vez que cambian el registro, la política o la wallet. */
export const setWcContext = (next: WcContext): void => {
	context = next
}

/**
 * Arranca el SDK si hace falta. Sin wallet legible, con la función apagada o sin dirección
 * EVM no arranca.
 *
 * @returns true si quedó listo.
 */
export const ensureWcStarted = async (): Promise<boolean> => {
	const ctx = context
	if (!ctx || !ctx.usable || !ctx.policy.enabled || !ctx.addresses.evm) return false
	if (isWalletConnectRunning()) return true
	set({ status: 'starting' })
	const ok = await startWalletConnect(ctx.addresses.evm, ctx.owners, handlers)
	set({ status: ok ? 'ready' : 'failed' })
	if (ok) {
		refreshWcSessions()
		dropOrphanWcSessions()
	}
	return ok
}

/** Al volver la app al frente. */
export const resumeWc = async (): Promise<void> => {
	if (!isWalletConnectRunning()) return
	await resumeWalletConnect()
	dispatch({ type: 'tick', now: Date.now() })
	refreshWcSessions()
}

/** El usuario contestó o cerró la cabeza de la cola. */
export const settleWcItem = (key: string): void => dispatch({ type: 'settle', key })

/** Rechaza todo lo que espera (con el motivo dado) y vacía la cola. */
const rejectQueue = (reason: 'wallet-unavailable' | 'blocked'): void => {
	for (const item of snapshot.queue.items) {
		if (answerLocal(item.key, { error: rejection(reason, 'eip155:1') })) continue
		if (item.status !== 'pending' || item.payload.type === 'connect') continue
		if (item.payload.type === 'proposal') wcRejectProposal(item.payload.id, proposalRejection(reason))
		else wcRespond(item.payload.topic, item.payload.id, { error: rejection(reason, item.payload.chainId) }).catch(() => {})
	}
	dispatch({ type: 'clear' })
}

/**
 * Apaga WalletConnect y borra todo lo suyo: la wallet se eliminó, se importó otra o la
 * función se apagó desde el registro. Las dApps reciben la desconexión.
 */
export const shutdownWc = async (): Promise<void> => {
	rejectQueue('wallet-unavailable')
	await stopWalletConnect({ wipe: true })
	set({ status: 'idle', sessions: [] })
}

/**
 * Se cambió de wallet: lo que esperaba era de la anterior y ya no se puede contestar bien. Sus
 * sesiones siguen vivas para cuando se vuelva a ella; se enseñan las de la nueva.
 */
export const switchWcWallet = (): void => {
	rejectQueue('wallet-unavailable')
	if (isWalletConnectRunning()) refreshWcSessions()
}

/** Fuera las sesiones de una wallet que ya no está en el teléfono. */
export const dropOrphanWcSessions = async (): Promise<void> => {
	const ctx = context
	if (!ctx?.owners || !ctx.addresses.evm || !isWalletConnectRunning()) return
	const { owners } = ctx
	// La marca de dueño pasa a una que sigue estando, o el próximo arranque lo vaciaría todo
	await writeWcOwner(ctx.addresses.evm)
	for (const view of wcSessions().map(sessionView)) {
		if (!owners.some(evm => isSessionOf(view, evm))) await disconnectWcSession(view.topic)
	}
}

/** La wallet dejó de poder firmar (recuperación): se rechaza lo que espera, las sesiones se conservan. */
export const pauseWc = (): void => rejectQueue('wallet-unavailable')

export const disconnectWcSession = async (topic: string): Promise<void> => {
	await wcDisconnect(topic)
	dispatch({ type: 'topic-gone', topic })
	refreshWcSessions()
}

/** Tras cambiar la política: fuera las sesiones de dominios que ahora están bloqueados. */
export const dropBlockedWcSessions = async (): Promise<void> => {
	const ctx = context
	if (!ctx || !isWalletConnectRunning()) return
	const blocked = wcSessions().map(sessionView).filter(view => classifyOrigin(null, view.peer.url, ctx.policy).state === 'blocked')
	for (const view of blocked) await disconnectWcSession(view.topic)
}

export type WcConnectResult = 'ok' | WcUriProblem | 'unavailable' | 'failed'

/**
 * Empareja con el `wc:` de una dApp (escaneado, pegado o llegado por enlace). La propuesta
 * llega después por su evento y entra en la cola.
 */
export const connectWcUri = async (raw: unknown): Promise<WcConnectResult> => {
	const parsed = parseWcUri(raw, Date.now())
	if (!parsed.ok) return parsed.problem
	if (!(await ensureWcStarted())) return 'unavailable'
	try {
		await wcPair(parsed.uri)
		return 'ok'
	} catch {
		// Lo habitual: un QR ya usado o caducado
		return 'failed'
	}
}

export const getWcContext = (): WcContext | null => context

// ---------------------------------------------------------------------------
// Lo que hace la pantalla con la cabeza de la cola
// ---------------------------------------------------------------------------

/** Aprueba la propuesta con lo que se le ofrece (ya recortado). Lanza si el SDK no la acepta. */
export const approveWcProposal = async (item: WcQueueItem, supported: SupportedNamespaces): Promise<SessionView> => {
	if (item.payload.type !== 'proposal') throw new Error('walletconnect: no es una propuesta')
	const session = await wcApprove(item.payload.id, item.payload.params, supported)
	refreshWcSessions()
	settleWcItem(item.key)
	return sessionView(session)
}

export const rejectWcProposal = async (item: WcQueueItem, reason: Parameters<typeof proposalRejection>[0]): Promise<void> => {
	if (item.payload.type === 'proposal' && item.status === 'pending') await wcRejectProposal(item.payload.id, proposalRejection(reason))
	settleWcItem(item.key)
}

/** Entrega el resultado de una solicitud. Lanza si no se pudo entregar: la solicitud sigue en la cola. */
export const resolveWcRequest = async (item: WcQueueItem, result: unknown): Promise<void> => {
	if (item.payload.type !== 'request') throw new Error('walletconnect: no es una solicitud')
	if (answerLocal(item.key, { result })) { settledResults.delete(item.key); return settleWcItem(item.key) }
	if (item.payload.browser) throw new Error('walletconnect: la página ya no espera esta respuesta')
	await wcRespond(item.payload.topic, item.payload.id, { result })
	settledResults.delete(item.key)
	settleWcItem(item.key)
}

/**
 * Lo ya firmado y difundido (o quizá difundido) de una solicitud que aún no se contestó. A
 * partir de aquí la respuesta es ESE resultado, también si el usuario cierra la pantalla:
 * contestar con un error invitaría a la dApp a pedirlo otra vez y ejecutarlo dos veces.
 */
const settledResults = new Map<string, unknown>()

export const recordWcResult = (item: WcQueueItem, result: unknown): void => { settledResults.set(item.key, result) }

export const rejectWcRequest = async (item: WcQueueItem, reason: WcRejectReason): Promise<void> => {
	if (settledResults.has(item.key)) {
		const result = settledResults.get(item.key)
		settledResults.delete(item.key)
		return resolveWcRequest(item, result).catch(() => settleWcItem(item.key))
	}
	if (answerLocal(item.key, { error: rejection(reason, 'eip155:1') })) return settleWcItem(item.key)
	if (item.payload.type === 'request' && !item.payload.browser && item.status === 'pending') {
		await wcRespond(item.payload.topic, item.payload.id, { error: rejection(reason, item.payload.chainId) }).catch(() => {})
	}
	settleWcItem(item.key)
}

/** La sesión de una solicitud, para pintar quién pide. */
export const wcSessionView = (topic: string): SessionView | null => {
	const session = wcSession(topic)
	return session ? sessionView(session) : null
}
