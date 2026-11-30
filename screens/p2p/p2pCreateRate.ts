// Tasa editable al crear una oferta P2P (paridad con el wizard de qpweb,
// `app/(dashboard)/p2p/create/wizard.tsx`). PURO: sin react-native, se testea con
// `@jest-environment node`.
//
// La tasa es «1 QUSD = X moneda». Quien publica varias ofertas suele saber SU tasa y
// no el total: la escribe una vez y cada importe nuevo calcula lo que se recibe. El
// servidor no la recibe: `POST /p2p/create` sigue llevando `amount` y `receive`.

import type { Coin } from '../../types/domain'

/**
 * De dónde salió la tasa. `typed` (la tecleó el usuario) y `total` (salió al editar lo
 * recibido con un importe puesto) quedan fijas: cada importe nuevo recalcula lo recibido.
 * `amount` salió de un importe que se está tecleando con lo recibido ya puesto, y es
 * provisional: el «1» de «10» no es el importe, así que mientras se teclea, lo recibido se
 * queda y la tasa lo sigue. Vacío: no hay tasa (una tasa sin origen cuenta como fija).
 */
export type RateSource = 'typed' | 'total' | 'amount' | ''

/** Los tres números del formulario, como los strings de sus inputs, y de dónde salió la tasa. */
export type RateFields = { amount: string, receive: string, rate: string, rateFrom?: RateSource }

/** QUSD: centavos, igual que el resto de importes de saldo. */
const AMOUNT_DECIMALS = 2

/** Decimales del lado de la moneda: 8 en cripto, 2 en el resto (CUP, MLC, Zelle…). */
export const receiveDecimals = (coin: Pick<Coin, 'coins_categories_id'> | null | undefined): number =>
	Number(coin?.coins_categories_id) === 1 ? 8 : 2

const positive = (text: string): number => {
	const n = parseFloat(text)
	return Number.isFinite(n) && n > 0 ? n : 0
}

/** `toFixed` sin ceros de cola ni notación exponencial ("6500.00" → "6500"). */
export const trimFixed = (value: number, decimals: number): string => {
	if (!Number.isFinite(value) || value <= 0) return ''
	const fixed = value.toFixed(decimals)
	return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed
}

/**
 * Tasa derivada de los dos importes: 4 decimales a partir de 1 (1333.3333) y 8 por
 * debajo, donde 4 se comerían la tasa entera (QUSD → BTC).
 */
export const formatRate = (rate: number): string => trimFixed(rate, rate >= 1 ? 4 : 8)

/**
 * Se teclea el importe en QUSD. Con una tasa fija, lo recibido sale de ella (vaciar el
 * importe vacía lo recibido). Sin ella y con lo recibido puesto, lo recibido se queda y la
 * tasa sale de los dos en cada tecla: provisional hasta que se edite otra cosa.
 */
export function applyAmount(fields: RateFields, amount: string, decimals: number): RateFields {
	const paid = positive(amount)
	const rate = positive(fields.rate)
	if (rate && fields.rateFrom !== 'amount') return { ...fields, amount, receive: paid ? trimFixed(paid * rate, decimals) : '' }
	const got = positive(fields.receive)
	if (paid && got) return { ...fields, amount, rate: formatRate(got / paid), rateFrom: 'amount' }
	// Sin importe, o sin lo recibido, la tasa que salió de ellos ya no dice nada
	if (fields.rateFrom === 'amount') return { ...fields, amount, rate: '', rateFrom: '' }
	return { ...fields, amount }
}

/**
 * Se teclea lo recibido. Con importe, la tasa lo sigue (como en la web); sin importe y
 * con tasa, el importe sale de ella.
 */
export function applyReceive(fields: RateFields, receive: string): RateFields {
	const got = positive(receive)
	const paid = positive(fields.amount)
	if (paid) return got ? { ...fields, receive, rate: formatRate(got / paid), rateFrom: 'total' } : { ...fields, receive }
	const rate = positive(fields.rate)
	if (rate && got) return { ...fields, receive, amount: trimFixed(got / rate, AMOUNT_DECIMALS) }
	return { ...fields, receive }
}

/**
 * Se teclea la tasa. Manda el importe en QUSD: lo recibido se recalcula con ella. Sin
 * importe, lo recibido se queda y el importe sale de la tasa.
 */
export function applyRate(fields: RateFields, rate: string, decimals: number): RateFields {
	const typed = { ...fields, rate, rateFrom: 'typed' as const }
	const r = positive(rate)
	if (!r) return typed
	const paid = positive(fields.amount)
	if (paid) return { ...typed, receive: trimFixed(paid * r, decimals) }
	const got = positive(fields.receive)
	if (got) return { ...typed, amount: trimFixed(got / r, AMOUNT_DECIMALS) }
	return typed
}
