import { View, Text, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native'
import { useRef } from 'react'
import type { ReactElement } from 'react'
import type { RefreshControlProps, ScrollViewInstance } from 'react-native'
import type { CompositeScreenProps } from '@react-navigation/native'
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import useContentPadding from '../../hooks/useContentPadding'
import useTabBarClearance from '../../hooks/useTabBarClearance'
import useTabScrollToTop from '../../hooks/useTabScrollToTop'
import QPCtaCard from '../../ui/particles/QPCtaCard'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../theme/themeUtils'

import QPLoader from '../../ui/particles/QPLoader'
import StoreTopupSection from './StoreTopupSection'
import StoreGiftCardsSection from './StoreGiftCardsSection'
import StoreMarketSection from './StoreMarketSection'
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'

// Data (React Query: catálogos en paralelo, persistidos por separado)
import { useStoreCatalog, SHOW_GIFT_CARDS } from './storeQueries'

import { ROUTES } from '../../routes'

import type { MainTabParamList, RootStackParamList } from '../../types/navigation'

/** Store vive en las tabs de MainStack pero navega a rutas del stack raíz. */
type StoreProps = CompositeScreenProps<
	BottomTabScreenProps<MainTabParamList, 'Store'>,
	NativeStackScreenProps<RootStackParamList>
>

/**
 * Navegación que Store reparte a sus secciones (compuesta tabs + stack raíz).
 * Se exporta porque las tres secciones la reciben como prop.
 */
export type StoreNavigation = StoreProps['navigation']

/**
 * Store tab landing: department cards (compras asistidas, recargas and — on
 * Android only — gift cards) followed by the mobile top-up and gift-card
 * sections. Vouchers are hidden on iOS to comply with App Store Guideline 3.1.1.
 * Los catálogos viven en React Query (`useStoreCatalog`): Zendit vía
 * `GET /store/topup-catalog` y `GET /store/voucher-catalog` con mode params;
 * el país de recarga restaura la última selección y cae en Cuba (CU).
 */
const Store = ({ navigation }: StoreProps) => {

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
	} = useStoreCatalog()

	if (loading) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'center', alignItems: 'center' }]}>
				<QPLoader />
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView
				ref={scrollRef}
				contentContainerStyle={contentPadding}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			>

				{/* Hero */}
				<View style={styles.heroRow}>
					<View style={{ flex: 1 }}>
						<Text style={[textStyles.h2, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('store.landing.title')}</Text>
						<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: 2 }]}>
							{SHOW_GIFT_CARDS ? t('store.landing.subtitleGiftCards') : t('store.landing.subtitleTopupsOnly')}
						</Text>
					</View>
				</View>

				{/* Departamentos — entradas a cada vertical, como en la web */}
				<View style={styles.departmentsBlock}>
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
					<View style={styles.departmentsRow}>
						<QPCtaCard
							icon="mobile-screen-button"
							tone="primary"
							title={t('store.landing.departments.topups.title')}
							body={t('store.landing.departments.topups.subtitle')}
							style={styles.half}
							onPress={() => navigation.navigate(ROUTES.PHONE_TOPUP_INDEX)}
						/>
						{SHOW_GIFT_CARDS && (
							<QPCtaCard
								icon="gift"
								tone="primary"
								title={t('store.landing.departments.giftCards.title')}
								body={t('store.landing.departments.giftCards.subtitle')}
								style={styles.half}
								onPress={() => navigation.navigate(ROUTES.GIFT_CARDS)}
							/>
						)}
					</View>
				</View>

				{/* Tiendas del marketplace — oculta mientras no haya aprobadas */}
				<StoreMarketSection
					marketStores={marketStores}
					navigation={navigation}
				/>

				{/* Tarjetas de regalo — entry point siempre presente en Android */}
				{SHOW_GIFT_CARDS && (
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
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	heroRow: {
		flexDirection: 'row',
		alignItems: 'center',
		marginBottom: 24,
	},
	departmentsBlock: {
		gap: 12,
		marginBottom: 24,
	},
	departmentsRow: {
		flexDirection: 'row',
		gap: 12,
	},
	half: {
		flex: 1,
	},
})

export default Store
