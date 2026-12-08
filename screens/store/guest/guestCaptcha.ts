import { isAllowedOrigin, isBenignInternalUrl } from '../../../miniapps/protocol'
import type { GuestSource } from '../../../types/domain'

/**
 * Captcha de la compra sin cuenta. Turnstile no corre en código nativo: la app abre la página
 * `/captcha` de qpweb en un WebView y esta le devuelve el token con `postMessage`
 * (`components/guest-store/CaptchaBridge.tsx` de qpweb). PURO: lo usa la hoja y los tests.
 */

/** Origen de la página del captcha. Solo de aquí se aceptan mensajes. */
export const CAPTCHA_ORIGIN = 'https://www.qvapay.com'

/** Turnstile pinta su widget en un iframe de Cloudflare: es el único otro origen que puede cargar. */
const FRAME_ORIGINS = [CAPTCHA_ORIGIN, 'https://challenges.cloudflare.com'] as const

/** Sin token a los 30 s se ofrece reintentar o comprar en la web: la página no avisa si se queda colgada. */
export const CAPTCHA_TIMEOUT_MS = 30_000

/**
 * URL de la página del captcha.
 *
 * @param opts - `dark`: tema de la app; `lang`: idioma de la página.
 * @returns URL absoluta.
 */
export function captchaUrl({ dark, lang }: { dark: boolean, lang: 'es' | 'en' | 'pt' }): string {
	return `${CAPTCHA_ORIGIN}/captcha?theme=${dark ? 'dark' : 'light'}&lang=${lang}`
}

export type CaptchaMessage = { type: 'token', token: string } | { type: 'error', error: string }

/**
 * Lee un mensaje del WebView. Solo vale si llega de la página del captcha (por su URL) y con
 * la forma del puente; cualquier otro se ignora.
 *
 * @param data - `nativeEvent.data`.
 * @param url - `nativeEvent.url` (la página que lo mandó).
 * @returns El mensaje, o null.
 */
export function parseCaptchaMessage(data: unknown, url: unknown): CaptchaMessage | null {
	if (!isAllowedOrigin(url, [CAPTCHA_ORIGIN])) return null
	let parsed: unknown
	try { parsed = JSON.parse(String(data ?? '')) } catch { return null }
	if (!parsed || typeof parsed !== 'object') return null
	const message = parsed as Record<string, unknown>
	if (message.source !== 'qvapay-captcha') return null
	if (message.type === 'token' && typeof message.token === 'string' && message.token.length > 0 && message.token.length <= 4096) {
		return { type: 'token', token: message.token }
	}
	if (message.type === 'error') return { type: 'error', error: String(message.error ?? 'unknown') }
	return null
}

/**
 * Qué hacer con una navegación del WebView del captcha: la página y el iframe de Turnstile
 * cargan dentro; un enlace (los de privacidad del widget) va al navegador si es del marco
 * principal; el resto no carga.
 *
 * @param request - `url` e `isTopFrame` de `onShouldStartLoadWithRequest`.
 * @returns `allow`, `external` o `block`.
 */
export function captchaNavigation({ url, isTopFrame }: { url: string, isTopFrame?: boolean }): 'allow' | 'external' | 'block' {
	if (isBenignInternalUrl(url)) return 'allow'
	if (isTopFrame === false) return isAllowedOrigin(url, FRAME_ORIGINS) ? 'allow' : 'block'
	if (isAllowedOrigin(url, [CAPTCHA_ORIGIN]) && /^https:\/\/www\.qvapay\.com\/captcha(?:[?#]|$)/.test(url)) return 'allow'
	return /^https:\/\//i.test(url) ? 'external' : 'block'
}

/**
 * Salida a la web cuando el captcha no carga en la app: el mismo producto en el formulario de
 * pedido de qpweb.
 *
 * @returns URL de la web.
 */
export function guestWebOrderUrl({ source, country, brand }: { source: GuestSource, country?: string | null, brand?: string | null }): string {
	const params = [`source=${encodeURIComponent(source)}`]
	if (country) params.push(`country=${encodeURIComponent(country.toUpperCase())}`)
	if (brand) params.push(`brand=${encodeURIComponent(brand)}`)
	return `${CAPTCHA_ORIGIN}/order/new?${params.join('&')}`
}
