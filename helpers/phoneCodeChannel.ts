/**
 * Por dónde salió el código de verificación del teléfono, según la respuesta
 * de `POST /user/verify/phone` con `verify: false`. PURO.
 *
 * El backend manda `channel: 'telegram' | 'whatsapp'` y `reused: true` cuando
 * el código anterior sigue valiendo y no envió otro. Antes la app decía siempre
 * «Código enviado por Telegram», también cuando llegaba por WhatsApp o no se
 * había enviado nada nuevo, y la gente lo buscaba donde no estaba.
 */
export type PhoneCodeChannel = 'telegram' | 'whatsapp' | 'reused'

/**
 * @param data - Cuerpo de la respuesta (forma libre).
 * @returns El canal a anunciar; Telegram si la respuesta no lo dice (backend viejo).
 */
export function phoneCodeChannel(data: unknown): PhoneCodeChannel {
	const body = (data && typeof data === 'object' ? data : {}) as { channel?: unknown, reused?: unknown }
	if (body.reused === true) return 'reused'
	if (body.channel === 'whatsapp') return 'whatsapp'
	return 'telegram'
}
