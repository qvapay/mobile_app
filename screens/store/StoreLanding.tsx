import { View, Text, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native'
import { useMemo, useRef } from 'react'
import type { ReactElement } from 'react'
import type { RefreshControlProps, ScrollViewInstance } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'

import useContentPadding from '../../hooks/useContentPadding'
import useTabBarClearance from '../../hooks/useTabBarClearance'
import useTabScrollToTop from '../../hooks/useTabScrollToTop'
import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../theme/themeUtils'

import QPCtaCard from '../../ui/particles/QPCtaCard'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPButton from '../../ui/particles/QPButton'
import QPLoader from '../../ui/particles/QPLoader'
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'
import StoreTopupSection from './StoreTopupSection'
import StoreGiftCardsSection from './StoreGiftCardsSection'
import StoreMarketSection from './StoreMarketSection'

// Data (React Query: catálogos en paralelo, persistidos por separado)
import { useStoreCatalog, SHOW_GIFT_CARDS } from './storeQueries'
import { useGuestConfigQuery } from './guest/guestQueries'
import { groupGuestCoins, guestStoreOpen } from './guest/guestRules'
import useGuestOrders from './guest/useGuestOrders'
import { openGuestOrders } from './guest/guestOrdersModel'

import { ROUTES } from '../../routes'
import type { RootStackParamList } from '../../types/navigation'

/** Navegación que la portada reparte a sus secciones: todas abren rutas del stack raíz. */
export type StoreNavigation = NativeStackNavigationProp<RootStackParamList>

type Props = {
	/** `account`: con sesión, todo con saldo. `guest`: sin sesión, recargas/gift cards/eSIM en cripto. */
	mode: 'account' | 'guest'
}

/**
 * Portada de la tienda, con sesión y sin ella.
 *
 * - Con sesión: departamentos (tiendas, compras asistidas, Google Play en Android, recargas,
 *   eSIM y — solo Android — gift cards) y las secciones de recargas y gift cards.
 * - Sin sesión: solo lo que `/guest/config` vende (`sources`), con las monedas con que se paga
 *   y la entrada a los pedidos guardados en el teléfono. Sin favoritas ni marketplace.
 *
 * Las gift cards no salen en iOS (guía 3.1.1 del App Store), con o sin cuenta.
 */
const StoreLanding = ({ mode }: Props) => {

	const guest = mode === 'guest'
	const navigation = useNavigation<StoreNavigation>()
	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	// La barra inferior emulada flota sobre el contenido: su hueco se suma aquí (0 en iOS 26+)
	const contentPadding = useContentPadding(30 + useTabBarClearance())

	// Tocar Tienda estando ya en Tienda vuelve arriba
	const scrollRef = useRef<ScrollViewInstance>(null)
	useTabScrollToTop(scrollRef)
	const { width } = useWindowDimensions()
	const numColumns = width >= 1024 ? 4 : width >= 600 ? 3 : 2

	const {
		favorites, featured, categories, topupCountries, topupBrands, marketStores,
		topupSelected, setTopupSelected, loading, refreshing, onRefresh,
	} = useStoreCatalog({ guest })

	// Sin cuenta: qué se vende y con qué se paga
	const config = useGuestConfigQuery({ enabled: guest })
	const open = guestStoreOpen(config.data)
	const sells = (source: 'topup' | 'voucher' | 'esim') => !guest || (open && !!config.data?.sources.includes(source))
	const showGiftCards = SHOW_GIFT_CARDS && sells('voucher')
	const payWith = useMemo(() => {
		if (!guest || !config.data) return ''
		return groupGuestCoins(config.data.coins).map(e => (e.kind === 'asset' ? e.asset : e.coin.tick === 'BTCLN' ? 'Lightning' : e.coin.tick)).join(' · ')
	}, [guest, config.data])

	const { orders } = useGuestOrders()
	const openOrders = guest ? openGuestOrders({ orders, lastEmail: null }).length : 0

	if (loading || (guest && config.isPending)) {
		return (
			<View style={[containerStyles.subContainer, styles.center]}>
				<QPLoader />
			</View>
		)
	}

	// Sin cuenta y con la compra sin cuenta apagada (o sin captcha): no hay nada que comprar aquí
	if (guest && !open) {
		return (
			<View style={[containerStyles.subContainer, styles.center]}>
				<QPEmptyState
					testID="guest-store-closed"
					icon="store"
					title={t('store.guest.closed.title')}
					body={t('store.guest.closed.body')}
					onRetry={config.isError ? () => { config.refetch() } : undefined}
					action={orders.length > 0 ? (
						<QPButton title={t('store.guest.orders.title')} variant="secondary" size="md" onPress={() => navigation.navigate(ROUTES.GUEST_ORDERS)} />
					) : undefined}
				/>
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView
				ref={scrollRef}
				contentContainerStyle={contentPadding}
				showsVerticalScrollIndicator={false}
				testID={guest ? 'guest-store' : undefined}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			>

				{/* Hero */}
				<View style={styles.heroRow}>
					<View style={styles.flex}>
						<Text style={[textStyles.h2, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('store.landing.title')}</Text>
						<Text style={[textStyles.caption, styles.caption, { color: theme.colors.tertiaryText }]}>
							{guest
								? t('store.guest.landing.subtitle', { coins: payWith })
								: SHOW_GIFT_CARDS ? t('store.landing.subtitleGiftCards') : t('store.landing.subtitleTopupsOnly')}
						</Text>
					</View>
				</View>

				{/* Departamentos — entradas a cada vertical, como en la web */}
				<View style={styles.departmentsBlock}>
					{guest && orders.length > 0 && (
						<QPCtaCard
							icon="receipt"
							tone="primary"
							testID="guest-store-orders"
							title={t('store.guest.orders.title')}
							body={openOrders > 0 ? t('store.guest.orders.openCount', { count: openOrders }) : t('store.guest.orders.allDone')}
							onPress={() => navigation.navigate(ROUTES.GUEST_ORDERS)}
						/>
					)}
					{!guest && (
						<>
							<QPCtaCard
								icon="shop"
								tone="warning"
								title={t('store.landing.departments.stores.title')}
								body={t('store.landing.departments.stores.subtitle')}
								onPress={() => navigation.navigate(ROUTES.MARKET_STORES)}
							/>
							<QPCtaCard
								icon="basket-shopping"
								tone="success"
								title={t('store.landing.departments.assisted.title')}
								body={t('store.landing.departments.assisted.subtitle')}
								onPress={() => navigation.navigate(ROUTES.ASSISTED_SHOPPING)}
							/>
							{/* Recargas por Google Play Billing — consumibles, solo Android por ahora */}
							{Platform.OS === 'android' && (
								<QPCtaCard
									icon="google-play"
									tone="success"
									title={t('store.landing.departments.googlePlay.title')}
									body={t('store.landing.departments.googlePlay.subtitle')}
									onPress={() => navigation.navigate(ROUTES.TOPUP_SCREEN)}
								/>
							)}
						</>
					)}
					{sells('topup') && (
						<QPCtaCard
							icon="mobile-screen-button"
							tone="primary"
							testID="store-department-topups"
							title={t('store.landing.departments.topups.title')}
							body={t('store.landing.departments.topups.subtitle')}
							onPress={() => navigation.navigate(ROUTES.PHONE_TOPUP_INDEX)}
						/>
					)}
					{sells('esim') && (
						<QPCtaCard
							icon="globe"
							tone="primary"
							testID="store-department-esim"
							title={t('store.landing.departments.esim.title')}
							body={t('store.landing.departments.esim.subtitle')}
							onPress={() => navigation.navigate(ROUTES.ESIM_INDEX)}
						/>
					)}
					{showGiftCards && (
						<QPCtaCard
							icon="gift"
							tone="primary"
							testID="store-department-giftcards"
							title={t('store.landing.departments.giftCards.title')}
							body={t('store.landing.departments.giftCards.subtitle')}
							onPress={() => navigation.navigate(ROUTES.GIFT_CARDS)}
						/>
					)}
				</View>

				{/* Tiendas del marketplace — oculta mientras no haya aprobadas (y sin cuenta) */}
				{!guest && (
					<StoreMarketSection
						marketStores={marketStores}
						navigation={navigation}
					/>
				)}

				{/* Tarjetas de regalo — entry point siempre presente en Android */}
				{showGiftCards && (
					<StoreGiftCardsSection
						favorites={favorites}
						featured={featured}
						categories={categories}
						numColumns={numColumns}
						theme={theme}
						textStyles={textStyles}
						navigation={navigation}
					/>
				)}

				{/* Recargas móviles */}
				{sells('topup') && (
					<StoreTopupSection
						topupCountries={topupCountries}
						topupSelected={topupSelected}
						topupBrands={topupBrands}
						onSelectCountry={setTopupSelected}
						numColumns={numColumns}
						theme={theme}
						textStyles={textStyles}
						navigation={navigation}
					/>
				)}
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	caption: { marginTop: 2 },
	center: { justifyContent: 'center', alignItems: 'center' },
	flex: { flex: 1 },
	heroRow: {
		flexDirection: 'row',
		alignItems: 'center',
		marginBottom: 24,
	},
	departmentsBlock: {
		gap: 12,
		marginBottom: 24,
	},
})

export default StoreLanding
