import { View, Text, StyleSheet, ScrollView } from 'react-native'
import { useTranslation } from 'react-i18next'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import useContentPadding from '../../../hooks/useContentPadding'
import FastImage from '@d11/react-native-fast-image'

// Theme Context
import { useTheme } from '../../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../../theme/themeUtils'

// UI
import OperatorAvatar from '../../../ui/store/OperatorAvatar'
import QPCard from '../../../ui/particles/QPCard'
import QPIcon from '../../../ui/particles/QPIcon'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import { QPStatusBadge } from '../../../ui/particles/QPBadge'

// Routes
import { ROUTES } from '../../../routes'

// Helpers
import { getShortDateTime, copyTextToClipboard } from '../../../helpers'
import { mediaUrl } from '../../../helpers/mediaUrl'
import { MARKET_ORDER_STATUS, KIND_LABELS, marketOrderToneStatus } from './marketConstants'

import type { RootStackParamList } from '../../../types/navigation'
import type { MarketOrder } from './marketQueries'

const money = (v: number | string | null | undefined) => `$${Number(v || 0).toFixed(2)}`

/**
 * Marketplace order detail. No fetch: the full order travels in
 * `route.params.order` (the list row already has everything the buyer sees).
 * Shows the snapshot product, per-unit breakdown, copiable tracking code and
 * a link to the seller's storefront.
 */
const MarketOrderDetail = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'MarketOrderDetail'>) => {

	// El param viaja como `Record<string, unknown>` (RootStackParamList): la fila
	// de la lista YA trae el pedido completo, así que se lee con su forma real
	const { order } = (route.params || {}) as { order?: MarketOrder }
	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	const contentPadding = useContentPadding(30, 8)

	if (!order) return <View style={containerStyles.subContainer} />

	const status = MARKET_ORDER_STATUS[order.status as string] || { label: order.status as string }
	const image = mediaUrl(order.product?.main_image)
	const variantLabel = order.variant?.options
		? Object.entries(order.variant.options).map(([k, v]) => `${k}: ${v}`).join(' · ')
		: null

	const copyTracking = () => {
		copyTextToClipboard(order.tracking_code as string, { message: t('market.orderDetail.toasts.trackingCopied') })
	}

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={contentPadding} showsVerticalScrollIndicator={false}>

				{/* Producto */}
				<QPCard style={styles.card}>
					<View style={styles.productRow}>
						<View style={[styles.image, { backgroundColor: theme.colors.elevationLight }]}>
							{image && <FastImage source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode={FastImage.resizeMode.cover} />}
						</View>
						<View style={{ flex: 1 }}>
							<Text style={[textStyles.h5, { fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={2}>{order.product?.title || t('market.common.productFallback')}</Text>
							{!!variantLabel && (
								<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: 2 }]}>{variantLabel}</Text>
							)}
							<QPStatusBadge status={marketOrderToneStatus(order.status as string)} label={t(status.label)} size="sm" style={styles.badge} />
						</View>
					</View>
				</QPCard>

				{/* Desglose */}
				<QPCard style={styles.card}>
					<QPKeyValueRow label={t('market.orderDetail.quantity')} value={`${order.quantity}`} numeric />
					<QPKeyValueRow label={t('market.orderDetail.unitPrice')} value={money(order.unit_price)} numeric />
					{Number(order.gift_card_amount) > 0 && (
						<QPKeyValueRow label={t('market.orderDetail.giftCardApplied')} value={`-${money(order.gift_card_amount)}`} numeric tone="success" />
					)}
					{!!order.product?.kind && (
						<QPKeyValueRow label={t('market.orderDetail.type')} value={KIND_LABELS[order.product.kind] ? t(KIND_LABELS[order.product.kind]) : order.product.kind} />
					)}
					<QPKeyValueRow label={t('market.orderDetail.date')} value={getShortDateTime(order.created_at as string)} />
					{!!order.delivered_at && (
						<QPKeyValueRow label={t('market.orderDetail.delivered')} value={getShortDateTime(order.delivered_at as string)} />
					)}
					{!!order.note && <QPKeyValueRow label={t('market.orderDetail.note')} value={order.note} />}
					<QPKeyValueRow label={t('market.common.total')} value={money(order.total)} total last />
				</QPCard>

				{/* Rastreo */}
				{!!order.tracking_code && (
					<QPCard onPress={copyTracking} style={[styles.card, styles.trackingCard]}>
						<View style={styles.grow}>
							<Text style={textStyles.kicker}>{t('market.orderDetail.trackingLabel')}</Text>
							<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold, marginTop: theme.spacing.xs }]} selectable>{order.tracking_code}</Text>
						</View>
						<QPIcon name="copy" size={16} color={theme.colors.tertiaryText} />
					</QPCard>
				)}

				{/* Vendedor */}
				{!!order.shop && (
					<QPCard
						onPress={() => navigation.navigate(ROUTES.MARKET_STORE, { slug: order.shop!.slug as string })}
						style={[styles.card, styles.shopCard]}
					>
						<OperatorAvatar brand={order.shop.name} logoUrl={order.shop.logo} size="md" />
						<View style={styles.shopTexts}>
							<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>{t('market.common.soldBy')}</Text>
							<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={1}>{order.shop.name}</Text>
						</View>
						<QPIcon name="chevron-right" size={14} color={theme.colors.tertiaryText} />
					</QPCard>
				)}

				{/* Referencia */}
				<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, textAlign: 'center', marginTop: theme.spacing.md }]}>
					{t('market.orderDetail.orderRef', { uuid: order.uuid })}
				</Text>
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	card: {
		marginBottom: 12,
	},
	productRow: {
		flexDirection: 'row',
		gap: 12,
		alignItems: 'center',
	},
	image: {
		width: 64,
		height: 64,
		borderRadius: 12,
		overflow: 'hidden',
	},
	badge: { marginTop: 8 },
	grow: { flex: 1 },
	trackingCard: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
	},
	shopCard: {
		flexDirection: 'row',
		alignItems: 'center',
	},
	shopTexts: { flex: 1, marginLeft: 12 },
})

export default MarketOrderDetail
