/**
 * Reglas PURAS de la Lightning de la wallet: lectura defensiva de lo que manda el servidor,
 * destinos del auto-convert, umbral, comisión y códigos de error. Cero react-native.
 *
 * El saldo Lightning lo custodia QvaPay y el servidor manda en todo (límites, comisión,
 * destinos, si se puede cobrar). La app solo adelanta lo que puede comprobar y lo dice
 * claro: la conversión cobra el 0,4 % más la red, y se enseña antes de elegirla.
 */
import type { WalletAsset } from '../assets'
import type { WalletLnConfig, WalletLnDecoded, WalletLnMode, WalletLnPayment, WalletLnState, WalletLnTargetOption } from '../../types/domain'

export const SATS_PER_BTC = 100_000_000

/** Un token de sesión se renueva un poco antes de caducar: una petición no debe salir con uno a punto de morir. */
export const SESSION_SKEW_MS = 5 * 60_000

const num = (value: unknown, fallback = 0): number => {
	const n = typeof value === 'string' ? Number(value) : value
	return typeof n === 'number' && Number.isFinite(n) ? n : fallback
}

const numOrNull = (value: unknown): number | null => {
	if (value === null || value === undefined || value === '') return null
	const n = num(value, Number.NaN)
	return Number.isFinite(n) ? n : null
}

/**
 * Configuración pública. Devuelve null si no tiene la forma mínima: entonces la Lightning de
 * la wallet no se pinta (igual que con un 404 de un qpweb que aún no la tiene).
 */
export const parseLnConfig = (raw: unknown): WalletLnConfig | null => {
	if (!raw || typeof raw !== 'object') return null
	const r = raw as Record<string, unknown>
	if (typeof r.domain !== 'string' || !r.domain) return null
	const limits = (r.limits && typeof r.limits === 'object' ? r.limits : {}) as Record<string, unknown>
	const targets = Array.isArray(r.targets)
		? r.targets
			.filter((t): t is Record<string, unknown> => !!t && typeof t === 'object' && typeof (t as Record<string, unknown>).asset === 'string')
			.map((t): WalletLnTargetOption => ({ asset: String(t.asset), network_fee_usd: numOrNull(t.network_fee_usd), min_threshold_usd: numOrNull(t.min_threshold_usd) }))
		: []
	return {
		enabled: r.enabled === true,
		domain: r.domain.toLowerCase(),
		fee_bps: Math.max(0, num(r.fee_bps)),
		min_threshold_usd: Math.max(0, num(r.min_threshold_usd)),
		default_threshold_usd: Math.max(0, num(r.default_threshold_usd)),
		targets,
		limits: {
			min_sendable_sat: Math.max(0, num(limits.min_sendable_sat)),
			max_sendable_sat: Math.max(0, num(limits.max_sendable_sat)),
			daily_usd: numOrNull(limits.daily_usd),
		},
		...(typeof r.registered === 'boolean' ? { registered: r.registered } : {}),
	}
}

// --- Importes --------------------------------------------------------------------------------

export const satsToUsd = (sat: number, btcPriceUsd: number | null | undefined): number | null =>
	btcPriceUsd && btcPriceUsd > 0 && Number.isFinite(sat) ? (sat / SATS_PER_BTC) * btcPriceUsd : null

/** Sats con separador de miles y sin decimales (un sat no se parte). */
export const formatSat = (sat: number, locale?: string): string => Math.floor(Math.max(0, sat)).toLocaleString(locale)

/** Cuándo vence una factura: la hora si es hoy; si no, también el día (las hay de una semana). */
export const formatExpiry = (iso: string, locale?: string, now = new Date()): string => {
	const date = new Date(iso)
	const today = date.toDateString() === now.toDateString()
	return date.toLocaleString(locale, today ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' })
}

/**
 * Lo que la Lightning suma al total de la wallet: el saldo en sats al precio de BTC más lo
 * pendiente de convertir (ya es del usuario, en USD). null = sin precio y sin pendiente.
 */
export const lightningTotalUsd = (state: Pick<WalletLnState, 'balance_sat' | 'mode' | 'pending'> | null, btcPriceUsd: number | null | undefined): number | null => {
	if (!state) return null
	const balance = satsToUsd(state.balance_sat, btcPriceUsd)
	const pending = state.mode === 'stable' ? state.pending.usd : null
	if (balance === null && pending === null) return state.balance_sat === 0 ? 0 : null
	return (balance ?? 0) + (pending ?? 0)
}

/** Todos los sats del usuario: el saldo más lo pendiente de convertir, que también es suyo. */
export const lightningTotalSat = (state: Pick<WalletLnState, 'balance_sat' | 'mode' | 'pending'> | null): number =>
	state ? state.balance_sat + (state.mode === 'stable' ? state.pending.sat : 0) : 0

/** ¿Se movió dinero entre dos lecturas del estado? (cobro, pago, conversión o pago a la wallet) */
export const balanceMoved = (a: Pick<WalletLnState, 'balance_sat' | 'pending'>, b: Pick<WalletLnState, 'balance_sat' | 'pending'>): boolean =>
	a.balance_sat !== b.balance_sat || a.pending.sat !== b.pending.sat

/**
 * Dónde va la fila de Lightning en una lista ordenada por USD (de mayor a menor): justo tras el
 * último que vale más. Con los empates va DELANTE: sin saldo, o sin activar, queda tras los activos
 * con fondos y antes de la docena que está a cero, donde nadie la vería. Se mira desde el final
 * porque QUSD va fijado arriba aunque esté a cero: contar desde él la ponía por encima de todo.
 */
export const lightningRowIndex = (usds: Array<number | null>, usd: number | null): number => {
	let index = usds.length
	while (index > 0 && (usds[index - 1] ?? 0) <= (usd ?? 0)) index--
	return index
}

// --- Comisión de la ruta ---------------------------------------------------------------------

/** Lo mínimo que el servidor aparta para la ruta, por pequeño que sea el pago (`lndPayConfig` de qpweb). */
const ROUTE_FEE_MIN_SAT = 10

/**
 * Lo máximo que puede costar la ruta de un pago de `sats`: el servidor lo aparta del saldo junto
 * al importe y devuelve lo que sobra, así que sin ese margen el pago se rechaza. Dentro de QvaPay
 * no hay ruta.
 *
 * Con una factura con importe es `max_fee_sat` tal cual. Con una dirección o LNURL, `max_fee_sat`
 * es el tope para su máximo (`max_sat`), no para lo escrito: sumarlo entero exigiría 10.000 sats
 * de margen para enviar 1.000. Se le aplica la misma proporción a `sats`. Una factura sin importe
 * no trae tope: 1 %, el de qpweb.
 */
export const maxRouteFeeSat = (decoded: Pick<WalletLnDecoded, 'internal' | 'amount_sat' | 'max_sat' | 'max_fee_sat'>, sats: number): number => {
	if (decoded.internal || sats <= 0) return 0
	const cap = decoded.max_fee_sat ?? null
	if (cap !== null && decoded.amount_sat !== null) return cap
	const [fee, per] = cap !== null && decoded.max_sat ? [cap, decoded.max_sat] : [1, 100]
	return Math.min(cap ?? Infinity, Math.max(ROUTE_FEE_MIN_SAT, Math.ceil((sats * fee) / per)))
}

// --- Auto-convert ----------------------------------------------------------------------------

export type PayoutTarget = { asset: WalletAsset, networkFeeUsd: number | null, minThresholdUsd: number | null }

/**
 * Destinos que se pueden elegir: los que el servidor sabe pagar Y son una moneda estable que
 * esta wallet tiene. Se casan por ID de activo, que lleva el contrato (`tron:TR7N…`), nunca
 * por símbolo: un «USDT» con otro contrato no es el mismo dinero.
 */
export const payoutTargets = (options: WalletLnTargetOption[], catalog: WalletAsset[]): PayoutTarget[] => {
	const byId = new Map(catalog.map(asset => [asset.id, asset]))
	const seen = new Set<string>()
	const out: PayoutTarget[] = []
	for (const option of options) {
		const asset = byId.get(option.asset)
		if (!asset || !asset.stable || seen.has(asset.id)) continue
		seen.add(asset.id)
		out.push({ asset, networkFeeUsd: option.network_fee_usd, minThresholdUsd: option.min_threshold_usd })
	}
	return out
}

/**
 * Mínimo del umbral: el general del servidor, el de esa red, y nunca por debajo de dos veces
 * la red de ese destino (pagar 1 $ de red para mover 1,5 $ se come casi todo). Redondeado a
 * céntimos hacia arriba.
 */
export const minThresholdFor = (config: Pick<WalletLnConfig, 'min_threshold_usd'>, target: Pick<PayoutTarget, 'networkFeeUsd' | 'minThresholdUsd'> | null): number => {
	const network = target?.networkFeeUsd ?? 0
	return Math.ceil(Math.max(config.min_threshold_usd, target?.minThresholdUsd ?? 0, network * 2) * 100) / 100
}

export const defaultThresholdFor = (config: Pick<WalletLnConfig, 'min_threshold_usd' | 'default_threshold_usd'>, target: Pick<PayoutTarget, 'networkFeeUsd' | 'minThresholdUsd'> | null): number =>
	Math.max(config.default_threshold_usd, minThresholdFor(config, target))

/** Umbral escrito → número válido (≥ mínimo, como mucho 2 decimales) o null. */
export const parseThreshold = (raw: string, min: number): number | null => {
	const text = raw.trim().replace(',', '.')
	if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
	const value = Number(text)
	return Number.isFinite(value) && value >= min ? value : null
}

export type ConversionCost = { feeUsd: number, networkUsd: number | null, netUsd: number }

/**
 * Lo que cuesta convertir `usd`: la comisión de QvaPay (`fee_bps`) más la red de UN pago.
 * `netUsd` es lo que llega (nunca negativo); con la red desconocida se calcula sin ella y la
 * pantalla lo dice.
 */
export const conversionCost = (usd: number, feeBps: number, networkFeeUsd: number | null): ConversionCost => {
	const feeUsd = Math.round(usd * feeBps) / 10_000
	const netUsd = Math.max(0, usd - feeUsd - (networkFeeUsd ?? 0))
	return { feeUsd, networkUsd: networkFeeUsd, netUsd }
}

/** Porcentaje legible de unos puntos básicos (40 → «0,4»), sin ceros de más. */
export const bpsToPercent = (bps: number): number => Math.round(bps) / 100

/** La comisión como se lee en el idioma del usuario: 40 bps → «0,4» en es, «0.4» en en. */
export const formatPercent = (bps: number, locale?: string): string => bpsToPercent(bps).toLocaleString(locale, { maximumFractionDigits: 2 })

/** Cuánto falta para el umbral, de 0 a 1 (sin estimación en USD no se sabe: 0). */
export const pendingProgress = (pendingUsd: number | null, threshold: number | null | undefined): number => {
	if (pendingUsd === null || !threshold || threshold <= 0) return 0
	return Math.min(1, Math.max(0, pendingUsd / threshold))
}

/** ¿Este cambio de modo/destino/umbral es distinto de lo que ya hay? (no se firma nada si no). */
export const modeChanged = (state: Pick<WalletLnState, 'mode' | 'target'>, next: { mode: WalletLnMode, asset: string | null, address: string | null, threshold: number | null }): boolean => {
	if (state.mode !== next.mode) return true
	if (next.mode === 'sats') return false
	const t = state.target
	return !t || t.asset !== next.asset || t.address !== next.address || t.threshold_usd !== next.threshold
}

// --- Sesión ----------------------------------------------------------------------------------

export type LnIdentity = {
	/** Dirección EVM de la wallet a la que pertenece: otra wallet en el teléfono no la hereda. */
	evm: string
	/** Pública de enlace (hex, comprimida). */
	key: string
	token: string | null
	expiresAt: number | null
}

const HEX_PUBKEY_RE = /^0[23][0-9a-f]{64}$/

/** Lo guardado en el Keychain → identidad, o null si no tiene la forma (se vuelve a derivar). */
export const parseLnIdentity = (raw: unknown): LnIdentity | null => {
	if (typeof raw !== 'string') return null
	let value: unknown
	try { value = JSON.parse(raw) } catch { return null }
	if (!value || typeof value !== 'object') return null
	const r = value as Record<string, unknown>
	if (typeof r.evm !== 'string' || !r.evm || typeof r.key !== 'string' || !HEX_PUBKEY_RE.test(r.key)) return null
	const token = typeof r.token === 'string' && r.token ? r.token : null
	const expiresAt = typeof r.expiresAt === 'number' && Number.isFinite(r.expiresAt) ? r.expiresAt : null
	return { evm: r.evm, key: r.key, token: token && expiresAt ? token : null, expiresAt: token && expiresAt ? expiresAt : null }
}

/** ¿Sirve el token guardado para ESTA wallet ahora? */
export const usableSession = (identity: LnIdentity | null, evm: string, now: number): string | null => {
	if (!identity || identity.evm.toLowerCase() !== evm.toLowerCase() || !identity.token || !identity.expiresAt) return null
	return identity.expiresAt - SESSION_SKEW_MS > now ? identity.token : null
}

/** Códigos con los que el servidor dice «firma otra vez» (token caducado o revocado). */
export const isSessionError = (code: unknown): boolean => code === 'LN_SESSION_INVALID' || code === 'LN_SESSION_EXPIRED'

// --- Errores ---------------------------------------------------------------------------------

/**
 * `details.code` → clave i18n (`crypto.lightning.errors.<x>`). Se decide por código, nunca
 * por status: un 403 puede ser sanciones o una firma mala. null = código desconocido (la UI
 * pone el genérico; la prosa del servidor viene en español y no se enseña tal cual).
 */
const ERROR_KEYS: Record<string, string> = {
	LN_NAME_INVALID: 'nameInvalid',
	LN_NAME_TAKEN: 'nameTaken',
	LN_NAME_RESERVED: 'nameInvalid',
	LN_RENAME_LIMIT: 'renameLimit',
	LN_ADDRESS_EXISTS: 'stateChanged',
	LN_NOT_REGISTERED: 'stateChanged',
	LN_ADDRESS_PAUSED: 'paused',
	LN_ADDRESS_BLOCKED: 'blocked',
	LN_CHALLENGE_EXPIRED: 'retry',
	LN_SIGNATURE_INVALID: 'signature',
	LN_SESSION_INVALID: 'retry',
	LN_SESSION_EXPIRED: 'retry',
	LN_MODE_INVALID: 'modeInvalid',
	LN_TARGET_UNSUPPORTED: 'targetUnsupported',
	LN_TARGET_ADDRESS_INVALID: 'targetUnsupported',
	LN_THRESHOLD_TOO_LOW: 'thresholdTooLow',
	LN_INVOICE_INVALID: 'invoiceInvalid',
	LN_INVOICE_EXPIRED: 'invoiceExpired',
	LN_INVOICE_PAID: 'invoicePaid',
	LN_AMOUNT_REQUIRED: 'amountRequired',
	LN_AMOUNT_OUT_OF_RANGE: 'amountOutOfRange',
	LN_INSUFFICIENT_BALANCE: 'insufficientBalance',
	LN_DAILY_LIMIT: 'dailyLimit',
	LN_SELF_PAY: 'selfPay',
	LN_ROUTE_FAILED: 'routeFailed',
	LN_DESTINATION_UNREACHABLE: 'routeFailed',
	LN_CONVERT_BELOW_MIN: 'convertBelowMin',
	LN_CONVERT_BUSY: 'convertBusy',
	LN_UNAVAILABLE_TEMP: 'unavailable',
	// De la app, no del servidor: la operación no llegó a salir del teléfono
	LN_NOT_SENT: 'network',
	PROVIDER_UNAVAILABLE: 'unavailable',
	// La función está apagada para esta clave (o la beta dejó de incluirla)
	NOT_FOUND: 'unavailable',
	SANCTIONS_BLOCKED: 'sanctions',
	DUPLICATE_REQUEST: 'duplicate',
	RATE_LIMITED: 'rateLimited',
}

export const lightningErrorKey = (code: unknown): string | null => {
	const key = ERROR_KEYS[String(code ?? '')]
	return key ? `crypto.lightning.errors.${key}` : null
}

/** `code` de un fallo de `api/` (viaja en `details`). */
export const errorCodeOf = (result: { details?: unknown } | null | undefined): string | null => {
	const details = result?.details
	if (!details || typeof details !== 'object') return null
	const code = (details as Record<string, unknown>).code
	return typeof code === 'string' ? code : null
}

// --- Historial -------------------------------------------------------------------------------

export type PaymentDirection = 'in' | 'out' | 'neutral'

/**
 * Sentido para el signo y el color. Un `payout` sale del saldo Lightning hacia la PROPIA wallet
 * y una `conversion` cambia de forma el mismo dinero: ninguno es un gasto.
 */
export const paymentDirection = (payment: Pick<WalletLnPayment, 'kind'>): PaymentDirection =>
	payment.kind === 'receive' ? 'in' : payment.kind === 'send' ? 'out' : 'neutral'

/**
 * Lo que un movimiento mueve del saldo, que es lo que se enseña en la fila: un pago resta su
 * importe MÁS la comisión de ruta (el saldo baja 502 por un pago de 500 con 2 de comisión). El
 * detalle sigue desglosando importe y comisión.
 */
export const paymentTotalSat = (payment: Pick<WalletLnPayment, 'kind' | 'amount_sat' | 'fee_sat'>): number =>
	payment.kind === 'send' ? payment.amount_sat + Math.max(0, payment.fee_sat || 0) : payment.amount_sat

/** El valor en USD de ese total, a la misma cotización que el importe (null si no la hay). */
export const paymentTotalUsd = (payment: Pick<WalletLnPayment, 'kind' | 'amount_sat' | 'fee_sat' | 'usd'>): number | null => {
	if (payment.usd === null) return null
	if (payment.amount_sat <= 0) return payment.usd
	return payment.usd * paymentTotalSat(payment) / payment.amount_sat
}

/**
 * Cuándo pasó: un cobro por factura nace al crear la factura y se paga después, así que manda la
 * hora en que se liquidó (`settled_at`) si el servidor la da; si no, la de creación.
 */
export const paymentTime = (payment: Pick<WalletLnPayment, 'created_at' | 'settled_at'>): string =>
	payment.settled_at || payment.created_at

/** Lo cobrado en un `receive` todavía sin confirmar no es saldo: se enseña aparte. */
export const isSettled = (payment: Pick<WalletLnPayment, 'status'>): boolean => payment.status === 'succeeded'

/** El último cobro confirmado más reciente que `sinceId` (para el aviso «Recibiste…»). */
export const newestReceive = (payments: WalletLnPayment[], seenIds: ReadonlySet<string>): WalletLnPayment | null =>
	payments.find(p => p.kind === 'receive' && p.status === 'succeeded' && !seenIds.has(p.id)) ?? null
