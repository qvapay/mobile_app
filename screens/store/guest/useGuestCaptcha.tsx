import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'

import GuestCaptchaSheet from './GuestCaptchaSheet'

/**
 * El captcha como promesa: `requestToken()` abre la hoja y resuelve con el token, o con null si
 * el usuario la cierra. Una petición nueva da por cancelada la anterior. La hoja (`sheet`) la
 * monta la pantalla.
 *
 * @param webUrl - Salida a la web si el captcha no carga.
 */
export default function useGuestCaptcha(webUrl: string): { requestToken: () => Promise<string | null>, sheet: ReactElement } {
	const [open, setOpen] = useState(false)
	const resolverRef = useRef<((token: string | null) => void) | null>(null)

	const finish = useCallback((token: string | null) => {
		const resolve = resolverRef.current
		resolverRef.current = null
		setOpen(false)
		resolve?.(token)
	}, [])

	const requestToken = useCallback(() => new Promise<string | null>((resolve) => {
		resolverRef.current?.(null)
		resolverRef.current = resolve
		setOpen(true)
	}), [])

	// Salir de la pantalla con la hoja abierta no deja la compra esperando para siempre
	useEffect(() => () => { resolverRef.current?.(null); resolverRef.current = null }, [])

	const onToken = useCallback((token: string) => finish(token), [finish])
	const onCancel = useCallback(() => finish(null), [finish])

	return { requestToken, sheet: <GuestCaptchaSheet open={open} onToken={onToken} onCancel={onCancel} webUrl={webUrl} /> }
}
