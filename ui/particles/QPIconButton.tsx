import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import { tint, toneFill, toneInk } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'
import QPPressable from './QPPressable'

type QPIconButtonProps = {
	icon: IconName
	/** Obligatorio: un botón sin texto se anuncia por esto. */
	label: string
	onPress?: () => void
	/** `plain` = solo el icono; `soft` = tinte del tono; `solid` = relleno; `outline` = contorno. */
	variant?: 'plain' | 'soft' | 'solid' | 'outline'
	tone?: Tone
	/** Lado del botón: 28 · 32 · 40 · 56. */
	size?: 28 | 32 | 40 | 56
	/** Círculo en vez de squircle (avatares, botones flotantes). */
	round?: boolean
	disabled?: boolean
	color?: string
	style?: StyleProp<ViewStyle>
	testID?: string
}

const ICON_SIZE = { 28: 14, 32: 16, 40: 18, 56: 22 } as const

/** Botón de solo icono (cerrar, compartir, más). Siempre con `label` para lectores de pantalla. */
const QPIconButton = ({ icon, label, onPress, variant = 'plain', tone = 'neutral', size = 40, round = false, disabled = false, color, style, testID }: QPIconButtonProps) => {
	const { theme } = useTheme()
	const ink = color ?? (variant === 'solid' ? theme.colors.buttonText : variant === 'plain' || variant === 'outline' ? (tone === 'neutral' ? theme.colors.secondaryText : toneInk(theme, tone)) : toneInk(theme, tone))
	const bg = variant === 'solid' ? toneFill(theme, tone) : variant === 'soft' ? tint(theme, tone) : 'transparent'
	return (
		<QPPressable
			variant="opacity"
			onPress={onPress}
			disabled={disabled}
			hitSlop={size < 40 ? 8 : undefined}
			accessibilityRole="button"
			accessibilityLabel={label}
			testID={testID}
			style={[
				{
					width: size,
					height: size,
					borderRadius: round ? size / 2 : size <= 32 ? theme.borderRadius.control : 12,
					borderCurve: 'continuous',
					alignItems: 'center',
					justifyContent: 'center',
					backgroundColor: bg,
					borderWidth: variant === 'outline' ? 1 : 0,
					borderColor: theme.colors.lineStrong,
					opacity: disabled ? 0.5 : 1,
				},
				style,
			]}
		>
			<QPIcon name={icon} size={ICON_SIZE[size]} color={ink} />
		</QPPressable>
	)
}

export default QPIconButton
