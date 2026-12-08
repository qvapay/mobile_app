import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import type { IconName } from '../../../ui/icons/map'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import QPAddress from '../../../ui/particles/QPAddress'
import type { Theme } from '../../../theme/ThemeContext'
import { monoFont, scaleType, toneInk, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { toast } from 'sonner-native'
import { clearDepositSent, markDepositAttempt, markDepositSent } from './exchangeDeposit'
import { checkDeposit } from './depositGuard'
import { checkGuestDeposit, guestDepositKey } from '../../store/guest/guestDepositGuard'
import type { SentRef } from './sentRef'
import { useEffectiveRegistry } from '../../../wallet/registry/appRpcRouter'
import { addressForKind, assetPrice, nativeAssetId } from '../../../wallet/assets'
import { displayAmount, formatUnits } from '../../../wallet/chains/units'
import { AllRpcsFailedError } from '../../../wallet/registry/rpcRouter'
import { computeTronBurnBreakdown, TronVerifyError } from '../../../wallet/tron/tx'
import { EvmVerifyError, isGasPriceOutOfRange, isInsufficientFunds } from '../../../wallet/evm/tx'
import { StacksVerifyError } from '../../../wallet/stacks/tx'
import { SolanaExpiredError, SolanaVerifyError } from '../../../wallet/solana/tx'
import { usePriceMap, useWalletAssets } from './walletQueries'
import { useEnergyPricesQuery, estimatePrice } from './energyQueries'
import { rentVolumeFor, shouldOfferRental } from '../../../wallet/tron/energy'
import type { RentalDecision } from '../../../wallet/tron/energy'
import { useAuth } from '../../../auth/AuthContext'
import type { FeeTier, PreparedSend } from './walletSendActions'
import { parseUnitsSafe, sendFeeState } from './sendConfirmModel'
import useWalletSendTx from './useWalletSendTx'
import { TxExpiredError, TxUnconfirmedError } from './useWalletTx'
import useGaslessSend from './useGaslessSend'
import { sponsorChainFor, sponsoredNotice } from './gaslessModel'
import type { GaslessState } from './useGaslessSend'
import type { SendPhase } from './useWalletSendTx'
import { formatUsd, shortAddress } from './walletFormat'
import useRecipientCheck from './useRecipientCheck'
import { addressDiff, isBlockingVerdict, isCertainLookalike } from '../../../wallet/recipients'
import type { AddressDiff, RecipientVerdict } from '../../../wallet/recipients'
import type { ChainKind } from '../../../wallet/registry/types'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../ui/particles/QPNotice'
import type { NoticeTone } from '../../../ui/particles/QPNotice'
import QPPressable from '../../../ui/particles/QPPressable'
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'
import QPCheckbox from '../../../ui/particles/QPCheckbox'
import WalletAuthModal from './components/WalletAuthModal'
import EnergyRentModal from './components/EnergyRentModal'
import usePendingEnergyOrder from './usePendingEnergyOrder'

// Navigation
import { ROUTES } from '../../../routes'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { EnergyPriceRow, SponsorChain } from '../../../types/domain'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletSendConfirm'>

/** Dirección de una fila del resumen: seleccionable, con los extremos resaltados. */
const AddressValue = ({ theme, value }: { theme: Theme, value: string }) => (
	<QPAddress selectable address={value} style={[styles.rowValue, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.xs }]} />
)

/**
 * Enviar, paso 2 (TRON y EVM): la app construye la tx, la VERIFICA (lo que
 * se muestra sale de la tx, no del formulario), estima la fee en el nativo
 * de la red y, tras el gate de PIN/biometría, firma y difunde.
 *
 * Idempotencia local: la firma se retiene en un ref solo para re-difundir
 * la MISMA tx (mismo hash) si la difusión falló por red; un doble tap no
 * firma dos veces. Si la tx tiene vigencia (TRON, 60s) y expiró, se
 * reconstruye desde cero.
 *
 * Cuando el envío es el DEPÓSITO de un intercambio (`exchangeUuid`), antes de
 * pedir el PIN se comprueba que no haya salido ya uno y que la orden siga
 * esperándolo (`checkDeposit`): un segundo depósito no se cambia, se queda a la
 * espera de una devolución manual. La nota de que salió se escribe al difundir
 * (no al confirmarse) y se borra solo si consta que no entró.
 *
 * El pago de un pedido sin cuenta (`guestOrderCode`) sigue el mismo camino: importe exacto,
 * nota `guest:<código>` y comprobación previa (`checkGuestDeposit`: sin pago previo, el pedido
 * aún sin pagar y a ESA dirección). Al salir vuelve al pedido.
 */
const WalletSendConfirm = ({ navigation, route }: Props) => {

	const { assetId, to, amount, exchangeUuid, guestOrderCode } = route.params
	// La nota del depósito: la del intercambio o la del pedido sin cuenta
	const depositKey = exchangeUuid ?? (guestOrderCode ? guestDepositKey(guestOrderCode) : null)
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	const { user, isAuthenticated } = useAuth()
	const { addresses } = useWallet()
	const registry = useEffectiveRegistry()
	const { all } = useWalletAssets()
	const asset = useMemo(() => all.find(a => a.id === assetId), [all, assetId])
	const chain = asset ? registry.chains[asset.chainKey] : undefined
	const native = useMemo(() => (asset ? all.find(a => a.id === nativeAssetId(asset.chainKey)) : undefined), [all, asset])

	const describe = useCallback((err: unknown) => describeError(err, t), [t])
	const onSent = useCallback((txid: string) => {
		// Si este envío ES el depósito de un intercambio, el final no es aquí: el usuario
		// vuelve al seguimiento, que es donde va a ver llegar la otra moneda.
		//
		// Se anota en disco ANTES de navegar. El proveedor tarda en ver la transferencia, y
		// hasta entonces la orden sigue diciendo "esperando tu envío": sin esta nota, el
		// seguimiento le volvía a ofrecer la dirección y el botón de enviar justo después de
		// enviar, y un segundo depósito no se cambia, se queda esperando devolución manual.
		if (exchangeUuid) {
			markDepositSent(exchangeUuid, txid)
			// `popTo` y no `replace`: si se vino desde el seguimiento, se vuelve a ESE (con la
			// nota ya puesta). `replace` dejaba debajo una copia vieja que seguía ofreciendo
			// «Enviar ahora» al volver atrás
			navigation.popTo(ROUTES.WALLET_EXCHANGE_STATUS, { uuid: exchangeUuid, sentTxid: txid })
			return
		}
		// El pago de un pedido sin cuenta: de vuelta al pedido, que verá entrar el pago
		if (guestOrderCode) {
			markDepositSent(guestDepositKey(guestOrderCode), txid)
			navigation.popTo(ROUTES.GUEST_CHECKOUT, { code: guestOrderCode })
			return
		}
		navigation.replace(ROUTES.WALLET_SEND_SUCCESS, { assetId, txid, amount, to })
	}, [navigation, assetId, amount, to, exchangeUuid, guestOrderCode])

	// Depósito de un intercambio: la nota se escribe en cuanto la firma va a salir hacia la
	// red (si la respuesta se pierde, el envío pudo entrar igual) y se retira solo si consta
	// que no entró ni entrará
	const onDepositAttempt = useCallback((txid: string | null, ref: SentRef | null) => markDepositAttempt(depositKey!, txid, ref), [depositKey])
	const onDepositDropped = useCallback(() => { clearDepositSent(depositKey!) }, [depositKey])

	// Patrocinio: QvaPay paga el fee de un GOLD en USDT/USDC de Solana y USDT de BSC. Si
	// hay permiso, la tx se construye con su pagador (Solana) o con gasPrice 0 (BSC) y la
	// difunde el backend; si no, envío normal.
	// Sin sesión (modo wallet) no hay patrocinio: el permiso lo concede el backend
	const gasless = useGaslessSend({ asset, to, amount: asset ? parseUnitsSafe(amount, asset.decimals).toString() : '', enabled: isAuthenticated })

	const tx = useWalletSendTx({
		asset, chain, addresses, to, amount, assetId, onSent, describeError: describe, sponsor: gasless.bridge, sponsorResolver: gasless.resolver,
		// Un depósito tiene que llegar por el importe EXACTO de la orden: en Bitcoin, nada de «enviar todo»
		...(depositKey && { onAttempt: onDepositAttempt, onDropped: onDepositDropped, exact: true }),
	})
	const { phase, prepared, error, feeTier, busy } = tx

	// La dirección propia de cada activo: contra ellas se contrasta a quién paga y devuelve una orden
	const ownAddress = useCallback((id: string) => {
		const found = all.find(candidate => candidate.id === id)
		return found && addresses ? { kind: found.kind, address: addressForKind(addresses, found.kind) } : null
	}, [all, addresses])

	// Antes de pedir el PIN de un depósito: ¿salió ya uno?, ¿la orden sigue esperándolo?, ¿es de esta wallet?
	const [checkingDeposit, setCheckingDeposit] = useState(false)
	const { openAuth } = tx
	const confirm = useCallback(async () => {
		if (!exchangeUuid && !guestOrderCode) { openAuth(); return }
		if (checkingDeposit) return
		setCheckingDeposit(true)
		try {
			if (guestOrderCode) {
				if (!asset) return
				const guestCheck = await checkGuestDeposit(guestOrderCode, { to, kind: asset.kind })
				if (guestCheck.allowed) { openAuth(); return }
				if (guestCheck.reason === 'unknown') { toast.error(t('store.guest.walletGuard.checkFailed')); return }
				if (guestCheck.reason === 'foreign') { toast.error(t('store.guest.walletGuard.foreign')); return }
				toast(t(guestCheck.reason === 'sent' ? 'store.guest.walletGuard.alreadySent' : 'store.guest.walletGuard.closed'))
				navigation.popTo(ROUTES.GUEST_CHECKOUT, { code: guestOrderCode })
				return
			}
			if (!exchangeUuid) return
			const check = await checkDeposit(exchangeUuid, { to, own: ownAddress })
			if (check.allowed) { openAuth(); return }
			// Si no se pudo comprobar no se firma: reintentar es gratis, un doble depósito no
			if (check.reason === 'unknown') { toast.error(t('crypto.wallet.exchange.depositGuard.checkFailed')); return }
			// La orden paga o devuelve a una dirección que no es de esta wallet: no se firma, y no hay nada que reintentar
			if (check.reason === 'foreign') { toast.error(t('crypto.wallet.exchange.depositGuard.foreign')); return }
			toast(t(check.reason === 'sent' ? 'crypto.wallet.exchange.depositGuard.alreadySent' : 'crypto.wallet.exchange.depositGuard.closed'))
			navigation.popTo(ROUTES.WALLET_EXCHANGE_STATUS, { uuid: exchangeUuid, ...(check.reason === 'sent' && check.txid ? { sentTxid: check.txid } : {}) })
		} finally { setCheckingDeposit(false) }
	}, [exchangeUuid, guestOrderCode, asset, checkingDeposit, openAuth, navigation, t, to, ownAddress])

	// Cuánto exige la red y si el nativo alcanza para pagarlo
	const { feeEstimated, feeMax, sentNative, feeRequired, insufficientNative } = sendFeeState({
		prepared,
		isNativeAsset: asset?.contract === null,
		nativeAmount: native?.amount,
		nativeDecimals: chain?.native.decimals ?? 18,
		amount,
	})

	// --- Energía TRON: ¿este envío quema TRX por no tener energía? ---
	const prices = usePriceMap()
	// El alquiler se cobra del saldo QvaPay: sin sesión no se pide ni se ofrece
	const energyPrices = useEnergyPricesQuery(isAuthenticated)
	const [rentOpen, setRentOpen] = useState(false)
	const energy = useEnergyOffer({
		prepared,
		nativeBalanceSun: parseUnitsSafe(native?.amount ?? '0', chain?.native.decimals ?? 6),
		sentNativeSun: sentNative,
		trxPriceUsd: native ? assetPrice(native, prices) : null,
		qvapayBalanceUsd: Number(user?.balance || 0),
		priceRows: energyPrices.data?.data,
		bounds: energyPrices.data?.meta,
	})

	// Un alquiler ya COBRADO para la dirección que firma y aún sin entregar (se compró antes
	// de cerrar la app): se arma el mismo latch que al comprarlo aquí. Sin esto, al volver
	// el aviso ofrecía alquilar otra vez
	const pendingEnergy = usePendingEnergyOrder(isAuthenticated ? user?.uuid : null)
	const signer = prepared?.kind === 'tron' ? prepared.intent.from : null
	const { markEnergyPending } = tx
	useEffect(() => {
		if (pendingEnergy && signer && pendingEnergy.target_address === signer) { markEnergyPending() }
	}, [pendingEnergy, signer, markEnergyPending])

	// ¿El destino imita a una dirección de confianza (address poisoning)? Sin veredicto, o con
	// uno de los que bloquean sin que el usuario diga que lo revisó, no se firma
	const recipient = useRecipientCheck(asset, to)
	// Lo marcado vale para ESE aviso: si pasa a señalar otra dirección, hay que volver a revisar
	const [checkedFor, setCheckedFor] = useState<string | null>(null)
	const recipientKey = recipient ? `${recipient.kind}:${recipient.kind === 'lookalike' ? `${recipient.of}:${recipient.known}:${recipient.ofOwn}` : ''}` : null
	const recipientChecked = recipientKey !== null && checkedFor === recipientKey
	const recipientBlocks = recipient === null || (isBlockingVerdict(recipient) && !recipientChecked)
	// El veredicto depende de precios que se refrescan solos, así que puede cambiar con el PIN
	// abierto, y la biometría llama al callback que capturó ANTES de esperar al sistema: se
	// vuelve a mirar al firmar, no solo al pulsar el botón
	const recipientBlocksRef = useRef(recipientBlocks)
	useEffect(() => { recipientBlocksRef.current = recipientBlocks }, [recipientBlocks])
	const { onAuthorized: signAndSend, closeAuth } = tx
	const onAuthorized = useCallback(() => {
		if (recipientBlocksRef.current) { closeAuth(); return }
		signAndSend()
	}, [signAndSend, closeAuth])

	if (!asset || !chain) {
		return <View style={[containerStyles.subContainer, styles.center]}><ActivityIndicator color={theme.colors.primary} /></View>
	}

	// Lo decide la tx CONSTRUIDA, no el permiso: si el patrocinio se cayó entre pedirlo
	// y preparar, la pantalla tiene que volver a enseñar la comisión de verdad
	const sponsored = (prepared?.kind === 'solana' || prepared?.kind === 'evm') && prepared.inner.sponsored

	const nativeDecimals = chain.native.decimals
	const nativeSymbol = chain.native.symbol
	// Lo que se muestra sale de la tx CONSTRUIDA, no del formulario
	const verifiedAmount = prepared ? formatUnits(prepared.summary.amount, asset.decimals) : amount
	const fee = (value: bigint) => t('crypto.wallet.send.feeNative', { amount: displayAmount(formatUnits(value, nativeDecimals)), symbol: nativeSymbol })
	// Sin nativo para la comisión, el aviso dice en QUÉ RED hace falta: ETH lo es de Ethereum y
	// de Base, y a quien lo tiene en la otra «te falta ETH» le parece un fallo de la app
	// Una cuenta TRON que nunca recibió TRX no está activada: la red no le da cuota diaria de
	// ancho de banda (600 en una activada). Recibir USDT no la activa, y entonces lo que hay que
	// decir es que se activa sola al recibir TRX, no que falte ancho de banda
	const tronInactive = prepared?.kind === 'tron' && prepared.inner.resources.freeBandwidthLimit === 0n
	const nativeElsewhere = insufficientNative && asset.contract !== null
		? all.find(other => other.contract === null && other.symbol === nativeSymbol && other.chainKey !== asset.chainKey && parseUnitsSafe(other.amount, other.decimals) > 0n)?.chainName ?? null
		: null
	const authSubtitle = t('crypto.wallet.auth.sendSubtitle', { amount: displayAmount(verifiedAmount), symbol: asset.symbol, address: shortAddress(to) })
	const total = asset.contract === null
		? fee(sentNative + feeEstimated)
		: `${displayAmount(verifiedAmount)} ${asset.symbol} + ${fee(feeEstimated)}`

	return (
		<ScrollView style={containerStyles.subContainer} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="wallet-send-confirm">

			<View style={styles.hero}>
				<QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} size={56} ringColor={theme.colors.background} />
				<Text style={[textStyles.amount, styles.heroAmount, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.displaySm }]}>−{displayAmount(verifiedAmount)} {asset.symbol}</Text>
				<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.send.viaNetwork', { network: asset.chainName })}</Text>
			</View>

			<SendSummaryCard
				sponsored={sponsored}
				theme={theme}
				to={to}
				from={addresses ? addressForKind(addresses, asset.kind) : ''}
				phase={phase}
				prepared={prepared}
				feeEstimated={feeEstimated}
				feeMax={feeMax}
				feeTier={feeTier}
				onPickTier={tx.setFeeTier}
				busy={busy}
				fee={fee}
				total={total}
			/>

			<RecipientNotice
				theme={theme}
				verdict={recipient}
				kind={asset.kind}
				to={to}
				checked={recipientChecked}
				onToggle={() => setCheckedFor(current => (current === recipientKey ? null : recipientKey))}
				disabled={busy}
				// La dirección de un depósito de intercambio la genera el proveedor dentro de la app:
				// no hay "la que te dieron" con la que compararla. Los avisos que bloquean se quedan
				remindNew={!exchangeUuid && !guestOrderCode}
			/>

			<SendNotices
				prepared={prepared}
				symbol={asset.symbol}
				fee={fee}
				feeEstimated={feeEstimated}
				insufficientNative={insufficientNative}
				needed={displayAmount(formatUnits(feeRequired + sentNative, nativeDecimals))}
				have={displayAmount(native?.amount ?? '0')}
				nativeSymbol={nativeSymbol}
				network={asset.chainName}
				sendsNative={asset.contract === null}
				nativeElsewhere={nativeElsewhere}
				tronInactive={tronInactive}
				error={phase === 'error' ? error : null}
			/>

			<GaslessNotice state={gasless.state} sponsored={sponsored} chain={sponsorChainFor(asset)} onGold={() => navigation.navigate(ROUTES.GOLD_CHECK)} />

			<EnergyNotice
				// Sin sesión no se ofrece alquilar (se paga con saldo QvaPay), y el aviso de ancho de banda
				// siempre llega junto al de «falta TRX», que ya lo incluye en la comisión. Con la cuenta sin
				// activar, ese aviso explica la causa: la banda gratis llega al activarla
				decision={isAuthenticated && !tronInactive ? energy?.decision ?? null : null}
				fee={fee}
				phase={phase}
				rented={tx.energyRented}
				slow={tx.energySlow}
				pending={tx.energyPending}
				onRent={() => setRentOpen(true)}
			/>

			<Notice icon="shield-halved" tone="neutral" text={t('crypto.wallet.send.irreversible')} />

			<View style={styles.spacer} />

			<View style={styles.actions}>
				{phase === 'error' ? (
					<QPButton title={t('crypto.wallet.send.retry')} onPress={tx.retry} testID="send-retry" />
				) : (
					<QPButton
						title={t(CONFIRM_LABEL[phase] ?? 'crypto.wallet.send.confirm')}
						onPress={confirm}
						disabled={phase !== 'ready' || insufficientNative || recipientBlocks}
						loading={phase === 'preparing' || busy || checkingDeposit}
						hold
						testID="send-confirm"
					/>
				)}
				<QPButton title={t('crypto.wallet.send.back')} onPress={() => navigation.goBack()} variant="secondary" disabled={busy} testID="send-back" />
			</View>

			<WalletAuthModal visible={tx.authVisible} subtitle={authSubtitle} onClose={tx.closeAuth} onAuthorized={onAuthorized} />

			{!!energy && (
				<EnergyRentModal
					visible={rentOpen}
					// SIEMPRE el remitente: la energía se delega a quien FIRMA, no a
					// quien recibe el dinero. Pasar `to` aquí sería regalar la compra
					targetAddress={prepared?.intent.from ?? ''}
					volume={energy.volume}
					duration="1h"
					estimatedUsd={energy.rentPriceUsd}
					onClose={() => setRentOpen(false)}
					// El latch se arma al COBRAR, no al entregar: una orden que se
					// queda en curso no llega a `onRented` y el CTA volvería a salir
					onCharged={tx.markEnergyRented}
					onRented={() => { setRentOpen(false); tx.onEnergyRented() }}
					onSeeOrders={() => { setRentOpen(false); navigation.navigate(ROUTES.WALLET_ENERGY_ORDERS) }}
				/>
			)}
		</ScrollView>
	)
}

/** Texto del botón principal según la fase; el resto de fases confirma. */
const CONFIRM_LABEL: Partial<Record<SendPhase, string>> = {
	signing: 'crypto.wallet.send.signing',
	broadcasting: 'crypto.wallet.send.broadcasting',
	waitingEnergy: 'crypto.wallet.send.energy.waiting',
}

/**
 * Tarjeta de resumen: destino, origen, comisión (con sus niveles si la red los ofrece),
 * techo autorizado cuando lo hay y total a debitar.
 */
const SendSummaryCard = ({ theme, to, from, phase, prepared, feeEstimated, feeMax, feeTier, onPickTier, busy, fee, total, sponsored }: {
	theme: Theme, to: string, from: string, phase: SendPhase, prepared: PreparedSend | null, feeEstimated: bigint,
	feeMax: bigint | null, feeTier: FeeTier, onPickTier: (tier: FeeTier) => void, busy: boolean, fee: (value: bigint) => string, total: string,
	/** La paga QvaPay: no es que la red no cobre, es que no la paga el usuario. */
	sponsored: boolean
}) => {

	const { t } = useTranslation()
	const networkFee = phase === 'preparing' ? '…'
		: sponsored ? t('crypto.wallet.send.gasless.free')
			: feeEstimated === 0n ? t('crypto.wallet.send.feeFree') : fee(feeEstimated)
	// El techo solo se muestra cuando de verdad difiere de lo estimado (EVM)
	const showFeeLimit = feeMax !== null && feeMax > feeEstimated

	return (
		<QPCard style={{ paddingVertical: theme.spacing.xs }}>
			<QPKeyValueRow label={t('crypto.wallet.send.toLabel')}><AddressValue theme={theme} value={to} /></QPKeyValueRow>
			<QPKeyValueRow label={t('crypto.wallet.send.fromLabel')}><AddressValue theme={theme} value={from} /></QPKeyValueRow>
			<QPKeyValueRow label={t('crypto.wallet.send.networkFee')} value={networkFee} numeric />
			<SendFeeTiers prepared={prepared} feeTier={feeTier} onPick={onPickTier} busy={busy} fee={fee} theme={theme} />

			{showFeeLimit && <QPKeyValueRow label={t('crypto.wallet.send.feeLimit')} value={fee(feeMax)} numeric />}
			<QPKeyValueRow label={t('crypto.wallet.send.total')} value={total} total last />
		</QPCard>
	)
}

/** Niveles de comisión que ofrece la red (lento/normal/rápido), si los ofrece. */
const SendFeeTiers = ({ prepared, feeTier, onPick, busy, fee, theme }: { prepared: PreparedSend | null, feeTier: FeeTier, onPick: (tier: FeeTier) => void, busy: boolean, fee: (value: bigint) => string, theme: Theme }) => {

	const { t } = useTranslation()
	const options = prepared?.summary.feeOptions ?? []
	if (options.length === 0) return null

	return (
		<View style={styles.tiers}>
			{options.map(option => {
				const selected = option.tier === feeTier
				return (
					<QPPressable
						key={option.tier}
						onPress={() => { if (!busy && option.tier !== feeTier) onPick(option.tier) }}
						style={[styles.tier, selected ? { backgroundColor: theme.colors.primary } : { backgroundColor: theme.colors.elevation }]}
						accessibilityRole="button"
						accessibilityState={{ selected }}
					>
						<Text style={{ color: selected ? theme.colors.buttonText : theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.xs }}>
							{t(`crypto.wallet.send.feeTiers.${option.tier}`)}
						</Text>
						<Text style={{ color: selected ? theme.colors.buttonText : theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }} numberOfLines={1}>
							{fee(option.feeEstimated)}
						</Text>
						{option.etaMinutes !== null && (
							<Text style={{ color: selected ? theme.colors.buttonText : theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>
								{t('crypto.wallet.send.feeEta', { minutes: option.etaMinutes })}
							</Text>
						)}
					</QPPressable>
				)
			})}
		</View>
	)
}

/**
 * Lo que conviene saber antes de firmar: peculiaridades de la red (barrido de BTC, alta de
 * cuenta), falta de nativo para la comisión y el error del último intento.
 */
const SendNotices = ({ prepared, symbol, fee, feeEstimated, insufficientNative, needed, have, nativeSymbol, network, sendsNative, nativeElsewhere, tronInactive, error }: {
	prepared: PreparedSend | null, symbol: string, fee: (value: bigint) => string, feeEstimated: bigint,
	insufficientNative: boolean, needed: string, have: string, nativeSymbol: string,
	/** Red del activo que se envía: la comisión se paga en SU nativo. */
	network: string,
	/** Se envía el propio nativo: lo que no alcanza es importe + comisión, no «la comisión». */
	sendsNative: boolean,
	/** Otra red donde el usuario SÍ tiene ese mismo nativo (ETH en Base, p. ej.), o null. */
	nativeElsewhere: string | null,
	/** Cuenta TRON sin activar: el TRX que falta, además, la activa. */
	tronInactive: boolean,
	error: string | null
}) => {

	const { t } = useTranslation()
	const shortfall = sendsNative
		? t('crypto.wallet.send.errors.amountPlusFee', { needed, have, symbol: nativeSymbol })
		: tronInactive
			? t('crypto.wallet.send.errors.tronInactive', { needed, symbol: nativeSymbol })
			: [
			t('crypto.wallet.send.errors.noGasForFee', { needed, have, symbol: nativeSymbol, network }),
			nativeElsewhere ? t('crypto.wallet.send.errors.noGasElsewhere', { symbol: nativeSymbol, network, other: nativeElsewhere }) : '',
		].filter(Boolean).join(' ')

	return (
		<>
			{prepared?.kind === 'btc' && prepared.inner.selection.sendAll && (
				<Notice icon="circle-info" tone="info" text={t('crypto.wallet.send.btcSendAll', { fee: displayAmount(formatUnits(feeEstimated, 8)) })} />
			)}
			{!!prepared?.summary.activatesAccount && (
				<Notice icon="circle-info" tone="info" text={t('crypto.wallet.send.activatesAccount')} testID="send-activates-account" />
			)}
			{!!prepared?.summary.accountCreationFee && (
				<Notice icon="circle-info" tone="info" text={t('crypto.wallet.send.createsTokenAccount', { symbol, fee: fee(prepared.summary.accountCreationFee) })} testID="send-creates-token-account" />
			)}
			{insufficientNative && (
				<Notice icon="triangle-exclamation" tone="danger" text={shortfall} testID="send-no-gas" />
			)}
			{!!error && (
				<Notice icon="triangle-exclamation" tone="danger" text={error} testID="send-error" />
			)}
		</>
	)
}

/**
 * El patrocinio (Solana y BSC), contado al usuario.
 *
 * Tres estados que merecen decirse y uno que no: cuando hay permiso se recuerda cuántos
 * envíos gratis le quedan; cuando no es GOLD se le enseña lo que se está perdiendo;
 * cuando agotó la cuota se le dice a qué hora vuelve. Un `disabled` —el producto apagado
 * o el backend caído— se calla: no hay nada que el usuario pueda hacer al respecto.
 */
const GaslessNotice = ({ state, sponsored, chain, onGold }: { state: GaslessState, sponsored: boolean, chain: SponsorChain | null, onGold: () => void }) => {

	const { t } = useTranslation()

	if (state.phase === 'pending') {
		return <Notice icon="circle-info" tone="info" text={t('crypto.wallet.send.gasless.pending')} testID="gasless-pending" />
	}

	// El gratis no salió y no se gastó nada: el resumen ya enseña la comisión de verdad
	if (state.phase === 'failed') {
		return <Notice icon="circle-info" tone="warning" text={t('crypto.wallet.send.gasless.failed')} testID="gasless-failed" />
	}

	if (sponsored) {
		const notice = sponsoredNotice(state.remainingToday)
		return (
			<Notice
				icon="circle-info"
				tone="success"
				text={notice === 'remaining'
					? t('crypto.wallet.send.gasless.remaining', { count: state.remainingToday })
					: t('crypto.wallet.send.gasless.lastFree')}
				testID="gasless-sponsored"
			/>
		)
	}

	if (state.phase !== 'ineligible') { return null }

	if (state.reason === 'not_gold') {
		return <Notice icon="crown" tone="warning" text={t(chain === 'bsc' ? 'crypto.wallet.send.gasless.goldHookBsc' : 'crypto.wallet.send.gasless.goldHook')} action={t('crypto.wallet.send.gasless.goldCta')} onPress={onGold} testID="gasless-not-gold" />
	}
	if (state.reason === 'quota_exhausted') {
		const time = state.renewsAt ? new Date(state.renewsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '00:00'
		return <Notice icon="circle-info" tone="neutral" text={t('crypto.wallet.send.gasless.exhausted', { time })} testID="gasless-exhausted" />
	}
	if (state.reason === 'wallet_not_registered') {
		return <Notice icon="circle-info" tone="neutral" text={t('crypto.wallet.send.gasless.walletNotRegistered')} testID="gasless-not-registered" />
	}
	// `disabled`: no hay nada que contar ni nada que el usuario pueda hacer
	return null
}

/**
 * Lo que costaría (o ahorraría) alquilar energía para ESTA transacción.
 *
 * Todo sale de `prepared.inner`: los recursos y los precios de red con los
 * que el nodo construyó la tx. Mezclarlos con una consulta aparte haría
 * parpadear el aviso cuando dos nodos van a alturas distintas.
 */
const useEnergyOffer = ({ prepared, nativeBalanceSun, sentNativeSun, trxPriceUsd, qvapayBalanceUsd, priceRows, bounds }: {
	prepared: PreparedSend | null
	nativeBalanceSun: bigint
	sentNativeSun: bigint
	trxPriceUsd: number | null
	qvapayBalanceUsd: number
	priceRows: EnergyPriceRow[] | undefined
	/** Topes vivos del proveedor: si sube el mínimo, pedir el viejo es un 400 tras confirmar. */
	bounds: { min_volume?: number, max_volume?: number } | undefined
}) => useMemo(() => {

	if (prepared?.kind !== 'tron') { return null }
	const breakdown = computeTronBurnBreakdown(prepared.inner.fee, prepared.inner.resources, prepared.inner.params)
	const limits = { min: bounds?.min_volume, max: bounds?.max_volume }
	const volume = rentVolumeFor(breakdown.energyShort, limits)
	// Para enviar ahora mismo, una hora sobra y es lo más barato
	const rentPriceUsd = volume === null ? null : estimatePrice(priceRows, volume, '1h')
	const decision = shouldOfferRental({ breakdown, nativeBalanceSun, sentNativeSun, qvapayBalanceUsd, trxPriceUsd, rentPriceUsd, bounds: limits })
	return { breakdown, volume: volume ?? 0, rentPriceUsd, decision }

}, [prepared, nativeBalanceSun, sentNativeSun, trxPriceUsd, qvapayBalanceUsd, priceRows, bounds])

/**
 * El aviso de energía de TRON, que es el único de la pantalla que propone
 * hacer algo. Tres estados y en ese orden:
 *
 * 1. Esperando la delegación recién comprada (y su versión "la red va lenta").
 * 2. Falta TRX para el ancho de banda: se avisa SIN ofrecer alquiler, porque
 *    la energía no lo cubre y comprarla no desbloquearía el envío.
 * 3. Merece la pena alquilar, porque desbloquea el envío o porque ahorra.
 *
 * Una vez comprada la energía para este envío, el aviso no vuelve a
 * ofrecerla: el nodo puede tardar en verla y reofrecerla sería un doble cobro.
 */
const EnergyNotice = ({ decision, fee, phase, rented, slow, pending, onRent }: {
	decision: RentalDecision | null, fee: (value: bigint) => string,
	phase: SendPhase, rented: boolean, slow: boolean, pending: boolean, onRent: () => void
}) => {

	const { t } = useTranslation()

	if (phase === 'waitingEnergy') {
		return <Notice icon="bolt" tone="info" text={t('crypto.wallet.send.energy.waiting')} testID="energy-waiting" />
	}
	if (slow) {
		return <Notice icon="bolt" tone="info" text={t('crypto.wallet.send.energy.waitingSlow')} testID="energy-slow" />
	}
	// Solo mientras el envío siga quemando TRX: con la energía ya entregada no hay nada que decir
	if (pending && decision && decision.reason !== 'no') {
		return <Notice icon="bolt" tone="info" text={t('crypto.wallet.send.energy.pendingOrder')} testID="energy-pending-order" />
	}
	if (!decision || rented) { return null }

	if (decision.reason === 'no') {
		if (decision.why !== 'bandwidth' || !decision.trxShortSun) { return null }
		return (
			<Notice
				icon="triangle-exclamation"
				tone="warning"
				text={t('crypto.wallet.send.energy.bandwidth', { needed: fee(decision.trxShortSun) })}
				testID="energy-bandwidth"
			/>
		)
	}

	const text = decision.reason === 'cheaper'
		? t('crypto.wallet.send.energy.cheaper', { burn: formatUsd(decision.burnUsd), price: formatUsd(decision.rentUsd), saved: formatUsd(decision.savedUsd) })
		: decision.burnUsd === null
			? t('crypto.wallet.send.energy.unblocksNoPrice', { volume: decision.volume.toLocaleString(), price: formatUsd(decision.rentUsd) })
			: t('crypto.wallet.send.energy.unblocks', { burn: formatUsd(decision.burnUsd), volume: decision.volume.toLocaleString(), price: formatUsd(decision.rentUsd) })

	return (
		<Notice icon="bolt" tone="warning" text={text} action={t('crypto.wallet.send.energy.cta')} onPress={onRent} testID="energy-offer" />
	)
}

/**
 * Lo que el historial dice del destino. `lookalike` y `poisoner` son el address poisoning:
 * aviso rojo y el botón de firmar bloqueado hasta que el usuario marca que revisó la
 * dirección ENTERA. Si al destino ya se le envió (`lookalike` con `known`), el aviso no dice
 * cuál de las dos es la buena, porque no se sabe. `new` solo recuerda compararla (salvo
 * `remindNew` en false); `known` y `self` no pintan nada.
 */
const RecipientNotice = ({ theme, verdict, kind, to, checked, onToggle, disabled, remindNew }: {
	theme: Theme, verdict: RecipientVerdict | null, kind: ChainKind, to: string,
	checked: boolean, onToggle: () => void, disabled: boolean, remindNew: boolean
}) => {

	const { t } = useTranslation()

	if (verdict?.kind === 'new') {
		return remindNew ? <Notice icon="circle-info" tone="neutral" text={t('crypto.wallet.send.recipient.new')} /> : null
	}
	if (!verdict || !isBlockingVerdict(verdict)) { return null }

	// Solo una dirección propia prueba cuál es la buena: con una de fuera, el aviso no señala ninguna
	const certain = isCertainLookalike(verdict)
	const ink = toneInk(theme, 'danger')
	const text = { color: ink, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm, lineHeight: scaleType(theme, 20) }

	return (
		<QPNotice tone="danger" icon="triangle-exclamation" testID={`recipient-${verdict.kind}`} title={verdict.kind === 'poisoner' ? t('crypto.wallet.send.recipient.poisonerTitle') : certain ? t('crypto.wallet.send.recipient.ownTitle') : t('crypto.wallet.send.recipient.twinTitle')}>
			<View style={[styles.noticeBody, { gap: theme.spacing.sm, marginTop: 2 }]}>
				<Text style={text}>
					{verdict.kind === 'poisoner' ? t('crypto.wallet.send.recipient.poisoner') : certain ? t('crypto.wallet.send.recipient.own') : verdict.known ? t('crypto.wallet.send.recipient.twin') : t('crypto.wallet.send.recipient.similar')}
				</Text>
				{verdict.kind === 'lookalike' && (
					<View style={styles.recipientCompare}>
						<DiffLine theme={theme} label={t('crypto.wallet.send.recipient.sendingTo')} diff={addressDiff(kind, to, verdict.of)} />
						<DiffLine theme={theme} label={certain ? t('crypto.wallet.send.recipient.ownLabel') : t('crypto.wallet.send.recipient.otherSimilar')} diff={addressDiff(kind, verdict.of, to)} />
					</View>
				)}
				<QPPressable
					onPress={onToggle}
					disabled={disabled}
					accessibilityRole="checkbox"
					accessibilityState={{ checked, disabled }}
					style={styles.recipientCheck}
					testID="recipient-checked"
				>
					<QPCheckbox checked={checked} size={20} color={ink} />
					<Text style={[text, styles.noticeText, { fontFamily: theme.typography.fontFamily.medium }]}>{t('crypto.wallet.send.recipient.checked')}</Text>
				</QPPressable>
			</View>
		</QPNotice>
	)
}

/** Una de las dos direcciones del aviso: los extremos que imita, y en rojo el medio que cambia. */
const DiffLine = ({ theme, label, diff }: { theme: Theme, label: string, diff: AddressDiff }) => (
	<View style={styles.recipientLine}>
		<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>{label}</Text>
		<Text selectable style={[monoFont(theme), { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.xs }]}>
			{diff.head}
			<Text style={[monoFont(theme, { fontFamily: theme.typography.fontFamily.semiBold }), styles.recipientDiff, { color: theme.colors.dangerText }]}>{diff.middle}</Text>
			{diff.tail}
		</Text>
	</View>
)

/** Aviso de la pantalla sobre `QPNotice`; con `action`, el enlace que propone hacer algo va debajo. */
const Notice = ({ icon, tone, text, action, onPress, testID }: {
	icon: IconName, tone: NoticeTone, text: string,
	/** Para los E2E: la acción, si la hay, lleva el mismo con `-action`. */
	testID?: string,
	/** Con `action` el aviso deja de ser informativo y propone hacer algo. */
	action?: string, onPress?: () => void
}) => {
	const { theme } = useTheme()
	if (!action || !onPress) { return <QPNotice tone={tone} icon={icon} testID={testID}>{text}</QPNotice> }
	const ink = toneInk(theme, tone === 'info' ? 'primary' : tone)
	return (
		<QPNotice tone={tone} icon={icon} testID={testID}>
			<View style={[styles.noticeBody, { gap: theme.spacing.sm }]}>
				<Text style={{ color: ink, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm, lineHeight: scaleType(theme, 20) }}>{text}</Text>
				<QPPressable onPress={onPress} accessibilityRole="button" style={styles.noticeAction} testID={testID ? `${testID}-action` : undefined}>
					<Text style={{ color: ink, fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.sm }}>{action}</Text>
				</QPPressable>
			</View>
		</QPNotice>
	)
}

/** Mensaje legible según la capa que falló (verificación, nodos, nodo concreto). */
const describeError = (err: unknown, t: (key: string, opts?: Record<string, unknown>) => string): string => {
	if (err instanceof TronVerifyError || err instanceof EvmVerifyError || err instanceof StacksVerifyError || err instanceof SolanaVerifyError) return t('crypto.wallet.send.errors.verifyFailed')
	if (err instanceof SolanaExpiredError) return t('crypto.wallet.send.errors.expired')
	if (err instanceof TxExpiredError) return t('crypto.wallet.send.errors.expired')
	if (err instanceof TxUnconfirmedError) return t('crypto.wallet.send.errors.unconfirmed')
	// Ningún nodo dio un precio de gas razonable: no es que no haya nodos
	if (isGasPriceOutOfRange(err)) return t('crypto.wallet.send.errors.feeTooHigh')
	// La red rechazó el envío por saldo (un token sin nativo para la comisión, p. ej.): los
	// tres nodos dicen lo mismo y eso no es «ningún nodo responde»
	if (isInsufficientFunds(err)) return t('crypto.wallet.send.errors.nodeInsufficient')
	if (err instanceof AllRpcsFailedError) return t('crypto.wallet.send.errors.noNodes')
	const message = (err as Error)?.message ?? ''
	// La regla de renta de Solana llega como un rechazo de simulación sin explicación:
	// el mensaje útil lo pone `prepareSolanaSend` antes de firmar
	if (/seguir existiendo|InsufficientFundsForRent/i.test(message)) return t('crypto.wallet.send.errors.solanaRent')
	if (/balance is not sufficient|insufficient funds|exceeds balance|insufficient/i.test(message)) return t('crypto.wallet.send.errors.nodeInsufficient')
	// Bitcoin: el saldo da para el importe pero no para el importe MÁS la comisión
	if (/sin fondos suficientes para la cantidad más la comisión|el saldo no cubre la comisión/.test(message)) return t('crypto.wallet.send.errors.feeNotCovered')
	// La simulación ya dice que el contrato lo rechazaría: no se firma. El motivo del nodo
	// («REVERT opcode executed», «execution reverted») no le dice nada a quien envía
	if (/revertir[ií]a|\brevert/i.test(message)) return t('crypto.wallet.send.errors.wouldRevert')
	return message ? t('crypto.wallet.send.errors.generic', { message }) : t('crypto.wallet.send.errors.unknown')
}

const styles = StyleSheet.create({
	center: { alignItems: 'center', justifyContent: 'center' },
	// flexGrow + el spacer empujan las acciones al fondo cuando el contenido no llena la pantalla
	content: { gap: 12, paddingTop: 8, paddingBottom: 24, flexGrow: 1 },
	spacer: { flex: 1 },
	hero: { alignItems: 'center', gap: 6, paddingBottom: 8 },
	heroAmount: { marginTop: 8 },
	rowValue: { flexShrink: 1, textAlign: 'right' },
	tiers: { flexDirection: 'row', gap: 8, paddingVertical: 12 },
	tier: { flex: 1, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 8, alignItems: 'center', gap: 2 },
	noticeBody: { flex: 1 },
	noticeText: { flex: 1 },
	noticeAction: { alignSelf: 'flex-start', paddingVertical: 2 },
	recipientCompare: { gap: 8 },
	recipientLine: { gap: 2 },
	recipientDiff: { textDecorationLine: 'underline' },
	recipientCheck: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
	actions: { gap: 8, marginTop: 8 },
})

export default WalletSendConfirm
