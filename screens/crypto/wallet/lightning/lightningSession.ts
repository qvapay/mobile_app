/**
 * Sesión de la Lightning de la wallet: quién es el dueño (la pública LUD-05 de la seed) y el
 * token con el que se leen el saldo y se piden facturas. Sin React: lo usan las queries, los
 * hooks y las acciones.
 *
 * - **Identidad**: guardada en el Keychain al crear/importar/restaurar (`WalletContext`). Una
 *   wallet anterior a esto, o un Keychain que falló, la deriva aquí UNA vez.
 * - **Sesión**: `challenge` → firma LUD-04 de `k1` → `verify`. Abrirla lee la seed sin el PIN,
 *   igual que la hidratación de la wallet cuando le falta el testigo: el token solo deja LEER
 *   y pedir facturas, y todo lo que mueve dinero o lo desvía exige además una firma por
 *   operación tras el PIN (`signLightningOperation`, que solo se llama detrás de
 *   `WalletAuthModal`). Una sola apertura a la vez (single-flight).
 * - **Caducidad**: con el token a punto de caducar se abre otra antes de pedir nada; si el
 *   servidor dice que ya no vale (`LN_SESSION_*`), se abre otra UNA vez y se repite.
 */
import { walletLightningApi } from '../../../../api/walletLightningApi'
import { getLightningIdentity, setLightningIdentity } from '../../../../wallet/keystore'
import { isValidK1, linkingKeyHex, signK1, signOperation, signableOperation } from '../../../../wallet/lightning/lnurlAuth'
import type { SignedAction } from '../../../../wallet/lightning/lnurlAuth'
import { errorCodeOf, isSessionError, usableSession } from '../../../../wallet/lightning/lightningModel'
import type { LnIdentity } from '../../../../wallet/lightning/lightningModel'
import { withLightningKey } from '../walletSendActions'
import type { ApiResult } from '../../../../types/api'
import type { WalletLnState } from '../../../../types/domain'

const sameWallet = (identity: LnIdentity | null, evm: string): identity is LnIdentity =>
	!!identity && identity.evm.toLowerCase() === evm.toLowerCase()

let identityFlight: Promise<LnIdentity | null> | null = null

/**
 * Identidad de ESTA wallet (por su dirección EVM). La de otra wallet que quedara en el
 * Keychain no se hereda: se deriva la buena y se pisa. null = sin seed legible ahora.
 */
export const getLightningIdentityFor = (evm: string): Promise<LnIdentity | null> => {
	if (identityFlight) return identityFlight
	identityFlight = (async () => {
		const stored = await getLightningIdentity()
		if (sameWallet(stored, evm)) return stored
		try {
			const key = await withLightningKey(linking => linkingKeyHex(linking.publicKey))
			const identity: LnIdentity = { evm, key, token: null, expiresAt: null }
			await setLightningIdentity(identity)
			return identity
		} catch {
			return null
		}
	})().finally(() => { identityFlight = null })
	return identityFlight
}

/**
 * La pública de esta wallet si YA está guardada; null si no. Nunca abre la seed: es lo que lleva
 * la primera consulta de `config`, que se hace en todo arranque aunque la función no exista.
 */
export const getStoredLightningKey = async (evm: string): Promise<string | null> => {
	const stored = await getLightningIdentity()
	return sameWallet(stored, evm) ? stored.key : null
}

/** Pública de enlace de esta wallet (hex), derivándola UNA vez si no estaba guardada. null = sin seed legible. */
export const getLightningKeyFor = async (evm: string): Promise<string | null> => (await getLightningIdentityFor(evm))?.key ?? null

export type OpenedSession = { token: string, state: WalletLnState | null }

let sessionFlight: Promise<OpenedSession> | null = null

/** Un fallo del servidor como excepción, con su `status` y su `code` (para `localFailure`). */
const failure = (result: ApiResult<unknown>): Error => {
	const failed = result.success ? { error: undefined, status: result.status, details: undefined } : result
	return Object.assign(new Error(failed.error ?? 'lightning'), { status: failed.status, details: failed.details })
}

/** `k1` recién pedido (de un solo uso), en minúsculas. */
const freshNonce = async (): Promise<string> => {
	const challenge = await walletLightningApi.challenge()
	const k1 = challenge.success ? challenge.data?.k1 : null
	if (!k1 || !isValidK1(k1)) throw failure(challenge)
	return k1.toLowerCase()
}

const openSession = async (evm: string): Promise<OpenedSession> => {
	const identity = await getLightningIdentityFor(evm)
	if (!identity) throw new Error('lightning: sin identidad')
	const k1 = await freshNonce()
	const signed = await withLightningKey(linking => {
		// La seed de ahora tiene que ser la de la identidad guardada: si no, se firmaría por otra cuenta
		if (linkingKeyHex(linking.publicKey) !== identity.key) throw new Error('lightning: la identidad no casa con la seed')
		return signK1(k1, linking.privateKey)
	})
	const verified = await walletLightningApi.verify({ key: identity.key, k1, sig: signed })
	if (!verified.success || !verified.data?.token) throw failure(verified)
	const { token, expires_at: expires, state } = verified.data
	const expiresAt = Date.parse(expires)
	await setLightningIdentity({ ...identity, token, expiresAt: Number.isFinite(expiresAt) ? expiresAt : null })
	return { token, state: state ?? null }
}

/**
 * Token válido para esta wallet: el guardado si aún sirve, o uno nuevo. `force` abre otra
 * aunque el guardado parezca bueno (el servidor dijo que no lo es).
 */
export const getLightningSession = async (evm: string, { force = false }: { force?: boolean } = {}): Promise<string> => {
	if (!force) {
		const token = usableSession(await getLightningIdentity(), evm, Date.now())
		if (token) return token
	}
	if (!sessionFlight) sessionFlight = openSession(evm).finally(() => { sessionFlight = null })
	return (await sessionFlight).token
}

/** Abre sesión siempre y devuelve también el estado (null = esta frase aún no tiene dirección). */
export const openLightningSession = (evm: string): Promise<OpenedSession> => {
	if (!sessionFlight) sessionFlight = openSession(evm).finally(() => { sessionFlight = null })
	return sessionFlight
}

/** Llama con el token y, si el servidor lo da por muerto, abre otra sesión y repite UNA vez. */
export const withLightningSession = async <T>(evm: string, call: (token: string) => Promise<ApiResult<T>>): Promise<ApiResult<T>> => {
	const first = await call(await getLightningSession(evm))
	if (first.success || !isSessionError(errorCodeOf(first))) return first
	return call(await getLightningSession(evm, { force: true }))
}

export type SignedOperation = { nonce: string, sig: string }

/**
 * Firma una operación (pagar, convertir, destino, renombrar) sobre un nonce recién pedido.
 * Solo detrás del PIN: lee la seed.
 */
export const signLightningOperation = async (action: SignedAction, fields: Array<string | number | null | undefined>): Promise<SignedOperation> => {
	const nonce = await freshNonce()
	const payload = signableOperation(action, nonce, fields)
	const sig = await withLightningKey(linking => signOperation(payload, linking.privateKey))
	return { nonce, sig }
}
