/**
 * Reglas PURAS de la eSIM comprada con cuenta. `GET /store/my/{id}` trae la eSIM en camelCase
 * (`service_data.esim`, ver `content/docs/store/esim.mdx` de qpweb) y la entrega sin cuenta en
 * snake_case: aquí se traduce la primera a la forma común (`EsimActivation`) que pinta
 * `EsimInstallCard`. Mientras el proveedor la emite, el objeto llega con los campos vacíos.
 */
import type { EsimActivation } from '../../../types/domain'

/** `service_data.esim` tal como llega con cuenta. */
export type AccountEsim = {
	lpa?: string | null
	smdpAddress?: string | null
	activationCode?: string | null
	confirmationCode?: string | null
	iccid?: string | null
	instructions?: string | null
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** La eSIM de una compra con cuenta, en la forma común. */
export function accountEsimActivation(raw: AccountEsim | null | undefined): EsimActivation {
	return {
		lpa: text(raw?.lpa),
		smdp_address: text(raw?.smdpAddress),
		matching_id: text(raw?.activationCode),
		confirmation_code: text(raw?.confirmationCode),
		iccid: text(raw?.iccid),
		instructions: text(raw?.instructions),
	}
}

/** ¿Ya se puede instalar? Hace falta el QR o, si no, la dirección y el código para hacerlo a mano. */
export const esimReady = (esim: EsimActivation | null | undefined): boolean => !!esim && (!!text(esim.lpa) || (!!text(esim.smdp_address) && !!text(esim.matching_id)))

/** Cada cuánto releer una compra de eSIM aún sin emitir (la doc pide 10-15 s). */
export const ESIM_PENDING_POLL_MS = 15_000

/**
 * ¿Es una compra de eSIM que aún no trae los datos? Una compra fallida o cancelada no se sigue
 * consultando: no va a llegar nada.
 */
export function isPendingEsim(detail: { status?: string, service_data?: { esim?: AccountEsim | null } | null } | null | undefined): boolean {
	const raw = detail?.service_data?.esim
	if (raw === undefined || raw === null) { return false }
	if (['cancelled', 'canceled', 'failed', 'refunded', 'rejected'].includes(String(detail?.status ?? '').toLowerCase())) { return false }
	return !esimReady(accountEsimActivation(raw))
}
