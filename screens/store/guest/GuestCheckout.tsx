import { useCallback, useEffect, useMemo, useState } from 'react'
import { AppState, Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useFocusEffect, useIsFocused } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { tint, toneInk, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'
import type { Tone } from '../../../theme/themeUtils'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPFitText from '../../../ui/particles/QPFitText'
import QPIcon from '../../../ui/particles/QPIcon'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPLoader from '../../../ui/particles/QPLoader'
import QPNotice from '../../../ui/particles/QPNotice'
import QPQRCode from '../../../ui/particles/QPQRCode'
import { QPStatusBadge } from '../../../ui/particles/QPBadge'
import type { IconName } from '../../../ui/icons/map'
import GuestDeliveryView from './GuestDeliveryView'
import GuestRefundForm from './GuestRefundForm'

// Hooks / helpers
import useContentPadding from '../../../hooks/useContentPadding'
import useMaxBrightness from '../../../hooks/useMaxBrightness'
import { serverNow } from '../../../helpers/serverClock'
import { formatPixClock, pixSecondsLeft } from '../pix/pixRules'
import { ROUTES } from '../../../routes'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { useAssetCatalog } from '../../crypto/wallet/useAssetCatalog'
import { findAssetForCoin } from '../../../wallet/assets'
import { roundUpToDecimals } from '../../../wallet/chains/units'
import { readDepositSent } from '../../crypto/wallet/exchangeDeposit'
import type { SentDeposit } from '../../crypto/wallet/exchangeDeposit'

// Logic
import { useGuestConfigQuery, useGuestOrderQuery } from './guestQueries'
import {
	LIGHTNING_TICK, guestBadgeStatus, guestDepositKey, guestNetworkFamily, guestNetworkLabel, guestPayUnit, guestPaymentUri, refundReasonOf,
} from './guestRules'
import useGuestOrders from './useGuestOrders'
import type { GuestOrderStatus } from '../../../types/domain'
import type { RootStackParamList } from '../../../types/navigation'

const SUPPORT_URL = 'https://support.qvapay.com'

/** Cabecera de un estado que ya no espera el pago. */
const STATUS_HERO: Record<Exclude<GuestOrderStatus, 'pending'>, { icon: IconName, tone: Tone }> = {
	processing: { icon: 'hourglass-half', tone: 'info' },
	delivered: { icon: 'circle-check', tone: 'success' },
	expired: { icon: 'stopwatch', tone: 'neutral' },
	refund_due: { icon: 'rotate-left', tone: 'warning' },
	refunded: { icon: 'rotate-left', tone: 'neutral' },
}

const usd = (value: number | null | undefined): string => (value != null && Number.isFinite(value) ? `$${value.toFixed(2)}` : '—')

/**
 * Pago y seguimiento de un pedido sin cuenta. Es una PANTALLA y no un `<Modal>` por lo mismo que
 * `PixCheckout`: lo normal es copiar la dirección e irse a otra wallet, y la app pasa a segundo
 * plano con esto delante.
 *
 * Mientras espera el pago enseña el memo (si lo hay, lo primero), el QR, el monto exacto, la
 * dirección y la cuenta atrás; después, lo que toque: la entrega, la dirección del reembolso o
 * el reembolso hecho. Consulta el pedido según `guestPollDelay` solo con la pantalla delante, y
 * una vez más al volver a la app. Con la wallet del teléfono en esa red se ofrece pagar desde ella.
 */
const GuestCheckout = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'GuestCheckout'>) => {

	const { code, created } = route.params

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const contentPadding = useContentPadding(24)
	const { width: screenWidth } = useWindowDimensions()
	const focused = useIsFocused()

	const guestOrders = useGuestOrders()
	const entry = guestOrders.orders.find(o => o.code === code) ?? null
	const email = entry?.email ?? null

	const config = useGuestConfigQuery()
	const query = useGuestOrderQuery(code, { enabled: focused })
	const order = query.data ?? null
	const { refetch } = query
	const status: GuestOrderStatus | null = order?.status ?? (created ? 'pending' : null)
	const pending = status === 'pending'

	// Mientras espera el pago, lo del servidor; recién creado y sin respuesta aún, lo de la creación
	const tick = order?.pay.tick ?? created?.pay.tick ?? entry?.payTick ?? ''
	const pay = {
		amount: order?.pay.amount ?? created?.pay.amount ?? null,
		address: pending ? (order?.pay.address ?? created?.pay.address ?? null) : null,
		memo: pending ? (order ? order.pay.memo : created?.pay.memo ?? null) : null,
		expiresAt: order?.pay.expires_at ?? created?.pay.expires_at ?? null,
		seen: order?.pay.seen === true,
	}
	const coin = useMemo(() => config.data?.coins?.find(c => c.tick === tick) ?? null, [config.data, tick])
	const networkLabel = coin ? guestNetworkLabel(coin) : (tick === LIGHTNING_TICK ? 'Lightning' : tick)
	const networkFamily = coin ? guestNetworkFamily(coin) : (created?.pay.network ?? null)
	const unit = tick ? guestPayUnit(tick) : ''
	const lightning = tick === LIGHTNING_TICK
	const description = order?.description || created?.description || entry?.description || ''
	const totalUsd = order?.total_usd ?? created?.total_usd ?? entry?.totalUsd ?? null

	// Cuenta atrás con el reloj del servidor; se para sola al llegar a cero
	const [now, setNow] = useState(() => serverNow())
	const seconds = pixSecondsLeft(pay.expiresAt, now)
	const ticking = focused && pending && seconds !== null && seconds > 0
	useEffect(() => {
		if (!ticking) { return undefined }
		const timer = setInterval(() => setNow(serverNow()), 1000)
		return () => clearInterval(timer)
	}, [ticking])
	const late = pending && seconds === 0

	useMaxBrightness(focused && pending && !!pay.address && !pay.seen)

	// El pago se hace en otra app: al volver se mira ya
	useEffect(() => {
		const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') { refetch() } })
		return () => subscription.remove()
	}, [refetch])

	// Lo último visto queda anotado para «Mis pedidos»
	const { noteStatus } = guestOrders
	useEffect(() => {
		if (!order?.status) { return }
		const expires = order.pay.expires_at ? Date.parse(order.pay.expires_at) : NaN
		noteStatus(code, order.status, Number.isFinite(expires) ? { expiresAt: expires } : {})
	}, [code, noteStatus, order?.status, order?.pay.expires_at])

	// Pagar con la wallet del teléfono: misma red y token, nunca Lightning ni con memo
	const { hasWallet, isBackedUp } = useWallet()
	const catalog = useAssetCatalog()
	const walletAsset = useMemo(() => (coin && !lightning ? findAssetForCoin(catalog, { tick: coin.tick, network: coin.network }) : null), [catalog, coin, lightning])
	const [walletNote, setWalletNote] = useState<SentDeposit | null>(null)
	useFocusEffect(useCallback(() => {
		let alive = true
		readDepositSent(guestDepositKey(code)).then((note) => { if (alive) { setWalletNote(note) } }).catch(() => {})
		return () => { alive = false }
	}, [code]))
	const canPayWithWallet = pending && !pay.seen && !pay.memo && !!pay.address && !!pay.amount
		&& hasWallet && isBackedUp && !!walletAsset && !walletNote
	const payWithWallet = () => {
		if (!walletAsset || !pay.address || !pay.amount) { return }
		// Nunca por debajo de lo pedido: un pago corto se devuelve, no se entrega
		navigation.navigate(ROUTES.WALLET_SEND_CONFIRM, { assetId: walletAsset.id, to: pay.address, amount: roundUpToDecimals(pay.amount, walletAsset.decimals), guestOrderCode: code })
	}

	// Sin pedido que pintar: cargando o no se pudo consultar
	if (!status) {
		return (
			<View style={[containerStyles.subContainer, styles.center]}>
				{query.isError
					? <QPEmptyState icon="receipt" title={t('store.guest.checkout.loadFailed')} action={<QPButton title={t('common.actions.retry')} size="md" onPress={() => refetch()} />} />
					: <QPLoader />}
			</View>
		)
	}

	const orderCard = (
		<QPCard style={styles.card}>
			<QPKeyValueRow label={t('store.guest.orders.codeLabel')} value={code} mono copy testID="guest-checkout-code" />
			{!!description && <QPKeyValueRow label={t('store.guest.checkout.product')} value={description} />}
			<QPKeyValueRow label={t('store.guest.checkout.total')} value={`${usd(totalUsd)} USD`} numeric />
			{order?.received_usd != null && <QPKeyValueRow label={t('store.guest.checkout.received')} value={`${usd(order.received_usd)} USD`} numeric />}
			<QPKeyValueRow label={t('store.guest.checkout.network')} value={networkLabel} last />
		</QPCard>
	)
	const emailNote = email ? <Text style={[textStyles.caption, styles.centered, { color: theme.colors.tertiaryText }]}>{t('store.guest.checkout.emailNote', { email })}</Text> : null

	if (pending) {
		const qrSize = Math.min(screenWidth - 112, 220)
		const uri = guestPaymentUri({ tick, address: pay.address })
		return (
			<View style={containerStyles.subContainer}>
				<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[contentPadding, styles.scroll]} testID="guest-checkout">
					<Text style={[textStyles.h5, styles.centered, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium }]}>{t('store.guest.checkout.titles.pending')}</Text>
					{!!description && <Text style={[textStyles.caption, styles.centered, { color: theme.colors.secondaryText }]} numberOfLines={2}>{description}</Text>}

					{/* El memo, si lo hay, lo primero: sin él el pago no se identifica */}
					{!!pay.memo && (
						<QPNotice tone="warning" title={t('store.guest.checkout.memo')} style={styles.stretch} testID="guest-memo">
							{t('store.guest.checkout.memoWarning')}
						</QPNotice>
					)}
					{!!pay.memo && (
						<QPCard style={styles.card}>
							<QPKeyValueRow label={t('store.guest.checkout.memo')} value={pay.memo} mono copy last testID="guest-memo-value" />
						</QPCard>
					)}

					<Text style={[textStyles.caption, styles.centered, { color: theme.colors.secondaryText, marginTop: theme.spacing.sm }]}>{t('store.guest.checkout.sendExactly')}</Text>
					<QPFitText style={[textStyles.amount, styles.centered, { color: theme.colors.primaryText }]} testID="guest-checkout-amount">
						{`${pay.amount ?? '—'} ${unit}`}
					</QPFitText>

					{pay.seen
						? <QPNotice tone="success" style={styles.stretch} testID="guest-pay-seen">{t('store.guest.checkout.seen')}</QPNotice>
						: (uri
							? <View style={styles.qrFrame}><QPQRCode data={uri} size={qrSize} level="M" eyeColor="#000000" testID="guest-qr" /></View>
							: <View style={[styles.qrFrame, { width: qrSize, height: qrSize }]}><QPLoader /></View>)}

					{seconds !== null && !pay.seen && (
						<View style={styles.clock}>
							<QPIcon name="stopwatch" size={13} color={theme.colors.secondaryText} />
							<Text style={[textStyles.h6, { color: late ? theme.colors.warningText : theme.colors.secondaryText }]} testID="guest-countdown">
								{late ? t('store.guest.checkout.expiredGrace') : t('store.guest.checkout.expiresIn', { time: formatPixClock(seconds) })}
							</Text>
						</View>
					)}

					{walletNote && <QPNotice tone="info" style={styles.stretch} testID="guest-wallet-sent">{t('store.guest.checkout.walletSent')}</QPNotice>}

					{!pay.seen && (
						<QPCard style={styles.card}>
							<QPKeyValueRow label={t('store.guest.checkout.sendExactly')} value={`${pay.amount ?? '—'} ${unit}`} copy={pay.amount ?? undefined} numeric testID="guest-copy-amount" />
							<QPKeyValueRow label={lightning ? t('store.guest.checkout.lightningInvoice') : t('store.guest.checkout.toAddress')} value={pay.address} address={!lightning} mono={lightning} copy={pay.address ?? undefined} testID="guest-copy-address" />
							<QPKeyValueRow label={t('store.guest.checkout.network')} value={networkLabel} last />
						</QPCard>
					)}
					{!pay.seen && <Text style={[textStyles.caption, styles.centered, { color: theme.colors.tertiaryText }]}>{t('store.guest.checkout.exactWarning', { network: networkLabel })}</Text>}

					<View style={styles.actions}>
						{canPayWithWallet && <QPButton title={t('store.guest.checkout.payWithWallet')} icon="wallet" onPress={payWithWallet} testID="guest-pay-wallet" />}
						{lightning && !pay.seen && !!pay.address && (
							<QPButton title={t('store.guest.checkout.openLightningWallet')} icon="bolt" variant={canPayWithWallet ? 'secondary' : 'primary'} onPress={() => { Linking.openURL(uri).catch(() => {}) }} testID="guest-open-lightning" />
						)}
					</View>

					<View style={styles.stretch}>
						<QPCard style={styles.card}>
							<QPKeyValueRow label={t('store.guest.orders.codeLabel')} value={code} mono copy testID="guest-checkout-code" />
							<QPKeyValueRow label={t('store.guest.checkout.total')} value={`≈ ${usd(totalUsd)} USD`} numeric last />
						</QPCard>
					</View>
					{emailNote}
				</ScrollView>
			</View>
		)
	}

	const hero = STATUS_HERO[status]
	const reason = order?.refund_reason ? refundReasonOf(order.refund_reason) : null
	return (
		<View style={containerStyles.subContainer}>
			<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[contentPadding, styles.scroll]} testID="guest-checkout">
				<View style={[styles.heroIcon, { backgroundColor: tint(theme, hero.tone) }]}>
					<QPIcon name={hero.icon} size={28} color={toneInk(theme, hero.tone)} />
				</View>
				<Text style={[textStyles.h3, styles.centered, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]} testID="guest-status-title">
					{t(`store.guest.checkout.titles.${status}`)}
				</Text>
				<QPStatusBadge status={guestBadgeStatus(status)} label={t(`store.guest.orders.statuses.${status}`)} style={styles.badge} />

				{(status === 'processing' || status === 'expired') && (
					<Text style={[textStyles.h6, styles.centered, { color: theme.colors.secondaryText }]}>{t(`store.guest.checkout.bodies.${status}`)}</Text>
				)}

				{status === 'delivered' && (email
					? <GuestDeliveryView code={code} email={email} source={order?.source ?? entry?.source ?? 'voucher'} phoneLast4={order?.phone_last4 ?? null} />
					: <QPButton title={t('store.guest.orders.track')} onPress={() => navigation.navigate(ROUTES.GUEST_ORDERS, { track: true })} />)}

				{status === 'refund_due' && (
					<View style={styles.stretch}>
						{reason && <Text style={[textStyles.h6, styles.centered, { color: theme.colors.secondaryText, marginBottom: theme.spacing.md }]}>{t(`store.guest.refund.reasons.${reason}`)}</Text>}
						{email && (
							<GuestRefundForm
								code={code}
								email={email}
								network={networkFamily}
								networkLabel={networkLabel}
								addressSet={order?.refund?.address_set === true}
								onSaved={() => refetch()}
							/>
						)}
					</View>
				)}

				{status === 'refunded' && (
					<View style={styles.stretch}>
						<Text style={[textStyles.h6, styles.centered, { color: theme.colors.secondaryText }]}>{t('store.guest.refund.refunded', { usd: usd(order?.refund?.usd) })}</Text>
						{!!order?.refund?.txid && (
							<QPCard style={styles.card}>
								<QPKeyValueRow label={t('store.guest.refund.txid')} value={order.refund.txid} mono copy last testID="guest-refund-txid" />
							</QPCard>
						)}
					</View>
				)}

				<View style={styles.stretch}>{orderCard}</View>
				{emailNote}

				{status === 'expired' && (
					<QPButton title={t('store.guest.checkout.support')} variant="ghost" icon="headset" onPress={() => { Linking.openURL(SUPPORT_URL).catch(() => {}) }} testID="guest-support" />
				)}
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	scroll: { flexGrow: 1, alignItems: 'center', gap: 12 },
	center: { alignItems: 'center', justifyContent: 'center' },
	centered: { textAlign: 'center' },
	stretch: { alignSelf: 'stretch' },
	card: { alignSelf: 'stretch' },
	qrFrame: { alignItems: 'center', justifyContent: 'center' },
	clock: { flexDirection: 'row', alignItems: 'center', gap: 8 },
	actions: { alignSelf: 'stretch', gap: 8 },
	heroIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
	badge: { alignSelf: 'center' },
})

export default GuestCheckout
