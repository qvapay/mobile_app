import axios from 'axios'
import type { AxiosError } from 'axios'
// Hora del servidor (cabecera Date): plazos del servidor con el reloj del teléfono desfasado
import { noteServerDate } from '../helpers/serverClock'
import { Platform } from 'react-native'
import DeviceInfo from 'react-native-device-info'
import * as Keychain from 'react-native-keychain'
import config from '../config'
import i18n from '../i18n'
import { ensureApiHost } from './apiHost'
import { WALLET_ONLY } from '../edition'

const version = DeviceInfo.getVersion()
const buildNumber = DeviceInfo.getBuildNumber()
const osVersion = DeviceInfo.getSystemVersion()
const deviceModel = DeviceInfo.getModel()
// User-assigned name (may hold accents/emoji): NFD splits accents from letters
// so stripping non-ASCII keeps "María" → "Maria" — raw non-ASCII header values
// crash the native HTTP stacks. Falls back to the model if nothing survives.
const deviceName = DeviceInfo.getDeviceNameSync().normalize('NFD').replace(/[^\x20-\x7E]/g, '').trim() || deviceModel

const API_BASE_URL = config.API_BASE_URL
const API_TIMEOUT = config.API_TIMEOUT

// Keychain services — secrets live here, never in AsyncStorage:
//   com.qvapay.auth       → bearer auth token
//   com.qvapay.biometrics → Face ID / Touch ID login credentials (email + password)
//   com.qvapay.applock    → app-lock PIN
//   com.qvapay.applock.attempts → fallos seguidos del PIN (lock/pinAttempts)
//   com.qvapay.guestorders → pedidos de la compra sin cuenta (código + correo abren la entrega)
const KEYCHAIN_SERVICE = 'com.qvapay.auth'
const BIOMETRIC_SERVICE = 'com.qvapay.biometrics'
const APP_LOCK_SERVICE = 'com.qvapay.applock'
const APP_LOCK_ATTEMPTS_SERVICE = 'com.qvapay.applock.attempts'
const GUEST_ORDERS_SERVICE = 'com.qvapay.guestorders'

// Loading callbacks for global loading bar
let _loadingStart: (() => void) | null = null
let _loadingStop: (() => void) | null = null

// Aviso de sesión muerta: lo registra useAuthState, que vive fuera de este módulo
let _onSessionExpired: (() => void) | null = null

/**
 * Registers who reacts to a dead session, or clears it with `null`. Called by
 * `useAuthState`: the client only knows a 401 happened, the session state lives there.
 *
 * @param handler - Invoked after a request that carried the bearer got a real 401.
 */
export const registerSessionExpiredHandler = (handler: (() => void) | null) => {
	_onSessionExpired = handler
}

/**
 * Wires the global loading bar (LoadingContext) into this client.
 * Called by `LoadingBridge` in App.tsx; every non-silent request then
 * starts/stops the bar through these callbacks.
 *
 * @param start - Invoked when a request begins.
 * @param stop - Invoked when a request settles (success or error).
 */
export const registerLoadingCallbacks = (start: () => void, stop: () => void) => {
	_loadingStart = start
	_loadingStop = stop
}

/**
 * Detaches the global loading bar from the client (e.g. on unmount).
 */
export const unregisterLoadingCallbacks = () => {
	_loadingStart = null
	_loadingStop = null
}

/**
 * Shared axios instance for every QvaPay API module (except `blogApi`, which
 * uses native `fetch`). Base URL comes from `config.ts`: a LAN IP in `__DEV__`
 * (with an automatic fallback to production if the LAN host does not answer,
 * see `apiHost.ts`), `https://api.qvapay.com` in production. Timeout is 20s.
 * The `X-QvaPay-Client-*` headers identify the mobile client to the backend:
 * `-Platform` MUST be `ios`/`android` — the register endpoint uses it to skip
 * the Turnstile captcha, never the device name. Model travels in `-Device`;
 * the user-assigned name (ASCII-sanitized) in `-Device-Name`.
 */
const apiClient = axios.create({
	baseURL: API_BASE_URL,
	timeout: API_TIMEOUT,
	headers: {
		'Content-Type': 'application/json',
		'Accept': 'application/json',
		'User-Agent': `QvaPayAPP/${version} (${Platform.OS} ${osVersion}; ${deviceModel})`,
		'X-QvaPay-Client': 'QvaPayAPP',
		'X-QvaPay-Client-Version': version,
		'X-QvaPay-Client-Platform': Platform.OS,
		'X-QvaPay-Client-Platform-Version': osVersion,
		'X-QvaPay-Client-Build': buildNumber,
		'X-QvaPay-Client-Device': deviceModel,
		'X-QvaPay-Client-Device-Name': deviceName,
	},
})

/**
 * Request interceptor.
 * Resolves the effective host (dev: LAN or production fallback — waits for
 * the one-shot probe on the first requests), attaches the bearer token from
 * the Keychain (service `com.qvapay.auth`) when one exists — requests simply
 * go out unauthenticated otherwise, and `config.anonymous = true` never carries
 * it — and starts the global loading bar unless the request sets
 * `config.silent = true`.
 */
apiClient.interceptors.request.use(
	async (reqConfig) => {
		if (!reqConfig.silent && _loadingStart) { _loadingStart() }
		reqConfig.baseURL = await ensureApiHost()
		// Idioma activo del cliente, por request (sigue los cambios en vivo):
		// hoy el backend responde en español, pero este header le permite
		// localizar sus mensajes en el futuro sin tocar el móvil.
		reqConfig.headers['Accept-Language'] = i18n.language || 'es'
		// La edición wallet-only no tiene cuenta: nunca usa el token que dejó la app completa
		if (WALLET_ONLY || reqConfig.anonymous) {
			// Ni las cookies: el sistema guarda la de sesión (`qpsess`) y la adjunta solo. Una
			// caducada, de cuando la app tenía cuenta, hace que el servidor conteste 401 a rutas
			// públicas (el historial de la wallet y el catálogo de swap salían vacíos en iOS)
			reqConfig.withCredentials = false
			return reqConfig
		}
		try {
			const credentials = await Keychain.getGenericPassword({ service: KEYCHAIN_SERVICE })
			if (credentials) { reqConfig.headers.Authorization = `Bearer ${credentials.password}` }
		} catch (err) { /* token retrieval failed */ }
		return reqConfig
	},
	(error: AxiosError) => {
		if (!error.config?.silent && _loadingStop) { _loadingStop() }
		return Promise.reject(error)
	}
)

/**
 * ¿Este 401 habla de la sesión actual? Una petición puede tardar hasta 20 s en responder:
 * si entretanto el usuario volvió a entrar, su 401 es del token viejo y actuar sobre él
 * borraría la sesión buena. Una petición que salió sin bearer tampoco dice nada de ella.
 *
 * @param reqConfig - Config de la petición que recibió el 401.
 * @returns true solo si llevaba el token que sigue guardado.
 */
const isCurrentSession = async (reqConfig: AxiosError['config']) => {
	const current = await getAuthToken()
	return !!current && reqConfig?.headers?.Authorization === `Bearer ${current}`
}

/**
 * Response interceptor.
 * Stops the global loading bar and normalizes errors:
 *   401 → clears the Keychain token and tells `useAuthState` the session is dead,
 *         only when the request carried the token still stored: anonymous requests
 *         never had it, and a late 401 speaks of an older session
 *   403/422 → passed through untouched for the screen to handle
 *   500 → rejects with a generic localized support message
 *   no response (network/timeout) → rejects with a localized connectivity message
 * Gotcha: for 500 and network errors the rejection is a plain `{ message }`
 * object, not an axios error — there is no `.response` on it.
 */
apiClient.interceptors.response.use(
	(response) => {
		if (!response.config?.silent && _loadingStop) { _loadingStop() }
		noteServerDate(response.headers?.date)
		return response
	},
	async (error: AxiosError) => {
		if (!error.config?.silent && _loadingStop) { _loadingStop() }
		if (error.response) { noteServerDate(error.response.headers?.date) }
		// Handle common errors
		if (error.response) {
			const { status } = error.response
			switch (status) {
				case 401:
					// Invalid/expired/revoked token (authentication). The backend uses 401 ONLY
					// for this: a mistyped password or code is a 422. Clear the token and hand
					// over to useAuthState, which ends the local session: without that the app
					// stays open with no token and every request fails until it is restarted.
					// An anonymous request carried no token, so its 401 says nothing about it
					// (the wallet exchange answers WALLET_ID_REQUIRED with a 401).
					if (WALLET_ONLY || error.config?.anonymous || !(await isCurrentSession(error.config))) { break }
					try {
						await Keychain.resetGenericPassword({ service: KEYCHAIN_SERVICE })
					} catch (clearError) { /* token clear failed */ }
					_onSessionExpired?.()
					break
				case 403:
				case 422:
					// 403 = no permission over the resource (private offer / block), NOT an auth
					// failure. Do NOT touch the token: clearing it desyncs state (token gone,
					// isAuthenticated=true) and logs the user out on the next cold start.
					// The screen handles these.
					break
				case 500:
					return Promise.reject({ message: i18n.t('errors.server') })
				default:
					break
			}
		} else if (error.request) {
			return Promise.reject({ message: i18n.t('errors.network') })
		} else { return Promise.reject({ message: i18n.t('errors.unexpected') }) }

		return Promise.reject(error)
	}
)

// Helper functions - use Keychain for secure token storage

/**
 * Stores the bearer auth token in the Keychain (service `com.qvapay.auth`).
 * Fails silently — on a storage error the previous token (if any) survives.
 *
 * @param token - Personal access token returned by `/auth/login`.
 */
export const setAuthToken = async (token: string) => {
	try {
		await Keychain.setGenericPassword('token', token, { service: KEYCHAIN_SERVICE })
	} catch (error) { /* token store failed */ }
}

/**
 * Reads the bearer auth token from the Keychain.
 *
 * @returns {Promise<string|null>} The token, or null when logged out or on read failure.
 */
export const getAuthToken = async () => {
	try {
		const credentials = await Keychain.getGenericPassword({ service: KEYCHAIN_SERVICE })
		return credentials ? credentials.password : null
	} catch (error) {
		// token retrieval failed
		return null
	}
}

/**
 * Deletes the bearer auth token from the Keychain (logout and 401 cleanup).
 */
export const removeAuthToken = async () => {
	try {
		await Keychain.resetGenericPassword({ service: KEYCHAIN_SERVICE })
	} catch (error) {
		// token removal failed
	}
}

// Biometric authentication helpers

/**
 * Detects the device's biometry capability.
 *
 * @returns {Promise<string|null>} 'FaceID', 'TouchID', 'Fingerprint', or null when unavailable.
 */
export const getSupportedBiometryType = async () => {
	try {
		const type = await Keychain.getSupportedBiometryType()
		return type // 'FaceID', 'TouchID', 'Fingerprint', or null
	} catch (error) {
		console.warn('[biometrics] getSupportedBiometryType failed:', error instanceof Error ? error.message : error)
		return null
	}
}

/**
 * Saves login credentials behind biometrics (service `com.qvapay.biometrics`).
 * Reading them back later requires Face ID / Touch ID or the device passcode.
 * The entry is device-only (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) — it never syncs
 * to iCloud or device backups.
 *
 * @param email - Account email, stored as the Keychain username.
 * @param password - Account password, stored as the Keychain secret.
 * @returns {Promise<boolean>} True when stored successfully.
 */
export const setBiometricCredentials = async (email: string, password: string) => {
	try {
		await Keychain.setGenericPassword(email, password, {
			service: BIOMETRIC_SERVICE,
			accessControl: Keychain.ACCESS_CONTROL.BIOMETRY_ANY_OR_DEVICE_PASSCODE,
			accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
		})
		return true
	} catch (error) {
		return false
	}
}

/**
 * Prompts for biometrics and returns the stored login credentials.
 * Checks that biometry is still available before prompting; if the read
 * fails (e.g. access control mismatch after the user changed their
 * enrolled biometrics), the corrupted entry is wiped so the next login
 * can re-enroll cleanly.
 *
 * @returns {Promise<{ email: string, password: string }|null>} Credentials, or null when unavailable/denied.
 */
export const getBiometricCredentials = async () => {
	try {
		// Verify biometry is still available before prompting
		const biometryType = await Keychain.getSupportedBiometryType()
		if (!biometryType) return null

		const credentials = await Keychain.getGenericPassword({
			service: BIOMETRIC_SERVICE,
			authenticationPrompt: { title: i18n.t('errors.biometricPrompt') },
		})
		if (credentials) {
			return { email: credentials.username, password: credentials.password }
		}
		return null
	} catch (error) {
		// If reading fails (e.g. access control mismatch), clean up corrupted entry
		try { await Keychain.resetGenericPassword({ service: BIOMETRIC_SERVICE }) } catch (_) { }
		return null
	}
}

/**
 * Deletes the biometric login credentials (user disabled biometric login).
 *
 * @returns {Promise<boolean>} True when removed successfully.
 */
export const removeBiometricCredentials = async () => {
	try {
		await Keychain.resetGenericPassword({ service: BIOMETRIC_SERVICE })
		return true
	} catch (error) {
		return false
	}
}

/**
 * Checks whether biometric credentials exist WITHOUT triggering a biometric prompt.
 *
 * @returns {Promise<boolean>}
 */
export const hasBiometricCredentials = async () => {
	try {
		const credentials = await Keychain.hasGenericPassword({ service: BIOMETRIC_SERVICE })
		return !!credentials
	} catch (error) {
		return false
	}
}

// App Lock PIN helpers

/**
 * Stores the app-lock PIN (service `com.qvapay.applock`), used by
 * AppLockContext to gate the UI behind LockScreen. Device-only entry,
 * never synced or backed up.
 *
 * @param pin - The PIN chosen by the user.
 * @returns {Promise<boolean>} True when stored successfully.
 */
export const setAppLockPin = async (pin: string) => {
	try {
		await Keychain.setGenericPassword('applock', pin, {
			service: APP_LOCK_SERVICE,
			accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
		})
		return true
	} catch (error) {
		return false
	}
}

/**
 * Checks whether an app-lock PIN is configured (without reading it).
 *
 * @returns {Promise<boolean>}
 */
export const hasAppLockPin = async () => {
	try {
		const credentials = await Keychain.hasGenericPassword({ service: APP_LOCK_SERVICE })
		return !!credentials
	} catch (error) {
		return false
	}
}

/**
 * ¿Hay un PIN que SIRVA? `hasAppLockPin` solo dice si existe la entrada; aquí además se
 * comprueba que se deja leer.
 * - `set`: hay PIN y se puede comparar con él.
 * - `none`: no hay.
 * - `unreadable`: hay una entrada que no se deja leer (en Android, tras pasar de un teléfono
 *   a otro, viaja cifrada y sin su clave). No protege nada y nadie puede acertarlo: quien va
 *   a crear un PIN la trata como «sin PIN», y `enableAppLock` deja sustituirla.
 */
export const appLockPinStatus = async (): Promise<'set' | 'none' | 'unreadable'> => {
	try {
		if (!(await Keychain.hasGenericPassword({ service: APP_LOCK_SERVICE }))) return 'none'
		return (await Keychain.getGenericPassword({ service: APP_LOCK_SERVICE })) ? 'set' : 'none'
	} catch (error) {
		return 'unreadable'
	}
}

/**
 * Deletes the app-lock PIN (user disabled app lock).
 *
 * @returns {Promise<boolean>} True when removed successfully.
 */
export const removeAppLockPin = async () => {
	try {
		await Keychain.resetGenericPassword({ service: APP_LOCK_SERVICE })
		return true
	} catch (error) {
		return false
	}
}

/**
 * Lee el PIN para COMPARARLO. Solo lo llama `AppLockContext` (su `checkPin` es la única
 * puerta, con el límite de intentos): nadie más compara el PIN por su cuenta. Un Keychain
 * que no se deja leer LANZA en vez de parecer «sin PIN»: hay que distinguir «PIN
 * incorrecto» (cuenta como intento) de «no pude leerlo» (no se comparó nada, no cuenta).
 *
 * @returns El PIN, o null si no hay ninguno guardado.
 */
export const readAppLockPin = async (): Promise<string | null> => {
	const credentials = await Keychain.getGenericPassword({ service: APP_LOCK_SERVICE })
	return credentials ? credentials.password : null
}

// Contador de fallos del PIN (lock/pinAttempts). Va en el Keychain y no en AsyncStorage
// porque tiene que vivir lo mismo que el PIN: en iOS el Keychain sobrevive a desinstalar,
// y con el contador en AsyncStorage reinstalar la app devolvería los intentos.

/** Lo guardado tal cual (lo interpreta `parsePinAttempts`). null = nada o ilegible. */
export const getPinAttemptsRecord = async (): Promise<string | null> => {
	try {
		const credentials = await Keychain.getGenericPassword({ service: APP_LOCK_ATTEMPTS_SERVICE })
		return credentials ? credentials.password : null
	} catch (error) {
		return null
	}
}

/** @returns false si no se pudo guardar: quien anota un intento NO debe comparar el PIN. */
export const setPinAttemptsRecord = async (record: string): Promise<boolean> => {
	try {
		await Keychain.setGenericPassword('attempts', record, {
			service: APP_LOCK_ATTEMPTS_SERVICE,
			accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
		})
		return true
	} catch (error) {
		return false
	}
}

export const clearPinAttemptsRecord = async (): Promise<boolean> => {
	try {
		await Keychain.resetGenericPassword({ service: APP_LOCK_ATTEMPTS_SERVICE })
		return true
	} catch (error) {
		return false
	}
}

// Pedidos de la compra sin cuenta (screens/store/guest/guestOrdersStore). Van en el Keychain
// porque el código y el correo juntos abren la entrega (códigos de gift card, la eSIM): no son
// del servidor ni de la cuenta, así que el logout no los borra. Solo este teléfono.

/** Lo guardado tal cual (lo interpreta `parseGuestOrders`). null = nada o ilegible. */
export const getGuestOrdersRecord = async (): Promise<string | null> => {
	try {
		const credentials = await Keychain.getGenericPassword({ service: GUEST_ORDERS_SERVICE })
		return credentials ? credentials.password : null
	} catch (error) {
		return null
	}
}

/** @returns false si no se pudo guardar. */
export const setGuestOrdersRecord = async (record: string): Promise<boolean> => {
	try {
		await Keychain.setGenericPassword('orders', record, {
			service: GUEST_ORDERS_SERVICE,
			accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
		})
		return true
	} catch (error) {
		return false
	}
}

// Export the apiClient for other API calls
export { apiClient }

// Export default for convenience
export default apiClient
