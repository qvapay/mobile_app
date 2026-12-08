/**
 * Reglas PURAS de la compra sin cuenta (recargas, gift cards y eSIM pagadas en cripto por
 * quien no tiene sesión). Sin react-native ni red: se testean con `@jest-environment node`.
 *
 * Espejo de qpweb (`scripts/guest-store/rules.ts`, `checkout-view.ts`,
 * `scripts/coins/asset-groups.ts`, `scripts/store/esim-activation.ts`): cambiar una regla
 * aquí sin cambiarla allí hace que la app enseñe una cosa y el servidor haga otra. El precio
 * que manda es el de `POST /guest/orders`; el de aquí es solo orientativo.
 */
import type { GuestCoin, GuestConfig, GuestOrderStatus, GuestPayNetwork, GuestRefundReason } from '../../../types/domain'
import type { ApiResult } from '../../../types/api'

/** ¿Se puede comprar sin cuenta con esta configuración? Sin clave de captcha el servidor rechazaría el pedido. */
export const guestStoreOpen = (config: GuestConfig | null | undefined): boolean => !!config?.enabled && !!config.captcha?.site_key && (config.coins?.length ?? 0) > 0

// --- Código de seguimiento ---------------------------------------------------------------------

/** 31 símbolos sin 0/O/1/I/L, como los genera el servidor. */
export const GUEST_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const CODE_PREFIX = 'QPO'
const CODE_LENGTH = 12

/**
 * El código como lo teclee la persona (minúsculas, espacios, sin guiones) → `QPO-XXXX-XXXX-XXXX`,
 * o null si no tiene la forma de un código. Mismo criterio que `normalizeGuestCode` de qpweb.
 *
 * @param input - Lo escrito o pegado.
 * @returns Código canónico o null.
 */
export function normalizeOrderCode(input: unknown): string | null {
	let s = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
	if (s.startsWith(CODE_PREFIX) && s.length === CODE_PREFIX.length + CODE_LENGTH) { s = s.slice(CODE_PREFIX.length) }
	if (s.length !== CODE_LENGTH) { return null }
	for (const ch of s) { if (!GUEST_CODE_ALPHABET.includes(ch)) { return null } }
	return `${CODE_PREFIX}-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`
}

/** Correo con forma de correo (el servidor además mira MX y desechables). */
export function isPlausibleEmail(email: unknown): boolean {
	const text = String(email ?? '').trim()
	return text.length <= 191 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text)
}

// --- Monedas -----------------------------------------------------------------------------------

export const LIGHTNING_TICK = 'BTCLN'

/** Familias que salen UNA vez en el selector, con la red en un segundo paso (listas explícitas, nunca un prefijo). */
export const GUEST_ASSET_FAMILIES: Record<string, string[]> = {
	USDT: ['USDT', 'USDTBSC', 'USDTERC20', 'USDTMATIC', 'USDTSOL', 'USDTTON', 'USDTARBITRUM', 'USDTBASE'],
	USDC: ['USDC', 'USDCERC20', 'USDCBSC', 'USDCMATIC', 'USDCSOL', 'USDCBASE', 'USDCARBITRUM', 'USDCXLM', 'USDCALGO', 'USDCTRC20', 'USDCOP'],
}

const NETWORK_LABELS: Record<string, string> = {
	TRON: 'Tron (TRC20)',
	BSC: 'BNB Chain (BEP20)',
	ETH: 'Ethereum (ERC20)',
	POL: 'Polygon',
	SOL: 'Solana',
	TON: 'TON',
	ARBITRUM: 'Arbitrum',
	BASE: 'Base',
	XLM: 'Stellar',
	BTC: 'Bitcoin',
}

/** USDT | USDC | null según el tick. */
export function assetFamilyOf(tick: unknown): string | null {
	const t = String(tick ?? '').toUpperCase()
	for (const [family, ticks] of Object.entries(GUEST_ASSET_FAMILIES)) { if (ticks.includes(t)) { return family } }
	return null
}

/**
 * Red de una moneda para una persona. Lightning se distingue por el tick: en la configuración
 * llega con la misma `network` que BTC.
 *
 * @param coin - Moneda de `/guest/config`.
 * @returns Texto de la red.
 */
export function guestNetworkLabel(coin: Pick<GuestCoin, 'tick' | 'network' | 'name'>): string {
	if (coin.tick === LIGHTNING_TICK) { return 'Lightning' }
	const network = String(coin.network ?? '').trim().toUpperCase()
	if (!network) { return coin.name || coin.tick }
	return NETWORK_LABELS[network] || String(coin.network)
}

const EVM_NETWORKS = new Set(['ETH', 'BSC', 'POL', 'MATIC', 'ARBITRUM', 'BASE', 'OPT', 'AVAX', 'RSK'])

/**
 * Familia de la red con la que se paga (lo que el servidor devuelve en `pay.network`): decide
 * el formato de la dirección de reembolso.
 *
 * @param coin - Moneda de `/guest/config`.
 * @returns Familia, o null si no se conoce.
 */
export function guestNetworkFamily(coin: Pick<GuestCoin, 'tick' | 'network'> | null | undefined): GuestPayNetwork | null {
	if (!coin) { return null }
	if (coin.tick === LIGHTNING_TICK) { return 'lightning' }
	const network = String(coin.network ?? '').toUpperCase()
	if (network === 'TRON') { return 'tron' }
	if (EVM_NETWORKS.has(network)) { return 'evm' }
	if (network === 'SOL') { return 'sol' }
	if (network === 'BTC') { return 'btc' }
	if (network === 'TON') { return 'ton' }
	if (network === 'XLM') { return 'xlm' }
	return null
}

/** Una fila del selector de monedas: una moneda sola, o un activo con varias redes. */
export type GuestCoinEntry =
	| { kind: 'coin', key: string, coin: GuestCoin }
	| { kind: 'asset', key: string, asset: string, networks: GuestCoin[] }

/**
 * La lista como se pinta: los ticks de una familia colapsan en una entrada, en el sitio del
 * primero que aparece; una familia con una sola red se queda como moneda normal. BTC y
 * Lightning son filas distintas. Espejo de `groupCoinsByAsset` de qpweb.
 *
 * @param coins - Monedas de `/guest/config`, en su orden.
 * @returns Entradas del selector.
 */
export function groupGuestCoins(coins: GuestCoin[] = []): GuestCoinEntry[] {
	const members = new Map<string, GuestCoin[]>()
	for (const coin of coins) {
		const asset = assetFamilyOf(coin.tick)
		if (asset) { members.set(asset, [...(members.get(asset) || []), coin]) }
	}
	const entries: GuestCoinEntry[] = []
	const placed = new Set<string>()
	for (const coin of coins) {
		const asset = assetFamilyOf(coin.tick)
		const networks = asset ? members.get(asset) || [] : []
		if (!asset || networks.length < 2) {
			entries.push({ kind: 'coin', key: coin.tick, coin })
			continue
		}
		if (placed.has(asset)) { continue }
		placed.add(asset)
		const order = GUEST_ASSET_FAMILIES[asset]
		entries.push({ kind: 'asset', key: `asset:${asset}`, asset, networks: [...networks].sort((a, b) => order.indexOf(a.tick) - order.indexOf(b.tick)) })
	}
	return entries
}

/** Contenido del QR de pago: la factura con `lightning:` en Lightning; en el resto, la dirección a secas (muchas wallets ignoran el monto de un token en el QR). */
export function guestPaymentUri({ tick, address }: { tick?: string | null, address?: string | null }): string {
	const text = String(address ?? '').trim()
	if (!text) { return '' }
	return tick === LIGHTNING_TICK ? `lightning:${text}` : text
}

// --- Precio orientativo ------------------------------------------------------------------------

/** Redondeo hacia arriba con el mismo epsilon que el servidor (12.340000000000002 no sube un escalón). */
const ceilTo = (value: number, decimals: number): number => {
	const f = 10 ** decimals
	return Math.ceil(value * f - 1e-9) / f
}

/** Decimales del monto a pagar: 8 en BTC y Lightning, 6 en el resto. */
export const coinDecimalsFor = (tick: string): number => (tick === 'BTC' || tick === LIGHTNING_TICK ? 8 : 6)

/** ¿Lleva como mucho dos decimales? Espejo de `isCentAmount` de qpweb (rechaza 10.555 con 400). */
export function isCentAmount(n: unknown): boolean {
	return typeof n === 'number' && Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6
}

/** Lo mínimo que la compra sin cuenta lee de una oferta del catálogo. */
export type GuestPricedOffer = {
	price_type?: string | null
	price?: number | string | null
	price_min?: number | string | null
	price_max?: number | string | null
	service_fee_pct?: number | string | null
}

/**
 * Precio base en USD de una oferta para alguien sin cuenta: `price` en FIXED (en Cuba también,
 * nunca `gold_price`), y el monto con su cargo de servicio en RANGE.
 *
 * @param offer - Oferta del catálogo.
 * @param amount - Monto elegido (solo RANGE).
 * @returns USD, o null si falta algo.
 */
export function guestBaseUsd(offer: GuestPricedOffer | null | undefined, amount?: number | null): number | null {
	if (!offer) { return null }
	if (offer.price_type === 'RANGE') {
		const value = Number(amount)
		if (!(value > 0)) { return null }
		return value * (1 + (Number(offer.service_fee_pct) || 0) / 100)
	}
	const price = Number(offer.price)
	return price > 0 ? price : null
}

/**
 * Total y monto a pagar antes de pedir. Mismo cálculo que `guestQuote` de qpweb: total
 * redondeado hacia arriba al centavo con el recargo, y el monto hacia arriba a 6 u 8 decimales.
 *
 * @returns `{ totalUsd, payAmount }` (monto en texto) o null sin precio válido.
 */
export function guestQuote({ baseUsd, surchargePct = 0, tick, priceUsd }: { baseUsd: number | null | undefined, surchargePct?: number, tick: string, priceUsd: number | null | undefined }): { totalUsd: number, payAmount: string } | null {
	const base = Number(baseUsd)
	const price = Number(priceUsd)
	if (!(base > 0) || !(price > 0) || !Number.isFinite(base) || !Number.isFinite(price)) { return null }
	const totalUsd = ceilTo(base * (1 + (Number(surchargePct) || 0) / 100), 2)
	const decimals = coinDecimalsFor(tick)
	const amount = ceilTo(totalUsd / price, decimals)
	if (!(amount > 0) || !Number.isFinite(amount)) { return null }
	return { totalUsd, payAmount: amount.toFixed(decimals) }
}

/**
 * Qué le pasa al monto de una oferta RANGE: forma, mínimo y máximo. El servidor responde 400
 * con más de dos decimales.
 *
 * @param text - Lo tecleado.
 * @param offer - Oferta RANGE.
 * @returns null si vale, o el motivo.
 */
export function rangeAmountProblem(text: string, offer: GuestPricedOffer): 'format' | 'min' | 'max' | null {
	const value = Number(String(text ?? '').replace(',', '.'))
	if (!String(text ?? '').trim() || !(value > 0) || !isCentAmount(value)) { return 'format' }
	const min = Number(offer.price_min)
	const max = Number(offer.price_max)
	if (min > 0 && value < min) { return 'min' }
	if (max > 0 && value > max) { return 'max' }
	return null
}

// --- Catálogo -----------------------------------------------------------------------------------

/** Combos de Cuba con GOLD: sin cuenta no hay a quién darle el GOLD y el servidor los rechaza. */
export function isGuestComboGold(name: unknown): boolean {
	return /^\s*combo\s+gold\b/i.test(String(name ?? ''))
}

const squash = (s: unknown): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** ¿Esa marca de gift card solo se vende con cuenta? Coincide por contenido: «Visa» bloquea «Visa Prepaid USD». */
export function isGuestBrandBlocked(brand: unknown, blocked: string[] | null | undefined): boolean {
	const b = squash(brand)
	if (!b) { return false }
	return (blocked || []).some((x) => { const k = squash(x); return !!k && b.includes(k) })
}

/** Identifica el producto de un pedido para ofrecer el que ya está sin pagar en vez de crear otro. */
export function guestOfferKey({ source, country, offerId, phonePackageId, phoneNumber }: { source: string, country: string, offerId?: string | null, phonePackageId?: string | number | null, phoneNumber?: string | null }): string {
	const phone = String(phoneNumber ?? '').replace(/\D/g, '')
	return [source, String(country || '').toUpperCase(), String(phonePackageId ?? offerId ?? ''), phone].join('|')
}

// --- Seguimiento --------------------------------------------------------------------------------

const FINAL_STATUSES: ReadonlySet<GuestOrderStatus> = new Set(['delivered', 'refund_due', 'refunded', 'expired'])

/** Estados en los que el pedido ya no cambia solo (o solo cambia por el equipo). */
export const isFinalGuestStatus = (status: GuestOrderStatus | null | undefined): boolean => !!status && FINAL_STATUSES.has(status)

/** Gracia del servidor tras `expires_at`: un pago que entra en ella aún cuenta. */
export const LATE_GRACE_MS = 10 * 60 * 1000

/** Primeros minutos de consulta rápida, como la web. */
export const GUEST_FAST_POLL_MS = 10 * 60 * 1000

/**
 * Cada cuánto preguntar por un pedido: cada 5 s los primeros 10 minutos y después cada 20 s
 * (límite de 30 consultas por minuto por IP). En un estado final, nunca.
 *
 * @returns Milisegundos, o false para dejar de preguntar.
 */
export function guestPollDelay({ status, createdAt, now }: { status: GuestOrderStatus | null | undefined, createdAt: string | null | undefined, now: number }): number | false {
	if (isFinalGuestStatus(status)) { return false }
	const created = createdAt ? Date.parse(createdAt) : NaN
	const young = Number.isFinite(created) && now - created < GUEST_FAST_POLL_MS
	return young ? 5000 : 20000
}

// --- Reembolso ---------------------------------------------------------------------------------

const BASE58 = '[1-9A-HJ-NP-Za-km-z]'
const REFUND_ADDRESS_RULES: Record<string, RegExp> = {
	tron: new RegExp(`^T${BASE58}{33}$`),
	evm: /^0x[0-9a-fA-F]{40}$/,
	sol: new RegExp(`^${BASE58}{32,44}$`),
	btc: new RegExp(`^(bc1[02-9ac-hj-np-z]{11,71}|[13]${BASE58}{25,34})$`),
	ton: /^[A-Za-z0-9_-]{48}$/,
	xlm: /^G[A-Z2-7]{55}$/,
	// Una Lightning Address: una factura caduca antes de que el equipo pague
	lightning: /^[a-z0-9._+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/i,
}

/**
 * ¿Vale esa dirección para devolver el dinero en esa red? Mismas reglas que
 * `refundAddressProblem` de qpweb.
 *
 * @param network - Familia de la red con la que se pagó.
 * @param address - Dirección escrita.
 * @returns null si vale, o el motivo.
 */
export function refundAddressProblem(network: string | null | undefined, address: unknown): 'empty' | 'too_long' | 'format' | null {
	const text = String(address ?? '').trim()
	if (!text) { return 'empty' }
	if (text.length > 191) { return 'too_long' }
	const rule = network ? REFUND_ADDRESS_RULES[network] : undefined
	if (!rule) { return /^[\x21-\x7e]{10,191}$/.test(text) ? null : 'format' }
	return rule.test(text) ? null : 'format'
}

const REFUND_REASONS: readonly GuestRefundReason[] = ['underpaid', 'price_up', 'offer_unavailable', 'provider_failed', 'provider_rejected', 'late_payment', 'staff']

/** Motivo de reembolso conocido; cualquier otro cuenta como fallo del proveedor, igual que en el servidor. */
export function refundReasonOf(reason: unknown): GuestRefundReason {
	const key = String(reason ?? '').split(':')[0] as GuestRefundReason
	return REFUND_REASONS.includes(key) ? key : 'provider_failed'
}

// --- Errores ------------------------------------------------------------------------------------

/** Qué hace la pantalla con un error de la compra sin cuenta. */
export type GuestErrorAction =
	| 'recaptcha' // pedir un captcha nuevo y reintentar una vez
	| 'showFields' // marcar o pedir campos del formulario
	| 'changeCoin' // recargar la configuración y elegir otra moneda
	| 'backToCatalog' // la oferta ya no existe: volver y recargar el catálogo
	| 'myOrders' // demasiados pedidos sin pagar: llevar a Mis pedidos
	| 'hide' // la compra sin cuenta se apagó
	| 'notice' // solo avisar
	| 'unknown' // sin respuesta: no se sabe si se creó

/** Errores de `/guest/*` con su texto propio (camelCase en `store.guest.errors.*`). */
const ERROR_TABLE: Record<string, { action: GuestErrorAction, key: string }> = {
	BAD_REQUEST: { action: 'showFields', key: 'badRequest' },
	CAPTCHA_FAILED: { action: 'recaptcha', key: 'captchaFailed' },
	EMAIL_INVALID: { action: 'showFields', key: 'emailInvalid' },
	GUEST_FIELDS_REQUIRED: { action: 'showFields', key: 'fieldsRequired' },
	GUEST_ORDER_LIMIT: { action: 'notice', key: 'orderLimit' },
	GUEST_DAILY_LIMIT: { action: 'notice', key: 'dailyLimit' },
	GUEST_OPEN_ORDERS: { action: 'myOrders', key: 'openOrders' },
	RATE_LIMITED: { action: 'notice', key: 'rateLimited' },
	OFFER_UNAVAILABLE: { action: 'backToCatalog', key: 'offerUnavailable' },
	PROMO_SOLD_OUT: { action: 'backToCatalog', key: 'promoSoldOut' },
	GUEST_BRAND_BLOCKED: { action: 'notice', key: 'brandBlocked' },
	GUEST_COIN_NOT_ALLOWED: { action: 'changeCoin', key: 'coinNotAllowed' },
	GUEST_PRICE_UNAVAILABLE: { action: 'changeCoin', key: 'priceUnavailable' },
	GUEST_PAYMENT_UNAVAILABLE: { action: 'changeCoin', key: 'paymentUnavailable' },
	GUEST_STORE_BUSY: { action: 'notice', key: 'storeBusy' },
	GUEST_SOURCE_OFF: { action: 'hide', key: 'storeOff' },
	GUEST_STORE_OFF: { action: 'hide', key: 'storeOff' },
	GUEST_REGION_UNAVAILABLE: { action: 'notice', key: 'regionUnavailable' },
	ORDER_NOT_FOUND: { action: 'notice', key: 'orderNotFound' },
	ORDER_ACCESS_DENIED: { action: 'notice', key: 'accessDenied' },
	ORDER_NOT_DELIVERED: { action: 'notice', key: 'notDelivered' },
	DELIVERY_UNAVAILABLE: { action: 'notice', key: 'deliveryUnavailable' },
	ORDER_NOT_REFUNDABLE: { action: 'notice', key: 'notRefundable' },
	REFUND_ADDRESS_INVALID: { action: 'showFields', key: 'refundAddressInvalid' },
}

/** Lo que la pantalla necesita para reaccionar a un error de `/guest/*`. */
export type GuestError = {
	code: string | null
	action: GuestErrorAction
	/** Clave i18n completa, o null si solo hay el texto del servidor. */
	messageKey: string | null
	/** Texto del servidor (en español) para cuando no hay clave. */
	serverError: string | null
	/** Campos marcados (BAD_REQUEST) o que faltan (GUEST_FIELDS_REQUIRED). */
	fields: string[]
	/** Tope en USD o número de pedidos, si viene. */
	limit: number | null
	/** Lo que queda del tope diario, si viene. */
	remaining: number | null
	/** EMAIL_INVALID: DISPOSABLE | INVALID | NO_MX_RECORDS. */
	reason: string | null
	status: number | null
}

const numberOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null))

/**
 * Traduce un fallo de `/guest/*` a una acción y un texto. Sin respuesta (sin status), el pedido
 * pudo crearse: `unknown`.
 *
 * @param result - Resultado fallido de `guestApi`.
 * @returns Error clasificado.
 */
export function classifyGuestError(result: ApiResult | null | undefined): GuestError {
	const failed = result && !result.success ? result : null
	const details = (failed?.details || {}) as Record<string, unknown>
	const code = typeof details.code === 'string' ? details.code : null
	const status = failed?.status ?? null
	const known = code ? ERROR_TABLE[code] : undefined
	const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [])
	const action: GuestErrorAction = known ? known.action : (status == null ? 'unknown' : 'notice')
	return {
		code,
		action,
		messageKey: known ? `store.guest.errors.${known.key}` : (status == null ? 'store.guest.errors.noAnswer' : null),
		serverError: failed?.error || null,
		fields: code === 'GUEST_FIELDS_REQUIRED' ? listOf(details.missing) : (code === 'EMAIL_INVALID' ? ['email'] : listOf(details.fields)),
		limit: numberOrNull(details.limit),
		remaining: numberOrNull(details.remaining),
		reason: typeof details.reason === 'string' ? details.reason : null,
		status,
	}
}

// --- eSIM ----------------------------------------------------------------------------------------

/**
 * El texto del QR de una eSIM. Si llega el LPA se usa tal cual; si no, se compone como
 * `buildEsimLpa` de qpweb (`LPA:1$<SM-DP+>$<código>`).
 *
 * @returns LPA, o '' si no hay datos para componerlo.
 */
export function esimLpaOf({ lpa, smdpAddress, activationCode }: { lpa?: string | null, smdpAddress?: string | null, activationCode?: string | null }): string {
	const direct = String(lpa ?? '').trim()
	if (direct) { return direct }
	const code = String(activationCode ?? '').trim()
	const smdp = String(smdpAddress ?? '').trim()
	if (code.startsWith('LPA:')) { return code }
	if (code.startsWith('1$')) { return `LPA:${code}` }
	if (smdp && code) { return `LPA:1$${smdp}$${code}` }
	return ''
}

/** Matching ID para la instalación manual: tercer segmento del LPA, como `esimMatchingId` de qpweb. */
export function esimMatchingIdOf(lpa: string, fallback?: string | null): string {
	const fromLpa = String(lpa || '').split('$')[2] || ''
	return fromLpa || String(fallback ?? '')
}

/**
 * Enlace universal de Apple para instalar la eSIM en el propio iPhone (iOS 17.4 o posterior).
 *
 * @param lpa - Texto del QR.
 * @returns URL, o '' sin LPA.
 */
export function appleEsimInstallUrl(lpa: string): string {
	return lpa ? `https://esimsetup.apple.com/esim_qrcode_provisioning?carddata=${encodeURIComponent(lpa)}` : ''
}

/** ¿La versión de iOS admite la instalación directa (17.4 o posterior)? */
export function iosSupportsEsimLink(version: string | number | null | undefined): boolean {
	const [major, minor] = String(version ?? '').split('.').map(n => Number(n) || 0)
	return major > 17 || (major === 17 && minor >= 4)
}

/** ¿Las instrucciones de la eSIM son un enlace (con cuenta) o texto del proveedor (sin cuenta)? */
export const isHttpUrl = (text: unknown): boolean => /^https?:\/\/\S+$/i.test(String(text ?? '').trim())

// --- Idioma ------------------------------------------------------------------------------------

/** Idioma de los correos del pedido según el de la app. */
export function guestLangOf(language: string | null | undefined): 'es' | 'en' | 'pt' {
	const l = String(language ?? '').toLowerCase()
	if (l.startsWith('pt')) { return 'pt' }
	if (l.startsWith('en')) { return 'en' }
	return 'es'
}

// --- Pantallas ---------------------------------------------------------------------------------

/** Unidad en que se paga: BTC también en Lightning; la familia en USDT/USDC. */
export const guestPayUnit = (tick: string): string => (tick === LIGHTNING_TICK ? 'BTC' : assetFamilyOf(tick) ?? tick)

/**
 * Texto de un error de `/guest/*` en el idioma de la app; sin clave conocida, el del servidor.
 *
 * @param error - Error clasificado.
 * @param t - Traductor.
 * @returns Texto para un toast o un aviso.
 */
export function guestErrorText(error: GuestError, t: (key: string, options?: Record<string, unknown>) => string): string {
	if (error.messageKey) { return t(error.messageKey, { limit: error.limit != null ? `$${error.limit.toFixed(2)}` : '' }) }
	return error.serverError || t('store.guest.errors.badRequest')
}

/** Estado para la insignia (tono de `statusTone`): el reembolso pendiente espera, el hecho es neutro. */
export function guestBadgeStatus(status: GuestOrderStatus | null | undefined): string {
	if (status === 'refund_due') { return 'waiting' }
	if (status === 'refunded') { return 'refunded' }
	return status ?? 'pending'
}

/** Las direcciones de la wallet del teléfono que valen para recibir un reembolso. */
type OwnAddresses = { evm?: string | null, tron?: string | null, btc?: string | null, sol?: string | null }

/**
 * Dirección propia de la familia de red con la que se pagó, para sugerirla como reembolso.
 * TON, Stellar y Lightning no están en la wallet.
 *
 * @returns Dirección, o null.
 */
export function ownRefundAddress(network: string | null | undefined, addresses: OwnAddresses | null | undefined): string | null {
	if (!addresses) { return null }
	const address = network === 'tron' ? addresses.tron : network === 'evm' ? addresses.evm : network === 'sol' ? addresses.sol : network === 'btc' ? addresses.btc : null
	return address && refundAddressProblem(network, address) === null ? address : null
}

/** Clave de la nota del pago de un pedido hecho desde la wallet del teléfono (`exchangeDeposit`). */
export const guestDepositKey = (code: string): string => `guest:${code}`
