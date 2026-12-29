// Tasa editable al crear una oferta P2P (paridad con el wizard de qpweb,
// `app/(dashboard)/p2p/create/wizard.tsx`). PURO: sin react-native, se testea con
// `@jest-environment node`.
//
// La tasa es «1 QUSD = X moneda». Con dos números cualesquiera sale el tercero, en el
// orden que sea: mandan los dos últimos que TECLEÓ la persona y solo se recalcula el
// otro. El servidor no recibe la tasa: `POST /p2p/create` sigue llevando `amount` y
// `receive`.

import type { Coin } from '../../types/domain'

/** Los campos de los tres números del formulario. */
export type RateField = 'amount' | 'receive' | 'rate'

/**
 * Los strings de sus inputs y cuáles son de la persona (máximo dos, el más reciente al final). Sin
 * `typed`, un número calculado con la primera cifra pasaba por tecleado en la segunda y
 * acababa pisando el que la persona sí había escrito.
 */
export type RateFields = Record<RateField, string> & { typed: RateField[] }

const RATE_FIELDS: RateField[] = ['amount', 'receive', 'rate']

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

/** El número que falta, a partir de los otros dos (ambos positivos). */
const derive = (field: RateField, fields: RateFields, decimals: number): string => {
	const amount = positive(fields.amount)
	const receive = positive(fields.receive)
	const rate = positive(fields.rate)
	if (field === 'amount') return trimFixed(receive / rate, AMOUNT_DECIMALS)
	if (field === 'receive') return trimFixed(amount * rate, decimals)
	return formatRate(receive / amount)
}

/**
 * Se teclea uno de los tres números. Los dos últimos tecleados se respetan tal cual y el
 * tercero sale de ellos. Vaciar un campo (o dejarlo a medias, «0.») deja de contarlo: lo
 * que se había calculado con él se vacía, lo tecleado en los demás no se toca.
 */
export function applyTyped(fields: RateFields, field: RateField, text: string, decimals: number): RateFields {
	const others = fields.typed.filter(f => f !== field)
	const typed = positive(text) ? [...others, field].slice(-2) : others
	const next: RateFields = { ...fields, [field]: text, typed }
	for (const f of RATE_FIELDS) {
		if (f === field || typed.includes(f)) continue
		next[f] = typed.length === 2 ? derive(f, next, decimals) : ''
	}
	return next
}

/** Otra moneda: la tasa y lo recibido eran de la anterior; el importe en QUSD se queda. */
export const resetForCoin = (amount: string): RateFields =>
	({ amount, receive: '', rate: '', typed: positive(amount) ? ['amount'] : [] })
