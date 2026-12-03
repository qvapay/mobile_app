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
import { createContainerStyles, createTextStyles } from '../../../theme/themeUtils'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPIconButton from '../../../ui/particles/QPIconButton'
import QPQuantityStepper from '../../../ui/particles/QPQuantityStepper'
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'

// Routes & API
import { ROUTES } from '../../../routes'
import { shopApi } from '../../../api/shopApi'
import { useAssistedCartQuery } from './assistedQueries'

// i18n (call-time inside effects, so `t` stays out of the dep arrays)
import i18n from '../../../i18n'

// Constants
import { money, providerLabel, MINIMUM_CART } from './assistedConstants'

// Types
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { AssistedCartItem } from './assistedConstants'

type Props = NativeStackScreenProps<RootStackParamList, 'AssistedCart'>

/**
 * Assisted-shopping cart. Quantity is encoded server-side by repetition, so
 * the +/- steppers add/remove one occurrence per tap. Checkout unlocks at the
 * backend-enforced $20 minimum.
 */
const AssistedCart = ({ navigation }: Props) => {

	const { t } = useTranslation()
	const { theme, styles: themeStyles } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	const contentPadding = useContentPadding(30, 8)

	// Carrito en React Query (meta.noPersist: estado vivo, no snapshot); las
	// mutaciones de abajo refetchean tras confirmar
	const cartQuery = useAssistedCartQuery()
	const cart = cartQuery.data || null
	const { refetch: fetchCart } = cartQuery
	const [refreshing, setRefreshing] = useState(false)
	const [mutatingUuid, setMutatingUuid] = useState<string | null>(null)

	useEffect(() => {
		if (cartQuery.isError && !cartQuery.data) {
			toast.error(i18n.t('assisted.common.cartTitle'), { description: cartQuery.error?.message })
		}
	}, [cartQuery.isError, cartQuery.data, cartQuery.error])

	// Refetch on focus — items get added from the product screen.
	useEffect(() => {
		const listener = () => { fetchCart() }
		navigation.addListener('focus', listener)
		return () => navigation.removeListener('focus', listener)
	}, [navigation, fetchCart])

	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try { await fetchCart() }
		catch { /* lo anterior sigue en pantalla */ }
		finally { setRefreshing(false) }
	}, [fetchCart])

	const changeQuantity = async (item: AssistedCartItem, delta: number) => {
		setMutatingUuid(item.uuid)
		const res = delta > 0
			? await shopApi.addToCart({ product_uuid: item.uuid, quantity: 1 })
			: await shopApi.removeFromCart(item.uuid)
		setMutatingUuid(null)
		if (res.success) await fetchCart()
		else toast.error(t('assisted.common.cartTitle'), { description: res.error })
	}

	const removeItem = async (item: AssistedCartItem) => {
		setMutatingUuid(item.uuid)
		// Quantity is encoded by repetition — drop every occurrence.
		for (let i = 0; i < item.count; i++) {
			const res = await shopApi.removeFromCart(item.uuid)
			if (!res.success) {
				toast.error(t('assisted.common.cartTitle'), { description: res.error })
				break
			}
		}
		setMutatingUuid(null)
		await fetchCart()
	}

	if (!cart) { return <View style={containerStyles.subContainer} /> }

	const items = cart.products || []
	const subtotal = Number(cart.subtotal || 0)
	const meetsMinimum = subtotal >= MINIMUM_CART

	if (items.length === 0) {
		return (
			<View style={[containerStyles.subContainer, styles.emptyContainer]}>
				<QPEmptyState
					icon="basket-shopping"
					title={t('assisted.cart.emptyTitle')}
					body={t('assisted.cart.emptySubtitle')}
					action={(
						<QPButton
							title={t('assisted.cart.searchButton')}
							icon="magnifying-glass"
							onPress={() => navigation.navigate(ROUTES.ASSISTED_SHOPPING)}
							size="lg"
						/>
					)}
				/>
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			{/* Cast del refreshControl: `createHiddenRefreshControl` declara
			    `ReactElement` (props `unknown`) y ScrollView pide `ReactElement<RefreshControlProps>` */}
			<ScrollView
				contentContainerStyle={contentPadding}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			>
				<View style={styles.list}>
					{items.map(item => {
						const busy = mutatingUuid === item.uuid
						return (
							<QPCard key={item.uuid} style={[styles.itemCard, busy && styles.busy]}>
								<View style={styles.itemImageWrap}>
									{item.main_image ? (
										<FastImage source={{ uri: item.main_image }} style={themeStyles.container.fill} resizeMode={FastImage.resizeMode.contain} />
									) : null}
								</View>
								<View style={styles.grow}>
									<Text style={[textStyles.caption, { color: theme.colors.primaryText }]} numberOfLines={2}>{item.title}</Text>
									<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>
										{t('assisted.cart.itemMeta', { store: providerLabel(item.provider), amount: money(item.qp_price) })}
									</Text>
									<View style={styles.itemActions}>
										{/* La cantidad va por repetición en el servidor: cada toque añade o quita UNA */}
										<QPQuantityStepper
											value={item.count}
											onChange={(next) => changeQuantity(item, next > item.count ? 1 : -1)}
											onRemove={() => changeQuantity(item, -1)}
											disabled={busy}
											size="sm"
										/>
										<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold, fontVariant: ['tabular-nums'] }]}>{money(item.qp_price * item.count)}</Text>
									</View>
								</View>
								<QPIconButton icon="trash-can" tone="danger" size={28} onPress={() => removeItem(item)} disabled={busy} label={t('common.actions.delete')} style={styles.trashButton} />
							</QPCard>
						)
					})}
				</View>

				{/* Summary */}
				<QPCard style={styles.summaryCard}>
					<View style={themeStyles.container.rowBetween}>
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('assisted.common.subtotal')}</Text>
						<Text style={[textStyles.h5, { fontFamily: theme.typography.fontFamily.semiBold, fontVariant: ['tabular-nums'] }]}>{money(subtotal)}</Text>
					</View>
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: theme.spacing.xs }]}>
						{t('assisted.cart.taxNote')}
					</Text>
					{!meetsMinimum && (
						<Text style={[textStyles.caption, { color: theme.colors.warningText, marginTop: theme.spacing.sm }]}>
							{t('assisted.cart.minimumWarning', { minimum: money(MINIMUM_CART), missing: money(MINIMUM_CART - subtotal) })}
						</Text>
					)}
				</QPCard>

				<QPButton
					title={t('assisted.cart.checkoutButton')}
					icon="arrow-right"
					onPress={() => navigation.navigate(ROUTES.ASSISTED_CHECKOUT)}
					disabled={!meetsMinimum}
					style={{ marginTop: 16 }}
				/>
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	emptyContainer: {
		justifyContent: 'center',
	},
	list: { gap: 12 },
	itemCard: {
		flexDirection: 'row',
		padding: 12,
		gap: 12,
	},
	busy: { opacity: 0.6 },
	grow: { flex: 1, gap: 4 },
	itemImageWrap: {
		width: 64,
		height: 64,
		borderRadius: 8,
		// Fondo blanco fijo a propósito: las fotos de Amazon/eBay vienen sobre blanco
		backgroundColor: '#FFFFFF',
		overflow: 'hidden',
		alignItems: 'center',
		justifyContent: 'center',
	},
	itemActions: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		marginTop: 4,
	},
	trashButton: {
		alignSelf: 'flex-start',
	},
	summaryCard: {
		marginTop: 16,
	},
})

export default AssistedCart
