import type { KYCStatusPayload } from '../../../api/userApi'

/**
 * Fase de la pantalla de verificación de identidad.
 *
 * - `verified`      — identidad verificada.
 * - `review`        — documentos enviados y en manos del proveedor: solo esperar.
 * - `manual_review` — el equipo retiene el caso (compliance): solo esperar.
 * - `limit`         — agotó los intentos: no lo revisa nadie hasta que abra un caso en
 *                     soporte, así que la pantalla se lo dice y le da el botón.
 * - `duplicate_document` — el proveedor aprobó, pero su documento ya verifica OTRA cuenta
 *                     abierta (restricción @documento de qpweb). Nadie lo revisa: la salida
 *                     es entrar con esa cuenta o abrir un caso en soporte.
 * - `idle`          — puede abrir o continuar una sesión: la pantalla ofrece el botón.
 */
export type KycPhase = 'verified' | 'review' | 'manual_review' | 'limit' | 'duplicate_document' | 'idle'

/** Lo que la pantalla necesita saber para pintarse. */
export type KycView = {
	phase: KycPhase
	/** El intento anterior fue rechazado pero puede repetirse: cambia el copy del CTA. */
	retryable: boolean
	/** Estado en el proveedor, para la etiqueta secundaria de las pantallas de espera. */
	sessionStatus: string | null
}

/** Fases en las que el caso está retenido: sin botón de verificar y sin banner en el Home. */
export const isHeldPhase = (phase: KycPhase | undefined | null): boolean =>
	phase === 'manual_review' || phase === 'limit' || phase === 'duplicate_document'

/**
 * Traduce la respuesta de `GET /user/kyc?detail=1` a la fase de la pantalla.
 *
 * **`kyc_status` NO decide.** El backend lo escribe al CREAR la sesión y no lo revierte
 * nunca: quien abrió una verificación hace meses y la abandonó sigue en `'pending'` para
 * siempre. Leerlo como "en revisión" es lo que dejaba a esos usuarios mirando una lottie
 * sin un solo botón que pulsar. Quien decide es el servidor, vía `on_hold`/`can_retry`,
 * que sí miran el estado real de las sesiones en el proveedor.
 *
 * Con un backend anterior a esos campos se cae al mapeo viejo por `kyc_status`, que es
 * exactamente el comportamiento que había: nunca peor, y mejor en cuanto se despliega.
 */
export const deriveKycView = (data: KYCStatusPayload | undefined | null): KycView => {

	const sessionStatus = data?.session_status ?? null
	const retryable = data?.kyc_status === 'declined'

	if (data?.kyc) return { phase: 'verified', retryable: false, sessionStatus }

	// Camino nuevo: el servidor ya resolvió si hay algo que el usuario pueda hacer.
	if (typeof data?.on_hold === 'boolean' || typeof data?.can_retry === 'boolean') {
		if (data.on_hold) {
			if (data.hold_reason === 'limit') return { phase: 'limit', retryable: false, sessionStatus }
			if (data.hold_reason === 'duplicate_document') return { phase: 'duplicate_document', retryable: false, sessionStatus }
			// `compliance`, ninguno (backend anterior) o uno que aún no conocemos
			return { phase: 'manual_review', retryable: false, sessionStatus }
		}
		if (data.can_retry === false) return { phase: 'review', retryable: false, sessionStatus }
		return { phase: 'idle', retryable, sessionStatus }
	}

	// Sin `on_hold`/`can_retry`: el backend no pudo listar las sesiones del proveedor
	// (o es anterior a esos campos). `kyc_status` no basta para cerrar la puerta: un
	// `declined` suele ser un rechazo reintentable y un `pending` una sesión abandonada.
	// Se deja el botón; si el caso está en revisión o retenido, el POST lo dice (409/403)
	// y la pantalla cambia entonces. Antes esto pintaba «revisión manual» sin salida.
	return { phase: 'idle', retryable: data?.kyc_status === 'declined', sessionStatus }
}

/**
 * Fase que corresponde a un código de error del `POST /user/kyc`, o `null` si el código
 * no cambia de pantalla (429 lock, 502 proveedor caído: se avisa y se queda donde está).
 *
 * Un 403 solo cierra la puerta cuando trae `reason`: el backend lo usa para separar el
 * retén real (compliance / tope de intentos) de lo demás.
 */
export const phaseForRequestError = (status?: number, reason?: string): KycPhase | null => {
	if (status === 409) return 'review'
	if (status === 403) return reason === 'limit' ? 'limit' : reason ? 'manual_review' : 'idle'
	return null
}
