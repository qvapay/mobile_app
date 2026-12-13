import { apiClient } from './client'
import i18n from '../i18n'
import type { ApiClientError, ApiFailure, ApiResult, ApiSuccess } from '../types/api'
import type { P2PAttachment, P2PAttachmentList, P2PIndexEnvelope, P2PFeatured, P2PMarketAverages, P2POffer, P2PPayerPayload, P2POfferKind, P2POfferPause, P2PPromoBid, P2PPromoOfferType, P2PPromoPayload, P2PPromoSlot, P2PPromoted, P2PRatingTag } from '../types/domain'

/** Filtros de `GET /p2p/index`. */
export type P2PIndexFilters = {
	page?: number
	order?: 'asc' | 'desc' | string
	take?: number
	type?: 'buy' | 'sell' | string
	my?: boolean
	only_kyc?: boolean
	only_vip?: boolean
	min?: number
	max?: number
	ratio_min?: number
	ratio_max?: number
	coin?: string
	orderBy?: string
	/** `fixed` | `flexible` (por rango); sin él llegan las dos, cada una con su `offer_kind`. */
	offer_kind?: P2POfferKind
	/**
	 * Username (sin `@`) o uuid: ofertas donde ese usuario es dueño o contraparte
	 * (`@skymind` = la tesorería). Con `peer` el backend no manda `promoted`.
	 */
	peer?: string
}

/**
 * Resultado de `p2pApi.index`: además del contrato estándar, el éxito expone
 * el paginador aplanado (`offers` = `data.data`, más `current_page`/`per_page`/`total`).
 */
export type P2PIndexResult =
	| (ApiSuccess<P2PIndexEnvelope> & {
		current_page: number
		per_page: number
		total: number
		offers: P2POffer[]
		/** Puesto promocionado del par (también viene dentro de `offers`: quitarlo por uuid). */
		promoted: P2PPromoted | null
	})
	| ApiFailure

/** El detalle llega como la oferta pelada o envuelta en `{ p2p }` — los consumidores aceptan ambas. */
export type P2PShowPayload = P2POffer | { p2p: P2POffer }

/** Payload de creación de oferta (campos extra pasan tal cual al backend). */
export type P2PCreateInput = {
	type: 'buy' | 'sell'
	coin: string
	amount: string | number
	receive: string | number
	idempotency_key?: string
	/** Quién paga el fiat (cuenta de Cuba que publica una compra con un método de EE. UU.; ver p2pPayer.ts). */
	payer?: P2PPayerPayload
} & Record<string, unknown>

/** Respuesta `201` de tomar una parte de una oferta por rango. */
export type P2PApplyFlexibleResult = { message?: string, p2p?: string, order?: string, amount?: string | number, receive?: string | number, transaction?: string }

/** Campos editables de una oferta (fixed: amount/receive; por rango: available_amount/receive/order_min/order_max). */
export type P2PEditInput = {
	amount?: string | number
	receive?: string | number
	only_vip?: boolean | 0 | 1
	message?: string
	available_amount?: number
	order_min?: number
	order_max?: number
}

/** Body de `POST /p2p/{uuid}/rate`: `rating` NÚMERO 1–5; `order` obligatorio en una oferta por rango. */
export type P2PRateInput = { rating: number, comment?: string, tags?: P2PRatingTag[], order?: string }

/** Body de `POST /p2p/promo`: puesto libre ⇒ `amount` = `start_price`; ocupado ⇒ puja ≥ `min_bid`. */
export type P2PPromoteInput = { coin: string, offer_type: P2PPromoOfferType, amount: number, idempotency_key: string }

/**
 * Respuesta de comprar/pujar: `201` con la operación, o `200` + `duplicate` si la clave ya
 * se usó. `action` dice qué decidió el servidor según el estado del puesto en ese instante.
 */
export type P2PPromoteResult = { data: P2PPromoBid, action?: 'purchase' | 'bid', slot?: P2PPromoSlot | null, balance?: number, duplicate?: boolean }

/** Respuesta `200` de valorar: `editable_until` = hasta cuándo se puede cambiar (null = nunca). */
export type P2PRateResult = { message?: string, ratingId?: string, rating?: number, editable_until?: string | null }

/**
 * Body de `PATCH /p2p/{uuid}/rate`: solo lo que cambia. Ausente = no se toca;
 * `comment: null` o `tags: []` lo borran. `order` obligatorio en una oferta por rango.
 */
export type P2PRateEditInput = { rating?: number, comment?: string | null, tags?: P2PRatingTag[] | null, order?: string }

/** Respuesta `200` de editar: la valoración ya cambiada, con su plazo (que no se reinicia). */
export type P2PRateEditResult = {
	message?: string
	ratingId?: string
	rating: number
	comment: string | null
	tags: P2PRatingTag[] | null
	created_at: string | null
	updated_at: string | null
	editable_until: string | null
}

/**
 * `?order=<uuid>` de las acciones sobre una orden de una oferta por rango
 * (sin orden, la acción va sobre la oferta entera, como siempre).
 */
const orderQuery = (order?: string | null) => (order ? `?order=${encodeURIComponent(order)}` : '')

/** Fallo estándar con el body crudo en `details` (los códigos como ORDER_ALREADY_ACTIVE viajan ahí). */
const failure = (err: unknown) => {
	const error = err as ApiClientError
	return { success: false as const, error: error.response?.data?.error || error.response?.data?.message || error.message, details: error.response?.data, status: error.response?.status }
}

// P2P API functions
export const p2pApi = {
	/**
	 * Lists P2P marketplace offers with optional filters (`GET /p2p/index`).
	 * Returns a paginated envelope; the offers themselves live in `offers`
	 * (alias of `data.data`).
	 *
	 * @param {Object} filters - Optional filters for P2P offers
	 * @param {number} [filters.page] - Page number (default: 1)
	 * @param {string} [filters.order] - Sort order: 'asc' or 'desc' (default: 'desc')
	 * @param {number} [filters.take] - Number of items per page (default: 50)
	 * @param {string} [filters.type] - Offer type: 'buy' or 'sell'
	 * @param {boolean} [filters.my] - Only the current user's offers
	 * @param {boolean} [filters.only_kyc] - Only offers restricted to KYC users
	 * @param {boolean} [filters.only_vip] - Only offers restricted to VIP users
	 * @param {number} [filters.min] - Minimum amount filter (default: 0)
	 * @param {number} [filters.max] - Maximum amount filter (default: 1000000)
	 * @param {number} [filters.ratio_min] - Minimum ratio filter (default: 0)
	 * @param {number} [filters.ratio_max] - Maximum ratio filter (default: 0)
	 * @param {string} [filters.coin] - Coin ticker to filter by (e.g., 'ETECSA', 'BANK_CUP', 'CLASICA')
	 * @param {string} [filters.orderBy] - Column to sort by
	 * @returns {Promise<Object>} `{ success, data?, current_page?, per_page?, total?, offers?, error?, details?, status? }`
	 */
	index: async (filters: P2PIndexFilters = {}): Promise<P2PIndexResult> => {

		try {
			// Build query parameters
			const params = new URLSearchParams()

			// Add pagination parameters
			if (filters.page) params.append('page', filters.page.toString())
			if (filters.order) params.append('order', filters.order)
			if (filters.take) params.append('take', filters.take.toString())

			// Add filter parameters
			if (filters.type) params.append('type', filters.type)
			if (filters.my) params.append('my', 'true')
			if (filters.only_kyc) params.append('only_kyc', '1')
			if (filters.only_vip) params.append('only_vip', '1')
			if (filters.min !== undefined)
				params.append('min', filters.min.toString())
			if (filters.max !== undefined)
				params.append('max', filters.max.toString())
			if (filters.ratio_min !== undefined)
				params.append('ratio_min', filters.ratio_min.toString())
			if (filters.ratio_max !== undefined)
				params.append('ratio_max', filters.ratio_max.toString())
			if (filters.coin) params.append('coin', filters.coin)
			if (filters.orderBy) params.append('orderBy', filters.orderBy)
			if (filters.offer_kind) params.append('offer_kind', filters.offer_kind)
			if (filters.peer) params.append('peer', filters.peer)

			// Make the API request
			const response = await apiClient.get(`/p2p/index?${params.toString()}`)

			return {
				success: true,
				data: response.data,
				current_page: response.data.current_page,
				per_page: response.data.per_page,
				total: response.data.total,
				offers: response.data.data,
				promoted: response.data.promoted ?? null,
			}

		} catch (err) {
			const error = err as ApiClientError

			// Handle specific API errors
			if (error.response?.data) {
				const errorData = error.response.data
				return {
					success: false,
					// El backend manda la razón en `error` (los requisitos de acceso
					// al P2P entre ellas); `message` es el nombre que usan otros
					// endpoints — se aceptan los dos antes del genérico
					error: errorData.error || errorData.message || i18n.t('api.p2p.offersLoadFailed'),
					details: errorData,
					status: error.response.status
				}
			}

			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Get P2P offers by type (buy or sell)
	 * @param {string} type - Offer type: 'buy' or 'sell'
	 * @param {Object} additionalFilters - Additional filters to apply
	 * @returns {Promise<Object>} Filtered P2P offers response
	 */
	getByType: async (type: 'buy' | 'sell', additionalFilters: P2PIndexFilters = {}) => {
		return p2pApi.index({ ...additionalFilters, type })
	},

	/**
	 * Get P2P offers by coin
	 * @param {string} coin - Coin ticker (e.g., 'ETECSA', 'BANK_CUP', 'CLASICA')
	 * @param {Object} additionalFilters - Additional filters to apply
	 * @returns {Promise<Object>} Filtered P2P offers response
	 */
	getByCoin: async (coin: string, additionalFilters: P2PIndexFilters = {}) => {
		return p2pApi.index({ ...additionalFilters, coin })
	},

	/**
	 * Get P2P offers with amount range filter
	 * @param {number} min - Minimum amount
	 * @param {number} max - Maximum amount
	 * @param {Object} additionalFilters - Additional filters to apply
	 * @returns {Promise<Object>} Filtered P2P offers response
	 */
	getByAmountRange: async (min: number, max: number, additionalFilters: P2PIndexFilters = {}) => {
		return p2pApi.index({ ...additionalFilters, min, max })
	},

	/**
	 * Get buy offers for a specific coin
	 * @param {string} coin - Coin ticker
	 * @param {Object} additionalFilters - Additional filters to apply
	 * @returns {Promise<Object>} Buy offers response
	 */
	getBuyOffers: async (coin: string, additionalFilters: P2PIndexFilters = {}) => {
		return p2pApi.index({ ...additionalFilters, type: 'buy', coin })
	},

	/**
	 * Get sell offers for a specific coin
	 * @param {string} coin - Coin ticker
	 * @param {Object} additionalFilters - Additional filters to apply
	 * @returns {Promise<Object>} Sell offers response
	 */
	getSellOffers: async (coin: string, additionalFilters: P2PIndexFilters = {}) => {
		return p2pApi.index({ ...additionalFilters, type: 'sell', coin })
	},

	/**
	 * Get P2P offers with pagination
	 * @param {number} page - Page number
	 * @param {number} perPage - Items per page
	 * @param {Object} additionalFilters - Additional filters to apply
	 * @returns {Promise<Object>} Paginated P2P offers response
	 */
	getPaginated: async (page: number = 1, perPage: number = 50, additionalFilters: P2PIndexFilters = {}) => {
		return p2pApi.index({ ...additionalFilters, page, take: perPage })
	},

	/**
	 * Gets the full detail of a single P2P offer (`GET /p2p/{uuid}`).
	 * Private offers return 403 for anyone but the involved parties — the
	 * client interceptor leaves that for the screen to handle.
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }` — `data` is the offer (owner, peer, status, details, ...)
	 */
	show: async (p2p_uuid: string): Promise<ApiResult<P2PShowPayload>> => {
		try {
			const response = await apiClient.get(`/p2p/${p2p_uuid}`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status }
		}
	},

	/**
	 * Cancels a P2P offer/escrow (`POST /p2p/{uuid}/cancel`).
	 * Moves the offer to `cancelled` and releases any locked funds.
	 * With `order` (range offers) it acts on ONE order: the fiat payer cancels it,
	 * while the fiat receiver opens a dispute — the response then carries
	 * `status: 'revision'`. Without `order`, a range offer is only cancellable
	 * with no live orders (409 otherwise).
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {string} [order] - Order UUID of a range offer
	 * @returns {Promise<Object>} `{ success, data?, error?, details?, status? }`
	 */
	cancel: async (p2p_uuid: string, order?: string | null): Promise<ApiResult<{ status?: string } & Record<string, unknown>>> => {
		try {
			const response = await apiClient.post(`/p2p/${p2p_uuid}/cancel${orderQuery(order)}`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Pauses or resumes the caller's own offer (`POST /p2p/{uuid}/pause`). The
	 * offer stays `open` but leaves the market and `apply` answers 409
	 * `OFFER_PAUSED`; live orders of a range offer carry on. `paused: false` also
	 * lifts the automatic pause left when a taker walks away.
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {boolean} paused - `true` pauses, `false` resumes
	 * @returns {Promise<Object>} `{ success, data?, error?, details?, status? }`, with the resulting `pause` in `data`
	 */
	pause: async (p2p_uuid: string, paused: boolean): Promise<ApiResult<{ pause: P2POfferPause | null }>> => {
		try {
			const response = await apiClient.post(`/p2p/${p2p_uuid}/pause`, { paused })
			return { success: true, data: response.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Marks the escrow as paid by the payer (`POST /p2p/{uuid}/paid`).
	 * Moves the offer from `processing` to `paid`; the counterpart must then
	 * confirm via `confirmReceived`.
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {string} [tx_id] - Optional external payment reference/transaction id
	 * @param {string} [order] - Order UUID of a range offer
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }`
	 */
	markPaid: async (p2p_uuid: string, tx_id: string = '', order?: string | null): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/p2p/${p2p_uuid}/paid${orderQuery(order)}`, { tx_id })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status }
		}
	},

	/**
	 * Confirms payment received and releases the escrow (`POST /p2p/{uuid}/received`).
	 * Final, irreversible step of the trade: moves the offer to `completed`
	 * and settles balances.
	 *
	 * With `order` (range offers) it releases that order only — also allowed
	 * while the order is in `revision`.
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {string} [order] - Order UUID of a range offer
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }`
	 */
	confirmReceived: async (p2p_uuid: string, order?: string | null): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/p2p/${p2p_uuid}/received${orderQuery(order)}`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status }
		}
	},

	/**
	 * Gets the chat history for a P2P offer (`GET /p2p/{uuid}/chat`).
	 * Loads the full history; live updates arrive separately over SSE
	 * (see `useP2PChatSSE`), which only pushes new messages.
	 *
	 * With `order` (range offers) the chat is scoped to that order.
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {string} [order] - Order UUID of a range offer
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }` — `data` is the messages array
	 */
	getChat: async (p2p_uuid: string, order?: string | null): Promise<ApiResult<unknown[]>> => {
		try {
			const response = await apiClient.get(`/p2p/${p2p_uuid}/chat${orderQuery(order)}`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status }
		}
	},

	/**
	 * Lists the payment proofs of a trade (`GET /p2p/{uuid}/attachments`) with its limits.
	 * Private: never cached on disk (see `useP2PAttachments`).
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {string} [order] - Order UUID of a range offer (required by the server there)
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }` — `data` is null on a 404
	 * (backend without the route): the screen hides the section and keeps asking for the tx id.
	 */
	listAttachments: async (p2p_uuid: string, order?: string | null): Promise<ApiResult<P2PAttachmentList | null>> => {
		try {
			const response = await apiClient.get(`/p2p/${p2p_uuid}/attachments${orderQuery(order)}`, { silent: true })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			if ((err as ApiClientError).response?.status === 404) return { success: true, data: null, status: 404 }
			return failure(err)
		}
	},

	/**
	 * Uploads a payment proof (`POST /p2p/{uuid}/attachments`, multipart `file`). The global 20 s
	 * timeout is too short for a 4 MB file on a slow network, hence the longer one here.
	 * Error codes (`ATTACHMENT_*`) travel in `details.code`.
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {{ uri: string, name: string, type: string }} file - Picked file
	 * @param {string} [order] - Order UUID of a range offer
	 * @returns {Promise<Object>} `{ success, data?, error?, details?, status? }`
	 */
	uploadAttachment: async (p2p_uuid: string, file: { uri: string, name: string, type: string }, order?: string | null): Promise<ApiResult<{ attachment: P2PAttachment }>> => {
		try {
			const formData = new FormData()
			formData.append('file', file)
			const response = await apiClient.post(`/p2p/${p2p_uuid}/attachments${orderQuery(order)}`, formData, {
				headers: { 'Content-Type': 'multipart/form-data' },
				timeout: 60000,
				silent: true,
			})
			return { success: true, data: response.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Sends a chat message on a P2P offer (`POST /p2p/{uuid}/chat`).
	 * Supports plain text, stickers (encoded in the text as `:sticker:name.webm`)
	 * and image uploads — with an image the request switches to
	 * multipart/form-data (`file` + optional `message` fields).
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {{ message?: string, image?: { uri: string, type?: string, fileName?: string } }} payload - Message payload
	 * @param {string} [order] - Order UUID of a range offer (chat scoped to that order)
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }` — `data` is the stored message
	 */
	sendChat: async (p2p_uuid: string, payload: { message?: string, image?: { uri: string, type?: string, fileName?: string } }, order?: string | null): Promise<ApiResult<unknown>> => {
		try {
			if (payload.image) {
				const formData = new FormData()
				formData.append('file', {
					uri: payload.image.uri,
					type: payload.image.type || 'image/jpeg',
					name: payload.image.fileName || 'photo.jpg',
				})
				if (payload.message) {
					formData.append('message', payload.message)
				}
				const response = await apiClient.post(`/p2p/${p2p_uuid}/chat${orderQuery(order)}`, formData, {
					headers: { 'Content-Type': 'multipart/form-data' },
				})
				return { success: true, data: response.data, status: response.status }
			}
			const response = await apiClient.post(`/p2p/${p2p_uuid}/chat${orderQuery(order)}`, payload)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status }
		}
	},

	/**
	 * Creates a new P2P offer (`POST /p2p/create`).
	 * Success is a 201 — or a 200 with `duplicate: true`, which is the
	 * idempotent replay of an offer already created with the same
	 * `idempotency_key` (the payload carries the ORIGINAL offer).
	 * Any other 2xx is treated as a failure.
	 * How many open offers a user may hold depends on their role
	 * (regular 1, KYC 3, VIP 5, Gold 10, ...); the backend enforces it.
	 *
	 * @param {Object} data - The offer payload: type ('buy'|'sell'), coin, amount, receive, details, flags (only_kyc, only_vip, private), optional idempotency_key, ...
	 * @returns {Promise<Object>} `{ success, data?, error?, details?, status? }` — `data` is the created offer
	 */
	create: async (data: P2PCreateInput): Promise<ApiResult<P2POffer & { duplicate?: boolean }>> => {
		try {
			const response = await apiClient.post('/p2p/create', data)
			if (response.data && (response.status === 201 || (response.status === 200 && response.data.duplicate))) {
				return { success: true, data: response.data, status: response.status }
			} else {
				return {
					success: false,
					error: response.data?.error || i18n.t('api.p2p.createFailed'),
					details: response.data,
					status: response.status
				}
			}
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return {
					success: false,
					error:
						errorData.error ||
						errorData.message ||
						i18n.t('api.p2p.createFailed'),
					details: errorData,
					status: error.response.status
				}
			}

			return {
				success: false,
				error: error.message || i18n.t('api.common.networkError'),
				status: error.response?.status
			}
		}
	},

	/**
	 * Edits an open P2P offer (`POST /p2p/{uuid}/edit`, owner only).
	 * Only works while the offer is still `open` (no peer yet). A range offer
	 * only edits what is LEFT to take: `available_amount` (0 withdraws the rest
	 * without cancelling live orders), `receive` for that new available, and
	 * `order_min`/`order_max` — orders already taken keep their terms.
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {Object} data - Editable fields: amount, receive, only_vip, message (+ available_amount, order_min, order_max on range offers)
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }` — `data` is the updated offer
	 */
	edit: async (p2p_uuid: string, data: P2PEditInput): Promise<ApiResult<P2POffer>> => {
		try {
			const response = await apiClient.post(`/p2p/${p2p_uuid}/edit`, data)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				return {
					success: false,
					error: error.response.data.error || error.response.data.message || i18n.t('api.p2p.editFailed'),
					status: error.response.status
				}
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Rates the counterpart after a completed trade (`POST /p2p/{uuid}/rate`).
	 * Ratings feed the peer's trust score shown on their P2P profile.
	 *
	 * A range offer is rated per ORDER: `payload.order` is required there (400
	 * `ORDER_REQUIRED` without it) and the order must be `completed`. Rating the
	 * same deal twice answers 400 `ALREADY_RATED`; the codes travel in `details`.
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {Object} payload - `{ rating, comment?, tags?, order? }` (see P2PRateInput)
	 * @returns {Promise<Object>} `{ success, data?, error?, details?, status? }`
	 */
	rateOffer: async (p2p_uuid: string, payload: P2PRateInput): Promise<ApiResult<P2PRateResult>> => {
		try {
			const response = await apiClient.post(`/p2p/${p2p_uuid}/rate`, payload)
			return { success: true, data: response.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Cambia mi valoración de un trato (`PATCH /p2p/{uuid}/rate`) dentro del plazo de
	 * `editable_until` (72 h desde que se creó). Errores con `code` en `details`:
	 * `RATING_EDIT_EXPIRED` (403), `RATING_NOT_FOUND` (404), `NOTHING_TO_UPDATE` (400).
	 */
	editRating: async (p2p_uuid: string, payload: P2PRateEditInput): Promise<ApiResult<P2PRateEditResult>> => {
		try {
			const response = await apiClient.patch(`/p2p/${p2p_uuid}/rate`, payload)
			return { success: true, data: response.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Estado de los dos puestos promocionados de una moneda (`GET /p2p/promo?coin=`), con
	 * las reglas vigentes y si quien llama puede comprar o pujar.
	 */
	promoState: async (coin: string): Promise<ApiResult<P2PPromoPayload>> => {
		try {
			const response = await apiClient.get(`/p2p/promo?coin=${encodeURIComponent(coin)}`, { silent: true })
			return { success: true, data: response.data?.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Compra el puesto (libre) o puja por el periodo siguiente (ocupado): `POST /p2p/promo`.
	 * Mueve dinero: `idempotency_key` estable en los reintentos. Los errores de negocio traen
	 * `code` y el `slot` actual en `details` (PROMO_PRICE_CHANGED añade `min`).
	 */
	promote: async (payload: P2PPromoteInput): Promise<ApiResult<P2PPromoteResult>> => {
		try {
			const response = await apiClient.post('/p2p/promo', payload)
			return { success: true, data: response.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Ofertas destacadas del Home (`GET /p2p/featured`): promocionadas al azar + últimas de
	 * comerciantes GOLD. Sin los requisitos del mercado (tomar una sí los pide).
	 */
	featured: async (): Promise<ApiResult<P2PFeatured>> => {
		try {
			const response = await apiClient.get('/p2p/featured', { silent: true })
			return { success: true, data: response.data?.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Gets market average rates per coin (`GET /p2p/averages`, server-cached).
	 * Used to suggest fair ratios when creating offers.
	 *
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }` — `data` maps ticks to `{ name, average, average_buy, average_sell, count }`
	 */
	getAverages: async (): Promise<ApiResult<P2PMarketAverages>> => {
		try {
			const response = await apiClient.get('/p2p/averages')
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.p2p.averagesLoadFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Applies to someone else's P2P offer (`POST /p2p/{uuid}/apply`).
	 * The caller becomes the peer and the offer moves from `open` to `processing`.
	 * On a range offer `amount` is REQUIRED (400 `FLEXIBLE_AMOUNT_REQUIRED`
	 * otherwise) and the `201` carries the new order's uuid in `order` — every
	 * later action goes against it. One live order per offer and user:
	 * 409 `ORDER_ALREADY_ACTIVE` (codes travel in `details.code`).
	 *
	 * `payer` (cuenta de Cuba que toma una venta con un método de EE. UU.) dice desde qué cuenta
	 * paga: solo se registra, el servidor nunca rechaza por él (ver p2pPayer.ts).
	 *
	 * @param {string} p2p_uuid - The P2P offer UUID
	 * @param {number} [amount] - Part to take (range offers only, up to 2 decimals)
	 * @param {Object} [payer] - Who pays the fiat (`{ source: 'saved' | 'typed', … }`)
	 * @returns {Promise<Object>} `{ success, data?, error?, details?, status? }`
	 */
	apply: async (p2p_uuid: string, amount?: number | null, payer?: P2PPayerPayload | null): Promise<ApiResult<P2PApplyFlexibleResult>> => {
		try {
			const body = {
				...(amount != null ? { amount } : {}),
				...(payer ? { payer } : {}),
			}
			// Sin nada que mandar se aplica sin body, como siempre
			const response = Object.keys(body).length
				? await apiClient.post(`/p2p/${p2p_uuid}/apply`, body)
				: await apiClient.post(`/p2p/${p2p_uuid}/apply`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) { return failure(err) }
	},

	/**
	 * Gets the P2P peer profile dashboard payload — user, stats, offers,
	 * ratings and top coins (`GET /p2p/user/{uuid}`, sent silently so it
	 * never flashes the global loading bar).
	 * The `viewer_gold` flag in the response tells the UI whether to unlock
	 * GOLD-only panels.
	 *
	 * @param {string} uuid - Target user's UUID
	 * @returns {Promise<Object>} `{ success, data?, error?, status? }`
	 */
	peerProfile: async (uuid: string): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.get(`/p2p/user/${uuid}`, { silent: true })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return {
				success: false,
				error: error.response?.data?.error || error.response?.data?.message || error.message || i18n.t('api.p2p.profileLoadFailed'),
				status: error.response?.status,
			}
		}
	},
}

// Export default for convenience
export default p2pApi
