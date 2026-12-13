import { apiClient } from './client'
import i18n from '../i18n'
import { runIdempotent } from '../helpers/idempotency'
import type { ApiClientError, ApiFailure, ApiResult, ApiSuccess } from '../types/api'
import type { CipPayload, DepositEligibility, EmailChangePending, EmailChangeProof, EmailChangeProofType, EmailChangeState, LightningAddressAction, LightningAddressState, User, UserCip } from '../types/domain'

/**
 * Resultado de `userApi.requestKYCSession`: el éxito trae `sessionToken` extra
 * (para el SDK nativo) además de `data` (la URL hospedada de verificación).
 *
 * `sessionToken` es `null` en una sesión REUTILIZADA (el backend solo lo obtiene al
 * crearla), y en el fallo `reason` distingue los dos 403 del servidor.
 */
export type KYCSessionResult = | (ApiSuccess<string> & { sessionToken: string | null }) | (ApiFailure & { reason?: KYCHoldReason })

/** Re-export: la ficha vivía aquí antes de crecer; sus consumidores siguen importándola de userApi. */
export type { UserCip } from '../types/domain'

/** Éxito de `POST /user/cip/verify-ssn` (desenvuelto de `data`). */
export type SsnVerifyResult = { status: 'verified', verified_at: string, attempts_left: number }

/** Éxito de `POST /user/cip/verify-cpf` (desenvuelto de `data`). */
export type CpfVerifyResult = { status: 'verified', verified_at: string, cpf_last2: string, attempts_left: number }

/** Body de `POST /user/update`: campos sueltos del perfil y, opcionalmente, la ficha CIP. */
export type UserUpdateInput = Record<string, unknown> & { cip?: CipPayload }

/** `GET /user/block?uuid=`: `blocked` = yo lo bloqueé, `blocked_by` = él me bloqueó. */
export type UserBlockStatusPayload = { blocked: boolean, blocked_by: boolean }

/** Body de `POST /user/report`; `reason` viaja como texto (el literal del selector de la web). */
export type UserReportInput = { reported_user_uuid: string, reason: string, description?: string }

/** Por qué el servidor retiene una verificación: bloqueo de compliance o tope de intentos. */
export type KYCHoldReason = 'compliance' | 'limit' | 'duplicate_document'

/**
 * Estado de KYC del usuario (`GET /user/kyc?detail=1`, desenvuelto de `data.data`).
 *
 * Los tres últimos campos solo llegan con `?detail=1` y con el usuario sin verificar
 * (y solo desde un backend al día — por eso son opcionales). Son los que MANDAN:
 * `kyc_status` es historial, no estado. El backend escribe `pending` al CREAR la sesión
 * y nunca lo revierte, así que un usuario con la sesión caducada sigue en `pending`
 * para siempre; tomarlo por "en revisión" es lo que dejaba la pantalla sin salida.
 */
export type KYCStatusPayload = {
	uuid: string
	kyc: boolean
	kyc_status: 'none' | 'pending' | 'approved' | 'declined'
	/** Estado real de la sesión en el proveedor — solo etiqueta, nunca decisión. */
	session_status?: string | null
	/** El caso lo tiene retenido el equipo: no hay nada que el usuario pueda hacer. */
	on_hold?: boolean
	/** Puede abrir o continuar una sesión ahora mismo. */
	can_retry?: boolean
	/**
	 * Por qué está retenido (solo con `on_hold`): `compliance` lo mira el equipo;
	 * `limit` agotó los intentos y tiene que abrir un caso en soporte.
	 */
	hold_reason?: KYCHoldReason
}

/** Resultado de `userApi.getKYCStatus`: el éxito trae `raw` (body sin desenvolver) extra. */
export type KYCStatusResult = (ApiSuccess<KYCStatusPayload> & { raw: unknown }) | ApiFailure

/** Datos de verificación de teléfono (`POST /user/verify/phone`, flujo en 2 pasos). */
export type PhoneVerificationInput = {
	/** The phone number. */
	phone: string
	/** The country code. */
	country: string
	/** The verification code (verification step only). */
	code?: string
	/** Whether this is the verification step. */
	verify?: boolean
}

/** Body de `PUT /user/update/password`. */
export type PasswordChangeInput = {
	/** The current password. */
	old_password: string
	/** The new password (min 8 chars). */
	new_password: string
}

/** Parámetros de `userApi.registerCompany` (registro de empresa, multipart). */
export type CompanyRegisterInput = {
	/** Flat form fields (see enterpriseForm.buildRegisterFields). */
	fields: Record<string, string>
	/** PDF from the document picker. Solo es opcional en la rama TCP: sin archivo, el campo no viaja. */
	file?: { uri: string, name?: string | null } | null
}

/** Body de `POST /user/gold` (compra de Gold Check con saldo). */
export type GoldPurchaseInput = {
	/** The target user's UUID. */
	uuid: string
	/** The subscription duration. */
	duration: string
}

/** Body de `POST /user/payment-methods`. */
export type PaymentMethodInput = {
	/** Coin tick. */
	coin: string
	/** Coin-specific form fields. */
	details: Record<string, unknown>
}

/**
 * Resultado de `userApi.createPaymentMethod`: `success` se calcula como
 * boolean (`status === 200/201`), no como literal — de ahí la forma propia.
 */
export type PaymentMethodCreateResult = { success: boolean, data?: unknown, status?: number } | ApiFailure

/** Body de `PATCH /user/payment-methods`: nombre y/o detalles; la moneda nunca cambia. */
export type PaymentMethodUpdateInput = {
	id: string | number
	name?: string
	details?: Record<string, unknown>
}

/**
 * Resultado de `userApi.updatePaymentMethod`. `reason: 'backendTooOld'` = el
 * servidor aún no publica PATCH (405, o 404 sin cuerpo de error de la ruta).
 */
export type PaymentMethodUpdateResult = { success: boolean, data?: unknown, status?: number } | (ApiFailure & { reason?: 'backendTooOld' })

/** Secreto TOTP recién generado (`POST /user/update/password` con body vacío). */
export type TwoFactorSecretPayload = {
	secret: string
	/** Para pintar el QR en el authenticator. */
	otpauth_url: string
}

/** Respuesta al activar el 2FA. `recovery_codes` llega UNA sola vez: el servidor no vuelve a darlos. */
export type TwoFactorActivatedPayload = {
	result: string
	message?: string
	recovery_codes: string[]
}

/** Éxito de `action: 'start'`: el correo ya viene enmascarado y `methods` manda sobre el GET. */
export type EmailChangeStarted = { ok: true, new_email: string, methods: EmailChangeProofType[] }

/** Éxito de `action: 'confirm'` (201): el pedido abierto, todavía sin `cancel_methods`. */
export type EmailChangeConfirmed = { ok: true, pending: Pick<EmailChangePending, 'uuid' | 'new_email' | 'execute_after'> }

/**
 * Todas las escrituras del cambio de correo (`POST /user/update/email`, por `action`).
 *
 * El fallo conserva el cuerpo entero en `details`: la pantalla decide por `details.code`,
 * nunca por el status.
 */
const postEmailChange = async <T>(body: Record<string, unknown>): Promise<ApiResult<T>> => {
	try {
		const response = await apiClient.post('/user/update/email', body)
		return { success: true, data: response.data, status: response.status }
	} catch (err) {
		const error = err as ApiClientError
		if (error.response?.data) {
			const errorData = error.response.data
			return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.emailChangeFailed'), details: errorData, status: error.response.status }
		}
		return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
	}
}

/** Body de `POST /user/gold/validate-receipt`. */
export type GoldReceiptInput = {
	/** The purchase receipt/token. */
	receipt: string
	/** 'ios' or 'android'. */
	platform: string
	/** The product ID. */
	productId: string
	/** The transaction ID. */
	transactionId: string
}

/** Parámetros de `userApi.uploadAvatar` (multipart `file` + `type`). */
export type AvatarUploadInput = {
	/** The local image file. */
	file: { uri: string, name?: string, type?: string }
	/** Which image slot to replace. */
	uploadType?: 'avatar' | 'cover'
}

export const userApi = {

	/**
	 * Heartbeat (`POST /user/heartbeat`): marks the current user as online and
	 * fetches the online status of tracked users (P2P peers/chats). Sent with
	 * `silent: true` so the periodic ping never flashes the global loading bar.
	 *
	 * @param trackedUserIds - Array of user UUIDs to check (max 100)
	 * @returns `{ success, data?, error? }` — `data.statuses` maps uuid → online boolean
	 */
	heartbeat: async (trackedUserIds: string[] = []): Promise<ApiResult<unknown>> => {
		try {
			const body = trackedUserIds.length > 0 ? { trackedUserIds } : {}
			const response = await apiClient.post('/user/heartbeat', body, { silent: true })
			return { success: true, data: response.data }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message }
		}
	},

	/**
	 * Searches for a user by uuid, username, email or verified phone number
	 * (`POST /user/search`). Used to resolve transfer recipients.
	 *
	 * @param search - The uuid, username, email or verified phone number to look up
	 * @param options.silent - sin barra de carga global (la pantalla pinta su propio estado)
	 * @returns `{ success, data?, error?, status? }` — `data` is the matched public profile
	 */
	searchUser: async (search: string, { silent = false }: { silent?: boolean } = {}): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/user/search`, { query: search }, { silent })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status }
		}
	},

	/**
	 * Requests a KYC verification session from the identity provider (`POST /user/kyc`).
	 * Unwraps `response.data.data`, so `data` is the hosted verification URL to open.
	 * `sessionToken` (when the backend sends it) feeds the native verification SDK;
	 * without it the caller falls back to opening the hosted URL in the browser.
	 *
	 * @param refresh - salta la cache de sesiones del backend (`?refresh=1`): la salida
	 *   para quien tiene cacheada una sesión que el proveedor ya borró y aterriza en un 404.
	 * @returns `{ success, data?, sessionToken?, error?, reason?, status? }` — `data` is the verification URL string
	 */
	requestKYCSession: async ({ refresh = false }: { refresh?: boolean } = {}): Promise<KYCSessionResult> => {
		try {
			const response = await apiClient.post(`/user/kyc${refresh ? '?refresh=1' : ''}`)
			return { success: true, data: response.data?.data, sessionToken: response.data?.session_token || null, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return {
					success: false,
					error: errorData.error || errorData.message || i18n.t('api.user.kycSessionFailed'),
					// Distingue los dos 403: 'compliance'/'limit' retienen de verdad, y sin
					// reason un 403 no debe leerse como caso cerrado.
					reason: errorData.reason as KYCHoldReason | undefined,
					status: error.response.status,
				}
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Gets the current user's KYC status (`GET /user/kyc?detail=1`).
	 *
	 * Siempre con `detail=1`: sin él la respuesta trae solo `kyc_status`, que es historial
	 * y no estado (ver `KYCStatusPayload`). El detalle añade `on_hold`/`can_retry`, que son
	 * los que deciden si la pantalla ofrece un botón o una espera.
	 *
	 * @returns `{ success, data?, raw?, error?, status? }` — `data` is `KYCStatusPayload`, `raw` the unwrapped response body
	 */
	getKYCStatus: async (): Promise<KYCStatusResult> => {
		try {
			const response = await apiClient.get(`/user/kyc?detail=1`)
			return { success: true, data: response.data?.data, raw: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status, details: error.response?.data }
		}
	},

	/**
	 * Gets the user's CIP profile (`GET /user/cip`): `us_person`, SSN last4, the structured
	 * US address and the SSN verification state. The response is FLAT (no `data` envelope).
	 * PII stays in memory only — the query that holds it is `noPersist`.
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` is `UserCip`
	 */
	getCip: async (): Promise<ApiResult<UserCip>> => {
		try {
			const response = await apiClient.get('/user/cip', { silent: true })
			const raw = (response.data ?? {}) as Partial<UserCip>
			// Un backend anterior no manda `ssn_verification`: se normaliza a "no disponible"
			const data: UserCip = {
				us_person: raw.us_person === true,
				ssn_itin_last4: raw.ssn_itin_last4 ?? null,
				addr_line1: raw.addr_line1 ?? '',
				addr_line2: raw.addr_line2 ?? '',
				addr_city: raw.addr_city ?? '',
				addr_state: raw.addr_state ?? '',
				addr_postal: raw.addr_postal ?? '',
				addr_country: raw.addr_country ?? '',
				cip_status: raw.cip_status === 'complete' ? 'complete' : 'incomplete',
				has_document_hash: raw.has_document_hash === true,
				ssn_verification: raw.ssn_verification ?? {
					status: 'none', verified_at: null, attempts_left: 0, attempts_max: 0,
					can_start: false, block_reason: 'UNAVAILABLE', message: null,
				},
			}
			return { success: true, data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Runs the SSN verification against credit-bureau records (`POST /user/cip/verify-ssn`,
	 * no body, synchronous: a few seconds). The failure keeps the raw body in `details`
	 * (`code`, `attempts_left`) — 409 no/partial match consume an attempt, 503 does not.
	 *
	 * @returns `{ success, data?, error?, status?, details? }` — `data` is `SsnVerifyResult`
	 */
	verifySsn: async (): Promise<ApiResult<SsnVerifyResult>> => {
		try {
			const response = await apiClient.post('/user/cip/verify-ssn', {})
			return { success: true, data: response.data?.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.message, status: error.response?.status, details: error.response?.data }
		}
	},

	/**
	 * Verifica el CPF contra el registro de Brasil (`POST /user/cip/verify-cpf`), síncrono: es
	 * lo que habilita pagar con PIX. Solo viaja el número: el nombre y la fecha salen del documento
	 * verificado. Límite de 3 llamadas cada 10 minutos; cada consulta con respuesta gasta un intento.
	 *
	 * @param cpf - CPF, con o sin puntos y guion.
	 * @returns `{ success, data?, error?, status?, details? }` — `data` is `CpfVerifyResult`
	 */
	verifyCpf: async (cpf: string): Promise<ApiResult<CpfVerifyResult>> => {
		try {
			const response = await apiClient.post('/user/cip/verify-cpf', { cpf }, { silent: true })
			return { success: true, data: response.data?.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.message, status: error.response?.status, details: error.response?.data }
		}
	},

	/**
	 * Which gated deposit rails (`card`, `paypal`, `bank`) `POST /topup` will accept for
	 * this account from this channel, with tier and the `ssn` cap (`GET /user/deposit-eligibility`).
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` is `DepositEligibility`
	 */
	getDepositEligibility: async (): Promise<ApiResult<DepositEligibility>> => {
		try {
			const response = await apiClient.get('/user/deposit-eligibility', { silent: true })
			return { success: true, data: response.data?.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Gets the current user's extended profile (`GET /user/extended`) —
	 * the full account payload used across Home and Settings.
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` is the extended profile
	 */
	getUserProfile: async (): Promise<ApiResult<User>> => {
		try {
			const response = await apiClient.get(`/user/extended`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Updates the current user's profile fields (`POST /user/update`).
	 *
	 * `cip` (ficha CIP) es opcional: el backend la valida DESPUÉS de guardar el resto,
	 * así que un 400 de `cip` deja el perfil ya escrito — la pantalla valida antes.
	 *
	 * @param userData - Partial profile fields to update (name, bio, username, ...) and/or `cip`
	 * @returns `{ success, data?, error?, status? }` — `data` is the updated profile
	 */
	updateUser: async (userData: UserUpdateInput): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/user/update`, userData)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			// El 400 del CIP trae la prosa de validación en `error`: la pantalla la enseña tal cual
			return { success: false, error: error.response?.data?.error || error.message, status: error.response?.status, details: error.response?.data }
		}
	},

	/**
	 * Starts or completes phone verification (`POST /user/verify/phone`).
	 * Two-step flow: first call sends the code (delivered via Telegram, not SMS),
	 * second call passes `code` + `verify` to confirm it.
	 *
	 * @param phoneData - The phone verification data
	 * @param phoneData.phone - The phone number
	 * @param phoneData.country - The country code
	 * @param phoneData.code - The verification code (verification step only)
	 * @param phoneData.verify - Whether this is the verification step
	 * @returns `{ success, data?, error?, status? }`
	 */
	verifyPhone: async (phoneData: PhoneVerificationInput): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/user/verify/phone`, phoneData)
			return {
				success: true,
				data: response.data,
				status: response.status
			}
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status }
		}
	},

	/**
	 * Removes the verified phone number from the account.
	 * Gotcha: removal is `PUT /user/verify/phone` (same path as verification,
	 * different method) — there is no DELETE route.
	 *
	 * @returns `{ success, data?, error?, status? }`
	 */
	removePhone: async (): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.put(`/user/verify/phone`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Gets a one-time deep link to the QvaPay Telegram bot that binds the
	 * user's Telegram account (`GET /user/verify/telegram`).
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` contains the verification link
	 */
	getTelegramVerificationLink: async (): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.get(`/user/verify/telegram`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Unlinks the Telegram account (`PUT /user/verify/telegram` — PUT means
	 * "remove" here, mirroring `removePhone`).
	 *
	 * @returns `{ success, data?, error?, status? }`
	 */
	removeTelegram: async (): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.put(`/user/verify/telegram`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Changes the account password (`PUT /user/update/password`).
	 * Requires the current password. Existing sessions stay valid.
	 *
	 * @param passwordData - The password data
	 * @param passwordData.old_password - The current password
	 * @param passwordData.new_password - The new password (min 8 chars)
	 * @returns `{ success, data?, error?, status? }`
	 */
	changePassword: async (passwordData: PasswordChangeInput): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.put(`/user/update/password`, passwordData)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status }
		}
	},

	/**
	 * Gets the user's enterprise registrations and their approval status (`GET /user/company`).
	 * Mirrors the web's Ajustes → Empresa panel.
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` is `{ companies: [{ uuid, company_name, director_name, email, activity, employee_count, country, status, statutes_sent, created_at, updated_at }] }`
	 */
	getCompanies: async (): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.get(`/user/company`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Submits an enterprise registration from the app (`POST /user/company`,
	 * multipart). Same fields as the web /enterprise wizard; the authenticated
	 * user becomes the company owner. `file` is the PDF from the document
	 * picker (`{ uri, name }`): the statutes, or the optional TCP document.
	 *
	 * @param params
	 * @param params.fields - Flat form fields (see enterpriseForm.buildRegisterFields).
	 * @param [params.file] - PDF. Sin archivo no se añade `statutes` (solo vale en la rama TCP).
	 * @returns `{ success, data?, error?, status? }` — 409 = solicitud activa/empresa aprobada duplicada
	 */
	registerCompany: async ({ fields, file }: CompanyRegisterInput): Promise<ApiResult<unknown>> => {
		try {
			const formData = new FormData()
			Object.entries(fields).forEach(([key, value]) => {
				if (value !== undefined && value !== null && value !== '') { formData.append(key, value) }
			})
			if (file) {
				formData.append('statutes', {
					uri: file.uri,
					name: file.name || 'estatutos.pdf',
					type: 'application/pdf'
				})
			}
			const config = { headers: { 'Content-Type': 'multipart/form-data' } }
			const response = await apiClient.post('/user/company', formData, config)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.companySubmitFailed'), status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Gets referral data — invited users list and earnings (`GET /user/referrals`).
	 *
	 * @returns `{ success, data?, error?, status? }`
	 */
	getReferrals: async (): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.get(`/user/referrals`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Tracks a referral-share attempt for analytics (`POST /user/referrals/share`).
	 * Fire-and-forget: failures resolve to `{ success: false }` with no error detail.
	 *
	 * @param channel - The share channel (sms, telegram, x, facebook, link)
	 * @returns `{ success, data? }`
	 */
	trackShareAttempt: async (channel: string): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/user/referrals/share`, { channel })
			return { success: true, data: response.data }
		} catch (error) { return { success: false } }
	},

	/**
	 * Gets the Gold Check subscription status (`GET /user/gold`).
	 * Unwraps `response.data.user`, so `data` is the user object with
	 * `golden_check` / expiration fields.
	 *
	 * @returns `{ success, data?, error?, status? }`
	 */
	getGoldCheckStatus: async (): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.get(`/user/gold`)
			return { success: true, data: response.data.user, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Purchases a Gold Check with QvaPay balance (`POST /user/gold`).
	 * Can gift it to another user via `uuid`. For App Store / Play purchases
	 * see `validateGoldReceipt` instead.
	 *
	 * Lleva `idempotency_key` atada a destinatario y duración (`runIdempotent`): un
	 * reintento tras un corte devuelve la compra original con `duplicate: true` en
	 * vez de cobrar y sumar otro periodo.
	 *
	 * @param purchaseData - The purchase data
	 * @param purchaseData.uuid - The target user's UUID
	 * @param purchaseData.duration - The subscription duration
	 * @returns `{ success, data?, error?, status? }`
	 */
	purchaseGold: async (purchaseData: GoldPurchaseInput): Promise<ApiResult<unknown>> => runIdempotent('gold:balance', purchaseData, async (key): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/user/gold`, { ...purchaseData, idempotency_key: key })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.response?.data?.error || error.response?.data?.message || error.message, status: error.response?.status, details: error.response?.data }
		}
	}),

	/**
	 * Gets the user's saved payment methods for P2P offers (`GET /user/payment-methods`).
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` is the list of payment methods
	 */
	getPaymentMethods: async (): Promise<ApiResult<unknown[]>> => {
		try {
			const response = await apiClient.get(`/user/payment-methods`)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.paymentMethodsLoadFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Creates a new payment method (`POST /user/payment-methods`).
	 * `success` is only true on a 200/201 response.
	 *
	 * @param payload - Coin tick plus the coin-specific form fields
	 * @returns `{ success, data?, error?, status? }` — `data` is the created payment method
	 */
	createPaymentMethod: async (payload: PaymentMethodInput): Promise<PaymentMethodCreateResult> => {
		try {
			const response = await apiClient.post(`/user/payment-methods`, payload)
			return { success: response.status === 201 || response.status === 200, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.paymentMethodCreateFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Edits a saved payment method (`PATCH /user/payment-methods` with `{ id, name?, details? }`).
	 * `success` only on 200. A 405, or a 404 without an error body, means the backend
	 * doesn't have the route yet → `reason: 'backendTooOld'` (the screen shows a hint
	 * instead of a generic failure).
	 *
	 * @param payload - Method id plus the new name and/or details
	 * @returns `{ success, data?, error?, reason?, status? }`
	 */
	updatePaymentMethod: async (payload: PaymentMethodUpdateInput): Promise<PaymentMethodUpdateResult> => {
		try {
			const response = await apiClient.patch(`/user/payment-methods`, payload)
			return { success: response.status === 200, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			const status = error.response?.status
			const errorData = error.response?.data
			const hasMessage = !!(errorData && (errorData.error || errorData.message))
			if (status === 405 || (status === 404 && !hasMessage)) {
				return { success: false, reason: 'backendTooOld', error: i18n.t('api.user.paymentMethodUpdateFailed'), status }
			}
			if (errorData) {
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.paymentMethodUpdateFailed'), details: errorData, status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status }
		}
	},

	/**
	 * Deletes a payment method (`DELETE /user/payment-methods` with `{ id }` in the request body).
	 *
	 * @param id - The payment method identifier
	 * @returns `{ success, data?, error?, status? }`
	 */
	deletePaymentMethod: async (id: string | number): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.delete(`/user/payment-methods`, { data: { id } })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.paymentMethodDeleteFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Gets the user's saved QvaPay contacts (`GET /user/contact`).
	 * Unwraps `response.data.contacts`; `data` is always an array (empty on odd payloads).
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` is the contacts array
	 */
	getContacts: async (): Promise<ApiResult<unknown[]>> => {
		try {
			const response = await apiClient.get(`/user/contact`)
			return { success: true, data: response.data?.contacts ?? [], status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.contactsLoadFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Adds another QvaPay user as a contact (`POST /user/contact`).
	 *
	 * @param contact_uuid - The UUID of the user to add as contact
	 * @param name - The display name for the contact
	 * @returns `{ success, data?, error?, status? }` — `data` is the created contact
	 */
	addContact: async (contact_uuid: string, name: string): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/user/contact`, { contact_uuid, name })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.contactAddFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Toggles the favorite flag on a contact (`PATCH /user/contact`).
	 *
	 * @param contact_id - The contact ID
	 * @returns `{ success, data?, error?, status? }` — `data.favorite` is the new boolean state
	 */
	toggleFavoriteContact: async (contact_id: number): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.patch(`/user/contact`, { contact_id })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.contactFavoriteFailed'), status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Deletes a contact (`DELETE /user/contact` with `{ contact_id }` in the request body).
	 *
	 * @param contactId - The contact ID
	 * @returns `{ success, data?, error?, status? }`
	 */
	deleteContact: async (contactId: string | number): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.delete(`/user/contact`, { data: { contact_id: contactId } })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.contactDeleteFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Estado de bloqueo con otro usuario (`GET /user/block?uuid=`): `{ blocked, blocked_by }`
	 * (yo lo bloqueé / él me bloqueó). Silenciosa: es un flag de fondo, no una carga.
	 */
	getBlockStatus: async (uuid: string): Promise<ApiResult<UserBlockStatusPayload>> => {
		try {
			const response = await apiClient.get('/user/block', { params: { uuid }, silent: true })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.blockStatusFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Estado de la Lightning Address del usuario y sus cobros (`GET /user/lightning-address?page=`).
	 * Silenciosa: la piden Recibir y el subpanel al montar, y el GET no tiene rate limit.
	 * El sobre `{ data }` se abre aquí: la query recibe el State directamente.
	 *
	 * @param page - Página de `payments` (20 por página).
	 */
	getLightningAddress: async (page = 1): Promise<ApiResult<LightningAddressState>> => {
		try {
			const response = await apiClient.get('/user/lightning-address', { params: { page }, silent: true })
			return { success: true, data: response.data?.data ?? response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.lightningAddressLoadFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Activa, renombra, pausa, reanuda o elige la unidad de cobro (`POST /user/lightning-address`).
	 * Responde el MISMO State que el GET. Los errores llevan `code` (`LN_NAME_INVALID` +
	 * `problem`, `LN_NAME_TAKEN`, `LN_RENAME_LIMIT`, `LN_ADDRESS_UNAVAILABLE` + `reason_code`,
	 * `KYC_REQUIRED`…) en `details`; el 429 llega sin código. Rate limit 10/min por usuario.
	 */
	postLightningAddress: async (body: LightningAddressAction): Promise<ApiResult<LightningAddressState>> => {
		try {
			const response = await apiClient.post('/user/lightning-address', body)
			return { success: true, data: response.data?.data ?? response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.lightningAddressActionFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/** Bloquea a un usuario (`POST /user/block`). 400 si ya estaba bloqueado (prosa, sin código). */
	blockUser: async (uuid: string): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post('/user/block', { blocked_user_uuid: uuid })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.blockFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/** Desbloquea a un usuario (`DELETE /user/block?uuid=`). 404 si no estaba bloqueado. */
	unblockUser: async (uuid: string): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.delete('/user/block', { params: { uuid } })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.unblockFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Reporta a un usuario (`POST /user/report`). `reason` es el literal en español que
	 * guarda la web (`REPORT_REASON_TEXT` de `screens/p2p/userModeration.ts`).
	 */
	reportUser: async (payload: UserReportInput): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post('/user/report', payload)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.reportFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Matches device contacts against QvaPay users (`POST /user/contacts/sync`).
	 * Only sends phone numbers the user consented to share (see ContactsDisclosureModal).
	 *
	 * @param phoneNumbers - Array of normalized phone numbers
	 * @returns `{ success, data?, error? }` — `data.matches` is `[{ phone, user }]`
	 */
	syncContacts: async (phoneNumbers: string[]): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post('/user/contacts/sync', { phones: phoneNumbers })
			return { success: true, data: response.data }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				return { success: false, error: error.response.data.error || i18n.t('api.user.contactsSyncFailed') }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkErrorShort') }
		}
	},

	/**
	 * Generates a new TOTP secret for 2FA enrollment (`POST /user/update/password`
	 * with an empty body, requires auth). Nothing is persisted yet — the secret
	 * only sticks after `activate2FA` verifies a code against it.
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` holds `secret` and `otpauth_url` (for the QR code)
	 */
	generate2FA: async (): Promise<ApiResult<TwoFactorSecretPayload>> => {
		try {
			const response = await apiClient.post('/user/update/password', {})
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.twoFactorGenerateFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Activates 2FA (`POST /user/update/password` with `code` + `secret`). The backend
	 * verifies the TOTP code against the secret from `generate2FA` and saves it; from
	 * then on login requires a 6-digit TOTP instead of the email PIN.
	 *
	 * @param data - The 2FA activation data
	 * @param data.code - The 6-digit TOTP code from the authenticator app
	 * @param data.secret - The secret returned by `generate2FA`
	 * @returns `{ success, data?, error?, status? }` — `data.recovery_codes` are the 8
	 *   one-shot recovery codes; the server never returns them again.
	 */
	activate2FA: async ({ code, secret }: { code: string, secret: string }): Promise<ApiResult<TwoFactorActivatedPayload>> => {
		try {
			const response = await apiClient.post('/user/update/password', { code, secret })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.twoFactorActivateFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Deactivates TOTP 2FA (`POST /user/update/password` with `delete: true`). It demands
	 * the factor itself: with the session alone a stolen token could switch it off.
	 * A wrong code fails with `details.code === 'OTP_REQUIRED'`. Login falls back to the
	 * emailed 4-digit PIN afterwards.
	 *
	 * @param data - The deactivation proof
	 * @param data.code - TOTP from the authenticator app, or a recovery code
	 * @returns `{ success, data?, error?, status?, details? }`
	 */
	deactivate2FA: async ({ code }: { code: string }): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post('/user/update/password', { delete: true, code })
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.twoFactorDeactivateFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * State of the account email change (`GET /user/update/email`). With `enabled: false`
	 * no other field arrives. Only a login session reads it: a scoped token gets a 403.
	 *
	 * @returns `{ success, data?, error?, status?, details? }`
	 */
	getEmailChangeState: async (): Promise<ApiResult<EmailChangeState>> => {
		try {
			const response = await apiClient.get('/user/update/email')
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.emailChangeFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Step 1: password + new email (`action: 'start'`). Sends a 6-digit code to the new
	 * address and, on accounts without a factor, another one to the current address.
	 *
	 * @param data - The request data
	 * @param data.new_email - The new email address
	 * @param data.password - The account password
	 * @returns `{ success, data?, error?, status?, details? }`
	 */
	startEmailChange: ({ new_email, password }: { new_email: string, password: string }) => postEmailChange<EmailChangeStarted>({ action: 'start', new_email, password }),

	/**
	 * Asks for a proof code (`action: 'send_code'`): through Telegram while requesting
	 * the change, or through Telegram or the current mailbox while cancelling it.
	 *
	 * @param data - The channel data
	 * @param data.channel - `telegram` or `old_email`
	 * @param [data.purpose] - `cancel` when the code is for cancelling; defaults to the request
	 * @returns `{ success, data?, error?, status?, details? }`
	 */
	sendEmailChangeCode: ({ channel, purpose }: { channel: Exclude<EmailChangeProofType, 'totp'>, purpose?: 'cancel' }) => postEmailChange<{ ok: true }>({ action: 'send_code', channel, ...(purpose && { purpose }) }),

	/**
	 * Step 2: opens the request and pauses the money (`action: 'confirm'`, responds 201).
	 *
	 * @param data - The confirmation data
	 * @param data.new_email_code - The 6-digit code sent to the new address
	 * @param data.proof - The extra proof (`totp` also takes a recovery code)
	 * @returns `{ success, data?, error?, status?, details? }`
	 */
	confirmEmailChange: ({ new_email_code, proof }: { new_email_code: string, proof: EmailChangeProof }) => postEmailChange<EmailChangeConfirmed>({ action: 'confirm', new_email_code, proof }),

	/**
	 * Cancels the request in progress (`action: 'cancel'`) with the same proof that opened
	 * it. Cancelling with a session does not freeze the account.
	 *
	 * @param data - The cancellation data
	 * @param data.proof - One of `pending.cancel_methods` plus its code
	 * @returns `{ success, data?, error?, status?, details? }`
	 */
	cancelEmailChange: ({ proof }: { proof: EmailChangeProof }) => postEmailChange<{ ok: true }>({ action: 'cancel', proof }),


	/**
	 * Validates an in-app-purchase receipt for the Gold Check subscription
	 * (`POST /user/gold/validate-receipt`). The backend verifies the receipt
	 * with Apple/Google and activates Gold server-side — the source of truth
	 * is the returned `golden_expire`, never the local IAP state.
	 *
	 * @param receiptData - The receipt data
	 * @param receiptData.receipt - The purchase receipt/token
	 * @param receiptData.platform - 'ios' or 'android'
	 * @param receiptData.productId - The product ID
	 * @param receiptData.transactionId - The transaction ID
	 * @returns `{ success, data?, error?, status? }` — `data` includes `golden_expire`
	 */
	validateGoldReceipt: async (receiptData: GoldReceiptInput): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post(`/user/gold/validate-receipt`, receiptData)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.common.purchaseValidateFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Uploads the user's avatar or cover photo (`POST /user/avatar`,
	 * multipart/form-data with `file` + `type` fields).
	 *
	 * @param params
	 * @param params.file - The local image file
	 * @param params.uploadType - Which image slot to replace (default 'avatar')
	 * @returns `{ success, data?, error?, status? }` — `data` includes the new `url` and `path`
	 */
	uploadAvatar: async ({ file, uploadType = 'avatar' }: AvatarUploadInput): Promise<ApiResult<unknown>> => {
		try {
			const formData = new FormData()
			formData.append('file', {
				uri: file.uri,
				name: file.name || 'avatar.jpg',
				type: file.type || 'image/jpeg'
			})
			formData.append('type', uploadType)
			const config = { headers: { 'Content-Type': 'multipart/form-data' } }
			const response = await apiClient.post('/user/avatar', formData, config)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			if (error.response?.data) {
				const errorData = error.response.data
				return { success: false, error: errorData.error || errorData.message || i18n.t('api.user.imageUploadFailed'), details: errorData, status: error.response.status }
			}
			return { success: false, error: error.message || i18n.t('api.common.networkError'), status: error.response?.status }
		}
	},

	/**
	 * Gets server-side notification preferences (`GET /user/notifications`).
	 *
	 * @returns `{ success, data?, error?, status? }` — `data` maps notification channels to booleans
	 */
	getNotificationSettings: async (): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.get('/user/notifications')
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

	/**
	 * Updates server-side notification preferences (`POST /user/notifications`).
	 *
	 * @param settings - The notification settings to update
	 * @returns `{ success, data?, error?, status? }` — `data` is the saved settings
	 */
	updateNotificationSettings: async (settings: Record<string, unknown>): Promise<ApiResult<unknown>> => {
		try {
			const response = await apiClient.post('/user/notifications', settings)
			return { success: true, data: response.data, status: response.status }
		} catch (err) {
			const error = err as ApiClientError
			return { success: false, error: error.message, status: error.response?.status }
		}
	},

}
