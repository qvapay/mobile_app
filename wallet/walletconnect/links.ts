/**
 * Enlaces que abren la app por WalletConnect. Módulo PURO.
 *
 * Una dApp en el móvil no enseña un QR: abre la wallet con un enlace. Hay tres formas:
 *
 * - `qvapay://wc?uri=wc%3A…`: emparejar (la dApp eligió QvaPay en su lista de wallets).
 * - `wc:…` a secas: lo mismo, cuando el sistema reparte el esquema `wc`.
 * - `qvapay://wc` o `qvapay://wc?requestId=…&sessionTopic=…`: no trae nada que emparejar. La
 *   dApp mandó una solicitud por una sesión ya abierta y solo trae la app al frente.
 *
 * React Navigation no sabe nada de estos enlaces (`linking.ts` los filtra): los trata el
 * anfitrión de WalletConnect, con sesión de QvaPay y sin ella.
 */

export type WalletConnectLink =
	| { kind: 'pair', uri: string }
	/** Sin nada que emparejar: hay (o habrá) una solicitud esperando. */
	| { kind: 'wake', sessionTopic: string | null }

const PREFIXES = ['qvapay://wc', 'https://qvapay.com/wc', 'https://www.qvapay.com/wc']

/** Lo que sigue a `…/wc`, o null si la URL no es un enlace de WalletConnect a la app. */
const tailOf = (url: string): string | null => {
	const lower = url.toLowerCase()
	for (const prefix of PREFIXES) {
		if (!lower.startsWith(prefix)) continue
		const tail = url.slice(prefix.length)
		// `qvapay://wcabc` o `/wc-otra-cosa` no son este enlace
		if (tail === '' || tail === '/' || tail.startsWith('?') || tail.startsWith('/?')) return tail.replace(/^\//, '')
	}
	return null
}

/** ¿Es un enlace de WalletConnect? Lo usa el filtro de `linking.ts`. */
export const isWalletConnectLink = (url: unknown): boolean =>
	typeof url === 'string' && (/^wc:/i.test(url.trim()) || tailOf(url.trim()) !== null)

/**
 * El `wc:` que viaja en `uri=`. Se toma TODO lo que sigue a `uri=`: hay dApps que no lo
 * codifican, y entonces sus `&symKey=…` parecen parámetros del enlace de fuera. Codificado
 * una o dos veces (hay quien lo codifica dos), se decodifica hasta que vuelve a ser `wc:`.
 */
const embeddedUri = (query: string): string | null => {
	const at = query.search(/(^|[?&])uri=/i)
	if (at === -1) return null
	let value = query.slice(query.indexOf('=', at) + 1)
	for (let pass = 0; pass < 3 && /^wc%/i.test(value); pass++) {
		try {
			value = decodeURIComponent(value)
		} catch {
			return null
		}
	}
	return /^wc:/i.test(value) ? value : null
}

const HEX_64 = /^[0-9a-f]{64}$/

/** @returns null si la URL no es de WalletConnect. Lo que devuelve como `uri` aún pasa por `parseWcUri`. */
export const parseWalletConnectLink = (url: unknown): WalletConnectLink | null => {
	if (typeof url !== 'string') return null
	const text = url.trim()
	if (/^wc:/i.test(text)) return { kind: 'pair', uri: text }

	const tail = tailOf(text)
	if (tail === null) return null
	const uri = embeddedUri(tail)
	if (uri) return { kind: 'pair', uri }

	const topic = /[?&]sessionTopic=([0-9a-f]+)/i.exec(tail)?.[1]?.toLowerCase() ?? ''
	return { kind: 'wake', sessionTopic: HEX_64.test(topic) ? topic : null }
}
