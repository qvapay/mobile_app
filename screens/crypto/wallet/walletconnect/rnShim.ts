/**
 * Lo que el SDK de WalletConnect espera encontrar en React Native.
 *
 * Sustituye a `@walletconnect/react-native-compat`, que no se instala: además de estos
 * globales trae el módulo nativo de WalletConnect Pay (binarios en Rust para iOS y Android),
 * NetInfo y `react-native-get-random-values`, que duplicaría a quick-crypto. La app no usa
 * nada de eso, y WalletKit carga Pay dentro de un `try`.
 *
 * Qué lee el SDK (comprobado en el `dist` de core/utils/sign-client 2.26.1; lo vigila
 * `rnShimContract.test.js`):
 *
 * - `global.Application.applicationId`: el identificador de la app, que el relé contrasta
 *   con la lista de apps permitidas del proyecto.
 * - `global.Platform` y `global.Linking`.
 * - `global.NetInfo`: opcional. Sin él el SDK se da por conectado; la reconexión la lleva
 *   `wcClient` al volver la app al frente.
 * - `TextEncoder`/`TextDecoder`, `Buffer`, `crypto.getRandomValues` y `URL`: los dos últimos
 *   ya los instala `polyfills.ts` al arrancar.
 *
 * AL SUBIR EL SDK: comparar con el `index.js` del paquete compat de esa versión y copiar
 * aquí lo que cambie.
 */
import { Linking, Platform } from 'react-native'
import DeviceInfo from 'react-native-device-info'

type Globals = Record<string, unknown> & { process?: { env?: Record<string, string | undefined> } }

let installed = false

/** Idempotente. Se llama justo antes de cargar el SDK. */
export const installWalletConnectShim = (): void => {
	if (installed) return
	installed = true
	const g = globalThis as unknown as Globals

	if (typeof g.TextEncoder === 'undefined' || typeof g.TextDecoder === 'undefined') require('fast-text-encoding')

	const base64 = g as { btoa?: unknown, atob?: unknown }
	if (typeof base64.btoa === 'undefined') base64.btoa = (text: string) => Buffer.from(text, 'binary').toString('base64')
	if (typeof base64.atob === 'undefined') base64.atob = (encoded: string) => Buffer.from(encoded, 'base64').toString('binary')

	if (typeof g.Linking === 'undefined') g.Linking = Linking
	if (typeof g.Platform === 'undefined') g.Platform = Platform
	if (typeof g.Application === 'undefined') {
		g.Application = {
			applicationId: DeviceInfo.getBundleId(),
			// La wallet no mira qué apps hay instaladas: eso es cosa de las dApps
			isAppInstalled: async () => false,
			getInstalledApps: async () => [],
		}
	}

	// Cada arranque crea su propio Core. Compartido, tras vaciar el almacén (wallet eliminada)
	// el siguiente arranque reutilizaría el anterior, con sus sesiones aún en memoria
	if (g.process) {
		g.process.env = g.process.env ?? {}
		g.process.env.DISABLE_GLOBAL_CORE = 'true'
	}
}
