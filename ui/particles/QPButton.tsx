import { Text, ActivityIndicator } from 'react-native'
import type { StyleProp, TextStyle, ViewStyle } from 'react-native'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import type { Theme } from '../../theme/ThemeContext'
import { tint } from '../../theme/themeUtils'

// Press animation wrapper (Reanimated)
import QPPressable from './QPPressable'

// Icons
import QPIcon from './QPIcon'
import type { IconName } from './QPIcon'

/**
 * Variantes de la web (`components/ui/Button`): una sola `primary` por pantalla; el resto
 * `secondary` (contorno), `soft` (tinte de marca), `ghost` (solo texto), `danger`,
 * `dangerOutline` y `success` (confirmar dinero recibido).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'dangerOutline' | 'success'

/** Alturas de control (`theme.controlHeight`): `xl` 56 = botón de pie de pantalla. */
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl'

type QPButtonProps = {
	title?: string
	onPress?: () => void
	style?: StyleProp<ViewStyle>
	textStyle?: StyleProp<TextStyle>
	icon?: IconName
	iconColor?: string
	disabled?: boolean
	loading?: boolean
	loadingColor?: string
	variant?: ButtonVariant
	size?: ButtonSize
	/** Título en UNA línea, encogiéndose si no cabe (botones en un hueco estrecho). */
	fitTitle?: boolean
	/** Identificador para E2E (Maestro): accessibilityIdentifier en iOS, resource-id en Android. */
	testID?: string
	accessibilityLabel?: string
}

// Squircle proporcional a la altura (la regla de la web: el squircle es SOLO de botones)
const RADIUS: Record<ButtonSize, number> = { sm: 10, md: 12, lg: 14, xl: 16 }
const ICON: Record<ButtonSize, number> = { sm: 14, md: 16, lg: 18, xl: 18 }

type Paint = { bg: string, ink: string, border: string }

const paintFor = (variant: ButtonVariant, theme: Theme): Paint => {
	const c = theme.colors
	switch (variant) {
		// En claro, tinte y anillo de marca con tinta de marca: el contorno gris sobre la página
		// casi blanca no se veía (QA 2026-12-03). Sigue por debajo del primario sólido
		case 'secondary': return theme.isDark
			? { bg: 'transparent', ink: c.primaryText, border: c.lineStrong }
			: { bg: tint(theme, 'primary'), ink: c.primaryInk, border: tint(theme, 'primary', 'ring') }
		case 'soft': return { bg: tint(theme, 'primary'), ink: c.primaryInk, border: 'transparent' }
		case 'ghost': return { bg: 'transparent', ink: c.primaryInk, border: 'transparent' }
		case 'danger': return { bg: c.danger, ink: c.buttonText, border: 'transparent' }
		case 'dangerOutline': return { bg: 'transparent', ink: c.dangerText, border: c.danger }
		case 'success': return { bg: c.successFill, ink: c.successFillText, border: 'transparent' }
		default: return { bg: c.primary, ink: c.buttonText, border: 'transparent' }
	}
}

/**
 * EL botón de la app. Squircle (`borderCurve: continuous`) con radio proporcional a la altura,
 * semiBold, icono opcional del mismo color que el texto. `loading` cambia el contenido por un
 * spinner y bloquea; `disabled` atenúa al 50 %.
 *
 * @param props.variant - Ver `ButtonVariant`. Por defecto `primary`.
 * @param props.size - `xl` (56, por defecto: pie de pantalla) · `lg` 48 · `md` 40 · `sm` 32.
 */
const QPButton = ({ title, onPress, style, textStyle, icon, iconColor, disabled = false, loading = false, loadingColor, variant, size = 'xl', fitTitle = false, testID, accessibilityLabel }: QPButtonProps) => {

	const { theme } = useTheme()

	const kind: ButtonVariant = variant ?? 'primary'
	const paint = paintFor(kind, theme)
	const filled = paint.bg !== 'transparent' && kind !== 'soft'
	const fontSize = size === 'sm' ? theme.typography.fontSize.sm : theme.typography.fontSize.md

	return (
		<QPPressable
			onPress={onPress}
			testID={testID}
			disabled={disabled || loading}
			accessibilityRole="button"
			accessibilityLabel={accessibilityLabel}
			accessibilityState={{ disabled: disabled || loading, busy: loading }}
			style={[
				styles.container,
				{
					height: theme.controlHeight[size],
					borderRadius: RADIUS[size],
					paddingHorizontal: size === 'sm' ? theme.spacing.smd : theme.spacing.md,
					backgroundColor: disabled && filled ? theme.colors.secondaryText : paint.bg,
					borderWidth: paint.border === 'transparent' ? 0 : 1,
					borderColor: paint.border,
					opacity: disabled ? 0.5 : 1,
				},
				style,
			]}>
			{loading ? (<ActivityIndicator size="small" color={loadingColor || paint.ink} />) : (
				<>
					{icon && <QPIcon name={icon} size={ICON[size]} color={iconColor || paint.ink} />}
					{title && <Text {...(fitTitle ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } : null)} style={[{ fontSize, fontFamily: theme.typography.fontFamily.semiBold, color: paint.ink }, textStyle, { marginLeft: icon ? 8 : 0 }, fitTitle && { flexShrink: 1 }]}>{title}</Text>}
				</>
			)}
		</QPPressable>
	)
}

// Anotado (no StyleSheet.create) para que los literales no se ensanchen a string
const styles: { container: ViewStyle } = {
	container: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'center',
		borderCurve: 'continuous',
		width: '100%',
		marginVertical: 5,
	},
}

export default QPButton
