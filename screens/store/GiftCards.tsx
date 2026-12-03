import { useState, useEffect, useMemo, useCallback, useReducer } from 'react'
import { View, Text, StyleSheet, ScrollView, useWindowDimensions } from 'react-native'
import type { ReactElement } from 'react'
import type { RefreshControlProps } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import useContentPadding from '../../hooks/useContentPadding'
import { FlashList } from '@shopify/flash-list'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../theme/themeUtils'

import QPInput from '../../ui/particles/QPInput'
import QPLoader from '../../ui/particles/QPLoader'
import CountryPicker from '../../ui/store/CountryPicker'
import QPChip from '../../ui/particles/QPChip'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import BrandTile from '../../ui/store/BrandTile'
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'

import { useVoucherCountriesQuery, useVoucherBrandsQuery, useVoucherCategoriesQuery } from './storeQueries'
import { voucherCategoryIcon } from './voucherCategories'
import { ROUTES } from '../../routes'

import { toast } from 'sonner-native'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

import type { RootStackParamList } from '../../types/navigation'
import type { StoreBrand, StoreCountry } from './storeQueries'

const DEFAULT_COUNTRY = 'US'
const PAGE_SIZE = 24

/** Estado de filtros del catálogo (país, categoría, búsqueda y página de cliente). */
type GiftCardFilters = { selectedCountry: StoreCountry | null, activeCategory: string, search: string, page: number }
/** Única acción del reducer: fijar un campo. */
type FiltersAction = { type: 'set', field: string, value: unknown }

function filtersReducer(state: GiftCardFilters, action: FiltersAction): GiftCardFilters {
	switch (action.type) {
		case 'set':
			return { ...state, [action.field]: action.value }
		default:
			return state
	}
}

/**
 * Gift-card catalog browser with country, category and search filters.
 * Accepts `route.params.category` to preselect a category pill.
 * Brands/categories come from `GET /store/voucher-catalog` (countries, country and
 * categories modes); the FlashList grid paginates client-side (24 per page) and each
 * tile navigates to GiftCardBrand with the country + brand slug.
 */
const GiftCards = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'GiftCards'>) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	const contentPadding = useContentPadding(24)
	const { width } = useWindowDimensions()
	const numColumns = width >= 1024 ? 4 : width >= 600 ? 3 : 2

	const initialCategory = (route?.params?.category || 'ALL').toUpperCase()

	const [filters, dispatchFilters] = useReducer(filtersReducer, { selectedCountry: null, activeCategory: initialCategory, search: '', page: 1 })
	const { selectedCountry, activeCategory, search, page } = filters
	const [refreshing, setRefreshing] = useState(false)

	// Catálogo en React Query: países + marcas/categorías con clave por país.
	// Volver a un país ya visitado pinta al instante desde caché
	const countriesQuery = useVoucherCountriesQuery()
	const brandsQuery = useVoucherBrandsQuery(selectedCountry?.code)
	const categoriesQuery = useVoucherCategoriesQuery(selectedCountry?.code)

	const countries = countriesQuery.data || []
	const brands = useMemo(() => brandsQuery.data || [], [brandsQuery.data])
	const categories = categoriesQuery.data || []
	const loadingShell = countriesQuery.isPending
	const loadingBrands = brandsQuery.isPending

	// Los toasts solo cuando no hay NADA que pintar
	useEffect(() => {
		if (countriesQuery.isError && !countriesQuery.data) { toast.error(i18n.t('store.toasts.countries'), { description: countriesQuery.error?.message }) }
	}, [countriesQuery.isError, countriesQuery.data, countriesQuery.error])
	useEffect(() => {
		if (brandsQuery.isError && !brandsQuery.data) { toast.error(i18n.t('store.toasts.brands'), { description: brandsQuery.error?.message }) }
	}, [brandsQuery.isError, brandsQuery.data, brandsQuery.error])

	// Default: US (o el primero) cuando llegan los países y no hay selección
	useEffect(() => {
		const list = countriesQuery.data
		if (!list?.length || selectedCountry) return
		const pick = list.find(c => c.code === DEFAULT_COUNTRY) || list[0]
		if (pick) dispatchFilters({ type: 'set', field: 'selectedCountry', value: pick })
	}, [countriesQuery.data, selectedCountry])

	// Cambiar de país resetea búsqueda y paginación de cliente
	useEffect(() => {
		if (!selectedCountry?.code) return
		dispatchFilters({ type: 'set', field: 'search', value: '' })
		dispatchFilters({ type: 'set', field: 'page', value: 1 })
	}, [selectedCountry?.code])

	const filteredBrands = useMemo(() => {
		const q = search.trim().toLowerCase()
		return brands.filter(b =>
			(activeCategory === 'ALL' || b.category === activeCategory) &&
			(!q || (b.brand || '').toLowerCase().includes(q))
		)
	}, [brands, search, activeCategory])

	useEffect(() => { dispatchFilters({ type: 'set', field: 'page', value: 1 }) }, [search, activeCategory])

	const totalPages = Math.max(1, Math.ceil(filteredBrands.length / PAGE_SIZE))
	const safePage = Math.min(page, totalPages)
	const pagedBrands = useMemo(
		() => filteredBrands.slice(0, safePage * PAGE_SIZE),
		[filteredBrands, safePage],
	)

	const goToBrand = useCallback((brand: StoreBrand) => {
		navigation.navigate(ROUTES.GIFT_CARD_BRAND, {
			// El param se declara opcional (`CountryParam | undefined`) pero aquí puede
			// viajar `null` si aún no hay país elegido — se preserva tal cual
			country: selectedCountry as StoreCountry,
			countryCode: selectedCountry?.code,
			brandSlug: brand.slug || brand.brand,
		})
	}, [navigation, selectedCountry])

	const { refetch: refetchCountries } = countriesQuery
	const { refetch: refetchBrands } = brandsQuery
	const { refetch: refetchCategories } = categoriesQuery
	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try { await Promise.all([refetchCountries(), refetchBrands(), refetchCategories()]) }
		catch { /* lo anterior sigue en pantalla */ }
		finally { setRefreshing(false) }
	}, [refetchCountries, refetchBrands, refetchCategories])

	if (loadingShell) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'center', alignItems: 'center' }]}>
				<QPLoader />
			</View>
		)
	}

	const renderBrand = ({ item }: { item: StoreBrand }) => (
		<View style={{ flex: 1 / numColumns, padding: 5 }}>
			<BrandTile brand={item} country={selectedCountry} onPress={() => goToBrand(item)} />
		</View>
	)

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView
				contentContainerStyle={contentPadding}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			>
				{/* Search + Country */}
				<View style={styles.controls}>
					<View style={{ flex: 1 }}>
						<QPInput
							value={search}
							onChangeText={(v) => dispatchFilters({ type: 'set', field: 'search', value: v })}
							placeholder={t('store.giftCards.searchPlaceholder')}
							prefixIconName="magnifying-glass"
							style={{ fontSize: theme.typography.fontSize.md }}
						/>
					</View>
				</View>

				<View style={{ marginBottom: theme.spacing.md }}>
					<CountryPicker
						countries={countries}
						value={selectedCountry}
						onChange={(c) => dispatchFilters({ type: 'set', field: 'selectedCountry', value: c })}
					/>
				</View>

				{/* Category pills */}
				{categories.length > 0 && (
					<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.sm, paddingBottom: theme.spacing.xs, marginBottom: theme.spacing.smd }}>
						<QPChip
							selected={activeCategory === 'ALL'}
							onPress={() => dispatchFilters({ type: 'set', field: 'activeCategory', value: 'ALL' })}
							label={t('store.giftCards.allCategories')}
							count={brands.length}
						/>
						{categories.map(c => (
							<QPChip
								key={c.key}
								selected={activeCategory === c.key}
								onPress={() => dispatchFilters({ type: 'set', field: 'activeCategory', value: activeCategory === c.key ? 'ALL' : c.key })}
								icon={voucherCategoryIcon(c.key)}
								label={c.label}
								count={c.count ?? undefined}
							/>
						))}
					</ScrollView>
				)}

				{/* Brands grid */}
				<View style={styles.gridHeader}>
					<Text style={[textStyles.h5, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
						{selectedCountry?.flag} {t('store.giftCards.brandsIn', { country: selectedCountry?.name || '' })}
					</Text>
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
						{t('store.common.brandCount', { count: filteredBrands.length })}
					</Text>
				</View>

				{loadingBrands ? (
					<View style={{ paddingVertical: 30, alignItems: 'center' }}>
						<QPLoader />
					</View>
				) : filteredBrands.length === 0 ? (
					<QPEmptyState
						variant="card"
						icon={search ? 'magnifying-glass' : 'gift'}
						title={search ? t('store.common.noResultsFor', { query: search }) : t('store.giftCards.emptyCategory')}
					/>
				) : (
					<View style={{ marginHorizontal: -5 }}>
						<FlashList
							data={pagedBrands}
							keyExtractor={(item) => `${selectedCountry?.code}-${item.brand}`}
							renderItem={renderBrand}
							numColumns={numColumns}
							key={numColumns}
							scrollEnabled={false}
						/>
						{safePage < totalPages && (
							<View style={{ alignItems: 'center', marginTop: theme.spacing.md }}>
								<Text
									onPress={() => dispatchFilters({ type: 'set', field: 'page', value: safePage + 1 })}
									style={[textStyles.h6, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.semiBold, paddingVertical: theme.spacing.smd, paddingHorizontal: theme.spacing.lg }]}
								>
									{t('store.giftCards.loadMore')}
								</Text>
							</View>
						)}
					</View>
				)}
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	controls: {
		flexDirection: 'row',
		gap: 8,
		marginBottom: 12,
	},
	gridHeader: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		marginBottom: 12,
		paddingHorizontal: 4,
	},
})

export default GiftCards
