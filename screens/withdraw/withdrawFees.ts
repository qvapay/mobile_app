/**
 * Withdraw fee math — mirror of the server (`qpweb app/api/withdraw/route.js`)
 * and the web wizard preview, so the app quotes the same fee the backend charges.
 *
 * Server rules being mirrored:
 * - Rate: `fee_out_gold` for GOLD users (`golden_check`), `fee_out` otherwise.
 * - `fee_out_fixed` as array `[threshold, fixed]`: amounts STRICTLY ABOVE the
 *   threshold pay the % rate; at or below it they pay the flat fixed fee only.
 * - `fee_out_fixed` as plain number: % rate + fixed, always.
 * - `type: select` fields in `working_data` can carry a per-option `fee_pct`
 *   (e.g. USD Cash province logistics) applied as a % of the gross amount.
 */

import type { Coin, CoinWorkingField, Decimal } from '../../types/domain'
import { isCryptoCoin } from './withdrawDestination'

/** Subconjunto de la coin del que depende la matemática de comisiones. */
export type FeeCoin = Pick<Coin, 'fee_out' | 'fee_out_gold' | 'fee_out_fixed'>

/** `fee_out_fixed` ya normalizado: escalar, tupla `[umbral, fijo]` o nada. */
export type FeeOutFixed = number | [Decimal, Decimal] | null

/** Estado del formulario de destino: clave slug → valor tecleado/elegido. */
export type WorkingForm = Record<string, string>

/** Opciones de tarifa comunes a `calculateFee` / `grossFromNet`. */
export type FeeOptions = { isGold?: boolean, selectFeePct?: number }

// Slugified key used by the form state for a working_data field name
export const keyFromFieldName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

const round2 = (n: number): number => Math.round(n * 100) / 100

// `fee_out_fixed` is a Prisma Json column — normally arrives parsed, but the
// web wizard guards against the JSON-string form too, so we do the same
export const parseFeeOutFixed = (raw: Coin['fee_out_fixed']): FeeOutFixed => {
	if (typeof raw === 'string') {
		// JSON.parse devuelve `any`: la forma real es la misma unión de la columna
		try { return JSON.parse(raw) as FeeOutFixed } catch (e) { return null }
	}
	return raw ?? null
}

/**
 * ¿Admite el campo este valor? Un `select` con opciones (los chips de
 * `WithdrawAccountFields`) solo admite una de ellas: el servidor valida contra
 * `field.options` y la comisión sale de la elegida. Un método guardado puede traer
 * una que ya no existe (formulario viejo, opción renombrada). El resto, cualquier valor.
 */
export const isAllowedFieldValue = (field: CoinWorkingField, value: string | null | undefined): boolean => {
	if (field.type !== 'select' || !Array.isArray(field.options) || field.options.length === 0) return true
	return field.options.some((opt) => String(opt.value) === String(value ?? ''))
}

// Percent rate for the user tier (GOLD gets fee_out_gold, like the server)
export const feeOutRate = (coin: FeeCoin | null | undefined, isGold = false): number => {
	const rate = isGold ? Number(coin?.fee_out_gold) : Number(coin?.fee_out)
	return Number.isFinite(rate) ? rate : 0
}

// Sum of per-option logistics surcharge (% of gross) from `type: select`
// fields, matched by the chosen value in the slug-keyed form state
// `skipField` (nombre original) excluye un select: en modo zonas de efectivo el
// `fee_pct` de la provincia lo sustituye el cargo de zona, igual que en el servidor
export const getSelectFeePct = (workingFields: CoinWorkingField[] | null | undefined, workingForm: WorkingForm | null | undefined, skipField: string | null = null): number => {
	if (!Array.isArray(workingFields)) return 0
	let pct = 0
	for (const field of workingFields) {
		if (field.type !== 'select' || !Array.isArray(field.options)) continue
		if (skipField && field.name === skipField) continue
		const chosen = workingForm?.[keyFromFieldName(field.name)]
		if (!chosen) continue
		const match = field.options.find((opt) => String(opt.value) === String(chosen))
		if (match && Number.isFinite(Number(match.fee_pct))) { pct += Number(match.fee_pct) }
	}
	return pct
}

/**
 * De qué está hecha la comisión de un retiro, para poder enseñarla desglosada.
 * `pct` es el porcentaje que de verdad se aplicó (0 en el tramo de tarifa fija por umbral)
 * y `threshold` solo viene cuando se cobró esa tarifa fija «hasta $X».
 * `total` es EXACTAMENTE `calculateFee`: el mismo número que cobra el servidor.
 */
export type FeeParts = {
	pct: number
	pctUsd: number
	fixedUsd: number
	threshold: number | null
	selectPct: number
	selectUsd: number
	total: number
}

const NO_FEE: FeeParts = { pct: 0, pctUsd: 0, fixedUsd: 0, threshold: null, selectPct: 0, selectUsd: 0, total: 0 }

/**
 * Desglose de la comisión (sin el cargo de zona del efectivo, que suma `cashZones`).
 * @param amount - Gross QUSD amount the user withdraws.
 * @param coin - Coin from /coins/v2 (fee_out, fee_out_gold, fee_out_fixed).
 * @param [opts]
 */
export const feeParts = (amount: Decimal | null | undefined, coin: FeeCoin | null | undefined, { isGold = false, selectFeePct = 0 }: FeeOptions = {}): FeeParts => {
	if (!coin) return NO_FEE
	const amountNum = Number(amount)
	if (!Number.isFinite(amountNum) || amountNum <= 0) return NO_FEE

	const rate = feeOutRate(coin, isGold)
	const fixed = parseFeeOutFixed(coin.fee_out_fixed)
	let pct = rate
	let fixedUsd = 0
	let threshold: number | null = null
	if (Array.isArray(fixed) && fixed.length >= 2) {
		const limit = Number(fixed[0]) || 0
		// Por encima del umbral, solo el %; en el umbral o por debajo, solo la tarifa fija
		if (amountNum <= limit) { pct = 0; fixedUsd = Number(fixed[1]) || 0; threshold = limit }
	} else if (Number.isFinite(Number(fixed)) && fixed !== null) {
		fixedUsd = Number(fixed)
	}
	const pctUsd = (amountNum * pct) / 100
	const selectUsd = (amountNum * selectFeePct) / 100
	// Mismo orden de suma que el servidor: (% + fijo) + logística
	return { pct, pctUsd, fixedUsd, threshold, selectPct: selectFeePct, selectUsd, total: round2(pctUsd + fixedUsd + selectUsd) }
}

/**
 * Total fee (in QUSD, sin redondear) for a gross amount on a coin.
 * @param amount - Gross QUSD amount the user withdraws.
 * @param coin - Coin from /coins/v2 (fee_out, fee_out_gold, fee_out_fixed).
 * @param [opts]
 */
export const rawFee = (amount: Decimal | null | undefined, coin: FeeCoin | null | undefined, opts: FeeOptions = {}): number => {
	const parts = feeParts(amount, coin, opts)
	return parts.pctUsd + parts.fixedUsd + parts.selectUsd
}

/**
 * Total fee (in QUSD, rounded to cents) for a gross amount on a coin.
 * The unrounded value is `rawFee`: the cash-zone quote adds its charge to it before
 * rounding, exactly like the server's `quoteWithdrawFee`.
 */
export const calculateFee = (amount: Decimal | null | undefined, coin: FeeCoin | null | undefined, opts: FeeOptions = {}): number => round2(rawFee(amount, coin, opts))

/**
 * Inverse: gross QUSD required so that `netUsd` arrives after fees.
 * Mirrors the web wizard's receive→amount solver (and the server's BOLT11
 * re-derivation): the select surcharge folds into the effective % rate.
 * Returns 0 when the fee configuration can't be satisfied (rate >= 100%).
 */
export const grossFromNet = (netUsd: Decimal | null | undefined, coin: FeeCoin | null | undefined, { isGold = false, selectFeePct = 0 }: FeeOptions = {}): number => {
	if (!coin) return 0
	const net = Number(netUsd)
	if (!Number.isFinite(net) || net <= 0) return 0

	const rate = feeOutRate(coin, isGold)
	const effectivePct = rate + selectFeePct
	if (effectivePct >= 100) return 0

	const fixed = parseFeeOutFixed(coin.fee_out_fixed)
	if (Array.isArray(fixed) && fixed.length >= 2) {
		const threshold = Number(fixed[0]) || 0
		const fixedAmount = Number(fixed[1]) || 0
		// Above-threshold branch (% only): gross * (1 - effectivePct/100) = net
		// At/below threshold (fixed base + select %): gross * (1 - selectPct/100) = net + fixed
		const aboveBranch = effectivePct > 0 ? net / (1 - effectivePct / 100) : net
		if (aboveBranch > threshold) return aboveBranch
		return selectFeePct > 0 ? (net + fixedAmount) / (1 - selectFeePct / 100) : net + fixedAmount
	}
	const fixedAmount = Number.isFinite(Number(fixed)) && fixed !== null ? Number(fixed) : 0
	return effectivePct > 0 ? (net + fixedAmount) / (1 - effectivePct / 100) : net + fixedAmount
}

/** Qué límite de la moneda incumple el bruto a extraer, y cuál es. */
export type AmountLimitIssue = { kind: 'belowMin' | 'aboveMax', limit: number }

/**
 * `min_out` / `max_out` de la moneda contra el bruto a extraer, como el servidor.
 * El servidor los comprueba DESPUÉS de validar el PIN: sin este aviso el usuario
 * teclea el PIN para que le digan que no llega al mínimo. Un límite ausente o ≤ 0
 * no cuenta; la redención de sats no pasa por aquí (tiene su propio mínimo).
 *
 * @returns El límite incumplido, o null si el importe cabe (o aún no hay importe).
 */
export const amountLimitIssue = (amount: Decimal | null | undefined, coin: Pick<Coin, 'min_out' | 'max_out'> | null | undefined): AmountLimitIssue | null => {
	const value = Number(amount)
	if (!coin || !Number.isFinite(value) || value <= 0) return null
	const min = Number(coin.min_out)
	if (min > 0 && value < min) return { kind: 'belowMin', limit: min }
	const max = Number(coin.max_out)
	if (max > 0 && value > max) return { kind: 'aboveMax', limit: max }
	return null
}

/**
 * ¿Se pueden redimir los sats de cashback? Hace falta BTCLN en el catálogo de salida,
 * llegar al mínimo de la redención y que lo que valen esos sats cubra el `min_out` de
 * BTCLN (el servidor rechaza por debajo). Decide si Retirar enseña el selector
 * «Saldo | sats» con CUALQUIER moneda elegida.
 */
export const satsRedeemable = (sats: number, coin: Pick<Coin, 'price' | 'min_out'> | null | undefined, minSats: number): boolean => {
	if (!coin || !Number.isFinite(sats) || sats < minSats) return false
	const usd = sats * (Number(coin.price) || 0) / 1e8
	const min = Number(coin.min_out) || 0
	return usd >= min
}

/** Desde qué parte del retiro la comisión se avisa en ámbar (20 %). */
export const HIGH_FEE_RATIO = 0.2

/** ¿Se lleva la comisión el 20 % o más de lo que se retira? */
export const isHighFee = (fee: number, amount: Decimal | null | undefined): boolean => {
	const value = Number(amount)
	return Number.isFinite(value) && value > 0 && fee > 0 && fee / value >= HIGH_FEE_RATIO
}

/** Importe en dólares sin ceros de relleno: `7` y no `7.00`, pero `7.50`. */
export const trimUsd = (value: number): string => {
	const fixed = round2(value).toFixed(2)
	return fixed.endsWith('.00') ? fixed.slice(0, -3) : fixed
}

/** Porcentaje sin ruido de coma flotante (`2.5`, `5`). */
export const trimPct = (pct: number): string => String(round2(pct))

/** Qué variante del desglose toca y con qué cifras; `null` = no hay nada que desglosar. */
export type FeeDetail =
	| { kind: 'percent', pct: string }
	| { kind: 'percentFixed', pct: string, fixed: string }
	| { kind: 'flat', threshold: string }
	| { kind: 'fixedOnly' }

export const feeDetail = (parts: FeeParts): FeeDetail | null => {
	if (parts.threshold !== null) return { kind: 'flat', threshold: trimUsd(parts.threshold) }
	if (parts.pct > 0 && parts.fixedUsd > 0) return { kind: 'percentFixed', pct: trimPct(parts.pct), fixed: trimUsd(parts.fixedUsd) }
	if (parts.pct > 0) return { kind: 'percent', pct: trimPct(parts.pct) }
	if (parts.fixedUsd > 0) return { kind: 'fixedOnly' }
	return null
}

/** Traductor mínimo que necesita `feeBreakdownText` (el `t` de i18next cabe). */
type Translate = (key: string, params?: Record<string, string>) => string

/**
 * El valor de la fila «Comisión»: `$8.20 (5% + $7 fijo)`. `fee` es lo que se cobra en total
 * (con el cargo de zona del efectivo, si lo hay); el paréntesis explica la parte de la moneda.
 */
export const feeBreakdownText = (t: Translate, fee: number, parts: FeeParts | null): string => {
	const money = `$${fee.toFixed(2)}`
	if (!parts) return money
	const detail = feeDetail(parts)
	const pieces: string[] = []
	if (detail?.kind === 'percent') pieces.push(t('withdraw.index.feeBreakdown.percent', { pct: detail.pct }))
	if (detail?.kind === 'percentFixed') pieces.push(t('withdraw.index.feeBreakdown.percentFixed', { pct: detail.pct, fixed: detail.fixed }))
	if (detail?.kind === 'flat') pieces.push(t('withdraw.index.feeBreakdown.flat', { threshold: detail.threshold }))
	if (detail?.kind === 'fixedOnly') pieces.push(t('withdraw.index.feeBreakdown.fixedOnly'))
	if (parts.selectPct > 0) pieces.push(t('withdraw.index.feeBreakdown.logistics', { pct: trimPct(parts.selectPct) }))
	return pieces.length ? `${money} (${pieces.join(' · ')})` : money
}

/** Moneda que saldría más barata para el mismo importe, con lo que costaría. */
export type CheaperCoin<C> = { coin: C, fee: number }

type SuggestCoin = FeeCoin & Pick<Coin, 'tick' | 'min_out' | 'max_out' | 'coins_categories_id' | 'network'>

/**
 * La cripto de comisión más baja para ese importe entre las habilitadas para retirar,
 * solo si cuesta MENOS que `currentFee` (nunca se sugiere una igual o más cara) y el
 * importe cabe en su mínimo y máximo. Los `select` de la otra moneda aún no se han
 * elegido, así que se cotiza sin recargo, como al cambiar de moneda en el selector.
 */
export const cheaperCryptoCoin = <C extends SuggestCoin>(amount: Decimal | null | undefined, coins: C[] | null | undefined, selectedTick: string | null | undefined, currentFee: number, { isGold = false }: { isGold?: boolean } = {}): CheaperCoin<C> | null => {
	const value = Number(amount)
	if (!Array.isArray(coins) || !Number.isFinite(value) || value <= 0) return null
	let best: CheaperCoin<C> | null = null
	for (const coin of coins) {
		if (coin.tick === selectedTick || !isCryptoCoin(coin) || amountLimitIssue(value, coin)) continue
		const fee = calculateFee(value, coin, { isGold })
		if (fee >= currentFee || fee >= value) continue
		if (!best || fee < best.fee) best = { coin, fee }
	}
	return best
}
