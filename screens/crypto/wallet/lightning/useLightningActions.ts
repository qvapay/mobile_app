/**
 * Acciones de la Lightning de la wallet. Las que firman (pagar, convertir, destino del
 * auto-convert, renombrar) leen la seed: llamarlas SOLO desde el `onAuthorized` de
 * `WalletAuthModal`. Devuelven el `ApiResult` tal cual para que la pantalla elija el texto
 * por `code` (`lightningErrorKey`).
 */
import { useCallback, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { walletLightningApi } from '../../../../api/walletLightningApi'
import type { LnPayResult } from '../../../../api/walletLightningApi'
import { retryOnNetworkFailure, runIdempotent } from '../../../../helpers/idempotency'
import { useWallet } from '../../../../wallet/WalletContext'
import { cleanComment } from '../../../../wallet/lightning/lnurlAuth'
import { applyLightningState } from './lightningQueries'
import { signLightningOperation, withLightningSession } from './lightningSession'
import type { ApiResult } from '../../../../types/api'
import type { WalletLnDecoded, WalletLnInvoice, WalletLnMode, WalletLnState } from '../../../../types/domain'

/** Un fallo antes de llegar al servidor (sin seed, sin nonce): sin `status`, como uno de red. */
const localFailure = (err: unknown): ApiResult<never> => {
	const e = err as { message?: string, status?: number, details?: unknown }
	return { success: false, error: e?.message ?? 'lightning', status: e?.status, details: e?.details }
}

/**
 * Claves de pagos que se quedaron sin respuesta en un intento ANTERIOR del usuario. Solo con una
 * de ellas un `duplicate` significa «ya se había hecho»: con una clave recién creada, el
 * duplicado es este mismo pago, reenviado por el reintento silencioso o por la capa HTTP del
 * teléfono (OkHttp repite solo un POST si se le cae la conexión, sin que la app se entere).
 */
const unresolvedKeys = new Set<string>()

export type ModeChange = { mode: WalletLnMode, asset: string | null, address: string | null, threshold: number | null }

export const useLightningActions = () => {

	const { addresses } = useWallet()
	const evm = addresses?.evm ?? ''
	const queryClient = useQueryClient()

	const settle = useCallback((result: ApiResult<WalletLnState>): ApiResult<WalletLnState> => {
		if (result.success && result.data) applyLightningState(queryClient, evm, result.data)
		return result
	}, [queryClient, evm])

	/** Crea la dirección. No firma aparte: abrir la sesión ya probó que la clave es suya. */
	const activate = useCallback(async (name: string) => {
		try {
			return settle(await withLightningSession(evm, token => walletLightningApi.activate(token, name)))
		} catch (err) { return localFailure(err) }
	}, [evm, settle])

	const rename = useCallback(async (name: string) => {
		try {
			const signed = await signLightningOperation('rename', [name])
			return settle(await withLightningSession(evm, token => walletLightningApi.rename(token, { name, ...signed })))
		} catch (err) { return localFailure(err) }
	}, [evm, settle])

	/** Destino del auto-convert: firmado, porque decide ADÓNDE va el dinero. */
	const setMode = useCallback(async ({ mode, asset, address, threshold }: ModeChange) => {
		try {
			const signed = await signLightningOperation('mode', [mode, asset, address, threshold])
			return settle(await withLightningSession(evm, token => walletLightningApi.setMode(token, {
				mode, targetAsset: asset, targetAddress: address, thresholdUsd: threshold, ...signed,
			})))
		} catch (err) { return localFailure(err) }
	}, [evm, settle])

	/** Convierte lo pendiente ya. Misma clave en todo reintento hasta un 2xx. */
	const convert = useCallback(async () => {
		try {
			const signed = await signLightningOperation('convert', [])
			const result = await runIdempotent('wallet-ln-convert', { evm }, async key => (await retryOnNetworkFailure(() =>
				withLightningSession(evm, token => walletLightningApi.convert(token, { ...signed, idempotencyKey: key })))).result)
			return settle(result)
		} catch (err) { return localFailure(err) }
	}, [evm, settle])

	/**
	 * Paga. La clave de idempotencia va atada al pago (destino, importe, comentario), no a la
	 * firma: volver a confirmar el MISMO pago tras un fallo sin respuesta lleva la misma clave,
	 * y el servidor devuelve el pago original si ya se hizo (`duplicate`), sin cobrar otro. Lo que
	 * falla antes de salir del teléfono lleva `LN_NOT_SENT`: ahí sí consta que no se pagó.
	 */
	const pay = useCallback(async ({ input, amountSat, comment: raw }: { input: string, amountSat: number | null, comment?: string | null }): Promise<ApiResult<LnPayResult>> => {
		// UN solo valor para la firma, el cuerpo y la clave de idempotencia: el servidor comprueba la
		// firma contra el comentario que recibe
		const comment = cleanComment(raw)
		let sent = false
		let repeated: boolean | null = null
		try {
			const signed = await signLightningOperation('pay', [input, amountSat, comment])
			const result = await runIdempotent('wallet-ln-pay', { evm, input, amountSat, comment }, async key => {
				// Solo cuenta la primera vuelta: tras un 409, `runIdempotent` llama otra vez
				repeated ??= unresolvedKeys.has(key)
				unresolvedKeys.add(key)
				const { result: answer } = await retryOnNetworkFailure(() => withLightningSession(evm, token => {
					sent = true
					return walletLightningApi.pay(token, { input, amountSat, comment, ...signed, idempotencyKey: key })
				}))
				if (answer.success) unresolvedKeys.delete(key)
				return answer
			})
			if (!result.success || !result.data) return result
			if (result.data.state) applyLightningState(queryClient, evm, result.data.state)
			return { ...result, data: { ...result.data, duplicate: repeated === true && result.data.duplicate === true } }
		} catch (err) {
			const failed = localFailure(err)
			return sent || failed.success || failed.status != null ? failed : { ...failed, details: { code: 'LN_NOT_SENT' } }
		}
	}, [evm, queryClient])

	const invoice = useCallback(async (amountSat: number | null, description?: string | null): Promise<ApiResult<WalletLnInvoice>> => {
		try {
			return await withLightningSession(evm, token => walletLightningApi.invoice(token, { amountSat, description }))
		} catch (err) { return localFailure(err) }
	}, [evm])

	const decode = useCallback(async (input: string): Promise<ApiResult<WalletLnDecoded>> => {
		try {
			return await withLightningSession(evm, token => walletLightningApi.decode(token, input))
		} catch (err) { return localFailure(err) }
	}, [evm])

	return useMemo(() => ({ activate, rename, setMode, convert, pay, invoice, decode }), [activate, rename, setMode, convert, pay, invoice, decode])
}
