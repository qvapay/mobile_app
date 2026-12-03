import { View, Text, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../../ui/particles/QPIcon'
import QPCard from '../../ui/particles/QPCard'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import QPPressable from '../../ui/particles/QPPressable'
import { QPBadge, QPStatusBadge } from '../../ui/particles/QPBadge'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'

import { ROUTES } from '../../routes'
import QPCoin from '../../ui/particles/QPCoin'
import { useTheme } from '../../theme/ThemeContext'
import { useTextStyles } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import { getShortDateTime, statusText, p2pTypeText, getFirstChunk, truncateWalletAddress } from '../../helpers'

import type { Transaction } from '../../types/domain'
import type { RootStackParamList } from '../../types/navigation'

// Parse a JSON-or-object details blob into key/value rows
const renderDetailsBlob = (blob: unknown) => {
	try {
		const data = typeof blob === 'string' ? JSON.parse(blob) : blob
		if (data && typeof data === 'object') {
			return Object.entries(data).map(([key, val]) => (
				<QPKeyValueRow key={key} label={key} value={String(val)} />
			))
		}
	} catch (e) { /* ignore parse errors */ }
	return null
}

/** Moneda con su logo, como valor de una fila. */
const CoinValue = ({ logo, name }: { logo?: string | null, name?: string | null }) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return (
		<View style={[styles.inline, { gap: theme.spacing.sm }]}>
			<QPCoin coin={logo ?? undefined} size={20} />
			<Text style={[textStyles.h6, { color: theme.colors.primaryText }]}>{name}</Text>
		</View>
	)
}

type RelatedTransactionCardsProps = {
	/** La TRANSACCIÓN (el traductor se llama `tr` en este archivo), ya normalizada a minúsculas. */
	t: Transaction
	navigation: NativeStackNavigationProp<RootStackParamList>
}

// Renders the object cards related to a transaction: crypto deposit, P2P, withdraw,
// service, cart and merchant app. Each only shows when present on the transaction.
// The `t` prop is the TRANSACTION — the translator is aliased to `tr`.
const RelatedTransactionCards = ({ t, navigation }: RelatedTransactionCardsProps) => {

	const { t: tr } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const cardStyle = { marginTop: theme.spacing.md }

	// El carrito no trae un `status`: su estado sale de tres banderas
	const cartBadge: { label: string, tone: Tone } | null = t.cart
		? t.cart.cancelled ? { label: tr('transactions.detail.related.cartCancelled'), tone: 'danger' }
			: t.cart.delivered ? { label: tr('transactions.detail.related.cartDelivered'), tone: 'success' }
				: t.cart.purchased ? { label: tr('transactions.detail.related.cartPurchased'), tone: 'info' }
					: { label: tr('common.status.pending'), tone: 'warning' }
		: null

	return (
		<>
			{/* Wallet Card (Crypto Deposit) */}
			{t.wallet && (
				<QPCard style={cardStyle} icon="wallet" title={tr('transactions.detail.related.cryptoDeposit')} aside={<QPStatusBadge status={t.wallet.status} label={statusText(t.wallet.status)} />}>
					{t.wallet.coin && (
						<QPKeyValueRow label={tr('transactions.detail.related.coin')}>
							<CoinValue logo={t.wallet.coin.logo} name={t.wallet.coin.name} />
						</QPKeyValueRow>
					)}

					<QPKeyValueRow label={tr('transactions.detail.related.expectedValue')} value={`${Number(t.wallet.value).toFixed(8)}`} numeric />
					<QPKeyValueRow label={tr('transactions.detail.related.receivedValue')} value={`${Number(t.wallet.received).toFixed(8)}`} numeric />

					<QPKeyValueRow label={tr('transactions.detail.related.address')} value={t.wallet.wallet || ''} address copy={t.wallet.wallet || undefined} />

					{t.wallet.txid && (
						<QPKeyValueRow label={tr('transactions.detail.related.txHash')} value={truncateWalletAddress(t.wallet.txid)} mono copy={t.wallet.txid} />
					)}

					<QPKeyValueRow label={tr('transactions.detail.date')} value={getShortDateTime(t.wallet.created_at)} last />
				</QPCard>
			)}

			{/* P2P Card */}
			{t.p2p && (
				<QPCard style={cardStyle} icon="arrow-right-arrow-left" title="P2P" aside={<QPStatusBadge status={t.p2p.status} label={statusText(t.p2p.status)} />}>
					<QPKeyValueRow label={tr('transactions.detail.related.type')} value={p2pTypeText(t.p2p.type)} />

					{t.p2p.coin && (
						<QPKeyValueRow label={tr('transactions.detail.related.coin')}>
							<CoinValue logo={t.p2p.coin.logo} name={t.p2p.coin.name} />
						</QPKeyValueRow>
					)}

					<QPKeyValueRow label={tr('transactions.detail.amount')} value={`$${Number(t.p2p.amount).toFixed(2)}`} numeric />
					<QPKeyValueRow label={tr('transactions.detail.related.toReceive')} value={`${Number(t.p2p.receive).toFixed(4)}`} numeric />

					<QPKeyValueRow label={tr('transactions.detail.id')} last>
						<QPPressable variant="opacity" onPress={() => navigation.navigate(ROUTES.P2P_OFFER_SCREEN, { p2p_uuid: t.p2p!.uuid })} style={[styles.inline, { gap: theme.spacing.sm }]} accessibilityRole="link" hitSlop={8}>
							<Text style={[textStyles.h6, { color: theme.colors.primaryInk }]}>{getFirstChunk(t.p2p.uuid)}</Text>
							<QPIcon name="arrow-up-right-from-square" size={12} color={theme.colors.primaryInk} />
						</QPPressable>
					</QPKeyValueRow>
				</QPCard>
			)}

			{/* Withdraw Card */}
			{t.withdraw && (
				<QPCard style={cardStyle} icon="money-bill-transfer" iconTone="warning" title={tr('transactions.detail.related.withdrawal')} aside={<QPStatusBadge status={t.withdraw.status} label={statusText(t.withdraw.status)} />}>
					{t.withdraw.coin && (
						<QPKeyValueRow label={tr('transactions.detail.related.method')}>
							<CoinValue logo={t.withdraw.coin.logo} name={t.withdraw.coin.name} />
						</QPKeyValueRow>
					)}

					<QPKeyValueRow label={tr('transactions.detail.related.amountRequested')} value={`$${Number(t.withdraw.amount).toFixed(2)}`} numeric />
					<QPKeyValueRow label={tr('transactions.detail.related.toReceive')} value={`${Number(t.withdraw.receive).toFixed(4)}`} numeric />

					{t.withdraw.tx_id && (
						<QPKeyValueRow label={tr('transactions.detail.related.txHash')} value={truncateWalletAddress(t.withdraw.tx_id)} mono copy={t.withdraw.tx_id} />
					)}

					{t.withdraw.details && renderDetailsBlob(t.withdraw.details)}

					<QPKeyValueRow label={tr('transactions.detail.date')} value={getShortDateTime(t.withdraw.created_at)} last />
				</QPCard>
			)}

			{/* Service Card (Phone topup, etc.) */}
			{t.service && (
				<QPCard style={cardStyle} icon="bell-concierge" iconTone="warning" title={tr('transactions.detail.related.service')} aside={<QPStatusBadge status={t.service.status} label={statusText(t.service.status)} />}>
					{t.service.service && <QPKeyValueRow label={tr('transactions.detail.related.serviceLabel')} value={t.service.service.name} />}

					<QPKeyValueRow label={tr('transactions.detail.amount')} value={`$${Number(t.service.amount).toFixed(2)}`} numeric />

					{t.service.service_data && renderDetailsBlob(t.service.service_data)}

					<QPKeyValueRow label={tr('transactions.detail.date')} value={getShortDateTime(t.service.created_at)} last />
				</QPCard>
			)}

			{/* Cart Card (Store purchase) */}
			{t.cart && (
				<QPCard style={cardStyle} icon="cart-shopping" iconTone="success" title={tr('transactions.detail.related.purchase')} aside={cartBadge ? <QPBadge label={cartBadge.label} tone={cartBadge.tone} pill /> : undefined}>
					{t.cart.address && <QPKeyValueRow label={tr('transactions.detail.related.address')} value={t.cart.address} />}

					{t.cart.tracking_code && (
						<QPKeyValueRow label={tr('transactions.detail.related.tracking')} value={t.cart.tracking_code} copy />
					)}

					{t.cart.note && <QPKeyValueRow label={tr('transactions.detail.note')} value={t.cart.note} />}

					<QPKeyValueRow label={tr('transactions.detail.date')} value={getShortDateTime(t.cart.created_at)} last />
				</QPCard>
			)}

			{/* App Card (Merchant payment) */}
			{t.app && (
				<QPCard style={cardStyle} icon="store" title={t.app.name}>
					{t.app.desc && <QPKeyValueRow label={tr('transactions.detail.related.description')} value={t.app.desc} />}

					<QPKeyValueRow label={tr('transactions.detail.related.appId')} value={getFirstChunk(t.app.uuid)} last />
				</QPCard>
			)}
		</>
	)
}

const styles = StyleSheet.create({
	inline: { flexDirection: 'row', alignItems: 'center' },
})

export default RelatedTransactionCards
