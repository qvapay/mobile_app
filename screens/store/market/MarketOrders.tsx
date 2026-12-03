import { useState, useEffect, useCallback, useMemo } from 'react'
import { View, Text, StyleSheet, FlatList } from 'react-native'
import { useTranslation } from 'react-i18next'
import FastImage from '@d11/react-native-fast-image'
import { useQueryClient } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import type { ListRenderItemInfo, RefreshControlProps } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Theme Context
import { useTheme } from '../../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../../theme/themeUtils'

// UI
import QPLoader from '../../../ui/particles/QPLoader'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import { QPStatusBadge } from '../../../ui/particles/QPBadge'
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'

// Routes & Data
import { ROUTES } from '../../../routes'
import { useMarketOrdersInfiniteQuery, flattenOrders } from './marketQueries'
import { trimToFirstPage } from '../../../api/queryUtils'

// Helpers
import { getShortDateTime } from '../../../helpers'
import { mediaUrl } from '../../../helpers/mediaUrl'
import { MARKET_ORDER_STATUS, marketOrderToneStatus } from './marketConstants'

import { toast } from 'sonner-native'

import type { RootStackParamList } from '../../../types/navigation'
import type { MarketOrder } from './marketQueries'

/**
 * The user's marketplace purchases as buyer (`GET /market/orders`), newest
 * first with infinite scroll and pull-to-refresh. Los datos viven en React
 * Query (query infinita persistida con su primera página); each row navigates
 * to MarketOrderDetail carrying the full order (there is no per-order fetch —
 * the row already has everything).
 */
const MarketOrders = ({ navigation }: NativeStackScreenProps<RootStackParamList, 'MarketOrders'>) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)

	const queryClient = useQueryClient()
	const [refreshing, setRefreshing] = useState(false)

	const query = useMarketOrdersInfiniteQuery()
	const { hasNextPage, isFetching, fetchNextPage, refetch } = query

	const orders = useMemo(() => flattenOrders(query.data?.pages), [query.data])
	const loading = query.isPending
	const loadingMore = query.isFetchingNextPage

	// El toast solo cuando no hay NADA que pintar (offline con caché, silencio)
	useEffect(() => {
		if (query.isError && !query.data) {
			toast.error(t('market.orders.toasts.loadErrorTitle'), { description: query.error?.message })
		}
	}, [query.isError, query.data, query.error, t])

	const loadMore = useCallback(() => {
		if (hasNextPage && !isFetching) fetchNextPage()
	}, [hasNextPage, isFetching, fetchNextPage])

	// Recortar a la página 1 antes de refetch: un refresh = UNA petición
	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try {
			queryClient.setQueryData(['market', 'orders'], trimToFirstPage)
			await refetch()
		} catch { /* los datos anteriores siguen en pantalla */ }
		finally { setRefreshing(false) }
	}, [queryClient, refetch])

	const renderItem = ({ item }: ListRenderItemInfo<MarketOrder>) => {
		const status = MARKET_ORDER_STATUS[item.status as string] || { label: item.status as string }
		const image = mediaUrl(item.product?.main_image)
		return (
			<QPCard
				onPress={() => navigation.navigate(ROUTES.MARKET_ORDER_DETAIL, { order: item })}
				style={styles.row}
			>
				<View style={[styles.image, { backgroundColor: theme.colors.elevationLight }]}>
					{image && <FastImage source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode={FastImage.resizeMode.cover} />}
				</View>
				<View style={{ flex: 1 }}>
					<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>{item.product?.title || t('market.common.productFallback')}</Text>
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: 2 }]} numberOfLines={1}>
						{[item.shop?.name, getShortDateTime(item.created_at as string)].filter(Boolean).join(' · ')}
					</Text>
					<View style={styles.statusLine}>
						<QPStatusBadge status={marketOrderToneStatus(item.status as string)} label={t(status.label)} size="sm" />
						{item.tracking_code ? <Text style={[textStyles.caption, styles.tracking, { color: theme.colors.tertiaryText }]} numberOfLines={1}>{item.tracking_code}</Text> : null}
					</View>
				</View>
				<View style={styles.right}>
					<Text style={textStyles.figure}>${Number(item.total).toFixed(2)}</Text>
					{(item.quantity as number) > 1 && (
						<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>x{item.quantity}</Text>
					)}
				</View>
			</QPCard>
		)
	}

	if (loading) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'center', alignItems: 'center' }]}>
				<QPLoader />
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			{orders.length === 0 ? (
				<View style={[containerStyles.subContainer, { justifyContent: 'center' }]}>
					<QPEmptyState icon="bag-shopping" title={t('market.orders.emptyTitle')} body={t('market.orders.emptySubtitle')} />
				</View>
			) : (
				<FlatList
					data={orders}
					keyExtractor={(item) => item.uuid as string}
					renderItem={renderItem}
					contentContainerStyle={{ paddingVertical: 8, gap: 8 }}
					showsVerticalScrollIndicator={false}
					refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
					onEndReached={loadMore}
					onEndReachedThreshold={0.4}
					ListFooterComponent={loadingMore ? <View style={{ paddingVertical: 16, alignItems: 'center' }}><QPLoader /></View> : undefined}
				/>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
		padding: 12,
	},
	statusLine: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		marginTop: 4,
	},
	tracking: { flexShrink: 1 },
	image: {
		width: 52,
		height: 52,
		borderRadius: 12,
		overflow: 'hidden',
	},
	right: {
		alignItems: 'flex-end',
		gap: 2,
	},
})

export default MarketOrders
