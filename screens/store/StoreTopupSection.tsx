import { View, Text, Pressable, StyleSheet } from 'react-native'
import { WALLET_ONLY } from '../../edition'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

import { surfaceCard } from '../../theme/themeUtils'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPSectionHeader from '../../ui/particles/QPSectionHeader'
import CountryPicker from '../../ui/store/CountryPicker'
import OperatorAvatar from '../../ui/store/OperatorAvatar'
import { ROUTES } from '../../routes'

import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles } from '../../theme/themeUtils'
import type { StoreBrand, StoreCountry } from './storeQueries'
import type { StoreNavigation } from './Store'

// i18n.t en call time: se re-resuelve en cada render (el componente re-renderiza
// con useTranslation al cambiar de idioma)
const formatPriceRange = (min: number | string | null | undefined, max: number | string | null | undefined): string | null => {
	if (min == null && max == null) return null
	if (min == null) return i18n.t('store.common.upTo', { amount: `$${Number(max).toFixed(2)}` })
	if (max == null || max === min) return `$${Number(min).toFixed(2)}`
	return `$${Number(min).toFixed(2)} – $${Number(max).toFixed(2)}`
}

type Props = {
	topupCountries: StoreCountry[]
	topupSelected: StoreCountry | null
	topupBrands: StoreBrand[]
	onSelectCountry: (country: StoreCountry) => void
	numColumns: number
	theme: Theme
	textStyles: TextStyles
	navigation: StoreNavigation
}

// Mobile top-ups block of the Store screen: country picker + top-6 operators grid.
const StoreTopupSection = ({ topupCountries, topupSelected, topupBrands, onSelectCountry, numColumns, theme, textStyles, navigation }: Props) => {

	const { t } = useTranslation()

	const goToTopupBrand = (b: StoreBrand) => {
		navigation.navigate(ROUTES.PHONE_TOPUP_BRAND, {
			// El param se declara opcional (`CountryParam | undefined`) pero aquí puede
			// viajar `null` si aún no hay país elegido — se preserva tal cual
			country: topupSelected as StoreCountry,
			countryCode: topupSelected?.code,
			brandSlug: b.slug || b.brand,
		})
	}

	return (
		<View style={styles.section}>
			<QPSectionHeader
				title={t('store.landing.departments.topups.title')}
				hint={topupSelected?.code === 'CU'
					? t(WALLET_ONLY ? 'store.topupIndex.cubaHint' : 'store.landing.topups.cubaHint')
					: t('store.common.latamHint')}
				subtitle={t('common.actions.seeAll')}
				onPress={() => navigation.navigate(ROUTES.PHONE_TOPUP_INDEX, { country: topupSelected?.code })}
				style={styles.sectionHeader}
			/>

			{/* Country picker */}
			<View style={{ marginBottom: 12 }}>
				<CountryPicker
					countries={topupCountries}
					value={topupSelected}
					onChange={onSelectCountry}
					placeholder={t('store.common.selectCountry')}
				/>
			</View>

			{/* Brands grid (top 6) */}
			<View style={styles.brandGrid}>
				{topupBrands.slice(0, 6).map(b => {
					const price = formatPriceRange(b.price_min, b.price_max)
					return (
						<Pressable
							key={`${topupSelected?.code}-${b.brand}`}
							onPress={() => goToTopupBrand(b)}
							style={[
								surfaceCard(theme),
								styles.brandCell,
								{ width: numColumns === 2 ? '48%' : numColumns === 3 ? '31.5%' : '23%' },
							]}
						>
							<OperatorAvatar brand={b.brand} logoUrl={b.logo_url} size="md" />
							<View style={styles.brandTexts}>
								<Text numberOfLines={1} style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
									{b.brand}
								</Text>
								<Text numberOfLines={1} style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
									{price || t('store.common.plans', { count: b.offer_count || 0 })}
								</Text>
							</View>
						</Pressable>
					)
				})}
				{topupBrands.length === 0 && (
					<QPEmptyState variant="card" icon="mobile-screen" title={t('store.common.noOperators')} style={styles.empty} />
				)}
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	section: { marginBottom: 24 },
	sectionHeader: { marginBottom: 12 },
	brandGrid: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		justifyContent: 'space-between',
		gap: 12,
	},
	brandCell: {
		flexDirection: 'row',
		alignItems: 'center',
		padding: 12,
	},
	brandTexts: { flex: 1, marginLeft: 12 },
	empty: { width: '100%' },
})

export default StoreTopupSection
