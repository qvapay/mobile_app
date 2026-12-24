/**
 * Qué hacer con un QR escaneado: el «QR inteligente». Módulo PURO, lo comparten el escáner de
 * Android (`Scan`) y el de iOS (`Scan.wallet`), que solo ejecutan lo que se decide aquí.
 *
 * Un solo escáner para todo: WalletConnect, Lightning y direcciones on-chain de cualquier red de
 * la wallet, con la red, el token y el importe que pida el QR (`wallet/paymentUri`). Una
 * dirección lleva a Enviar con el destino puesto y, si solo un activo encaja, ya elegido; si
 * encajan varios (una dirección EVM vale en todas sus redes, una de TRON para TRX y USDT),
 * Enviar pregunta cuál, solo entre esos.
 *
 * Con sesión (solo Android) lo que no es de la wallet sigue el camino de la cuenta: los QR de
 * cobro y de pago de QvaPay y las facturas Lightning, que se pagan desde el saldo.
 */
import { parseWalletConnectLink } from '../../wallet/walletconnect/links'
import { parseLightningInput } from '../../wallet/lightning/lnInput'
import { matchUriAssets, parsePaymentUri } from '../../wallet/paymentUri'
import type { MatchableAsset, PaymentUri } from '../../wallet/paymentUri'

export type ScanErrorKey =
	| 'notRecognized'
	| 'notAnAddress'
	| 'notLightning'
	| 'otherNetwork'
	| 'networkMissing'
	| 'tokenMissing'
	| 'lightningInactive'
	| 'lightningUnavailable'
	| 'noWallet'

/** Los params de Enviar (`WalletSend`) que salen de un QR. */
export type ScanSendParams = { assetId?: string, assetIds?: string[], address: string, amount?: string }

export type ScanDecision =
	| { kind: 'walletconnect', uri: string }
	/** Un enlace de WalletConnect sin nada que emparejar: se sigue escaneando. */
	| { kind: 'ignore' }
	| { kind: 'lightning', input: string }
	| { kind: 'send', params: ScanSendParams }
	/** Lo decide el camino de la cuenta (`parseQRData`). */
	| { kind: 'account' }
	| { kind: 'error', key: ScanErrorKey, network?: string }

export type ScanAsset = MatchableAsset & { chainName: string }

export type ScanContext = {
	/** Desde qué pantalla se abrió el escáner; null = la cabecera. */
	returnTo: 'WalletSend' | 'WalletLightningSend' | null
	/** El activo de Enviar cuando se escanea desde allí. */
	assetId: string | null
	/** Hay sesión de cuenta. Solo Android: en iOS no hay cuenta. */
	account: boolean
	hasWallet: boolean
	/** La wallet tiene dirección Lightning: puede pagar facturas. */
	lightningAddress: boolean
	/** Lightning existe para esta wallet (lo dice el servidor), aunque no la haya activado. */
	lightningEnabled: boolean
	/** Activos ENVIABLES de la wallet, en su orden. */
	assets: readonly ScanAsset[]
	/** El `chainId` EVM de una red de la wallet (del registro). */
	chainIdOf: (chainKey: string) => number | undefined
}

const error = (key: ScanErrorKey, network?: string): ScanDecision => ({ kind: 'error', key, ...(network ? { network } : {}) })

/** Una dirección desde la cabecera: a Enviar con lo que encaje en la wallet. */
const toSend = (uri: PaymentUri, ctx: ScanContext): ScanDecision => {
	if (!ctx.hasWallet) return error('noWallet')
	const match = matchUriAssets(uri, ctx.assets, ctx.chainIdOf)
	if (!match.ok) return error(match.reason === 'token' ? 'tokenMissing' : 'networkMissing')
	const amount = match.amount ? { amount: match.amount } : {}
	return match.assetIds.length === 1
		? { kind: 'send', params: { assetId: match.assetIds[0], address: uri.address, ...amount } }
		: { kind: 'send', params: { assetIds: match.assetIds, address: uri.address, ...amount } }
}

/** Desde Enviar de un activo: solo vale una dirección de ESA red. */
const backToSend = (text: string, ctx: ScanContext): ScanDecision => {
	const uri = parsePaymentUri(text)
	if (!uri) return error('notAnAddress')
	const current = ctx.assets.find(asset => asset.id === ctx.assetId)
	if (!current) return { kind: 'send', params: { ...(ctx.assetId ? { assetId: ctx.assetId } : {}), address: uri.address } }
	if (current.kind !== uri.family) return error('otherNetwork', current.chainName)
	const match = matchUriAssets(uri, [current], ctx.chainIdOf)
	// Un `@chainId` de otra red EVM: la misma dirección allí puede no ser del mismo dueño (un
	// contrato solo existe en su red). Si pide otro token de la misma red, vale la dirección
	// pero no su importe
	if (!match.ok && match.reason === 'network') return error('otherNetwork', current.chainName)
	return { kind: 'send', params: { assetId: current.id, address: uri.address, ...(match.ok && match.amount ? { amount: match.amount } : {}) } }
}

export const decideScan = (raw: unknown, ctx: ScanContext): ScanDecision => {
	const text = typeof raw === 'string' ? raw.trim() : ''
	if (!text) return error('notRecognized')

	// Desde Pagar de Lightning solo vale un destino Lightning
	if (ctx.returnTo === 'WalletLightningSend') {
		const lightning = parseLightningInput(text, { source: 'scan' })
		return lightning ? { kind: 'lightning', input: lightning.value } : error('notLightning')
	}
	if (ctx.returnTo === 'WalletSend') return backToSend(text, ctx)

	// WalletConnect (el QR de una dApp) vale con sesión y sin ella
	const link = parseWalletConnectLink(text)
	if (link) return link.kind === 'pair' ? { kind: 'walletconnect', uri: link.uri } : { kind: 'ignore' }

	const lightning = parseLightningInput(text, { source: 'scan' })
	if (lightning) {
		// Con sesión, una factura se paga desde el saldo de la cuenta (retiro BTCLN)
		if (ctx.account) return { kind: 'account' }
		if (ctx.lightningAddress) return { kind: 'lightning', input: lightning.value }
		// Un QR unificado (`bitcoin:…?lightning=…`) trae también su dirección: sin Lightning,
		// se paga on-chain
		const onchain = /^bitcoin:/i.test(text) ? parsePaymentUri(text) : null
		if (onchain) return toSend(onchain, ctx)
		return error(ctx.lightningEnabled ? 'lightningInactive' : 'lightningUnavailable')
	}

	const uri = parsePaymentUri(text)
	if (uri) return toSend(uri, ctx)
	return ctx.account ? { kind: 'account' } : error('notRecognized')
}
