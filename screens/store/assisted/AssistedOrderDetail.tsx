import { useState, useEffect, useCallback } from 'react'
import type { ReactElement } from 'react'
import { View, Text, StyleSheet, ScrollView } from 'react-native'
import type { RefreshControlProps } from 'react-native'
import { useTranslation } from 'react-i18next'
import useContentPadding from '../../../hooks/useContentPadding'
import FastImage from '@d11/react-native-fast-image'

// Toast
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createContainerStyles, createTextStyles, rowDivider } from '../../../theme/themeUtils'

// UI
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'

// API
import { useAssistedOrderQuery } from './assistedQueries'

// i18n (call-time inside effects, so `t` stays out of the dep arrays)
import i18n from '../../../i18n'

// Helpers
import { getShortDateTime } from '../../../helpers'
import { money, providerLabel } from './assistedConstants'
import FulfillmentBadge from './FulfillmentBadge'

// Types
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'AssistedOrderDetail'>

/**
 * Assisted-shopping order detail: items, totals (subtotal / tax / total paid),
 * shipping address snapshot and fulfillment info (store order + tracking).
 * Route params: `{ id }` — the cart/order id.
 */
const AssistedOrderDetail = ({ route }: Props) => {

	const { t } = useTranslation()
	const { theme, styles: themeStyles } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	const contentPadding = useContentPadding(30, 8)

	// Pedido en React Query (clave por id)
	const orderQuery = useAssistedOrderQuery(route.params?.id)
	const order = orderQuery.data || null
	const [refreshing, setRefreshing] = useState(false)

	useEffect(() => {
		if (orderQuery.isError && !orderQuery.data) {
			toast.error(i18n.t('assisted.orderDetail.toasts.errorTitle'), { description: orderQuery.error?.message })
		}
	}, [orderQuery.isError, orderQuery.data, orderQuery.error])

	const { refetch: fetchOrder } = orderQuery
	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try { await fetchOrder() }
		catch { /* lo anterior sigue en pantalla */ }
		finally { setRefreshing(false) }
	}, [fetchOrder])

	if (!order) { return <View style={containerStyles.subContainer} /> }

	const address = order.shipping_address

	return (
		<View style={containerStyles.subContainer}>
			{/* Cast del refreshControl: `createHiddenRefreshControl` declara
			    `ReactElement` (props `unknown`) y ScrollView pide `ReactElement<RefreshControlProps>` */}
			<ScrollView
				contentContainerStyle={contentPadding}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			>

				{/* Header */}
				<View style={themeStyles.container.rowBetween}>
					<View>
						<Text style={[textStyles.h4, { fontFamily: theme.typography.fontFamily.semiBold }]}>{t('assisted.common.orderNumber', { id: order.id })}</Text>
						<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: theme.spacing.xs }]}>
							{getShortDateTime(order.created_at)}
						</Text>
					</View>
					<FulfillmentBadge status={order.status} />
				</View>

				{/* Items */}
				<QPCard style={[styles.card, styles.itemsCard]}>
					{/* `items` se lee sin guard (a diferencia de la lista, que usa `?.`): el
					    detalle asume que el endpoint siempre lo trae — aserción, no cambio */}
					{order.items!.map((item, index) => (
						<View key={item.uuid} style={[styles.itemRow, index < order.items!.length - 1 && rowDivider(theme)]}>
							<View style={styles.itemImageWrap}>
								{item.main_image ? (
									<FastImage source={{ uri: item.main_image }} style={themeStyles.container.fill} resizeMode={FastImage.resizeMode.contain} />
								) : null}
							</View>
							<View style={styles.grow}>
								<Text style={[textStyles.caption, { color: theme.colors.primaryText }]} numberOfLines={2}>{item.title}</Text>
								<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>
									{t('assisted.orderDetail.itemMeta', { store: providerLabel(item.provider), count: item.count, amount: money(item.qp_price) })}
								</Text>
							</View>
							<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold, fontVariant: ['tabular-nums'] }]}>{money(item.qp_price * item.count)}</Text>
						</View>
					))}
				</QPCard>

				{/* Totals */}
				<QPCard title={t('assisted.common.summary')} style={styles.card}>
					<QPKeyValueRow label={t('assisted.common.subtotal')} value={money(order.subtotal)} numeric />
					<QPKeyValueRow label={t('assisted.orderDetail.tax')} value={money(order.tax)} numeric />
					<QPKeyValueRow label={t('assisted.orderDetail.totalPaid')} value={money(order.total)} total last />
				</QPCard>

				{/* Fulfillment */}
				<QPCard title={t('assisted.orderDetail.fulfillment')} style={styles.card}>
					<QPKeyValueRow label={t('assisted.orderDetail.storeOrder')} value={order.store_id || '—'} />
					<QPKeyValueRow label={t('assisted.orderDetail.trackingLabel')} value={order.tracking_code || '—'} last />
				</QPCard>

				{/* Shipping address */}
				<QPCard title={t('assisted.common.shippingAddress')} style={styles.card}>
					{address ? (
						<View style={styles.address}>
							{!!address.recipient_name && <Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.medium }]}>{address.recipient_name}</Text>}
							<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>
								{address.line1}{address.line2 ? `, ${address.line2}` : ''}
							</Text>
							<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>
								{address.city}, {address.state} {address.postal_code} · {address.country}
							</Text>
							{!!address.phone && <Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>{t('assisted.orderDetail.phone', { phone: address.phone })}</Text>}
						</View>
					) : (
						<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{t('assisted.orderDetail.noAddress')}</Text>
					)}
				</QPCard>

			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	card: {
		marginTop: 12,
	},
	itemsCard: {
		marginTop: 16,
		paddingVertical: 4,
	},
	itemRow: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
		paddingVertical: 12,
	},
	itemImageWrap: {
		width: 52,
		height: 52,
		borderRadius: 8,
		// Fondo blanco fijo a propósito: las fotos de Amazon/eBay vienen sobre blanco
		backgroundColor: '#FFFFFF',
		overflow: 'hidden',
		alignItems: 'center',
		justifyContent: 'center',
	},
	grow: { flex: 1, gap: 4 },
	address: { gap: 4 },
})

export default AssistedOrderDetail
