import { useCallback, useState } from 'react'
import { Linking } from 'react-native'

// API
import { userApi } from '../api/userApi'
import type { KYCHoldReason } from '../api/userApi'

// Nudge de KYC (gracia post-sesión para el banner del Home)
import { markKycSessionStarted } from './useKycPrompt'

import type { User } from '../types/domain'

/**
 * Lo que el alta adelanta del perfil cuando el servidor dice que la cuenta ya está
 * verificada (400 de `POST /user/kyc`). En el registro aún no hay usuario, así que el
 * wizard lo funde en su sesión antes de `completeSession` (si no, el perfil de antes
 * del KYC lo pisaría).
 */
export const KYC_VERIFIED_PATCH = { kyc: true, kyc_status: 'approved' } as const satisfies Partial<User>

/** Resultado de `launchKyc`, discriminado por `kind` (ver doc del hook). */
export type KycLaunchResult =
	| { kind: 'browser' }
	| { kind: 'request-error', status?: number, reason?: KYCHoldReason, message?: string }
	| { kind: 'open-error', message?: string }

/**
 * Abre la verificación de identidad. Pide la sesión al backend (`POST /user/kyc`) y
 * abre su URL en el navegador; la app no lleva ningún SDK de verificación. El
 * resultado no vuelve por aquí: lo dice el servidor cuando el usuario regresa.
 *
 * - `{ kind: 'browser' }`: la URL se abrió. Quien llama activa su re-check por
 *   AppState (Ajustes) o deja seguir al usuario (registro).
 * - `{ kind: 'request-error', status, reason, message }`: el POST falló; `status`
 *   codifica el estado (409 en revisión, 403 retenido, 400 ya verificada, 429 lock,
 *   502 proveedor caído) y `reason` distingue los dos 403 ('compliance' / 'limit').
 * - `{ kind: 'open-error', message }`: hay sesión pero la URL no se pudo abrir.
 */
const useKycVerification = (): { launchKyc: (options?: { refresh?: boolean }) => Promise<KycLaunchResult>, launching: boolean } => {

	// true mientras se pide la sesión y se abre el navegador
	const [launching, setLaunching] = useState(false)

	const launchKyc = useCallback(async ({ refresh = false }: { refresh?: boolean } = {}): Promise<KycLaunchResult> => {
		setLaunching(true)
		try {
			const resp = await userApi.requestKYCSession({ refresh })
			if (!resp.success || !resp.data) {
				return { kind: 'request-error', status: resp.status, reason: resp.success ? undefined : resp.reason, message: resp.success ? undefined : resp.error }
			}

			await Linking.openURL(resp.data)
			// La gracia de 48h del banner arranca solo si algo se abrió de verdad:
			// marcarla antes silenciaba el nudge de quien ni llegó a ver la cámara.
			markKycSessionStarted()
			return { kind: 'browser' }

		} catch (e) {
			return { kind: 'open-error', message: (e as Error | null)?.message }
		} finally { setLaunching(false) }
	}, [])

	return { launchKyc, launching }
}

export default useKycVerification
