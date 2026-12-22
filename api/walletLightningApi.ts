import { apiClient } from './client'
import i18n from '../i18n'
import type { ApiClientError, ApiResult } from '../types/api'
import type {
	WalletLnChallenge, WalletLnConfig, WalletLnDecoded, WalletLnInvoice, WalletLnMode, WalletLnNameCheck, WalletLnPayment,
	WalletLnPaymentsPage, WalletLnSession, WalletLnState,
} from '../types/domain'

/**
 * Lightning de la wallet non-custodial (`/wallet/lightning/*` de qpweb; contrato en
 * ~/.claude/plans/wallet-lightning-contract.md).
 *
 * El saldo lo custodia QvaPay, pero NADA de la cuenta entra aquí: toda llamada sale sin el
 * token de la cuenta (`anonymous`) y el dueño es la clave LNURL-auth de las 12 palabras. Las
 * lecturas y las facturas van con el token de sesión (`X-QvaPay-Ln-Session`, de `auth/verify`);
 * lo que mueve dinero o cambia adónde va (pagar, convertir, el destino del auto-convert,
 * renombrar) lleva ADEMÁS una firma de esa clave sobre un nonce de un solo uso, así que un
 * token robado no basta para desviar fondos.
 *
 * `details` conserva el cuerpo del error, con el `code` que decide el texto
 * (`lightningErrorKey` de `wallet/lightning/lightningModel.ts`): nunca se decide por status.
 */

const BASE = '/wallet/lightning'

type Signed = { nonce: string, sig: string }

const request = (session?: string | null, extra?: { silent?: boolean }) => ({
	anonymous: true as const,
	...(extra?.silent ? { silent: true } : {}),
	headers: session ? { 'X-QvaPay-Ln-Session': session } : {},
})

const fail = (err: unknown, fallbackKey: string): ApiResult<never> => {
	const error = err as ApiClientError
	if (error.response?.data) {
		const errorData = error.response.data
		return { success: false, error: errorData.error || errorData.message || i18n.t(fallbackKey), details: errorData, status: error.response.status }
	}
	return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
}

export type LnModeInput = Signed & {
	mode: WalletLnMode
	/** ID de activo de la wallet (`tron:TR7N…`): el contrato decide, no el símbolo. */
	targetAsset: string | null
	targetAddress: string | null
	thresholdUsd: number | null
}

export type LnPayInput = Signed & {
	/** BOLT11, LNURL o Lightning Address, tal como lo leyó `parseLightningInput`. */
	input: string
	/** Solo para lo que no trae importe (LNURL, dirección, factura sin importe). */
	amountSat: number | null
	comment?: string | null
	/** `[A-Za-z0-9._-]{8,64}`, estable en todo reintento del MISMO pago. */
	idempotencyKey: string
}

export type LnPayResult = { payment: WalletLnPayment, state: WalletLnState, duplicate?: boolean }

export const walletLightningApi = {

	/**
	 * Configuración pública (sin sesión). Con `key` (la pública de enlace) dice además si esa
	 * clave ya tiene dirección, sin firmar nada. En beta, el servidor solo la enseña a las claves
	 * de su lista: sin `key`, o con otra, responde 404 como si no existiera.
	 */
	config: async (key?: string | null): Promise<ApiResult<WalletLnConfig>> => {
		try {
			const response = await apiClient.get<{ data: WalletLnConfig }>(`${BASE}/config`, { params: key ? { key } : undefined, ...request(null, { silent: true }) })
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.configFailed') }
	},

	/** `k1` de un solo uso: para abrir sesión o como nonce de una operación firmada. */
	challenge: async (): Promise<ApiResult<WalletLnChallenge>> => {
		try {
			const response = await apiClient.post<{ data: WalletLnChallenge }>(`${BASE}/auth/challenge`, {}, request(null, { silent: true }))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.authFailed') }
	},

	/** LUD-04: `sig` = DER de `k1` con la clave de enlace. `state` null = aún sin dirección. */
	verify: async ({ key, k1, sig }: { key: string, k1: string, sig: string }): Promise<ApiResult<WalletLnSession>> => {
		try {
			const response = await apiClient.post<{ data: WalletLnSession }>(`${BASE}/auth/verify`, { key, k1, sig }, request(null, { silent: true }))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.authFailed') }
	},

	state: async (session: string): Promise<ApiResult<WalletLnState>> => {
		try {
			const response = await apiClient.get<{ data: WalletLnState }>(BASE, request(session, { silent: true }))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.stateFailed') }
	},

	/** Mismo espacio de nombres y reglas que las direcciones de las cuentas. */
	checkName: async (name: string): Promise<ApiResult<WalletLnNameCheck>> => {
		try {
			const response = await apiClient.get<{ data: WalletLnNameCheck }>(`${BASE}/names/check`, { params: { name }, ...request(null, { silent: true }) })
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.nameFailed') }
	},

	/** Un nombre al azar, válido y libre en el momento de pedirlo. */
	suggestName: async (): Promise<ApiResult<{ name: string }>> => {
		try {
			const response = await apiClient.get<{ data: { name: string } }>(`${BASE}/names/suggest`, request(null, { silent: true }))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.nameFailed') }
	},

	/** Crea la dirección de esta clave. Sin firma aparte: no mueve dinero ni lo desvía. */
	activate: async (session: string, name: string): Promise<ApiResult<WalletLnState>> => {
		try {
			const response = await apiClient.post<{ data: WalletLnState }>(`${BASE}/activate`, { name }, request(session))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.nameFailed') }
	},

	/** Firma: `rename|<nonce>|<name>`. Cambiar el nombre cambia adónde llegan los pagos. */
	rename: async (session: string, { name, nonce, sig }: Signed & { name: string }): Promise<ApiResult<WalletLnState>> => {
		try {
			const response = await apiClient.post<{ data: WalletLnState }>(`${BASE}/rename`, { name, nonce, sig }, request(session))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.nameFailed') }
	},

	/** Firma: `mode|<nonce>|<mode>|<target_asset>|<target_address>|<threshold_usd>`. */
	setMode: async (session: string, input: LnModeInput): Promise<ApiResult<WalletLnState>> => {
		try {
			const response = await apiClient.post<{ data: WalletLnState }>(`${BASE}/mode`, {
				mode: input.mode,
				target_asset: input.targetAsset,
				target_address: input.targetAddress,
				threshold_usd: input.thresholdUsd,
				nonce: input.nonce,
				sig: input.sig,
			}, request(session))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.modeFailed') }
	},

	/** Factura para cobrar (sin importe = la pone quien paga). No necesita firma. */
	invoice: async (session: string, { amountSat, description }: { amountSat: number | null, description?: string | null }): Promise<ApiResult<WalletLnInvoice>> => {
		try {
			const response = await apiClient.post<{ data: WalletLnInvoice }>(`${BASE}/invoice`, {
				...(amountSat ? { amount_sat: amountSat } : {}),
				...(description ? { description } : {}),
			}, request(session))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.invoiceFailed') }
	},

	/** Lo que el servidor entiende de un destino: importe, límites, caducidad y si es de QvaPay. */
	decode: async (session: string, input: string): Promise<ApiResult<WalletLnDecoded>> => {
		try {
			const response = await apiClient.post<{ data: WalletLnDecoded }>(`${BASE}/decode`, { input }, request(session, { silent: true }))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.decodeFailed') }
	},

	/**
	 * Paga. Firma: `pay|<nonce>|<input>|<amount_sat>|<comment>` (`comment` ya limpio, el mismo
	 * que va en el cuerpo: `cleanComment`). Operación de dinero: la misma clave de
	 * idempotencia en todo reintento; un replay de un pago hecho devuelve 200 con
	 * `duplicate: true` y el pago original, y uno en vuelo 409 `DUPLICATE_REQUEST`.
	 */
	pay: async (session: string, input: LnPayInput): Promise<ApiResult<LnPayResult>> => {
		try {
			const response = await apiClient.post<{ data: LnPayResult, duplicate?: boolean }>(`${BASE}/pay`, {
				input: input.input,
				...(input.amountSat ? { amount_sat: input.amountSat } : {}),
				...(input.comment ? { comment: input.comment } : {}),
				nonce: input.nonce,
				sig: input.sig,
				idempotency_key: input.idempotencyKey,
			}, request(session))
			const data = response.data.data
			return { success: true, data: { ...data, duplicate: data.duplicate ?? response.data.duplicate }, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.payFailed') }
	},

	/** Convierte ya lo pendiente (sin esperar al umbral). Firma: `convert|<nonce>`. */
	convert: async (session: string, { nonce, sig, idempotencyKey }: Signed & { idempotencyKey: string }): Promise<ApiResult<WalletLnState>> => {
		try {
			const response = await apiClient.post<{ data: WalletLnState }>(`${BASE}/convert`, { nonce, sig, idempotency_key: idempotencyKey }, request(session))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.convertFailed') }
	},

	payments: async (session: string, cursor?: string | null): Promise<ApiResult<WalletLnPaymentsPage>> => {
		try {
			const response = await apiClient.get<{ data: WalletLnPaymentsPage }>(`${BASE}/payments`, { params: cursor ? { cursor } : undefined, ...request(session, { silent: true }) })
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.paymentsFailed') }
	},

	payment: async (session: string, id: string): Promise<ApiResult<WalletLnPayment>> => {
		try {
			const response = await apiClient.get<{ data: WalletLnPayment }>(`${BASE}/payments/${encodeURIComponent(id)}`, request(session, { silent: true }))
			return { success: true, data: response.data.data, status: response.status }
		} catch (err) { return fail(err, 'api.walletLightning.paymentsFailed') }
	},
}
