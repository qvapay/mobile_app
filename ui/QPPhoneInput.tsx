import { useState } from 'react'
import type { ComponentProps } from 'react'
import { View, Text, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from './particles/QPIcon'

// Theme
import { useTheme } from '../theme/ThemeContext'
import { createTextStyles } from '../theme/themeUtils'
import { useFieldFill } from './SurfaceContext'

// UI
import QPInput from './particles/QPInput'
import QPPressable from './particles/QPPressable'
import CountryPickerModal from './CountryPickerModal'

// Countries
import { countries } from '../labels/countries'

type QPPhoneInputProps = {
	country?: string
	onChangeCountry?: (code: string) => void
	lockedCountry?: { dial: string, flag?: string }
	valid?: boolean
} & ComponentProps<typeof QPInput>

/**
 * Phone-number row in the registration-wizard style: country dial-code chip +
 * phone input. Used by Register, Settings > Phone and PhoneTopupStep1.
 *
 * Two modes:
 * - Selectable: pass `country` (ISO code, e.g. 'CU') + `onChangeCountry(code)`.
 *   The chip opens the searchable CountryPickerModal, whose open/search state
 *   is managed internally so call sites don't have to.
 * - Locked: pass `lockedCountry` (`{ dial, flag? }`) — static chip, no picker
 *   (e.g. top-ups, where the operator fixes the country).
 *
 * @param props
 * @param props.country - Selected ISO country code (selectable mode).
 * @param props.onChangeCountry - Country selection handler.
 * @param props.lockedCountry - Fixed dial code (locked mode).
 * @param props.valid - Shows a success check inside the input.
 * @param props.inputProps - Remaining props are spread onto the underlying QPInput.
 */
const QPPhoneInput = ({ country, onChangeCountry, lockedCountry, valid, ...inputProps }: QPPhoneInputProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)

	// Estado interno del picker — los call sites no necesitan manejarlo
	const [showPicker, setShowPicker] = useState(false)
	const [search, setSearch] = useState('')

	const locked = !!lockedCountry
	const countryData = countries.find(c => c.code === country)
	const chipTextStyle = { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.md, fontFamily: theme.typography.fontFamily.medium }
	// A juego con el QPInput de al lado: mismo relleno según el anfitrión y el mismo borde
	// en reposo (1 pt constante: transparente en dark, `lineStrong` en light); la chip no se enfoca
	const chipFill = useFieldFill()
	const chipBorder = { borderWidth: 1, borderColor: theme.isDark ? 'transparent' : theme.colors.lineStrong }

	return (
		<>
			<View style={styles.row}>
				{locked ? (
					<View style={[styles.chip, { backgroundColor: chipFill }, chipBorder]}>
						{!!lockedCountry.flag && <Text style={chipTextStyle}>{lockedCountry.flag}</Text>}
						<Text style={chipTextStyle}>{lockedCountry.dial}</Text>
					</View>
				) : (
					<QPPressable
						style={[styles.chip, { backgroundColor: chipFill }, chipBorder]}
						onPress={() => setShowPicker(true)}
					>
						<Text style={chipTextStyle}>{countryData?.dial_code || '+53'}</Text>
						<QPIcon name="chevron-down" size={12} color={theme.colors.secondaryText} />
					</QPPressable>
				)}

				<View style={styles.inputWrap}>
					<QPInput
						placeholder={t('ui.phoneInput.placeholder')}
						keyboardType="phone-pad"
						textContentType="telephoneNumber"
						autoComplete="tel"
						style={styles.input}
						{...inputProps}
					/>
					{valid && (
						<View style={styles.validBadge} pointerEvents="none">
							<QPIcon name="circle-check" size={18} color={theme.colors.successText} />
						</View>
					)}
				</View>
			</View>

			{!locked && (
				<CountryPickerModal
					visible={showPicker}
					country={country as string}
					countrySearch={search}
					onChangeSearch={setSearch}
					onSelect={(code) => { onChangeCountry?.(code); setShowPicker(false); setSearch('') }}
					onClose={() => { setShowPicker(false); setSearch('') }}
					theme={theme}
					textStyles={textStyles}
				/>
			)}
		</>
	)
}

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
	},
	chip: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		// Mismo alto que QPInput: 48 (`controlHeight.lg`), borde incluido
		height: 48,
		paddingHorizontal: 12,
		borderRadius: 8,
	},
	inputWrap: {
		flex: 1,
	},
	input: {
		marginVertical: 0,
	},
	validBadge: {
		position: 'absolute',
		right: 16,
		top: 0,
		bottom: 0,
		justifyContent: 'center',
	},
})

export default QPPhoneInput
