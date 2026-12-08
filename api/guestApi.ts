import { apiClient } from './client'
import i18n from '../i18n'
import type { ApiClientError, ApiResult } from '../types/api'
import type { GuestConfig, GuestDelivery, GuestOrder, GuestOrderCreated, GuestSource } from '../types/domain'

/** Body de `POST /guest/orders` (sin la clave ni el token, que pone `createOrder`). */
export type GuestOrderInput = {
	source: GuestSource
	/** De la oferta; en las recargas a Cuba va `phone_package_id` en su lugar. */
	offer_id?: string
	phone_package_id?: string
	/** ISO-2 de la oferta (`XX` en las eSIM globales y regionales). */
	country: string
	brand?: string
	/** Solo ofertas RANGE, en dólares y con como mucho dos decimales. */
	amount?: number
	/** Solo recargas, con `+` y código de país. */
	phone_number?: string
	email: string
	/** Solo si la oferta los pide (`GUEST_FIELDS_REQUIRED`). */
	name?: string
	lastname?: string
	phone?: string
	pay_tick: string
	lang?: 'es' | 'en' | 'pt'
}

/**
 * Las rutas sin cuenta nunca llevan el token, haya sesión o no (`anonymous`): el pedido no es de
 * la cuenta y un 401 aquí no dice nada de la sesión. Ninguna enciende el velo de carga (`silent`).
 */
const GUEST_REQUEST = { anonymous: true, silent: true } as const

const fail = (err: unknown, fallbackKey: string): ApiResult<never> => {
	const error = err as ApiClientError
	if (error.response?.data) {
		const errorData = error.response.data
		return { success: false, error: errorData.error || errorData.message || i18n.t(fallbackKey), details: errorData, status: error.response.status }
	}
	return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
}

const path = (code: string): string => `/guest/orders/${encodeURIComponent(code)}`

/**
 * Compra sin cuenta: recargas (Cuba incluida), gift cards y eSIM pagadas en cripto por quien no
 * tiene sesión. Contrato en qpweb `content/docs/store/guest.mdx`. Todas las rutas son públicas.
 */
export const guestApi = {

	/**
	 * Qué se vende sin cuenta, con qué se paga y la clave del captcha (`GET /guest/config`).
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` is `GuestConfig`
	 */
	getConfig: async (): Promise<ApiResult<GuestConfig>> => {
		try {
			const response = await apiClient.get('/guest/config', GUEST_REQUEST)
			return { success: true, data: response.data?.data, status: response.status }
		} catch (err) { return fail(err, 'api.guest.configFailed') }
	},

	/**
	 * Crea el pedido (`POST /guest/orders`). La clave de idempotencia y el token del captcha los
	 * pone quien llama: la clave se repite en cada reintento del mismo pedido, el token vale una vez.
	 * Una repetición con la misma clave devuelve el pedido ya creado con `duplicate: true` (200).
	 *
	 * @param body - Datos del pedido.
	 * @param auth - `idempotency_key` (8-64 de `[A-Za-z0-9_-]`) y `turnstile_token`.
	 * @returns `{ success, data?, error?, details?, status? }` — `data` is `GuestOrderCreated`; `details` lleva `code`
	 */
	createOrder: async (body: GuestOrderInput, auth: { idempotency_key: string, turnstile_token: string }): Promise<ApiResult<GuestOrderCreated>> => {
		try {
			const response = await apiClient.post('/guest/orders', { ...body, ...auth }, GUEST_REQUEST)
			return { success: true, data: response.data, status: response.status }
		} catch (err) { return fail(err, 'api.guest.orderFailed') }
	},

	/**
	 * Estado de un pedido (`GET /guest/orders/{code}`, 30 consultas por minuto por IP). Basta el código.
	 *
	 * @param code - `QPO-XXXX-XXXX-XXXX`.
	 * @returns `{ success, data?, error?, details?, status? }` — `data` is `GuestOrder`
	 */
	getOrder: async (code: string): Promise<ApiResult<GuestOrder>> => {
		try {
			const response = await apiClient.get(path(code), GUEST_REQUEST)
			return { success: true, data: response.data?.data, status: response.status }
		} catch (err) { return fail(err, 'api.guest.orderLoadFailed') }
	},

	/**
	 * Lo entregado (`POST /guest/orders/{code}/delivery`). Pide también el correo del pedido: el
	 * código solo no abre la entrega, que vale dinero. 10 intentos cada 10 min por IP.
	 *
	 * @param code - Código del pedido.
	 * @param email - Correo con el que se hizo.
	 * @returns `{ success, data?, error?, details?, status? }` — `data` is `GuestDelivery`
	 */
	getDelivery: async (code: string, email: string): Promise<ApiResult<GuestDelivery>> => {
		try {
			const response = await apiClient.post(`${path(code)}/delivery`, { email }, GUEST_REQUEST)
			return { success: true, data: response.data?.data, status: response.status }
		} catch (err) { return fail(err, 'api.guest.deliveryFailed') }
	},

	/**
	 * Dónde devolver el dinero de un pedido que no se pudo entregar
	 * (`POST /guest/orders/{code}/refund-address`). Se puede corregir mientras siga `refund_due`.
	 *
	 * @param code - Código del pedido.
	 * @param email - Correo con el que se hizo.
	 * @param address - Dirección de la misma red con la que se pagó (en Lightning, una Lightning Address).
	 * @returns `{ success, error?, details?, status? }`
	 */
	setRefundAddress: async (code: string, email: string, address: string): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`${path(code)}/refund-address`, { email, address }, GUEST_REQUEST)
			return { success: true, data: response.data?.data ?? response.data, status: response.status }
		} catch (err) { return fail(err, 'api.guest.refundFailed') }
	},
}

export default guestApi
