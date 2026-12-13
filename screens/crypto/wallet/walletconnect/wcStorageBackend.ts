/**
 * El disco de WalletConnect: una base de AsyncStorage propia, separada de la de la app.
 * Vaciarla (al eliminar la wallet o apagarse la función) no toca nada más.
 */
import { createAsyncStorage } from '@react-native-async-storage/async-storage'

import { OWNER_KEY, SESSIONS_KEY, readMarkers, type WcStorageBackend } from '../../../../wallet/walletconnect/storage'

let backend: WcStorageBackend | null = null

export const wcBackend = (): WcStorageBackend => {
	if (!backend) backend = createAsyncStorage('walletconnect') as unknown as WcStorageBackend
	return backend
}

export const readWcMarkers = () => readMarkers(wcBackend())

/** Anota de quién son las sesiones. Nunca lanza. */
export const writeWcOwner = async (evmAddress: string): Promise<void> => {
	try {
		await wcBackend().setItem(OWNER_KEY, evmAddress)
	} catch {}
}

/** Anota si hay sesiones, para saber al abrir la app si hay que arrancar el SDK. Nunca lanza. */
export const writeWcHasSessions = async (has: boolean): Promise<void> => {
	try {
		if (has) await wcBackend().setItem(SESSIONS_KEY, '1')
		else await wcBackend().removeItem(SESSIONS_KEY)
	} catch {}
}

/** Lo borra todo: sesiones, claves de emparejamiento y marcas. @returns false si el disco no dejó. */
export const wipeWcStorage = async (): Promise<boolean> => {
	try {
		await wcBackend().clear()
		return true
	} catch {
		return false
	}
}
