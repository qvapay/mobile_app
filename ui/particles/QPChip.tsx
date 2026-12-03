import { StyleSheet, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import { hexToRgba, tint, toneFill, toneInk } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'
import QPPressable from './QPPressable'

type QPChipProps = {
	label: string
	selected?: boolean
	onPress?: () => void
	/** Tono del chip encendido. `primary` por defecto. */
	tone?: Tone
	/** `soft` = tinte (filtro encendido); `solid` = relleno (selección única fuerte). */
	variant?: 'soft' | 'solid'
	size?: 'xs' | 'sm' | 'md'
	icon?: IconName
	/** Elemento propio delante (el logo de una moneda); manda sobre `icon`. */
	leading?: ReactNode
	/** Icono detrás de la etiqueta (un chevron de desplegable). */
	trailingIcon?: IconName
	/** Contador a la derecha (resultados de ese filtro). */
	count?: number
	disabled?: boolean
	/** Opción agotada / no disponible: etiqueta tachada (sigue sin tocarse si `disabled`). */
	unavailable?: boolean
	style?: StyleProp<ViewStyle>
	testID?: string
	accessibilityLabel?: string
}

const HEIGHT = { xs: 24, sm: 28, md: 32 } as const

/**
 * Chip de la web (filtro que se enciende): en reposo, transparente con contorno `lineStrong`;
 * encendido, tinte del tono con contorno al 40 % y tinta del tono. Píldora: un chip es un
 * ESTADO, no una acción (la acción es un botón squircle).
 */
const QPChip = ({ label, selected = false, onPress, tone = 'primary', variant = 'soft', size = 'sm', icon, leading, trailingIcon, count, disabled = false, unavailable = false, style, testID, accessibilityLabel }: QPChipProps) => {

	const { theme } = useTheme()
	const solid = selected && variant === 'solid'
	const ink = !selected ? theme.colors.secondaryText : solid ? (tone === 'success' ? theme.colors.successFillText : theme.colors.buttonText) : toneInk(theme, tone)
	const bg = !selected ? 'transparent' : solid ? toneFill(theme, tone) : tint(theme, tone)
	const border = !selected ? theme.colors.lineStrong : solid ? toneFill(theme, tone) : hexToRgba(toneFill(theme, tone), 0.4)
	const fontSize = size === 'md' ? theme.typography.fontSize.sm : theme.typography.fontSize.xs

	return (
		<QPPressable
			onPress={onPress}
			disabled={disabled || !onPress}
			variant="opacity"
			accessibilityRole="button"
			accessibilityState={{ selected, disabled }}
			accessibilityLabel={accessibilityLabel}
			testID={testID}
			style={[styles.chip, { height: HEIGHT[size], paddingHorizontal: size === 'xs' ? 8 : 12, borderRadius: theme.borderRadius.full, backgroundColor: bg, borderColor: border, opacity: disabled ? 0.5 : 1 }, style]}
		>
			{leading ?? (icon ? <QPIcon name={icon} size={fontSize + 2} color={ink} /> : null)}
			<Text style={{ color: ink, fontSize, fontFamily: theme.typography.fontFamily.medium, textDecorationLine: unavailable ? 'line-through' : 'none' }} numberOfLines={1}>{label}</Text>
			{trailingIcon ? <QPIcon name={trailingIcon} size={fontSize} color={ink} /> : null}
			{count != null ? (
				<View style={[styles.count, { backgroundColor: selected ? hexToRgba(toneFill(theme, tone), 0.18) : theme.colors.elevation, borderRadius: theme.borderRadius.badge }]}>
					<Text style={{ color: ink, fontSize: theme.typography.fontSize.xxs, fontFamily: theme.typography.fontFamily.medium, fontVariant: ['tabular-nums'] }}>{count}</Text>
				</View>
			) : null}
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, alignSelf: 'flex-start' },
	count: { paddingHorizontal: 6, paddingVertical: 1 },
})

export default QPChip
