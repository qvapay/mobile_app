/**
 * Una sesión de WalletConnect, lista para pintar. Módulo PURO.
 *
 * Todo lo que describe a la dApp (nombre, descripción, icono, URL) lo escribe ella, y llega
 * a pantallas de confianza: la de conectar, la de firmar y la lista de conexiones. Se sanea
 * aquí, una vez: sin caracteres de control ni de dirección de texto (con ellos un nombre se
 * lee al revés de como es), con longitud acotada, y el icono solo si es https.
 */
import { hostOf } from './policy'

/** Controles C0/C1, marcas de dirección (bidi), espacios de ancho cero y BOM. */
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g

/** Texto de una dApp, saneado y acotado. Vacío si no era texto. */
export const cleanText = (value: unknown, max: number): string => {
	if (typeof value !== 'string') return ''
	return value.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim().slice(0, max)
}

const MAX_NAME = 60
const MAX_DESCRIPTION = 160
const MAX_URL = 300

/** Metadatos de una dApp tal como los manda. */
export type PeerMetadataLike = {
	name?: unknown
	description?: unknown
	url?: unknown
	icons?: unknown
	redirect?: { native?: unknown, universal?: unknown } | null
} | null | undefined

export type PeerView = {
	/** Nombre que la dApp dice tener. Nunca el titular de una pantalla: eso es `host`. */
	name: string
	description: string
	/** Host https declarado, o null. */
	host: string | null
	/** URL declarada si es https, o null. */
	url: string | null
	/** Primer icono https, o null. */
	icon: string | null
}

const httpsUrl = (value: unknown): string | null =>
	typeof value === 'string' && value.length <= MAX_URL && hostOf(value) ? value.trim() : null

export const peerView = (metadata: PeerMetadataLike): PeerView => {
	const url = httpsUrl(metadata?.url)
	const icons = Array.isArray(metadata?.icons) ? metadata.icons : []
	return {
		name: cleanText(metadata?.name, MAX_NAME),
		description: cleanText(metadata?.description, MAX_DESCRIPTION),
		host: hostOf(url),
		url,
		// SVG fuera: FastImage no los pinta, y un `data:` o un http no son de fiar
		icon: icons.map(httpsUrl).find((icon): icon is string => icon !== null && !/\.svg(\?|$)/i.test(icon)) ?? null,
	}
}

/** Forma mínima de una sesión del SDK. */
export type SessionLike = {
	topic: string
	/** Segundos. */
	expiry: number
	peer: { metadata?: PeerMetadataLike }
	namespaces: Record<string, { accounts?: unknown, methods?: unknown } | undefined>
}

export type SessionView = {
	topic: string
	peer: PeerView
	/** CAIP-2 de las redes aprobadas. */
	chains: string[]
	/** Cuentas CAIP-10 aprobadas. */
	accounts: string[]
	methods: string[]
	expiresAt: number
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [])

export const sessionView = (session: SessionLike): SessionView => {
	const accounts = Object.values(session.namespaces ?? {}).flatMap(ns => strings(ns?.accounts))
	return {
		topic: session.topic,
		peer: peerView(session.peer?.metadata),
		chains: [...new Set(accounts.map(account => account.split(':').slice(0, 2).join(':')))],
		accounts,
		methods: [...new Set(Object.values(session.namespaces ?? {}).flatMap(ns => strings(ns?.methods)))],
		expiresAt: session.expiry * 1000,
	}
}

/** ¿Aprobó esta sesión la cuenta EVM `evm`? Con varias wallets, una dApp solo habla con la que se conectó. */
export const isSessionOf = (view: Pick<SessionView, 'accounts'>, evm: string | null | undefined): boolean =>
	!!evm && view.accounts.some(account => account.startsWith('eip155:') && account.toLowerCase().endsWith(`:${evm.toLowerCase()}`))

/** Esquemas con los que nunca se vuelve a una dApp: los propios y los que ejecutan o leen algo. */
const FORBIDDEN_SCHEMES = /^(qvapay|javascript|data|file|intent|content|about|blob|vbscript):/i

/**
 * A dónde volver cuando la dApp abrió la wallet con un enlace: su esquema propio o su
 * enlace universal https. Null si no declara ninguno que valga.
 */
export const redirectTarget = (metadata: PeerMetadataLike): string | null => {
	const native = metadata?.redirect?.native
	if (typeof native === 'string' && native.length <= MAX_URL && /^[a-z][a-z0-9+.-]{1,31}:/i.test(native) && !FORBIDDEN_SCHEMES.test(native) && !/\s/.test(native)) return native
	return httpsUrl(metadata?.redirect?.universal)
}
