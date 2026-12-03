import { useCallback, useMemo } from 'react'
import { Text, View, Modal, StyleSheet } from 'react-native'
import QPModalCard from './QPModalCard'
import { FlashList } from '@shopify/flash-list'
import { useTranslation } from 'react-i18next'
import QPPressable from './particles/QPPressable'

import QPInput from './particles/QPInput'
import QPIcon from './particles/QPIcon'
import { countries } from '../labels/countries'
import { createContainerStyles, tint } from '../theme/themeUtils'

// Tipos
import type { Theme } from '../theme/ThemeContext'
import type { TextStyles } from '../theme/themeUtils'

type CountryPickerModalProps = {
	visible: boolean
	country: string
	countrySearch: string
	onChangeSearch: (text: string) => void
	onSelect: (code: string) => void
	onClose: () => void
	theme: Theme
	textStyles: TextStyles
}

/**
 * Searchable country picker modal used by phone-entry forms (embedded by
 * QPPhoneInput). Filters the static `labels/countries` list by name or ISO
 * code as the user types; the selected row carries the brand tint and a check. Fully controlled — search text and selection live in the caller
 * (QPPhoneInput manages both internally). Slides up over a dimmed backdrop.
 * `theme`/`textStyles` are injected by the caller instead of read from context.
 *
 * @param props
 * @param props.visible - Controls modal visibility.
 * @param props.country - Currently selected ISO country code (e.g. 'CU').
 * @param props.countrySearch - Current search query.
 * @param props.onChangeSearch - Search input handler.
 * @param props.onSelect - Called with the ISO code of the tapped country.
 * @param props.onClose - Dismiss handler (close button / back button).
 */
type Country = (typeof countries)[number]

const countryKey = (c: Country) => `${c.code}-${c.dial_code}`

const CountryPickerModal = ({ visible, country, countrySearch, onChangeSearch, onSelect, onClose, theme, textStyles }: CountryPickerModalProps) => {

	const { t } = useTranslation()
	const query = countrySearch.toLowerCase()
	const containerStyles = createContainerStyles(theme)

	const filtered = useMemo(() => (query
		? countries.filter(c => c.name.toLowerCase().includes(query) || c.code.toLowerCase().includes(query))
		: countries
	), [query])

	const renderItem = useCallback(({ item: c }: { item: Country }) => {
		const selected = country === c.code
		return (
			<QPPressable
				variant="opacity"
				style={[styles.countryItem, { backgroundColor: selected ? tint(theme, 'primary') : theme.colors.background }]}
				onPress={() => onSelect(c.code)}
				accessibilityRole="button"
				accessibilityState={{ selected }}
			>
				<Text style={[styles.countryItemText, { color: selected ? theme.colors.primaryInk : theme.colors.primaryText, fontSize: theme.typography.fontSize.md, fontFamily: selected ? theme.typography.fontFamily.medium : theme.typography.fontFamily.regular }]}>
					{c.name} ({c.dial_code})
				</Text>
				{selected && <QPIcon name="check" size={16} color={theme.colors.primaryInk} />}
			</QPPressable>
		)
	}, [country, theme, onSelect])

	return (
		<Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
			<View style={containerStyles.modalOverlay}>
				<QPModalCard style={styles.modalContent}>
					<View style={styles.modalHeader}>
						<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('ui.countryPickerModal.title')}</Text>
						<QPPressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.actions.close')}>
							<QPIcon name="xmark" size={20} color={theme.colors.secondaryText} />
						</QPPressable>
					</View>
					<QPInput
						value={countrySearch}
						onChangeText={onChangeSearch}
						placeholder={t('ui.countryPickerModal.searchPlaceholder')}
						prefixIconName="magnifying-glass"
						style={{ marginVertical: 0 }}
					/>
					<View style={styles.list}>
						<FlashList
							data={filtered}
							keyExtractor={countryKey}
							renderItem={renderItem}
							keyboardShouldPersistTaps="handled"
						/>
					</View>
				</QPModalCard>
			</View>
		</Modal>
	)
}

const styles = StyleSheet.create({
	// Alto FIJO, no `maxHeight`: FlashList no se mide por su contenido y en un card de
	// alto automático recibe cero y no pinta ninguna fila (ver QPAssetSheet). Los ~240
	// países llenan el card de todas formas, y buscar no lo encoge (no baja bajo el teclado)
	modalContent: {
		height: '80%',
	},
	// La lista ocupa lo que dejan cabecera y buscador dentro del card
	list: {
		flex: 1,
	},
	modalHeader: {
		flexDirection: 'row',
		justifyContent: 'space-between',
		alignItems: 'center',
		marginBottom: 12,
	},
	countryItem: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		gap: 8,
		paddingVertical: 12,
		paddingHorizontal: 16,
		borderRadius: 8,
		marginBottom: 8,
	},
	countryItemText: {
		flexShrink: 1,
	},
})

export default CountryPickerModal
