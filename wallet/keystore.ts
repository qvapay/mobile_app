/**
 * Almacenamiento del mnemonic de la wallet self-custody. ÚNICO archivo de
 * `wallet/` autorizado a tocar react-native (Keychain).
 *
 * Decisiones de seguridad (threat model del plan crypto — NO cambiar a la ligera):
 * - Servicio propio `com.qvapay.wallet`, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`
 *   (nunca sincroniza a iCloud/backups) y **SIN access control biométrico a
 *   nivel Keychain**: el patrón de `getBiometricCredentials` (api/client.ts)
 *   BORRA la entrada cuando el access control se invalida al re-enrolar
 *   huellas — con credenciales de login es una molestia, con una seed es
 *   pérdida de fondos. El gate biométrico/PIN vive en capa de app
 *   (AppLockContext / usePinEntry) antes de llamar a `getWalletMnemonic`.
 * - NINGÚN catch de este módulo borra la entrada. Borrar la seed exige el
 *   flujo explícito "Eliminar wallet" (re-confirmación de backup mediante).
 * - El logout NO pasa por aquí: la seed sobrevive a `clearAuthData`.
 * - Una seed NUNCA se pisa en silencio: `setWalletMnemonic` se niega si ya hay
 *   una entrada (o si no puede comprobarlo), salvo que quien llama pida
 *   `overwrite` — y solo lo pide «Restaurar», tras comprobar que la frase es
 *   la de la MISMA wallet.
 * - «¿Hay seed?» tiene tres respuestas, no dos (`walletSeedEntry`): sí, no y
 *   «no lo sé». Tratar el «no lo sé» como «no» es lo que dejaba crear una
 *   wallet encima de otra.
 * - Varias wallets = una entrada por wallet, nunca una entrada con todas: escribir o borrar
 *   una no toca las demás. La primera (`main`) conserva los servicios de cuando solo había
 *   una, sin migrar ni reescribir su seed; las demás llevan su id detrás. La cuenta de la
 *   entrada dice qué guarda: `mnemonic`, o `key:<familia>` para una clave privada importada.
 */
import * as Keychain from 'react-native-keychain'

import { authenticateBiometricMarker, disableBiometricMarker, enableBiometricMarker, hasBiometricMarker } from '../helpers/biometricMarker'
import { parseLnIdentity } from './lightning/lightningModel'
import type { LnIdentity } from './lightning/lightningModel'
import { getActiveWallet, MAIN_WALLET_ID } from './activeWallet'
import type { WalletSource } from './activeWallet'
import type { KeyFamily } from './derive'
import { KEY_FAMILIES } from './privateKey'

const WALLET_SERVICE = 'com.qvapay.wallet'
const WALLET_ACCOUNT = 'mnemonic'
const KEY_ACCOUNT_PREFIX = 'key:'

/** El servicio de Keychain de UNA wallet: el de siempre para la primera, con su id para las demás. */
const serviceOf = (service: string, id: string): string => (id === MAIN_WALLET_ID ? service : `${service}.${id}`)

/**
 * ¿Hay una entrada de seed en el Keychain? Sin leer el secreto.
 * - `present`: hay una. OJO: que exista no dice que se deje leer (en Android, tras pasar
 *   de un teléfono a otro, viajan los datos cifrados pero no la clave que los descifra).
 * - `absent`: el Keychain CONFIRMA que no hay. Único estado en el que se puede crear o importar.
 * - `unknown`: el Keychain no respondió. No se sabe; quien decide tiene que ser conservador.
 */
export type SeedEntry = 'present' | 'absent' | 'unknown'

export const walletSeedEntry = async (id: string = MAIN_WALLET_ID): Promise<SeedEntry> => {
	try {
		return (await Keychain.hasGenericPassword({ service: serviceOf(WALLET_SERVICE, id) })) === true ? 'present' : 'absent'
	} catch {
		return 'unknown'
	}
}

/**
 * Ids de las wallets que hay en el Keychain además de la primera. La lista con sus nombres vive
 * en AsyncStorage, que se puede perder (iOS conserva el Keychain al reinstalar): esto permite
 * reencontrarlas en vez de dejar sus llaves huérfanas.
 *
 * @returns null si el Keychain no respondió.
 */
export const listExtraWalletIds = async (): Promise<string[] | null> => {
	try {
		const prefix = `${WALLET_SERVICE}.`
		const services = await Keychain.getAllGenericPasswordServices({ skipUIAuth: true })
		const ids = [...new Set(services.filter(service => service.startsWith(prefix)).map(service => service.slice(prefix.length)))]
		// En Android la lista sale de las claves del Keystore, que pueden sobrevivir a su entrada
		const entries = await Promise.all(ids.map(id => walletSeedEntry(id)))
		return ids.filter((_, index) => entries[index] !== 'absent')
	} catch {
		return null
	}
}

/** ¿Hay ALGUNA wallet en el teléfono? Lo pregunta el bloqueo antes de dejar quitar el PIN. */
export const anyWalletEntry = async (): Promise<SeedEntry> => {
	const main = await walletSeedEntry()
	if (main === 'present') return 'present'
	const extra = await listExtraWalletIds()
	if (extra?.length) return 'present'
	return extra === null ? 'unknown' : main
}

const storeSecret = async (account: string, secret: string, id: string, overwrite: boolean): Promise<boolean> => {
	if (!overwrite && (await walletSeedEntry(id)) !== 'absent') return false
	const service = serviceOf(WALLET_SERVICE, id)
	try {
		await Keychain.setGenericPassword(account, secret, {
			service,
			accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
		})
		const readBack = await Keychain.getGenericPassword({ service })
		return readBack !== false && readBack.password === secret
	} catch {
		return false
	}
}

/**
 * Guarda el mnemonic. Verifica leyendo de vuelta: un write silenciosamente
 * fallido aquí significaría mostrar direcciones de una seed no persistida.
 *
 * Se NIEGA a escribir si ya hay una entrada (o si no puede saberlo): pisar una seed es
 * perder una wallet. `overwrite` es solo para «Restaurar», que antes ha comprobado que la
 * frase da las mismas direcciones que la wallet cuya seed no se dejaba leer.
 *
 * @returns true solo si quedó guardado y verificado.
 */
export const setWalletMnemonic = (mnemonic: string, { overwrite = false, id = MAIN_WALLET_ID }: { overwrite?: boolean, id?: string } = {}): Promise<boolean> =>
	storeSecret(WALLET_ACCOUNT, mnemonic, id, overwrite)

/** Guarda una clave privada importada (hex de 32 bytes), con las mismas reglas que una seed. */
export const setWalletPrivateKey = (hex: string, family: KeyFamily, { overwrite = false, id }: { overwrite?: boolean, id: string }): Promise<boolean> =>
	storeSecret(`${KEY_ACCOUNT_PREFIX}${family}`, hex, id, overwrite)

/** Lo que guarda una wallet: su frase, o su clave privada (hex) y de qué familia es. */
export type WalletSecret = { source: WalletSource, secret: string }

/** Igual que `getWalletMnemonic` (solo tras el PIN, sin retenerlo), para cualquier wallet. */
export const readWalletSecret = async (id: string): Promise<WalletSecret | null> => {
	try {
		const stored = await Keychain.getGenericPassword({ service: serviceOf(WALLET_SERVICE, id) })
		if (!stored) return null
		if (!stored.username?.startsWith(KEY_ACCOUNT_PREFIX)) return { source: 'mnemonic', secret: stored.password }
		const family = KEY_FAMILIES.find(candidate => stored.username === `${KEY_ACCOUNT_PREFIX}${candidate}`)
		return family ? { source: family, secret: stored.password } : null
	} catch {
		return null
	}
}

/**
 * Lee el mnemonic. Llamar SOLO tras el gate de AppLock (firmar, mostrar
 * backup, export) y no retener el valor devuelto más allá del uso inmediato.
 *
 * @returns El mnemonic, o null si no hay wallet o el read falló (un fallo de
 * lectura NUNCA borra nada: reintentar es seguro).
 */
export const getWalletMnemonic = async (id: string = MAIN_WALLET_ID): Promise<string | null> => {
	const stored = await readWalletSecret(id)
	return stored?.source === 'mnemonic' ? stored.secret : null
}

/**
 * Borra la seed (o la clave privada) de una wallet. SOLO para el flujo explícito "Eliminar wallet" — jamás
 * llamarlo desde manejo de errores ni desde el logout.
 *
 * @returns true solo si el Keychain CONFIRMA después que ya no hay seed. Lo que devuelve
 * el borrado no basta: si la seed sigue ahí, la wallet no está eliminada.
 */
export const removeWalletMnemonic = async (id: string = MAIN_WALLET_ID): Promise<boolean> => {
	try {
		await Keychain.resetGenericPassword({ service: serviceOf(WALLET_SERVICE, id) })
	} catch { /* decide la comprobación de abajo */ }
	return (await walletSeedEntry(id)) === 'absent'
}

// ---------------------------------------------------------------------------
// Testigo: «la seed de ESTA dirección se pudo leer en ESTE teléfono»
// ---------------------------------------------------------------------------

/**
 * Entrada aparte, sin nada secreto: la dirección (pública) de la seed o clave que se guardó o
 * se leyó bien en este teléfono. Sirve para no tener que descifrar la seed en cada arranque
 * solo para saber si las llaves siguen aquí: si el testigo se deja leer y coincide con la
 * metadata, las claves del Keystore de la app están intactas. Tras pasar de un teléfono a
 * otro en Android no se puede leer (viajó cifrado, sin su clave) y entonces sí se comprueba
 * la seed de verdad.
 */
const WALLET_CHECK_SERVICE = 'com.qvapay.walletcheck'

/** @returns El testigo, o null si no hay o no se deja leer (da igual: en ambos casos toca comprobar la seed). */
export const getWalletCheck = async (id: string = MAIN_WALLET_ID): Promise<string | null> => {
	try {
		const stored = await Keychain.getGenericPassword({ service: serviceOf(WALLET_CHECK_SERVICE, id) })
		return stored ? stored.password : null
	} catch {
		return null
	}
}

export const setWalletCheck = async (address: string, id: string = MAIN_WALLET_ID): Promise<boolean> => {
	try {
		await Keychain.setGenericPassword('check', address.toLowerCase(), {
			service: serviceOf(WALLET_CHECK_SERVICE, id),
			accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
		})
		return true
	} catch {
		return false
	}
}

/** Solo desde "Eliminar wallet". */
export const removeWalletCheck = async (id: string = MAIN_WALLET_ID): Promise<void> => {
	try { await Keychain.resetGenericPassword({ service: serviceOf(WALLET_CHECK_SERVICE, id) }) } catch { }
}

// ---------------------------------------------------------------------------
// Biometría PROPIA de la wallet (independiente del login)
// ---------------------------------------------------------------------------

/**
 * Marcador biométrico de la wallet (helpers/biometricMarker con servicio
 * propio). La seed sigue SIN access control (regla 2): un re-enrolamiento
 * solo invalida el marcador; se vuelve al PIN y se recrea después.
 */
const WALLET_BIO_SERVICE = 'com.qvapay.walletbio'

export const hasWalletBiometrics = (): Promise<boolean> => hasBiometricMarker(WALLET_BIO_SERVICE)
export const enableWalletBiometrics = (): Promise<boolean> => enableBiometricMarker(WALLET_BIO_SERVICE)
export const disableWalletBiometrics = (): Promise<void> => disableBiometricMarker(WALLET_BIO_SERVICE)
export const authenticateWalletBiometrics = (promptTitle: string): Promise<boolean> => authenticateBiometricMarker(WALLET_BIO_SERVICE, promptTitle)

// ---------------------------------------------------------------------------
// ID de wallet (intercambio sin cuenta QvaPay)
// ---------------------------------------------------------------------------

/**
 * 32 bytes aleatorios que identifican ESTA wallet ante `/wallet/exchange` cuando no hay sesión
 * (cabecera `X-QvaPay-Wallet-Id`; el backend solo guarda su sha256 como dueño de cotizaciones
 * y operaciones). No deriva de la seed ni es PII: es una capacidad — quien no lo tiene no ve
 * ni toca los intercambios de esta wallet. Se crea perezosamente en el primer uso (cubre
 * wallets anteriores a esto) y se borra con "Eliminar wallet": una wallet nueva no hereda el
 * historial de la anterior.
 */
const WALLET_ID_SERVICE = 'com.qvapay.walletid'
const WALLET_ID_RE = /^[0-9a-f]{64}$/

const walletIdPromises = new Map<string, Promise<string | null>>()

const randomHex32 = (): string | null => {
	const cryptoGlobal = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto
	if (!cryptoGlobal?.getRandomValues) return null
	return Array.from(cryptoGlobal.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
}

const loadOrCreateWalletId = async (id: string): Promise<string | null> => {
	try {
		const stored = await Keychain.getGenericPassword({ service: serviceOf(WALLET_ID_SERVICE, id) })
		if (stored && WALLET_ID_RE.test(stored.password)) return stored.password
		const fresh = randomHex32()
		if (!fresh) return null
		await Keychain.setGenericPassword('walletid', fresh, {
			service: serviceOf(WALLET_ID_SERVICE, id),
			accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
		})
		return fresh
	} catch {
		return null
	}
}

/** El ID de la wallet en uso (creándolo si no existe), o null si el Keychain falló. Memoizado por wallet. */
export const getWalletId = (id: string = getActiveWallet().id): Promise<string | null> => {
	let pending = walletIdPromises.get(id)
	if (!pending) {
		pending = loadOrCreateWalletId(id).then(value => {
			if (!value) walletIdPromises.delete(id) // un fallo no se memoriza: el siguiente reintenta
			return value
		})
		walletIdPromises.set(id, pending)
	}
	return pending
}

/** Solo desde "Eliminar wallet". */
export const removeWalletId = async (id: string = MAIN_WALLET_ID): Promise<void> => {
	walletIdPromises.delete(id)
	try { await Keychain.resetGenericPassword({ service: serviceOf(WALLET_ID_SERVICE, id) }) } catch { }
}

// ---------------------------------------------------------------------------
// Lightning de la wallet: identidad LNURL-auth y token de sesión
// ---------------------------------------------------------------------------

/**
 * La PÚBLICA de enlace LUD-05 (sale de la seed, ver `wallet/lightning/lnurlAuth.ts`), la
 * dirección EVM de la wallet a la que pertenece y el token de sesión de
 * `/wallet/lightning`. Nada de esto descifra la seed ni firma: con el token se LEE el
 * estado y se piden facturas; pagar, convertir o cambiar el destino exigen además una firma
 * de la clave privada, que solo sale de la seed tras el PIN (`withLightningKey`).
 *
 * Disponible tras el primer desbloqueo (como el ID de wallet): leer el saldo Lightning no
 * debe depender de que el teléfono esté desbloqueado justo en ese instante. Se borra con
 * «Eliminar wallet». Cada wallet con frase tiene la suya; una de clave privada, ninguna.
 */
const WALLET_LN_SERVICE = 'com.qvapay.walletln'

export const getLightningIdentity = async (id: string = getActiveWallet().id): Promise<LnIdentity | null> => {
	try {
		const stored = await Keychain.getGenericPassword({ service: serviceOf(WALLET_LN_SERVICE, id) })
		return stored ? parseLnIdentity(stored.password) : null
	} catch {
		return null
	}
}

export const setLightningIdentity = async (identity: LnIdentity, id: string = getActiveWallet().id): Promise<boolean> => {
	try {
		await Keychain.setGenericPassword('walletln', JSON.stringify(identity), {
			service: serviceOf(WALLET_LN_SERVICE, id),
			accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
		})
		return true
	} catch {
		return false
	}
}

/** Solo desde «Eliminar wallet». */
export const removeLightningIdentity = async (id: string = MAIN_WALLET_ID): Promise<void> => {
	try { await Keychain.resetGenericPassword({ service: serviceOf(WALLET_LN_SERVICE, id) }) } catch { }
}
