import { useState, useEffect, useCallback } from 'react'
import type { ReactElement } from 'react'
import { View, Text, StyleSheet } from 'react-native'
import type { RefreshControlProps } from 'react-native'
import { useTranslation } from 'react-i18next'
import { FlashList } from '@shopify/flash-list'
import FastImage from '@d11/react-native-fast-image'
import QPIcon from '../../../ui/particles/QPIcon'

// Toast
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../../theme/themeUtils'

// UI
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'

// Routes & API
import { ROUTES } from '../../../routes'
import { useAssistedOrdersQuery } from './assistedQueries'

// i18n (call-time inside effects, so `t` stays out of the dep arrays)
import i18n from '../../../i18n'

// Helpers
import { getShortDateTime } from '../../../helpers'
import { money } from './assistedConstants'
import FulfillmentBadge from './FulfillmentBadge'

// Types
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { AssistedOrder } from './assistedConstants'

type Props = NativeStackScreenProps<RootStackParamList, 'AssistedOrders'>

/**
 * List of the user's paid assisted-shopping orders with localized fulfillment
 * status (paid / purchased / delivered / cancelled) and tracking hint.
 */
const AssistedOrders = ({ navigation }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)

	// Pedidos en React Query; el foco revalida (los pedidos nacen en Checkout,
	// más profundo en este mismo stack)
	const ordersQuery = useAssistedOrdersQuery()
	const { refetch: fetchOrders } = ordersQuery
	const orders = ordersQuery.data ?? (ordersQuery.isError ? [] : null)
	const [refreshing, setRefreshing] = useState(false)

	useEffect(() => {
		if (ordersQuery.isError && !ordersQuery.data) {
			toast.error(i18n.t('assisted.orders.toasts.errorTitle'), { description: ordersQuery.error?.message })
		}
	}, [ordersQuery.isError, ordersQuery.data, ordersQuery.error])

	useEffect(() => {
		const listener = () => { fetchOrders() }
		navigation.addListener('focus', listener)
		return () => navigation.removeListener('focus', listener)
	}, [navigation, fetchOrders])

	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try { await fetchOrders() }
		catch { /* lo anterior sigue en pantalla */ }
		finally { setRefreshing(false) }
	}, [fetchOrders])

	const renderItem = ({ item }: { item: AssistedOrder }) => {

		const firstImage = item.items?.find(i => i.main_image)?.main_image
		const titles = (item.items || []).map(i => i.title.split(' ').slice(0, 5).join(' ')).join(', ')

		return (
			<QPCard
				style={styles.orderCard}
				onPress={() => navigation.navigate(ROUTES.ASSISTED_ORDER_DETAIL, { id: item.id })}
			>
				<View style={styles.thumbWrap}>
					{firstImage ? (
						<FastImage source={{ uri: firstImage }} style={containerStyles.fill} resizeMode={FastImage.resizeMode.contain} />
					) : (
						<QPIcon name="box-open" size={18} color={theme.colors.secondaryText} />
					)}
				</View>
				<View style={styles.grow}>
					<View style={styles.titleRow}>
						<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold }]}>{t('assisted.common.orderNumber', { id: item.id })}</Text>
						<FulfillmentBadge status={item.status} />
					</View>
					<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]} numberOfLines={1}>
						{titles || t('assisted.common.products', { count: item.item_count })}
					</Text>
					{item.tracking_code ? (
						<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]} numberOfLines={1}>
							{t('assisted.orders.tracking', { code: item.tracking_code })}
						</Text>
					) : null}
				</View>
				<View style={styles.aside}>
					<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold, fontVariant: ['tabular-nums'] }]}>{money(item.total)}</Text>
					<Text style={[textStyles.h7, { color: theme.colors.tertiaryText }]}>{getShortDateTime(item.created_at)}</Text>
				</View>
			</QPCard>
		)
	}

	if (orders === null) { return <View style={containerStyles.subContainer} /> }

	if (orders.length === 0) {
		return (
			<View style={[containerStyles.subContainer, styles.emptyContainer]}>
				<QPEmptyState icon="clipboard-list" title={t('assisted.orders.emptyTitle')} body={t('assisted.orders.emptySubtitle')} />
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<FlashList
				data={orders}
				keyExtractor={(item) => String(item.id)}
				renderItem={renderItem}
				contentContainerStyle={styles.listContent}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			/>
		</View>
	)
}

const styles = StyleSheet.create({
	listContent: {
		paddingVertical: 8,
	},
	orderCard: {
		flexDirection: 'row',
		alignItems: 'center',
		padding: 12,
		gap: 12,
		marginBottom: 8,
	},
	thumbWrap: {
		width: 48,
		height: 48,
		borderRadius: 8,
		// Fondo blanco fijo a propósito: las fotos de Amazon/eBay vienen sobre blanco
		backgroundColor: '#FFFFFF',
		overflow: 'hidden',
		alignItems: 'center',
		justifyContent: 'center',
	},
	grow: { flex: 1, gap: 4 },
	aside: { alignItems: 'flex-end', gap: 4 },
	titleRow: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
	},
	emptyContainer: {
		justifyContent: 'center',
	},
})

export default AssistedOrders
