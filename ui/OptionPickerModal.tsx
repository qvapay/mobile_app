import { useCallback, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { FlashList } from '@shopify/flash-list'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../theme/ThemeContext'
import { tint, useTextStyles } from '../theme/themeUtils'

// UI
import QPDialog from './QPDialog'
import QPInput from './particles/QPInput'
import QPPressable from './particles/QPPressable'

// Icons
import QPIcon from './particles/QPIcon'

/** Opción del selector: el código que viaja + la etiqueta visible. */
export type PickerOption = { value: string, label: string }

type Props = {
	visible: boolean
	title: string
	options: PickerOption[]
	selected?: string
	onSelect: (value: string) => void
	onClose: () => void
	/** Buscador encima de la lista (países, estados: listas largas). */
	searchable?: boolean
}

const optionKey = (o: PickerOption) => o.value

/** Texto comparable de la búsqueda: sin acentos ni mayúsculas («camaguey» encuentra «Camagüey»). */
const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * Modal centrado de opciones (`QPDialog`: velo, fade, statusBarTranslucent, dismiss al
 * tocar fuera) con búsqueda opcional, sin acentos ni
 * mayúsculas. Lo usan el país de constitución y los estados de EE. UU. del registro de
 * empresa, el estado de la dirección de la ficha CIP en Datos personales y la provincia y
 * el municipio de una dirección de envío en Cuba.
 *
 * @param props.visible - Abierto.
 * @param props.title - Título del card.
 * @param props.options - Opciones (`value` + `label`); la búsqueda mira ambos.
 * @param [props.selected] - Valor marcado con un check.
 * @param props.onSelect - Recibe el `value` elegido (el llamador cierra).
 * @param props.onClose - Cierre por backdrop o botón atrás.
 * @param [props.searchable=false] - Buscador encima de la lista.
 */
const OptionPickerModal = ({ visible, title, options, selected, onSelect, onClose, searchable = false }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const [search, setSearch] = useState('')
	const query = fold(search.trim())
	const filtered = useMemo(() => (query
		? options.filter((o: PickerOption) => fold(o.label).includes(query) || fold(o.value).includes(query))
		: options
	), [options, query])

	const close = () => { setSearch(''); onClose() }

	const renderItem = useCallback(({ item: option }: { item: PickerOption }) => (
		<QPPressable
			style={[styles.option, option.value === selected && { backgroundColor: tint(theme, 'primary') }]}
			onPress={() => { setSearch(''); onSelect(option.value) }}
			accessibilityRole="button"
			accessibilityState={{ selected: option.value === selected }}
		>
			<Text style={[textStyles.h4, { color: option.value === selected ? theme.colors.primaryInk : theme.colors.primaryText, fontFamily: option.value === selected ? theme.typography.fontFamily.medium : theme.typography.fontFamily.regular }]}>
				{option.label}
			</Text>
			{option.value === selected && <QPIcon name="check" size={16} color={theme.colors.primaryInk} />}
		</QPPressable>
	), [selected, theme, textStyles, onSelect])

	return (
		<QPDialog visible={visible} onClose={close} title={title} align="left">
			{searchable && (
				<QPInput value={search} onChangeText={setSearch} placeholder={t('ui.optionPicker.searchPlaceholder')} prefixIconName="magnifying-glass" style={styles.search} />
			)}
			{/* Alto FIJO: FlashList no se mide por su contenido y sin alto no pinta filas (ver QPAssetSheet) */}
			<View style={styles.list}>
				<FlashList
					data={filtered}
					keyExtractor={optionKey}
					renderItem={renderItem}
					keyboardShouldPersistTaps="handled"
				/>
			</View>
		</QPDialog>
	)
}

const styles = StyleSheet.create({
	search: { marginVertical: 0, marginBottom: 8 },
	list: { height: 380 },
	option: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		paddingHorizontal: 12,
		paddingVertical: 12,
		borderRadius: 8,
	},
})

export default OptionPickerModal
