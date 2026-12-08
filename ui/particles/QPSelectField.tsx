import { View, Text, StyleSheet } from 'react-native'
import QPIcon from './QPIcon'

import { useTheme } from '../../theme/ThemeContext'
import { useTextStyles } from '../../theme/themeUtils'
import { useFieldFill } from '../SurfaceContext'
import QPPressable from './QPPressable'

type QPSelectFieldProps = {
	/** Etiqueta encima del campo; sin ella, el placeholder hace de etiqueta (como en QPInput). */
	label?: string
	/** Valor elegido; vacío pinta el placeholder. */
	value: string
	placeholder: string
	disabled?: boolean
	/** Abre la lista de opciones (normalmente un `OptionPickerModal`). */
	onPress: () => void
	testID?: string
}

/**
 * Campo de selección con el aspecto de QPInput (alto 50, borde de 1 pt, relleno del anfitrión).
 * Solo pinta el valor y avisa del toque: la lista la abre quien lo usa.
 */
const QPSelectField = ({ label, value, placeholder, disabled, onPress, testID }: QPSelectFieldProps) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const fill = useFieldFill()
	// Mismo borde en reposo que QPInput: transparente en dark, `lineStrong` en light
	const borderColor = theme.isDark ? 'transparent' : theme.colors.lineStrong
	return (
		<View>
			{!!label && (
				<Text style={[styles.label, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.regular }]}>{label}</Text>
			)}
			<QPPressable
				variant="opacity"
				disabled={disabled}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={label || placeholder}
				accessibilityValue={value ? { text: value } : undefined}
				accessibilityState={{ disabled: !!disabled }}
				testID={testID}
				style={[styles.select, { backgroundColor: fill, borderColor, borderRadius: theme.borderRadius.control }, disabled && styles.disabled]}
			>
				<Text style={[textStyles.h6, styles.flex, { color: value ? theme.colors.primaryText : theme.colors.tertiaryText }]} numberOfLines={1}>
					{value || placeholder}
				</Text>
				<QPIcon name="chevron-down" size={12} color={theme.colors.secondaryText} />
			</QPPressable>
		</View>
	)
}

const styles = StyleSheet.create({
	flex: { flex: 1 },
	label: { marginBottom: 5 },
	select: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 10,
		paddingHorizontal: 15,
		height: 50,
		borderWidth: 1,
		marginVertical: 5,
	},
	disabled: { opacity: 0.5 },
})

export default QPSelectField
