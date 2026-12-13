/**
 * Con qué error se le contesta a una dApp. Módulo PURO.
 *
 * Los códigos son parte del contrato: una dApp EVM espera los de EIP-1193 (4001 = el
 * usuario dijo que no, 4902 = no conozco esa red) y decide con ellos si reintenta, si pide
 * añadir la red o si enseña un error. Fuera de EVM se usan los de WalletConnect.
 *
 * El mensaje va en inglés y es fijo: lo lee la dApp, no el usuario, y nunca lleva nada de
 * la wallet (ni saldos, ni el texto de un error interno).
 */

export type WcRejectReason =
	| 'user-rejected'
	| 'unsupported-method'
	| 'unsupported-chain'
	/** `wallet_switchEthereumChain` a una red que no está en la sesión. */
	| 'chain-not-added'
	/** La cuenta que pide no es la de la sesión. */
	| 'unauthorized'
	| 'invalid-params'
	/** La wallet leyó la solicitud y se niega a firmarla (regla de bloqueo). */
	| 'blocked'
	/** No hay wallet legible ahora mismo (eliminada o en recuperación). */
	| 'wallet-unavailable'
	| 'expired'
	| 'internal'

export type WcRpcError = { code: number, message: string }

const EIP1193: Record<WcRejectReason, WcRpcError> = {
	'user-rejected': { code: 4001, message: 'User rejected the request.' },
	'unsupported-method': { code: 4200, message: 'Method not supported.' },
	'unsupported-chain': { code: 4901, message: 'Chain not supported.' },
	'chain-not-added': { code: 4902, message: 'Unrecognized chain ID.' },
	unauthorized: { code: 4100, message: 'Account not authorized.' },
	'invalid-params': { code: -32602, message: 'Invalid params.' },
	blocked: { code: 4001, message: 'Request rejected by the wallet.' },
	'wallet-unavailable': { code: 4900, message: 'Wallet unavailable.' },
	expired: { code: 4001, message: 'Request expired.' },
	internal: { code: -32603, message: 'Internal error.' },
}

/** Los de `getSdkError` de WalletConnect, para las familias que no son EVM. */
const WALLETCONNECT: Record<WcRejectReason, WcRpcError> = {
	'user-rejected': { code: 5000, message: 'User rejected.' },
	'unsupported-method': { code: 5101, message: 'Unsupported methods.' },
	'unsupported-chain': { code: 5100, message: 'Unsupported chains.' },
	'chain-not-added': { code: 5100, message: 'Unsupported chains.' },
	unauthorized: { code: 5103, message: 'Unsupported accounts.' },
	'invalid-params': { code: -32602, message: 'Invalid params.' },
	blocked: { code: 5000, message: 'Request rejected by the wallet.' },
	'wallet-unavailable': { code: 5000, message: 'Wallet unavailable.' },
	expired: { code: 5000, message: 'Request expired.' },
	internal: { code: -32603, message: 'Internal error.' },
}

/** @param chainId CAIP-2 de la solicitud (`eip155:56`). */
export const rejection = (reason: WcRejectReason, chainId: string): WcRpcError =>
	({ ...(chainId.startsWith('eip155:') ? EIP1193 : WALLETCONNECT)[reason] })

/** Con qué se rechaza una PROPUESTA de sesión (siempre códigos de WalletConnect). */
export const proposalRejection = (reason: 'user-rejected' | 'unsupported-chains' | 'unsupported-methods' | 'blocked' | 'wallet-unavailable'): WcRpcError => {
	if (reason === 'unsupported-chains') return { code: 5100, message: 'Unsupported chains.' }
	if (reason === 'unsupported-methods') return { code: 5101, message: 'Unsupported methods.' }
	return { code: 5000, message: 'User rejected.' }
}

export const USER_DISCONNECTED: WcRpcError = { code: 6000, message: 'User disconnected.' }
