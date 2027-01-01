/**
 * Fusión del historial on-chain con lo ya guardado en disco. Módulo PURO.
 *
 * El historial se sincroniza "por ancla": se pide la página más reciente y
 * se para en cuanto aparece un hash ya conocido — lo anterior a ese punto ya
 * lo tenemos. Las páginas se fusionan por hash (un movimiento pendiente que
 * vuelve confirmado se reemplaza) y se ordenan por tiempo desc.
 */
import type { WalletTx } from '../types/domain'

/** Tope de movimientos que van a DISCO por activo. En memoria no hay: bajando se llega hasta donde dé la red. */
export const HISTORY_CACHE_MAX_ITEMS = 500

/** Cuántas páginas hacia lo nuevo se encadenan como máximo en una sincronización. */
export const HISTORY_SYNC_MAX_PAGES = 5

export type HistoryCache = {
	/** Más reciente primero, sin hashes repetidos (varios eventos de una misma tx se distinguen por hash+índice, ver `txKey`). */
	items: WalletTx[]
	/** Cursor para seguir hacia lo ANTIGUO; null = ya se llegó al final. */
	olderCursor: string | null
	/** true cuando alguna carga llegó al final (olderCursor null por agotamiento, no por no haber pedido nunca). */
	complete: boolean
	updatedAt: number
}

export const emptyHistoryCache = (): HistoryCache => ({ items: [], olderCursor: null, complete: false, updatedAt: 0 })

/**
 * Clave de deduplicación. Varias transferencias de token en una misma tx
 * comparten hash (el proxy lo advierte): se distingue por contraparte y
 * cantidad para no fundirlas en una.
 */
export const txKey = (tx: WalletTx): string => `${tx.hash}:${tx.direction}:${tx.from ?? ''}:${tx.to ?? ''}:${tx.amount}:${tx.kind ?? 'transfer'}`

const sortDesc = (items: WalletTx[]): WalletTx[] => items.slice().sort((a, b) => b.time - a.time)

/** Une páginas nuevas con lo guardado: lo nuevo pisa (estado pendiente → confirmado), orden desc. */
export const mergeHistory = (existing: WalletTx[], incoming: WalletTx[]): WalletTx[] => {
	const byKey = new Map<string, WalletTx>()
	for (const tx of existing) byKey.set(txKey(tx), tx)
	for (const tx of incoming) byKey.set(txKey(tx), tx)
	return sortDesc([...byKey.values()])
}

/**
 * Copia que va a disco: como mucho `HISTORY_CACHE_MAX_ITEMS`. Si el cursor es el hash del último
 * movimiento (Bitcoin, Solana), el de la cola recortada sigue detrás de lo guardado. Si no, se
 * deja la lista entera: recortar y conservar el cursor viejo saltaría lo de en medio.
 */
export const historyCacheForDisk = (cache: HistoryCache): HistoryCache => {
	if (cache.items.length <= HISTORY_CACHE_MAX_ITEMS) return cache
	const lastFull = cache.items[cache.items.length - 1]
	const items = cache.items.slice(0, HISTORY_CACHE_MAX_ITEMS)
	const lastKept = items[items.length - 1]
	if (lastFull && lastKept && cache.olderCursor === lastFull.hash) {
		return { items, olderCursor: lastKept.hash, complete: false, updatedAt: cache.updatedAt }
	}
	return cache
}

/** ¿La página trae algún movimiento que ya está guardado? (= alcanzamos el ancla). */
export const overlapsCache = (cache: HistoryCache, page: WalletTx[]): boolean => {
	if (cache.items.length === 0) return false
	const known = new Set(cache.items.map(txKey))
	return page.some(tx => known.has(txKey(tx)))
}

/**
 * Aplica una sincronización hacia lo NUEVO. `pages` son las páginas pedidas
 * desde la más reciente hasta parar (por ancla, por fin de datos o por tope).
 * Si la caché estaba vacía, el cursor de la última página pasa a ser el
 * cursor hacia lo antiguo; si ya había historial, el cursor antiguo se
 * conserva (lo nuevo no cambia dónde seguir hacia atrás). Si lo nuevo no llega a tocar lo
 * guardado y aún había más en medio, se conservan los movimientos guardados y el cursor pasa
 * al de la última página pedida: «cargar más» rellena el hueco. Una página vacía con cursor
 * no demuestra que lo guardado sea inalcanzable.
 */
export const applyNewerPages = (cache: HistoryCache, pages: Array<{ items: WalletTx[], next_cursor: string | null }>, now: number): HistoryCache => {
	const incoming = pages.flatMap(page => page.items)
	const last = pages[pages.length - 1]
	const wasEmpty = cache.items.length === 0
	const disconnected = !wasEmpty && !!last?.next_cursor && !overlapsCache(cache, incoming)
	const olderCursor = wasEmpty || disconnected ? (last?.next_cursor ?? null) : cache.olderCursor
	const complete = wasEmpty || disconnected ? !!last && last.next_cursor === null : cache.complete
	return { items: mergeHistory(cache.items, incoming), olderCursor, complete, updatedAt: now }
}

/** Aplica una página hacia lo ANTIGUO (scroll): añade y avanza el cursor. */
export const applyOlderPage = (cache: HistoryCache, page: { items: WalletTx[], next_cursor: string | null }, now: number): HistoryCache => ({
	items: mergeHistory(cache.items, page.items),
	olderCursor: page.next_cursor,
	complete: page.next_cursor === null,
	updatedAt: now,
})

/**
 * Historial de Solana guardado antes de 2027: el servidor leía de un nodo que solo guarda un día y
 * daba la lista por terminada ahí, a veces con un hueco en medio. Se vuelve a recorrer desde lo más
 * nuevo que hay guardado (en Solana el cursor es la firma de una tx); lo repetido se funde solo.
 */
export const reopenSolanaHistory = (cache: HistoryCache): HistoryCache => (
	cache.items.length === 0 ? emptyHistoryCache() : { ...cache, olderCursor: cache.items[0].hash, complete: false }
)
