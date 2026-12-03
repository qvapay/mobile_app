import { useCallback, useMemo, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { FlashList } from '@shopify/flash-list'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { useContainerStyles } from '../../../theme/themeUtils'

// Datos
import { useQueryClient } from '@tanstack/react-query'
import { ENERGY_ORDERS_KEY, flattenOrders, trimToFirstPage, useEnergyOrdersQuery } from './energyQueries'
import { formatUsd } from './walletFormat'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPBadge from '../../../ui/particles/QPBadge'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPDialog from '../../../ui/QPDialog'
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'
import EnergyOrderRow from './components/EnergyOrderRow'
import { statusToneOf } from './energyOrderTint'

import type { EnergyOrder } from '../../../types/domain'

/**
 * Historial de compras de energía. Es la red de seguridad del módulo: aquí
 * aparece siempre lo que se cobró, incluida la orden que se quedó en curso
 * cuando el usuario cerró la app en mitad de la entrega.
 */
const WalletEnergyOrders = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)
	const queryClient = useQueryClient()

	const query = useEnergyOrdersQuery()
	const orders = useMemo(() => flattenOrders(query.data?.pages), [query.data])
	const [detail, setDetail] = useState<EnergyOrder | null>(null)

	const onRefresh = useCallback(() => {
		// Una query infinita con N páginas revalidaría TODAS en cadena: se recorta antes
		queryClient.setQueryData([...ENERGY_ORDERS_KEY, 'all'], trimToFirstPage)
		query.refetch()
	}, [queryClient, query])

	const renderOrder = useCallback(({ item }: { item: EnergyOrder }) => <EnergyOrderRow order={item} onPress={setDetail} />, [])

	const onEnd = useCallback(() => { if (query.hasNextPage && !query.isFetchingNextPage) { query.fetchNextPage() } }, [query])

	return (
		<View style={containerStyles.subContainer}>
			<FlashList
				data={orders}
				keyExtractor={order => order.uuid}
				renderItem={renderOrder}
				ItemSeparatorComponent={Separator}
				contentContainerStyle={styles.list}
				onEndReached={onEnd}
				onEndReachedThreshold={0.4}
				refreshControl={createHiddenRefreshControl(false, onRefresh)}
				ListEmptyComponent={query.isLoading ? null : (
					<QPEmptyState icon="bolt" title={t('crypto.energy.orders.empty')} style={styles.empty} />
				)}
			/>

			<QPDialog
				visible={!!detail}
				onClose={() => setDetail(null)}
				title={detail ? t('crypto.energy.orders.row', { volume: detail.volume.toLocaleString(), duration: t(`crypto.energy.buy.durations.${detail.duration}`) }) : undefined}
				actions={detail ? (
					<>
						{!!detail.explorer && (
							<QPButton title={t('crypto.energy.orders.explorer')} onPress={() => Linking.openURL(detail.explorer!)} variant="secondary" size="lg" />
						)}
						<QPButton title={t('crypto.energy.confirm.close')} onPress={() => setDetail(null)} size="lg" />
					</>
				) : undefined}
			>
				{!!detail && (
					<>
						<QPBadge label={t(`crypto.energy.orders.status.${detail.status}`)} tone={statusToneOf(detail.status)} pill style={styles.status} />
						<View style={styles.rows}>
							<QPKeyValueRow label={t('crypto.energy.orders.target')} value={detail.target_address} address copy />
							<QPKeyValueRow label={t('crypto.energy.orders.price')} value={formatUsd(Number(detail.price_usd))} numeric />
							<QPKeyValueRow label={t('crypto.energy.orders.date')} value={new Date(detail.created_at).toLocaleString()} last={!detail.reason} />
							{!!detail.reason && <QPKeyValueRow label={t('crypto.energy.orders.reason')} value={detail.reason} last />}
						</View>
					</>
				)}
			</QPDialog>
		</View>
	)
}

const Separator = () => <View style={styles.separator} />

const styles = StyleSheet.create({
	list: { paddingTop: 8, paddingBottom: 32 },
	separator: { height: 8 },
	empty: { marginTop: 24 },
	status: { alignSelf: 'center' },
	rows: { marginTop: 8 },
})

export default WalletEnergyOrders
