import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'

import { surfaceCard, tint, toneInk } from '../../theme/themeUtils'
import QPIcon from '../../ui/particles/QPIcon'
import QPCtaCard from '../../ui/particles/QPCtaCard'
import QPSectionHeader from '../../ui/particles/QPSectionHeader'
import BrandTile from '../../ui/store/BrandTile'
import { voucherCategoryIcon } from './voucherCategories'
import { ROUTES } from '../../routes'

import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles } from '../../theme/themeUtils'
import type { StoreBrand, StoreCategory } from './storeQueries'
import type { StoreNavigation } from './Store'

type Props = {
	favorites: StoreBrand[]
	featured: StoreBrand[]
	categories: StoreCategory[]
	numColumns: number
	theme: Theme
	textStyles: TextStyles
	navigation: StoreNavigation
}

// Gift-cards block of the Store screen: favourites, featured brands, categories, empty CTA.
const StoreGiftCardsSection = ({ favorites, featured, categories, numColumns, theme, textStyles, navigation }: Props) => {

	const { t } = useTranslation()

	const goToVoucherBrand = (b: StoreBrand) => {
		navigation.navigate(ROUTES.GIFT_CARD_BRAND, {
			country: { code: b.country, ...(b.country_meta || {}) },
			countryCode: b.country,
			brandSlug: b.slug || b.brand,
		})
	}

	return (
		<View style={styles.section}>
			<QPSectionHeader
				title={t('store.landing.departments.giftCards.title')}
				hint={t('store.landing.giftCards.hint')}
				subtitle={t('common.actions.seeAll')}
				onPress={() => navigation.navigate(ROUTES.GIFT_CARDS)}
				style={styles.sectionHeader}
			/>

			{/* Favoritos del usuario */}
			{favorites.length > 0 && (
				<View style={styles.shelfBlock}>
					<Text style={[textStyles.kicker, styles.kicker]}>
						{t('store.landing.giftCards.favorites')}
					</Text>
					<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
						{favorites.map(b => (
							<View key={`fav-${b.country}-${b.brand}`} style={{ width: 150 }}>
								<BrandTile
									brand={b}
									country={{ code: b.country, ...(b.country_meta || {}) }}
									onPress={() => goToVoucherBrand(b)}
								/>
							</View>
						))}
					</ScrollView>
				</View>
			)}

			{/* Populares */}
			{featured.length > 0 && (
				<View style={styles.shelfBlock}>
					<Text style={[textStyles.kicker, styles.kicker]}>
						{t('store.landing.giftCards.featured')}
					</Text>
					<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
						{featured.map(b => (
							<View key={`feat-${b.country}-${b.brand}`} style={{ width: 150 }}>
								<BrandTile
									brand={b}
									country={{ code: b.country, ...(b.country_meta || {}) }}
									onPress={() => goToVoucherBrand(b)}
								/>
							</View>
						))}
					</ScrollView>
				</View>
			)}

			{/* Categorías */}
			{categories.length > 0 && (
				<View>
					<Text style={[textStyles.kicker, styles.kicker]}>
						{t('store.landing.giftCards.byCategory')}
					</Text>
					<View style={styles.catGrid}>
						{categories.map(c => (
							<Pressable
								key={c.key}
								onPress={() => navigation.navigate(ROUTES.GIFT_CARDS, { category: c.key })}
								style={[
									surfaceCard(theme),
									styles.catCard,
									{ width: numColumns === 2 ? '48%' : numColumns === 3 ? '31.5%' : '23%' },
								]}
							>
								<View style={[styles.catIcon, { backgroundColor: tint(theme, 'primary'), borderRadius: theme.borderRadius.control }]}>
									<QPIcon name={voucherCategoryIcon(c.key)} size={18} color={toneInk(theme, 'primary')} />
								</View>
								<View style={styles.catTexts}>
									<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={1}>
										{c.label}
									</Text>
									<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
										{t('store.common.brandCount', { count: c.count })}
									</Text>
								</View>
							</Pressable>
						))}
					</View>
				</View>
			)}

			{/* Empty state: aún sin featured/favorites/categorías → CTA único */}
			{favorites.length === 0 && featured.length === 0 && categories.length === 0 && (
				<QPCtaCard
					icon="gift"
					title={t('store.landing.giftCards.exploreCta')}
					body={t('store.landing.giftCards.exploreCtaHint')}
					onPress={() => navigation.navigate(ROUTES.GIFT_CARDS)}
				/>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	section: { marginBottom: 24 },
	sectionHeader: { marginBottom: 12 },
	kicker: { marginBottom: 8 },
	shelfBlock: { marginBottom: 16 },
	shelf: { gap: 12, paddingRight: 12 },
	catGrid: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		justifyContent: 'space-between',
		gap: 12,
	},
	catCard: {
		flexDirection: 'row',
		alignItems: 'center',
		padding: 12,
	},
	catIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
	catTexts: { flex: 1, marginLeft: 12 },
})

export default StoreGiftCardsSection
