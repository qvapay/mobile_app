/**
 * ¿De quién viene una solicitud de WalletConnect? Módulo PURO.
 *
 * El nombre, el icono y la URL que una dApp dice de sí misma los escribe ella: una página
 * falsa pone «Uniswap» y el logo de Uniswap. Lo único que no controla es el dominio desde
 * el que de verdad abrió la conexión, que el servicio Verify de WalletConnect contrasta con
 * el que la dApp registró, y contra listas de estafas.
 *
 * De ahí salen cuatro estados y un host que enseñar. El host verificado es el titular de la
 * pantalla; el nombre que da la dApp, un detalle.
 */
import { hostOf, isDomainBlocked, type WcPolicy } from './policy'

/** Forma mínima de `verifyContext` del SDK. */
export type VerifyContextLike = {
	verified?: {
		origin?: unknown
		validation?: unknown
		isScam?: unknown
	}
} | null | undefined

export type OriginState =
	/** Marcado como estafa, o dominio en la lista negra: no se conecta ni se firma. */
	| 'blocked'
	/** El dominio real no es el que la dApp dice ser. */
	| 'mismatch'
	/** No se pudo comprobar (dApp sin registrar, o app nativa). Lo más habitual. */
	| 'unverified'
	| 'verified'

export type OriginVerdict = {
	state: OriginState
	/** El host que se enseña: el comprobado si lo hay, si no el que declara la dApp. Null si ninguno vale. */
	host: string | null
	/** Por qué está bloqueado. */
	blockedBy?: 'scam' | 'blocklist'
}

/**
 * @param verifyContext Lo que acompaña a la propuesta o a la solicitud.
 * @param metadataUrl   La URL que la dApp declara en sus metadatos.
 */
export const classifyOrigin = (verifyContext: VerifyContextLike, metadataUrl: unknown, policy: WcPolicy): OriginVerdict => {
	const verified = verifyContext?.verified
	const origin = hostOf(verified?.origin)
	const declared = hostOf(metadataUrl)
	const host = origin ?? declared

	// La estafa va primero: una dApp marcada puede venir también como «válida»
	if (verified?.isScam === true) return { state: 'blocked', host, blockedBy: 'scam' }
	// La lista negra mira los dos: el dominio real y el que dice ser
	if (isDomainBlocked(origin, policy) || isDomainBlocked(declared, policy)) return { state: 'blocked', host, blockedBy: 'blocklist' }

	if (verified?.validation === 'INVALID') return { state: 'mismatch', host }
	// «Válida» sin un origen que enseñar no le dice nada al usuario
	if (verified?.validation === 'VALID' && origin) return { state: 'verified', host: origin }
	return { state: 'unverified', host }
}
