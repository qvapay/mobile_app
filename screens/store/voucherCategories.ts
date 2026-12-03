import type { IconName } from '../../ui/icons/map'

/**
 * Icono de línea por categoría de gift cards. Las claves son las de `VOUCHER_CATEGORIES` de
 * qpweb (`scripts/voucher-categories.ts`); el backend manda además un emoji que la app ya no
 * pinta (sin emojis como icono). Una categoría nueva cae en `tag` hasta que se añada aquí.
 */
const VOUCHER_CATEGORY_ICONS: Record<string, IconName> = {
	GAMING: 'gamepad',
	STREAMING: 'play',
	RETAIL: 'bag-shopping',
	FOOD: 'bell-concierge',
	MOBILE: 'mobile-screen',
	TRAVEL: 'earth-americas',
	FASHION: 'tag',
	OTHER: 'gift',
}

/**
 * @param key - Clave de la categoría tal como llega de `?categories`.
 * @returns El icono de la categoría.
 */
export const voucherCategoryIcon = (key: string | null | undefined): IconName =>
	VOUCHER_CATEGORY_ICONS[(key ?? '').toUpperCase()] ?? 'tag'
