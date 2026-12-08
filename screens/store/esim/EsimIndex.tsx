import { useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { FlashList } from '@shopify/flash-list'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../../theme/ThemeContext'
import { rowDivider, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPIcon from '../../../ui/particles/QPIcon'
import QPInput from '../../../ui/particles/QPInput'
import QPLoader from '../../../ui/particles/QPLoader'
import QPPressable from '../../../ui/particles/QPPressable'
import useContentPadding from '../../../hooks/useContentPadding'

import { useEsimCountriesQuery } from '../storeQueries'
import type { EsimCountry } from '../storeQueries'
import { ROUTES } from '../../../routes'
import type { RootStackParamList } from '../../../types/navigation'

/** Sin acentos ni mayúsculas: «espana» encuentra «España». */
const fold = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * Catálogo de eSIM: países (Global / Regional primero) con el precio desde y el número de planes.
 * Público: sirve igual con cuenta y sin ella (la compra se decide en `EsimCountry`).
 */
const EsimIndex = ({ navigation }: NativeStackScreenProps<RootStackParamList, 'EsimIndex'>) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const contentPadding = useContentPadding(24)

	const query = useEsimCountriesQuery()
	const [search, setSearch] = useState('')
	const countries = useMemo(() => {
		const list = query.data || []
		const needle = fold(search.trim())
		return needle ? list.filter(c => fold(`${c.name ?? ''} ${c.code}`).includes(needle)) : list
	}, [query.data, search])

	const open = (country: EsimCountry) => navigation.navigate(ROUTES.ESIM_COUNTRY, { countryCode: country.code, country: { code: country.code, name: country.name ?? country.code, flag: country.flag ?? '' } })

	const renderItem = ({ item, index }: { item: EsimCountry, index: number }) => (
		<QPPressable
			onPress={() => open(item)}
			style={[styles.row, { backgroundColor: theme.colors.surface }, index === 0 && styles.first, index === countries.length - 1 && styles.last, index < countries.length - 1 && rowDivider(theme)]}
			accessibilityRole="button"
			testID={`esim-country-${item.code}`}
		>
			<Text style={[textStyles.h4, styles.flag]}>{item.flag}</Text>
			<View style={styles.rowTexts}>
				<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>{item.name || item.code}</Text>
				<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]} numberOfLines={1}>
					{[item.price_from != null ? t('store.esim.index.from', { price: `$${Number(item.price_from).toFixed(2)}` }) : null, item.offer_count ? t('store.esim.index.plans', { count: item.offer_count }) : null].filter(Boolean).join(' · ')}
				</Text>
			</View>
			<QPIcon name="chevron-right" size={14} color={theme.colors.tertiaryText} />
		</QPPressable>
	)

	if (query.isPending) {
		return <View style={[containerStyles.subContainer, styles.center]}><QPLoader /></View>
	}

	return (
		<View style={containerStyles.subContainer} testID="esim-index">
			<FlashList
				data={countries}
				keyExtractor={item => item.code}
				renderItem={renderItem}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
				contentContainerStyle={contentPadding}
				ListHeaderComponent={(
					<View style={styles.header}>
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('store.esim.index.subtitle')}</Text>
						<QPInput value={search} onChangeText={setSearch} placeholder={t('store.esim.index.search')} prefixIconName="magnifying-glass" autoCorrect={false} testID="esim-search" />
					</View>
				)}
				ListEmptyComponent={<QPEmptyState icon="globe" title={t('store.esim.index.empty')} onRetry={query.isError ? () => query.refetch() : undefined} />}
			/>
		</View>
	)
}

const styles = StyleSheet.create({
	center: { alignItems: 'center', justifyContent: 'center' },
	header: { gap: 12, marginBottom: 12 },
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
	first: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
	last: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
	flag: { width: 32, textAlign: 'center' },
	rowTexts: { flex: 1, gap: 2 },
})

export default EsimIndex
