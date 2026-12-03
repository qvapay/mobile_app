import { View, Text, Pressable } from 'react-native'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { useTextStyles } from '../../theme/themeUtils'

// Icons
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'

type Props = {
	title: string
	/** Texto del enlace de la derecha («Ver todo»). Solo se pinta con `onPress`. */
	subtitle?: string
	iconName?: IconName
	onPress?: () => void
	/** Kicker sobre el título (la única etiqueta en mayúsculas de la app). */
	kicker?: string
	/** Frase de ayuda bajo el título. */
	hint?: string
	/** Icono antes del título. */
	icon?: IconName
	/** Otra cosa a la derecha en lugar del enlace (un chip, un contador). */
	action?: ReactNode
	/** `kicker` = el título mismo va en versalitas pequeñas (grupos de una lista de ajustes). */
	variant?: 'default' | 'kicker'
	style?: StyleProp<ViewStyle>
}

/**
 * Cabecera de sección: título a la izquierda (apagado en oscuro, principal en claro) y, si hay `onPress`, el enlace en el color
 * de marca. Con `kicker`/`hint` es la cabecera de un bloque de contenido. Sin dos puntos al
 * final del título.
 */
const QPSectionHeader = ({ title, subtitle, iconName = 'arrow-right', onPress, kicker, hint, icon, action, variant = 'default', style }: Props) => {

	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	// En claro el título va en el texto principal: el gris apagado sobre la página gris dejaba
	// el Home sin jerarquía (QA 2026-12-03). En oscuro sigue apagado
	const titleColor = theme.isDark ? theme.colors.tertiaryText : theme.colors.primaryText

	return (
		<View style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: hint ? 'flex-start' : 'center', gap: theme.spacing.smd }, style]}>
			<View style={{ flex: 1 }}>
				{kicker ? <Text style={[textStyles.kicker, { marginBottom: 2 }]}>{kicker}</Text> : null}
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
					{icon ? <QPIcon name={icon} size={16} color={variant === 'kicker' ? theme.colors.tertiaryText : titleColor} /> : null}
					<Text style={variant === 'kicker' ? [textStyles.kicker, { color: theme.colors.tertiaryText }] : [textStyles.h5, { color: titleColor }]}>{title}</Text>
				</View>
				{hint ? <Text style={[textStyles.caption, { marginTop: 2 }]}>{hint}</Text> : null}
			</View>
			{action}
			{!action && onPress && (
				<Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} onPress={onPress} hitSlop={8} accessibilityRole="button">
					<Text style={[textStyles.h6, { color: theme.colors.primaryInk }]}>{subtitle}</Text>
					<QPIcon name={iconName} size={12} color={theme.colors.primaryInk} />
				</Pressable>
			)}
		</View>
	)
}

export default QPSectionHeader
