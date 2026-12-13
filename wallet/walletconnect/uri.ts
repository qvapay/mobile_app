/**
 * El enlace de emparejamiento de WalletConnect (`wc:…`). Módulo PURO.
 *
 * Es lo que lleva el QR de una dApp: `wc:<tema>@2?relay-protocol=irn&symKey=<clave>`. Llega
 * de fuera (una cámara, el portapapeles, un enlace que abre la app), así que se comprueba su
 * forma exacta antes de dárselo al SDK: lo que no sea un emparejamiento de la versión 2 por
 * el relé de WalletConnect no pasa.
 */

/** Un QR de WalletConnect ronda los 200-400 caracteres; con `methods` y demás, bastante menos que esto. */
export const MAX_WC_URI_LENGTH = 2048

export type WcUriProblem =
	/** No empieza por `wc:`. */
	| 'not-wc'
	/** WalletConnect v1, apagado en 2023. */
	| 'v1'
	| 'malformed'
	/** Trae su caducidad y ya pasó. */
	| 'expired'

export type ParsedWcUri =
	| { ok: true, uri: string, topic: string, expiresAt: number | null }
	| { ok: false, problem: WcUriProblem }

const HEX_64 = /^[0-9a-f]{64}$/

/**
 * @param raw  Lo escaneado o pegado.
 * @param nowMs Reloj, para la caducidad.
 */
export const parseWcUri = (raw: unknown, nowMs: number): ParsedWcUri => {
	if (typeof raw !== 'string') return { ok: false, problem: 'not-wc' }
	const uri = raw.trim()
	if (!/^wc:/i.test(uri)) return { ok: false, problem: 'not-wc' }
	if (uri.length > MAX_WC_URI_LENGTH || /\s/.test(uri)) return { ok: false, problem: 'malformed' }

	const match = /^wc:([^@?]+)@(\d+)(?:\?(.*))?$/i.exec(uri)
	if (!match) return { ok: false, problem: 'malformed' }
	const [, topic, version, query = ''] = match
	if (version === '1') return { ok: false, problem: 'v1' }
	if (version !== '2' || !HEX_64.test(topic)) return { ok: false, problem: 'malformed' }

	const params = new Map<string, string>()
	for (const pair of query.split('&')) {
		if (!pair) continue
		const at = pair.indexOf('=')
		const key = at === -1 ? pair : pair.slice(0, at)
		// Un parámetro repetido es ambiguo: quien lo lee primero y quien lo lee último verían cosas distintas
		if (params.has(key)) return { ok: false, problem: 'malformed' }
		params.set(key, at === -1 ? '' : pair.slice(at + 1))
	}
	if (params.get('relay-protocol') !== 'irn') return { ok: false, problem: 'malformed' }
	if (!HEX_64.test(params.get('symKey') ?? '')) return { ok: false, problem: 'malformed' }

	let expiresAt: number | null = null
	const expiry = params.get('expiryTimestamp')
	if (expiry !== undefined) {
		if (!/^\d{9,11}$/.test(expiry)) return { ok: false, problem: 'malformed' }
		expiresAt = Number(expiry) * 1000
		if (expiresAt <= nowMs) return { ok: false, problem: 'expired' }
	}
	return { ok: true, uri, topic, expiresAt }
}
