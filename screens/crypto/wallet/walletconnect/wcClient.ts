/**
 * El cliente de WalletConnect: el ÚNICO fichero que carga el SDK.
 *
 * El SDK no se evalúa al abrir la app. Se carga (con `require`, dentro de `start`) cuando
 * hay sesiones guardadas, cuando el usuario abre Conexiones o cuando llega un enlace `wc`.
 * El resto de la app habla con este módulo y con `wcStore`; nadie más importa `@reown/*` ni
 * `@walletconnect/*` (salvo tipos).
 *
 * Aquí no se decide nada: se arranca, se escuchan los eventos y se ejecuta lo que el
 * almacén pide. Qué se aprueba, qué se firma y qué se rechaza se decide fuera.
 */
import type { IWalletKit, WalletKitTypes } from '@reown/walletkit'

import { DISCONNECT_TIMEOUT_MS, WC_METADATA, WC_PROJECT_ID } from '../../../../wallet/walletconnect/config'
import { USER_DISCONNECTED, type WcRpcError } from '../../../../wallet/walletconnect/errors'
import type { SessionLike } from '../../../../wallet/walletconnect/sessions'
import { createWcStorage, needsWipe } from '../../../../wallet/walletconnect/storage'
import { installWalletConnectShim } from './rnShim'
import { readWcMarkers, wcBackend, wipeWcStorage, writeWcOwner } from './wcStorageBackend'

export type WcProposalEvent = { id: number, params: WalletKitTypes.SessionProposal['params'], verifyContext?: WalletKitTypes.SessionProposal['verifyContext'] }
export type WcRequestEvent = { id: number, topic: string, params: WalletKitTypes.SessionRequest['params'], verifyContext?: WalletKitTypes.SessionRequest['verifyContext'] }

export type WcClientHandlers = {
	onProposal(event: WcProposalEvent): void
	onRequest(event: WcRequestEvent): void
	/** La dApp cerró la sesión. */
	onSessionDelete(topic: string): void
	onProposalExpire(id: number): void
	onRequestExpire(id: number): void
}

let kit: IWalletKit | null = null
let starting: Promise<boolean> | null = null
let handlers: WcClientHandlers | null = null
/** Sube en cada parada: un arranque que termina después de una parada se descarta. */
let generation = 0

export const isWalletConnectRunning = (): boolean => kit !== null

const loadSdk = () => {
	installWalletConnectShim()
	const { Core } = require('@walletconnect/core') as typeof import('@walletconnect/core')
	const { WalletKit } = require('@reown/walletkit') as typeof import('@reown/walletkit')
	return { Core, WalletKit }
}

const boot = async (evmAddress: string, owners: readonly string[] | null, mine: number): Promise<boolean> => {
	// Lo guardado solo vale si lo abrió una wallet de este teléfono (ver `storage.ts`)
	const markers = await readWcMarkers()
	if (owners && needsWipe(markers.owner, owners, markers.hasSdkKeys) && !(await wipeWcStorage())) return false
	await writeWcOwner(evmAddress)

	const { Core, WalletKit } = loadSdk()
	const core = new Core({
		projectId: WC_PROJECT_ID,
		storage: createWcStorage(wcBackend()) as never,
		// Sin telemetría, y sin registro en producción: por él pasan temas y direcciones
		telemetryEnabled: false,
		logger: __DEV__ ? 'warn' : 'silent',
	})
	const created = await WalletKit.init({ core, metadata: { ...WC_METADATA, icons: [...WC_METADATA.icons] } })
	if (mine !== generation) {
		// Se paró mientras arrancaba (wallet eliminada, función apagada)
		core.relayer.transportClose().catch(() => {})
		return false
	}
	kit = created

	created.on('session_proposal', event => handlers?.onProposal(event))
	created.on('session_request', event => handlers?.onRequest(event))
	created.on('session_delete', event => handlers?.onSessionDelete(event.topic))
	created.on('proposal_expire', event => handlers?.onProposalExpire(event.id))
	created.on('session_request_expire', event => handlers?.onRequestExpire(event.id))
	// `session_authenticate` NO se escucha a propósito: sin oyente el SDK cae a la propuesta
	// normal y el inicio de sesión llega como `personal_sign`, que pasa por la revisión de siempre

	replayPending()
	return true
}

/** Lo que quedó sin contestar (la app se cerró, o llegó con la app en segundo plano). */
const replayPending = (): void => {
	if (!kit) return
	try {
		for (const proposal of Object.values(kit.getPendingSessionProposals())) handlers?.onProposal({ id: proposal.id, params: proposal })
		for (const request of kit.getPendingSessionRequests()) handlers?.onRequest(request)
	} catch {}
}

/**
 * Arranca el SDK si no lo está. Varias llamadas a la vez comparten el mismo arranque.
 *
 * @param evmAddress Dirección EVM de la wallet: marca de quién son las sesiones.
 * @param owners Las de todas las wallets del teléfono: sus sesiones conviven. null = de alguna
 *   no se sabe, y entonces no se vacía nada (cada solicitud comprueba igual de quién es).
 * @returns false si no se pudo (sin red al iniciar, disco, o se paró mientras tanto).
 */
export const startWalletConnect = (evmAddress: string, owners: readonly string[] | null, on: WcClientHandlers): Promise<boolean> => {
	handlers = on
	if (kit) return Promise.resolve(true)
	if (!starting) {
		const mine = generation
		starting = boot(evmAddress, owners, mine)
			.catch(() => false)
			.finally(() => { starting = null })
	}
	return starting
}

/** Al volver la app al frente: reabrir el transporte si se cayó y releer lo pendiente. */
export const resumeWalletConnect = async (): Promise<void> => {
	const current = kit
	if (!current) return
	try {
		const relayer = current.core.relayer
		if (!relayer.connected && !relayer.connecting) await relayer.transportOpen()
	} catch {}
	replayPending()
}

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T | undefined> =>
	Promise.race([promise.catch(() => undefined), new Promise<undefined>(resolve => setTimeout(() => resolve(undefined), ms))])

export const wcSessions = (): SessionLike[] => {
	try {
		return kit ? (Object.values(kit.getActiveSessions()) as unknown as SessionLike[]) : []
	} catch {
		return []
	}
}

export const wcSession = (topic: string): SessionLike | null => wcSessions().find(session => session.topic === topic) ?? null

export const wcPair = async (uri: string): Promise<void> => {
	if (!kit) throw new Error('walletconnect: sin arrancar')
	await kit.pair({ uri })
}

/**
 * Aprueba una propuesta. Los espacios aprobados los arma el SDK cruzando lo que la dApp
 * pidió con lo que se le ofrece (`supported`, ya recortado por quien llama): si la dApp
 * exige algo que no está ahí, lanza y no se aprueba nada.
 */
export const wcApprove = async (id: number, params: WcProposalEvent['params'], supported: Record<string, { chains: string[], methods: string[], events: string[], accounts: string[] }>, sessionProperties?: Record<string, string>): Promise<SessionLike> => {
	if (!kit) throw new Error('walletconnect: sin arrancar')
	const { buildApprovedNamespaces } = require('@walletconnect/utils') as typeof import('@walletconnect/utils')
	const namespaces = buildApprovedNamespaces({ proposal: params, supportedNamespaces: supported })
	return (await kit.approveSession({ id, namespaces, sessionProperties })) as unknown as SessionLike
}

export const wcRejectProposal = async (id: number, reason: WcRpcError): Promise<void> => {
	try {
		await kit?.rejectSession({ id, reason })
	} catch {}
}

/** Contesta una solicitud. Lanza si no se pudo entregar (quien llama decide si reintenta). */
export const wcRespond = async (topic: string, id: number, outcome: { result: unknown } | { error: WcRpcError }): Promise<void> => {
	if (!kit) throw new Error('walletconnect: sin arrancar')
	await kit.respondSessionRequest({ topic, response: { id, jsonrpc: '2.0', ...outcome } as never })
}

export const wcEmit = async (topic: string, event: { name: string, data: unknown }, chainId: string): Promise<void> => {
	try {
		await kit?.emitSessionEvent({ topic, event, chainId })
	} catch {}
}

export const wcDisconnect = async (topic: string): Promise<void> => {
	const current = kit
	if (!current) return
	await withTimeout(current.disconnectSession({ topic, reason: USER_DISCONNECTED }), DISCONNECT_TIMEOUT_MS)
}

export const wcDisconnectAll = async (): Promise<void> => {
	await Promise.all(wcSessions().map(session => wcDisconnect(session.topic)))
}

/**
 * Para el SDK. Con `wipe`, además se despide de las dApps y vacía el almacén (wallet
 * eliminada, función apagada): lo siguiente que arranque lo hace en blanco.
 */
export const stopWalletConnect = async ({ wipe }: { wipe: boolean }): Promise<void> => {
	generation++
	const current = kit
	if (current && wipe) await wcDisconnectAll()
	kit = null
	handlers = null
	if (current) {
		current.events.removeAllListeners()
		await withTimeout(current.core.relayer.transportClose(), DISCONNECT_TIMEOUT_MS)
	}
	if (wipe) await wipeWcStorage()
}
