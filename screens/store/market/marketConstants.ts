/**
 * Constantes del marketplace de tiendas (comercios aprobados).
 *
 * Espejo cliente de `qpweb/scripts/marketplace/validation.js` (categorías y
 * redes) y `qpweb/components/market/ui.js` (labels y socialHref). Módulo puro
 * sin imports de React Native: testeable con `@jest-environment node`. Los
 * labels visibles son CLAVES de i18n que el render site resuelve con `t()`.
 */

import i18n from '../../../i18n'
import type { IconName } from '../../../ui/icons/map'
import type { ShipTo } from './cartCore'

/** Icono + color de marca de una red social (color null = usar un color del theme). */
export type MarketSocialIcon = { icon: IconName, color: string | null }

/** Estado de una orden: clave i18n del label (el color sale de `helpers/statusTone`). */
export type MarketOrderStatusMeta = { label: string }

/** Categorías de tienda (slug → clave i18n), 1:1 con SHOP_CATEGORIES del backend. */
export const MARKET_CATEGORIES: Record<string, string> = {
	electronics: 'market.categories.electronics',
	fashion: 'market.categories.fashion',
	home: 'market.categories.home',
	beauty: 'market.categories.beauty',
	food: 'market.categories.food',
	sports: 'market.categories.sports',
	gaming: 'market.categories.gaming',
	books: 'market.categories.books',
	digital: 'market.categories.digital',
	services: 'market.categories.services',
	other: 'market.categories.other',
}

/** Icono de línea por categoría para los chips del índice de tiendas. */
export const MARKET_CATEGORY_ICONS: Record<string, IconName> = {
	electronics: 'laptop',
	fashion: 'tag',
	home: 'house',
	beauty: 'palette',
	food: 'bell-concierge',
	sports: 'stopwatch',
	gaming: 'gamepad',
	books: 'book',
	digital: 'download',
	services: 'screwdriver-wrench',
	other: 'bag-shopping',
}

/** Redes sociales soportadas en el perfil de una tienda (clave → label). */
export const MARKET_SOCIAL_NETWORKS: Record<string, string> = {
	telegram: 'Telegram',
	whatsapp: 'WhatsApp',
	instagram: 'Instagram',
	facebook: 'Facebook',
	x: 'X (Twitter)',
	web: 'Sitio web',
}

/**
 * Icono y color de marca por red (mismo lenguaje que los botones
 * sociales de Settings/Referidos). `color: null` = usar un color del theme
 * (X en negro y el globo del sitio web no funcionan en dark mode).
 */
export const MARKET_SOCIAL_ICONS: Record<string, MarketSocialIcon | undefined> = {
	telegram: { icon: 'telegram', color: '#26A5E4' },
	whatsapp: { icon: 'whatsapp', color: '#25D366' },
	instagram: { icon: 'instagram', color: '#E4405F' },
	facebook: { icon: 'facebook', color: '#1877F2' },
	x: { icon: 'x-twitter', color: null },
	web: { icon: 'globe', color: null },
}

/**
 * Estados de una orden del marketplace (market_order_status del backend).
 * `label` es una clave de i18n (resuelta con `t()` en el render site); el
 * tono lo pone `QPStatusBadge` con `marketOrderTone`.
 */
export const MARKET_ORDER_STATUS: Record<string, MarketOrderStatusMeta | undefined> = {
	paid: { label: 'common.status.paid' },
	fulfilled: { label: 'market.orderStatus.fulfilled' },
	cancelled: { label: 'common.status.cancelled' },
	refunded: { label: 'market.orderStatus.refunded' },
}

/**
 * Estado de la orden tal como lo lee `helpers/statusTone`: en el marketplace `paid` es
 * «pagada, falta entregar» (en curso, azul) y `fulfilled` es la entregada (verde);
 * `refunded` queda neutro.
 *
 * @param status - market_order_status del backend.
 * @returns El estado equivalente para `QPStatusBadge`.
 */
export const marketOrderToneStatus = (status: string | null | undefined): string => {
	switch (status) {
		case 'paid': return 'processing'
		case 'fulfilled': return 'delivered'
		default: return status ?? ''
	}
}

/** Tipo de producto (market_product_kind del backend, valor → clave i18n). */
export const KIND_LABELS: Record<string, string> = { physical: 'market.kinds.physical', digital: 'market.kinds.digital', service: 'market.kinds.service', giftcard: 'market.kinds.giftcard' }

/**
 * Builds a clickable URL from a stored social value (handle, phone, bare
 * domain or full URL). Port of `qpweb/components/market/ui.js#socialHref`.
 *
 * @param network - Key from MARKET_SOCIAL_NETWORKS.
 * @param value - Stored value (may be a handle like `@shop`).
 * @returns URL for `Linking.openURL`, or null when unlinkable.
 */
export function socialHref(network: string, value: unknown): string | null {
	const v = String(value || '').trim()
	if (!v) return null
	if (/^https?:\/\//i.test(v)) return v
	// "facebook.com/mitienda" o "mitienda.com" sin protocolo
	if (/^[\w.-]+\.[a-z]{2,}([/?#]|$)/i.test(v)) return `https://${v}`
	const handle = v.replace(/^@/, '')
	switch (network) {
		case 'telegram': return `https://t.me/${handle}`
		case 'whatsapp': {
			const digits = v.replace(/[^0-9]/g, '')
			return digits.length >= 8 ? `https://wa.me/${digits}` : null
		}
		case 'instagram': return `https://instagram.com/${handle}`
		case 'facebook': return `https://facebook.com/${handle}`
		case 'x': return `https://x.com/${handle}`
		default: return null
	}
}

/**
 * "$10.00" o "$10.00 – $15.00" para productos con variantes.
 *
 * @param min - Minimum effective price.
 * @param max - Maximum effective price.
 * @returns Human price or price range.
 */
export function formatPriceRange(min: number | string | null | undefined, max?: number | string | null): string {
	if (min == null) return ''
	if (max == null || Number(min) === Number(max)) return `$${Number(min).toFixed(2)}`
	return `$${Number(min).toFixed(2)} – $${Number(max).toFixed(2)}`
}

/**
 * Nombre de país en el idioma ACTIVO de i18next desde el código ISO-2. El
 * Intl.DisplayNames se construye perezosamente por idioma (call time, nunca a
 * nivel de módulo: el idioma puede cambiar en runtime).
 *
 * @param iso2 - Two-letter country code.
 * @returns Localized country name, or the code as fallback.
 */
// `Intl.DisplayNames` existe en Hermes pero NO en las libs de TS que configura
// el preset RN (es2020.intl queda fuera): forma mínima local del constructor.
type DisplayNamesLike = { of: (code: string) => string | undefined }
type IntlWithDisplayNames = { DisplayNames: new (locales: string[], options: { type: string }) => DisplayNamesLike }
let regionNames: DisplayNamesLike | null = null
let regionNamesLang: string | null = null
export function countryName(iso2: unknown): string {
	const code = String(iso2 || '').toUpperCase()
	if (!/^[A-Z]{2}$/.test(code)) return code
	const lang = i18n.language === 'en' ? 'en' : 'es'
	if (!regionNames || regionNamesLang !== lang) {
		try { regionNames = new (Intl as unknown as IntlWithDisplayNames).DisplayNames([lang], { type: 'region' }) } catch { regionNames = null }
		regionNamesLang = lang
	}
	try { return regionNames?.of(code) || code } catch { return code }
}

/**
 * Resumen legible de destinos de envío: "Cuba (LHA, MTZ), Estados Unidos".
 *
 * @param shipTo - `{ CC: null | [provincias] }` o null (todos).
 * @returns Summary line, or null when the product ships anywhere.
 */
export function shipToSummary(shipTo: ShipTo | null | undefined): string | null {
	if (shipTo == null) return null
	return Object.entries(shipTo).map(([cc, provs]) => {
		if (provs == null || !provs.length) return countryName(cc)
		return `${countryName(cc)} (${provs.join(', ')})`
	}).join(', ')
}
