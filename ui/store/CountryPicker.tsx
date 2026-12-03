import { useMemo, useState, useCallback } from 'react'
import {
	View, Text, StyleSheet, Pressable, Modal, TextInput, ScrollView, useWindowDimensions,
} from 'react-native'
import type { TextStyle } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../particles/QPIcon'

import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles, rowDivider, tint } from '../../theme/themeUtils'
import { useFieldFill } from '../SurfaceContext'

/** Catalog country row from `/api/store/*-catalog?countries` (only the fields this picker reads). */
export type CatalogCountry = {
	code: string
	name?: string | null
	flag?: string | null
	offer_count?: number | null
}

// Stable no-op default so `onChange` doesn't change identity every render.
const noop = () => {}

type Props = {
	/** Catalog country list. */
	countries?: CatalogCountry[]
	/** Currently selected country (matched by `code`). */
	value?: CatalogCountry | null
	/** Receives the picked country object. */
	onChange?: (country: CatalogCountry) => void
	/** Trigger text when nothing is selected (default: the localized "Seleccionar país"). */
	placeholder?: string | null
}

// Default a nivel de módulo: un `[]` en la firma es un array nuevo por render (invalida `filtered`)
const NO_COUNTRIES: NonNullable<Props['countries']> = []

/**
 * Country selector: a trigger button that opens a searchable, centered-card
 * modal list. `countries` is the response from `/api/store/*-catalog?countries`
 * (code, name, flag, offer_count). Search matches name substrings or code
 * prefixes. Follows the house modal pattern: transparent fade,
 * `statusBarTranslucent`, backdrop-tap dismiss, max height 75% of the window.
 * Selecting a row calls `onChange`, closes the modal and clears the query.
 */
const CountryPicker = ({ countries = NO_COUNTRIES, value = null, onChange = noop, placeholder = null }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	// themeUtils.js aún es JS (@returns {Object}): cast estructural hasta que se tipe
	const textStyles = createTextStyles(theme) as Record<string, TextStyle>
	const containerStyles = createContainerStyles(theme)
	const fieldFill = useFieldFill()
	const { height: windowHeight } = useWindowDimensions()
	const [open, setOpen] = useState(false)
	const [query, setQuery] = useState('')

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase()
		if (!q) return countries
		return countries.filter(c =>
			(c.name || '').toLowerCase().includes(q) || (c.code || '').toLowerCase().startsWith(q),
		)
	}, [countries, query])

	const handleSelect = useCallback((country: CatalogCountry) => {
		onChange(country)
		setOpen(false)
		setQuery('')
	}, [onChange])

	const renderRow = (item: CatalogCountry) => {
		const selected = item.code === value?.code
		return (
			<Pressable
				key={item.code}
				onPress={() => handleSelect(item)}
				style={[
					styles.row,
					{ backgroundColor: selected ? tint(theme, 'primary') : 'transparent' },
				]}
			>
				<Text style={{ fontSize: 22 }}>{item.flag}</Text>
				<View style={{ flex: 1, marginLeft: 12 }}>
					<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
						{item.name}
					</Text>
					{item.offer_count != null && (
						<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
							{t('ui.storeCountryPicker.options', { count: item.offer_count })}
						</Text>
					)}
				</View>
				{selected && (
					<QPIcon name="check" size={14} color={theme.colors.primaryInk} />
				)}
			</Pressable>
		)
	}

	return (
		<>
			<Pressable
				onPress={() => setOpen(true)}
				style={[
					styles.trigger,
					{ backgroundColor: fieldFill, borderRadius: theme.borderRadius.control },
					!theme.isDark && { borderWidth: 1, borderColor: theme.colors.lineStrong },
				]}
			>
				{value ? (
					<>
						<Text style={{ fontSize: 20, marginRight: theme.spacing.smd }}>{value.flag}</Text>
						<View style={{ flex: 1 }}>
							<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={1}>
								{value.name}
							</Text>
						</View>
					</>
				) : (
					<Text style={[textStyles.h6, { color: theme.colors.placeholder, flex: 1 }]}>{placeholder ?? t('ui.storeCountryPicker.placeholder')}</Text>
				)}
				<QPIcon name="chevron-down" size={14} color={theme.colors.tertiaryText} />
			</Pressable>

			<Modal
				visible={open}
				transparent
				animationType="fade"
				statusBarTranslucent
				onRequestClose={() => setOpen(false)}
			>
				<Pressable style={containerStyles.modalOverlay} onPress={() => setOpen(false)}>
					<Pressable
						style={[
							containerStyles.modalCard,
							styles.modalCard,
							{ maxHeight: windowHeight * 0.75 },
						]}
						onPress={(e) => e.stopPropagation()}
					>
						<View style={[styles.header, rowDivider(theme)]}>
							<Text style={[textStyles.h4, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
								{t('ui.storeCountryPicker.title')}
							</Text>
							<Pressable onPress={() => setOpen(false)} hitSlop={8}>
								<QPIcon name="xmark" size={18} color={theme.colors.tertiaryText} />
							</Pressable>
						</View>

						<View style={[styles.searchBox, { backgroundColor: theme.colors.background, borderRadius: theme.borderRadius.control }]}>
							<QPIcon name="magnifying-glass" size={14} color={theme.colors.tertiaryText} />
							<TextInput
								value={query}
								onChangeText={setQuery}
								placeholder={t('ui.storeCountryPicker.searchPlaceholder')}
								placeholderTextColor={theme.colors.placeholder}
								style={[styles.searchInput, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.md }]}
								autoCorrect={false}
								autoCapitalize="none"
							/>
						</View>

						<ScrollView
							style={{ maxHeight: windowHeight * 0.55 }}
							contentContainerStyle={{ paddingBottom: 12 }}
							keyboardShouldPersistTaps="handled"
						>
							{filtered.length === 0 ? (
								<Text style={[textStyles.caption, { textAlign: 'center', padding: 24, color: theme.colors.tertiaryText }]}>
									{t('ui.storeCountryPicker.noResults')}
								</Text>
							) : (
								filtered.map(renderRow)
							)}
						</ScrollView>
					</Pressable>
				</Pressable>
			</Modal>
		</>
	)
}

const styles = StyleSheet.create({
	trigger: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingHorizontal: 12,
		paddingVertical: 12,
	},
	// El modal de la casa con la lista a sangre: sin el padding de `modalCard`
	modalCard: {
		maxWidth: 480,
		padding: 0,
		overflow: 'hidden',
	},
	header: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		paddingHorizontal: 20,
		paddingVertical: 16,
	},
	searchBox: {
		flexDirection: 'row',
		alignItems: 'center',
		marginHorizontal: 16,
		marginTop: 12,
		marginBottom: 8,
		paddingHorizontal: 12,
		paddingVertical: 8,
		gap: 8,
	},
	searchInput: {
		flex: 1,
		paddingVertical: 4,
	},
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingHorizontal: 20,
		paddingVertical: 12,
	},
})

export default CountryPicker
