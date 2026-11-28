// Tasa editable al crear una oferta P2P (paridad con el wizard de qpweb,
// `app/(dashboard)/p2p/create/wizard.tsx`). PURO: sin react-native, se testea con
// `@jest-environment node`.
//
// La tasa es «1 QUSD = X moneda». Quien publica varias ofertas suele saber SU tasa y
// no el total: la escribe una vez y cada importe nuevo calcula lo que se recibe. El
// servidor no la recibe: `POST /p2p/create` sigue llevando `amount` y `receive`.

import type { Coin } from '../../types/domain'

/** Los tres números del formulario, como los strings de sus inputs. */
export type RateFields = { amount: string, receive: string, rate: string }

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
 * Se teclea el importe en QUSD. Con tasa, lo recibido sale de ella (vaciar el importe
 * vacía lo recibido); sin tasa y con lo recibido puesto, la tasa sale de los dos.
 */
export function applyAmount(fields: RateFields, amount: string, decimals: number): RateFields {
	const paid = positive(amount)
	const rate = positive(fields.rate)
	if (rate) return { ...fields, amount, receive: paid ? trimFixed(paid * rate, decimals) : '' }
	const got = positive(fields.receive)
	if (paid && got) return { ...fields, amount, rate: formatRate(got / paid) }
	return { ...fields, amount }
}

/**
 * Se teclea lo recibido. Con importe, la tasa lo sigue (como en la web); sin importe y
 * con tasa, el importe sale de ella.
 */
export function applyReceive(fields: RateFields, receive: string): RateFields {
	const got = positive(receive)
	const paid = positive(fields.amount)
	if (paid) return { ...fields, receive, rate: got ? formatRate(got / paid) : fields.rate }
	const rate = positive(fields.rate)
	if (rate && got) return { ...fields, receive, amount: trimFixed(got / rate, AMOUNT_DECIMALS) }
	return { ...fields, receive }
}

/**
 * Se teclea la tasa. Manda el importe en QUSD: lo recibido se recalcula con ella. Sin
 * importe, lo recibido se queda y el importe sale de la tasa.
 */
export function applyRate(fields: RateFields, rate: string, decimals: number): RateFields {
	const r = positive(rate)
	if (!r) return { ...fields, rate }
	const paid = positive(fields.amount)
	if (paid) return { ...fields, rate, receive: trimFixed(paid * r, decimals) }
	const got = positive(fields.receive)
	if (got) return { ...fields, rate, amount: trimFixed(got / r, AMOUNT_DECIMALS) }
	return { ...fields, rate }
}
