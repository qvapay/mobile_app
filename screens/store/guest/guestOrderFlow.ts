import { idempotencyKeyFor, NETWORK_RETRY_DELAYS_MS, retryOnNetworkFailure, settleIdempotencyKey } from '../../../helpers/idempotency'
import { classifyGuestError } from './guestRules'
import type { GuestError } from './guestRules'
import type { GuestOrderInput } from '../../../api/guestApi'
import type { ApiResult } from '../../../types/api'
import type { GuestOrderCreated } from '../../../types/domain'

/** Ámbito de la clave de idempotencia de un pedido sin cuenta. */
export const GUEST_ORDER_SCOPE = 'guest:order'

export type GuestOrderFlowDeps = {
	createOrder: (body: GuestOrderInput, auth: { idempotency_key: string, turnstile_token: string }) => Promise<ApiResult<GuestOrderCreated>>
	/** Abre el captcha; null si el usuario lo cerró o no se pudo resolver. */
	requestToken: () => Promise<string | null>
	/** Pausas antes de cada reintento por falta de respuesta. */
	delaysMs?: number[]
	/** Aviso antes de cada reintento silencioso. */
	onRetry?: (attempt: number) => void
}

export type GuestOrderOutcome =
	| { kind: 'created', order: GuestOrderCreated, duplicate: boolean }
	| { kind: 'cancelled' }
	| { kind: 'failed', error: GuestError }

/**
 * Crea un pedido sin cuenta sin crear dos.
 *
 * - La clave sale de los datos del pedido (`idempotencyKeyFor`): repetir el MISMO pedido tras un
 *   fallo reutiliza la clave, también desde otro toque. Solo un 2xx la suelta.
 * - Sin respuesta, se repite en silencio con la misma clave y el mismo token: qpweb busca la
 *   clave ANTES de comprobar el captcha, así que un pedido ya creado vuelve con `duplicate`.
 * - Un `CAPTCHA_FAILED` (el token caducó o ya se usó) pide un token nuevo UNA vez.
 *
 * La clave es por IP en el servidor: un reintento desde otra red no se reconoce.
 *
 * @param body - El pedido, sin clave ni token.
 * @param deps - Llamada al servidor y captcha, inyectados.
 * @returns Pedido creado, cancelado o el error clasificado.
 */
export async function runGuestOrder(body: GuestOrderInput, deps: GuestOrderFlowDeps): Promise<GuestOrderOutcome> {
	const key = idempotencyKeyFor(GUEST_ORDER_SCOPE, body)
	let token = await deps.requestToken()
	if (!token) return { kind: 'cancelled' }
	let recaptcha = false
	for (;;) {
		const sent = token
		const { result } = await retryOnNetworkFailure(
			() => deps.createOrder(body, { idempotency_key: key, turnstile_token: sent }),
			{ delaysMs: deps.delaysMs ?? NETWORK_RETRY_DELAYS_MS, onRetry: deps.onRetry },
		)
		if (result.success && result.data?.code && result.data.pay) {
			settleIdempotencyKey(GUEST_ORDER_SCOPE, body)
			return { kind: 'created', order: result.data, duplicate: result.data.duplicate === true }
		}
		const error = result.success
			// Un 2xx sin pedido es tan raro como un corte: no se sabe si se creó
			? classifyGuestError({ success: false, error: '', status: undefined })
			: classifyGuestError(result)
		if (error.action === 'recaptcha' && !recaptcha) {
			recaptcha = true
			token = await deps.requestToken()
			if (!token) return { kind: 'cancelled' }
			continue
		}
		return { kind: 'failed', error }
	}
}
