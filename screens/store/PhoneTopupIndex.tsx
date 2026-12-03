import { useState, useEffect, useMemo, useCallback, useReducer } from 'react'
import { View, Text, StyleSheet, ScrollView, Pressable, useWindowDimensions } from 'react-native'
import type { ReactElement } from 'react'
import type { RefreshControlProps } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import useContentPadding from '../../hooks/useContentPadding'
import { FlashList } from '@shopify/flash-list'
import QPIcon from '../../ui/particles/QPIcon'

import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles, surfaceCard } from '../../theme/themeUtils'

import QPInput from '../../ui/particles/QPInput'
import QPLoader from '../../ui/particles/QPLoader'
import QPCard from '../../ui/particles/QPCard'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import CountryPicker from '../../ui/store/CountryPicker'
import OperatorAvatar from '../../ui/store/OperatorAvatar'
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'

import { useTopupCountriesQuery, useTopupFeaturedQuery, useTopupBrandsQuery } from './storeQueries'
import { ROUTES } from '../../routes'

import { toast } from 'sonner-native'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

import type { RootStackParamList } from '../../types/navigation'
import type { StoreBrand, StoreCountry } from './storeQueries'

/** Estado de filtros: país seleccionado y texto de búsqueda. */
type TopupFilters = { selectedCountry: StoreCountry | null, search: string }
/** Única acción del reducer: fijar un campo. */
type FiltersAction = { type: 'set', field: string, value: unknown }

const DEFAULT_COUNTRY = 'CU'

// i18n.t en call time: se re-resuelve en cada render (el componente re-renderiza
// con useTranslation al cambiar de idioma)
const formatPriceRange = (min: number | string | null | undefined, max: number | string | null | undefined): string | null => {
	if (min == null && max == null) return null
	if (min == null) return i18n.t('store.common.upTo', { amount: `$${Number(max).toFixed(2)}` })
	if (max == null || max === min) return `$${Number(min).toFixed(2)}`
	return `$${Number(min).toFixed(2)} – $${Number(max).toFixed(2)}`
}

function filtersReducer(state: TopupFilters, action: FiltersAction): TopupFilters {
	switch (action.type) {
		case 'set':
			return { ...state, [action.field]: action.value }
		default:
			return state
	}
}

/**
 * Phone top-up catalog: pick a destination country, then an operator.
 * Accepts `route.params.country` (ISO code) to preselect a country; defaults to Cuba.
 * Countries, featured operators and per-country brands all come from
 * `GET /store/topup-catalog` mode params; operator tiles navigate to PhoneTopupBrand.
 */
const PhoneTopupIndex = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'PhoneTopupIndex'>) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	const contentPadding = useContentPadding(24)
	const { width } = useWindowDimensions()
	const numColumns = width >= 768 ? 3 : 2

	const initialCountry = (route?.params?.country || '').toUpperCase()

	const [filters, dispatchFilters] = useReducer(filtersReducer, { selectedCountry: null, search: '' })
	const { selectedCountry, search } = filters
	const [refreshing, setRefreshing] = useState(false)

	// Catálogos en React Query: países y destacados compartidos con la portada
	// de la tienda (misma clave), operadores con clave por país
	const countriesQuery = useTopupCountriesQuery()
	const featuredQuery = useTopupFeaturedQuery()
	const brandsQuery = useTopupBrandsQuery(selectedCountry?.code)

	const countries = countriesQuery.data || []
	const featured = featuredQuery.data || []
	const brands = useMemo(() => brandsQuery.data || [], [brandsQuery.data])
	const loadingCountries = countriesQuery.isPending
	const loadingBrands = brandsQuery.isPending

	// Los toasts solo cuando no hay NADA que pintar
	useEffect(() => {
		if (countriesQuery.isError && !countriesQuery.data) { toast.error(i18n.t('store.toasts.countries'), { description: countriesQuery.error?.message }) }
	}, [countriesQuery.isError, countriesQuery.data, countriesQuery.error])
	useEffect(() => {
		if (brandsQuery.isError && !brandsQuery.data) { toast.error(i18n.t('store.toasts.operators'), { description: brandsQuery.error?.message }) }
	}, [brandsQuery.isError, brandsQuery.data, brandsQuery.error])

	// Default: el país de la ruta, o Cuba, cuando llegan los países
	useEffect(() => {
		const list = countriesQuery.data
		if (!list?.length || selectedCountry) return
		const pick = list.find(c => c.code === (initialCountry || DEFAULT_COUNTRY)) || list[0]
		if (pick) dispatchFilters({ type: 'set', field: 'selectedCountry', value: pick })
	}, [countriesQuery.data, selectedCountry, initialCountry])

	// Cambiar de país resetea la búsqueda
	useEffect(() => {
		dispatchFilters({ type: 'set', field: 'search', value: '' })
	}, [selectedCountry?.code])

	const filteredBrands = useMemo(() => {
		const q = search.trim().toLowerCase()
		if (!q) return brands
		return brands.filter(b => (b.brand || '').toLowerCase().includes(q))
	}, [brands, search])

	const goToBrand = useCallback((brand: StoreBrand) => {
		navigation.navigate(ROUTES.PHONE_TOPUP_BRAND, {
			// El param se declara opcional (`CountryParam | undefined`) pero aquí puede
			// viajar `null` si aún no hay país elegido — se preserva tal cual
			country: selectedCountry as StoreCountry,
			countryCode: selectedCountry?.code,
			brandSlug: brand.slug || brand.brand,
		})
	}, [navigation, selectedCountry])

	const renderBrand = ({ item }: { item: StoreBrand }) => {
		const price = formatPriceRange(item.price_min, item.price_max)
		return (
			<Pressable
				onPress={() => goToBrand(item)}
				style={[surfaceCard(theme), styles.brandCard]}
			>
				<OperatorAvatar brand={item.brand} logoUrl={item.logo_url} size="md" />
				<View style={{ flex: 1, marginLeft: 12 }}>
					<Text numberOfLines={1} style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
						{item.brand}
					</Text>
					<Text numberOfLines={1} style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
						{price || t('store.common.plans', { count: item.offer_count || 0 })}
					</Text>
				</View>
				<QPIcon name="chevron-right" size={14} color={theme.colors.tertiaryText} />
			</Pressable>
		)
	}

	const { refetch: refetchCountries } = countriesQuery
	const { refetch: refetchFeatured } = featuredQuery
	const { refetch: refetchBrands } = brandsQuery
	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try { await Promise.all([refetchCountries(), refetchFeatured(), refetchBrands()]) }
		catch { /* lo anterior sigue en pantalla */ }
		finally { setRefreshing(false) }
	}, [refetchCountries, refetchFeatured, refetchBrands])

	if (loadingCountries) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'center', alignItems: 'center' }]}>
				<QPLoader />
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView
				style={styles.scrollView}
				contentContainerStyle={contentPadding}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			>
				{/* Hero card: country picker */}
				<QPCard style={styles.heroCard}>
					<Text style={[textStyles.kicker, { marginBottom: theme.spacing.sm }]}>
						{t('store.topupIndex.recipientCountry')}
					</Text>
					<CountryPicker
						countries={countries}
						value={selectedCountry}
						onChange={(c) => dispatchFilters({ type: 'set', field: 'selectedCountry', value: c })}
						placeholder={t('store.common.selectCountry')}
					/>
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: theme.spacing.sm }]}>
						{selectedCountry?.code === 'CU'
							? t('store.topupIndex.cubaHint')
							: t('store.common.latamHint')}
					</Text>
				</QPCard>

				{/* Featured */}
				{featured.length > 0 && !search && (
					<View style={styles.section}>
						<Text style={[textStyles.h5, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, marginBottom: theme.spacing.smd }]}>
							{t('store.topupIndex.featuredTitle')}
						</Text>
						<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: theme.spacing.smd, gap: theme.spacing.smd }}>
							{featured.map(f => (
								<Pressable
									key={`${f.country}-${f.brand}`}
									onPress={() => navigation.navigate(ROUTES.PHONE_TOPUP_BRAND, {
										country: { code: f.country, ...f.country_meta },
										countryCode: f.country,
										brandSlug: f.slug || f.brand,
									})}
									style={[surfaceCard(theme), styles.featuredItem]}
								>
									<OperatorAvatar brand={f.brand} logoUrl={f.logo_url} size="md" />
									<Text numberOfLines={1} style={[textStyles.caption, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, marginTop: theme.spacing.sm, maxWidth: 90, textAlign: 'center' }]}>
										{f.brand}
									</Text>
									<Text numberOfLines={1} style={[textStyles.caption, { color: theme.colors.tertiaryText, fontSize: theme.typography.fontSize.xxs }]}>
										{f.country_meta?.flag} {f.country_meta?.name}
									</Text>
								</Pressable>
							))}
						</ScrollView>
					</View>
				)}

				{/* Search */}
				{brands.length > 6 && (
					<View style={{ marginBottom: theme.spacing.smd }}>
						<QPInput
							value={search}
							onChangeText={(v) => dispatchFilters({ type: 'set', field: 'search', value: v })}
							placeholder={t('store.topupIndex.searchPlaceholder', { country: selectedCountry?.name || '' })}
							prefixIconName="magnifying-glass"
							style={{ fontSize: theme.typography.fontSize.md }}
						/>
					</View>
				)}

				{/* Brands grid */}
				<View style={styles.section}>
					<View style={styles.sectionHeader}>
						<Text style={[textStyles.h5, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
							{selectedCountry?.flag} {t('store.topupIndex.operatorsIn', { country: selectedCountry?.name || '' })}
						</Text>
						<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
							{t('store.topupIndex.operatorCount', { count: filteredBrands.length })}
						</Text>
					</View>

					{loadingBrands ? (
						<View style={{ paddingVertical: 30, alignItems: 'center' }}>
							<QPLoader />
						</View>
					) : filteredBrands.length === 0 ? (
						<QPEmptyState
							variant="card"
							icon={search ? 'magnifying-glass' : 'mobile-screen'}
							title={search ? t('store.common.noResultsFor', { query: search }) : t('store.common.noOperators')}
						/>
					) : (
						<FlashList
							data={filteredBrands}
							keyExtractor={(item) => `${selectedCountry?.code}-${item.brand}`}
							renderItem={renderBrand}
							numColumns={1}
							scrollEnabled={false}
							ItemSeparatorComponent={() => <View style={{ height: theme.spacing.sm }} />}
							key={numColumns}
						/>
					)}
				</View>
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	scrollView: { flex: 1 },
	heroCard: {
		marginBottom: 20,
	},
	section: { marginBottom: 24 },
	sectionHeader: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		marginBottom: 12,
	},
	featuredItem: {
		alignItems: 'center',
		justifyContent: 'center',
		padding: 12,
		width: 110,
	},
	brandCard: {
		flexDirection: 'row',
		alignItems: 'center',
		padding: 16,
	},
})

export default PhoneTopupIndex
