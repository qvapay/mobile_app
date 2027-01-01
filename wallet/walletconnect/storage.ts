/**
 * El almacén que se le da al SDK de WalletConnect. Módulo PURO (el disco se inyecta).
 *
 * El SDK trae el suyo, pero llama a `multiGet` de AsyncStorage, que la versión 3 ya no
 * tiene: al leer sus sesiones fallaría. Este implementa lo que el SDK pide
 * (`IKeyValueStorage`) sobre una base de datos propia, separada de la de la app, y serializa
 * igual que el original (con `safe-json`, que conserva los enteros grandes).
 *
 * En esa misma base van dos marcas de la app (`qp:…`), que el SDK no ve:
 *
 * - `qp:owner`: la dirección EVM de la wallet que abrió las sesiones. Si la wallet de ahora
 *   es otra (se eliminó y se importó otra frase), lo guardado no es suyo y se vacía antes de
 *   arrancar: una sesión vieja no puede pedir firmas a una wallet distinta.
 * - `qp:sessions`: «hay sesiones». Con ella la app sabe, sin cargar el SDK, si tiene que
 *   arrancarlo al abrirse.
 */
import { safeJsonParse, safeJsonStringify } from '@walletconnect/safe-json'

/** Lo mínimo de AsyncStorage 3 que hace falta. */
export type WcStorageBackend = {
	getAllKeys(): Promise<string[]>
	getItem(key: string): Promise<string | null>
	getMany(keys: string[]): Promise<Record<string, string | null>>
	setItem(key: string, value: string): Promise<void>
	removeItem(key: string): Promise<void>
	clear(): Promise<void>
}

/** `IKeyValueStorage` de `@walletconnect/keyvaluestorage`. */
export type WcKeyValueStorage = {
	getKeys(): Promise<string[]>
	getEntries<T = unknown>(): Promise<[string, T][]>
	getItem<T = unknown>(key: string): Promise<T | undefined>
	setItem<T = unknown>(key: string, value: T): Promise<void>
	removeItem(key: string): Promise<void>
}

const MARKER_PREFIX = 'qp:'
export const OWNER_KEY = `${MARKER_PREFIX}owner`
export const SESSIONS_KEY = `${MARKER_PREFIX}sessions`

const isMarker = (key: string): boolean => key.startsWith(MARKER_PREFIX)

export const createWcStorage = (backend: WcStorageBackend): WcKeyValueStorage => ({
	getKeys: async () => (await backend.getAllKeys()).filter(key => !isMarker(key)),
	getEntries: async <T>() => {
		const keys = (await backend.getAllKeys()).filter(key => !isMarker(key))
		if (keys.length === 0) return []
		const values = await backend.getMany(keys)
		return keys.map(key => [key, safeJsonParse(values[key] ?? '') as T] as [string, T])
	},
	getItem: async <T>(key: string) => {
		if (isMarker(key)) return undefined
		const value = await backend.getItem(key)
		return value === null || value === undefined ? undefined : (safeJsonParse(value) as T)
	},
	setItem: async (key, value) => {
		// El SDK no escribe con ese prefijo; si lo hiciera, pisaría una marca de la app
		if (isMarker(key)) throw new Error('walletconnect storage: reserved key')
		await backend.setItem(key, safeJsonStringify(value))
	},
	removeItem: async key => {
		if (!isMarker(key)) await backend.removeItem(key)
	},
})

const sameAddress = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/**
 * ¿Hay que vaciar lo guardado antes de arrancar? Sí cuando lo abrió otra wallet. Sin marca
 * de dueño no hay nada que proteger (nunca se arrancó con una wallet) salvo que haya claves
 * del SDK: entonces quedaron de un arranque a medias y tampoco se confía en ellas.
 *
 * Con varias wallets se pasan las de todas: el almacén es uno y cada sesión dice de qué cuenta
 * es (`isSessionOf`), así que cambiar de wallet no lo vacía.
 */
export const needsWipe = (owner: string | null, evmAddress: string | readonly string[], hasSdkKeys: boolean): boolean =>
	owner ? !(typeof evmAddress === 'string' ? [evmAddress] : evmAddress).some(address => sameAddress(owner, address)) : hasSdkKeys

/** Lee las marcas. Nunca lanza: sin disco, como si no hubiera nada. */
export const readMarkers = async (backend: WcStorageBackend): Promise<{ owner: string | null, hasSessions: boolean, hasSdkKeys: boolean }> => {
	try {
		const keys = await backend.getAllKeys()
		const marks = await backend.getMany([OWNER_KEY, SESSIONS_KEY])
		return {
			owner: marks[OWNER_KEY] || null,
			hasSessions: marks[SESSIONS_KEY] === '1',
			hasSdkKeys: keys.some(key => !isMarker(key)),
		}
	} catch {
		return { owner: null, hasSessions: false, hasSdkKeys: false }
	}
}
