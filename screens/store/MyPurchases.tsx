import { useState, useEffect, useCallback } from 'react'
import { View, Text, StyleSheet, FlatList } from 'react-native'
import FastImage from '@d11/react-native-fast-image'
import type { ReactElement } from 'react'
import type { ListRenderItemInfo, RefreshControlProps } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../theme/themeUtils'

// UI
import QPCard from '../../ui/particles/QPCard'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import { QPStatusBadge } from '../../ui/particles/QPBadge'

// Routes
import { ROUTES } from '../../routes'

// Data (React Query)
import { useMyPurchasesQuery } from './storeQueries'

// PIX
import { formatBrl } from './pix/pixRules'

// Pedidos sin cuenta hechos en este teléfono
import useGuestOrders from './guest/useGuestOrders'
import { openGuestOrders } from './guest/guestOrdersModel'

// Pull-to-refresh
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'

// Helpers
import { getShortDateTime, statusText } from '../../helpers'
import { mediaUrl } from '../../helpers/mediaUrl'

// Toast
import { toast } from 'sonner-native'

// i18n
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

import type { RootStackParamList } from '../../types/navigation'
import type { StorePurchase } from './storeQueries'
import type { PixCharge } from '../../types/domain'

/**
 * Compras pagadas con PIX que se están verificando: aún no existen como compra, así que van
 * aparte de la lista. Sin toque: no hay detalle que abrir hasta que se entregan.
 */
const PixHoldsSection = ({ holds }: { holds: PixCharge[] }) => {

	const { t } = useTranslation()

	return (
		<QPCard icon="clock" iconTone="warning" title={t('store.pix.holds.title')} subtitle={t('store.pix.holds.body')} style={styles.holds} testID="pix-holds">
			{holds.map((hold, index) => (
				<QPKeyValueRow
					key={hold.uuid}
					label={hold.description || t('store.pix.checkout.fallbackDescription')}
					value={formatBrl(hold.total_brl)}
					numeric
					last={index === holds.length - 1}
				/>
			))}
		</QPCard>
	)
}

/**
 * Lo comprado sin cuenta en este teléfono (antes de iniciar sesión, o en el modo wallet): no es
 * de la cuenta, así que va aparte y abre «Mis pedidos» sin cuenta.
 */
const GuestOrdersRow = ({ onPress }: { onPress: () => void }) => {

	const { t } = useTranslation()
	const guestOrders = useGuestOrders()
	if (!guestOrders.hydrated || guestOrders.orders.length === 0) { return null }
	const open = openGuestOrders(guestOrders).length

	return (
		<QPCard
			icon="receipt"
			title={t('store.guest.orders.accountRow')}
			subtitle={open > 0 ? t('store.guest.orders.openCount', { count: open }) : t('store.guest.orders.accountRowBody')}
			onPress={onPress}
			style={styles.holds}
			testID="guest-orders-row"
		/>
	)
}

/**
 * List of the user's store purchases (top-ups, gift cards) with status badges.
 * Loads once from `GET /store/my` with pull-to-refresh; each row navigates to
 * PurchaseDetail passing `purchaseId`. The initial load shows no spinner —
 * the global loading bar covers it.
 */
const MyPurchases = ({ navigation }: NativeStackScreenProps<RootStackParamList, 'MyPurchases'>) => {

	// Contexts
	const { t } = useTranslation()
	const { theme, styles: themeStyles } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)

	// Data: la query hace el fetch, la persistencia en frío y conserva la
	// última lista buena si la red falla
	const query = useMyPurchasesQuery()
	const purchases = query.data?.purchases || []
	const pixHolds = query.data?.pixHolds || []
	const isLoading = query.isPending
	const [isRefreshing, setIsRefreshing] = useState(false)

	// El toast solo cuando no hay NADA que pintar
	useEffect(() => {
		if (query.isError && !query.data) {
			toast.error(i18n.t('store.toasts.error'), { description: query.error?.message || i18n.t('store.myPurchases.toasts.loadError') })
		}
	}, [query.isError, query.data, query.error])

	const { refetch } = query
	const onRefresh = useCallback(async () => {
		setIsRefreshing(true)
		try { await refetch() }
		catch { /* la lista anterior sigue en pantalla */ }
		finally { setIsRefreshing(false) }
	}, [refetch])

	// Handle purchase tap - navigate to PurchaseDetail
	const handlePurchasePress = (purchase: StorePurchase) => { navigation.navigate(ROUTES.PURCHASE_DETAIL, { purchaseId: purchase.id }) }

	// Render purchase item
	const renderItem = ({ item }: ListRenderItemInfo<StorePurchase>) => {

		const logoUrl = mediaUrl(item.service_logo) || ''
		return (
			<QPCard style={styles.purchaseItem} onPress={() => handlePurchasePress(item)}>
				<View style={[styles.logoContainer, { backgroundColor: theme.colors.elevationLight }]}>
					{logoUrl ? (
						<FastImage source={{ uri: logoUrl, priority: FastImage.priority.normal, cache: FastImage.cacheControl.immutable }} style={themeStyles.container.fill} resizeMode={FastImage.resizeMode.contain} />
					) : null}
				</View>
				<View style={styles.itemContent}>
					<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={1}>{item.service_name}</Text>
					<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{getShortDateTime(item.created_at as string)}</Text>
				</View>
				<QPStatusBadge status={item.status as string} label={statusText(item.status as string)} size="sm" style={styles.badge} />
			</QPCard>
		)
	}

	// Loading state — global loading bar handles the indicator
	if (isLoading) { return <View style={containerStyles.subContainer} /> }

	const openGuestOrdersList = () => navigation.navigate(ROUTES.GUEST_ORDERS)
	const listHeader = (
		<>
			<GuestOrdersRow onPress={openGuestOrdersList} />
			{pixHolds.length > 0 && <PixHoldsSection holds={pixHolds} />}
		</>
	)

	// Empty state
	if (purchases.length === 0 && pixHolds.length === 0) {
		return (
			<View style={containerStyles.subContainer}>
				<View style={styles.emptyHeader}><GuestOrdersRow onPress={openGuestOrdersList} /></View>
				<View style={styles.emptyBody}><QPEmptyState icon="bag-shopping" title={t('store.myPurchases.empty')} /></View>
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<FlatList
				data={purchases}
				keyExtractor={(item) => String(item.id)}
				renderItem={renderItem}
				ListHeaderComponent={listHeader}
				contentContainerStyle={styles.listContent}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(isRefreshing, onRefresh) as ReactElement<RefreshControlProps>}
			/>
		</View>
	)
}

const styles = StyleSheet.create({
	listContent: {
		paddingVertical: 8,
		gap: 8,
	},
	purchaseItem: {
		flexDirection: 'row',
		alignItems: 'center',
		padding: 12,
		gap: 12,
	},
	logoContainer: {
		width: 44,
		height: 44,
		borderRadius: 8,
		overflow: 'hidden',
		alignItems: 'center',
		justifyContent: 'center',
	},
	itemContent: {
		flex: 1,
		gap: 2,
	},
	holds: {
		marginBottom: 8,
	},
	badge: { alignSelf: 'center' },
	emptyHeader: { paddingTop: 8 },
	emptyBody: { flex: 1, justifyContent: 'center' },
})

export default MyPurchases
