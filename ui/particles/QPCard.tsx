import { StyleSheet, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import { surfaceCard, tint, toneInk, useTextStyles } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import { SurfaceHost } from '../SurfaceContext'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'
import QPPressable from './QPPressable'

type QPCardProps = {
	children?: ReactNode
	/** Título de la cabecera (`text-sm font-semibold` de la web). Sin dos puntos al final. */
	title?: string
	subtitle?: string
	/** Icono de la cabecera, en una caja de 36 con el tinte de `iconTone`. */
	icon?: IconName
	iconTone?: Tone
	/** Lo que va a la derecha de la cabecera (una insignia, un enlace). */
	aside?: ReactNode
	/**
	 * `default` = superficie (línea solo en claro); `muted` = bloque apagado (elevation), para
	 * agrupar dentro de otra tarjeta; `dashed` = hueco por rellenar (añadir, subir).
	 */
	tone?: 'default' | 'muted' | 'dashed'
	/** Sin relleno: el contenido (una lista de filas) llega a los bordes. */
	flush?: boolean
	onPress?: () => void
	onLongPress?: () => void
	accessibilityLabel?: string
	style?: StyleProp<ViewStyle>
	testID?: string
}

/**
 * LA tarjeta de la app (Card/Surface de `/brand/design`): superficie, radio 12, línea de 1 px
 * en claro y nada en oscuro, NINGUNA sombra (lo apoyado no flota). La línea, el radio y el
 * fondo los pone ella; `style` es para el margen y la disposición. Declara `surface` hacia
 * dentro, así los campos que aloja se hunden al neutro opuesto (`useFieldFill`).
 */
const QPCard = ({ children, title, subtitle, icon, iconTone = 'primary', aside, tone = 'default', flush = false, onPress, onLongPress, accessibilityLabel, style, testID }: QPCardProps) => {

	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	const base: ViewStyle = tone === 'muted'
		? { backgroundColor: theme.colors.elevation, borderRadius: theme.borderRadius.card }
		: tone === 'dashed'
			? { borderRadius: theme.borderRadius.card, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors.lineStrong }
			: surfaceCard(theme)

	const header = (title || icon || aside) ? (
		<View style={[styles.header, children != null && { marginBottom: theme.spacing.smd }, flush && { padding: theme.spacing.md, marginBottom: 0 }]}>
			{icon ? (
				<View style={[styles.iconBox, { backgroundColor: tint(theme, iconTone), borderRadius: theme.borderRadius.control }]}>
					<QPIcon name={icon} size={18} color={toneInk(theme, iconTone)} />
				</View>
			) : null}
			<View style={styles.headerTexts}>
				{title ? <Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={2}>{title}</Text> : null}
				{subtitle ? <Text style={[textStyles.caption, { fontSize: theme.typography.fontSize.xs }]} numberOfLines={2}>{subtitle}</Text> : null}
			</View>
			{aside}
		</View>
	) : null

	const body = (
		<SurfaceHost tone={tone === 'muted' ? 'background' : 'surface'}>
			{header}
			{children}
		</SurfaceHost>
	)

	const boxStyle = [base, !flush && { padding: theme.spacing.md }, flush && styles.flush, style]

	if (onPress || onLongPress) {
		return (
			<QPPressable variant="opacity" onPress={onPress} onLongPress={onLongPress} style={boxStyle} accessibilityRole="button" accessibilityLabel={accessibilityLabel} testID={testID}>
				{body}
			</QPPressable>
		)
	}
	return <View style={boxStyle} testID={testID}>{body}</View>
}

const styles = StyleSheet.create({
	header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
	headerTexts: { flex: 1, gap: 2 },
	iconBox: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
	flush: { overflow: 'hidden' },
})

export default QPCard
