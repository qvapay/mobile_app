import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useTheme } from '../theme/ThemeContext'
import { tint, toneInk, useTextStyles } from '../theme/themeUtils'
import QPIcon from './particles/QPIcon'
import type { IconName } from './icons/map'

type QPMenuRowProps = {
	icon: IconName
	label: string
	onPress: () => void
	/** `danger` = destruye algo; `primary` = entrada con algo puesto (Filtros con filtros). */
	tone?: 'neutral' | 'primary' | 'danger'
	testID?: string
}

/**
 * Fila de un menú ⋯: caja de icono tintada y etiqueta. El hueco entre los dos es el `gap` de
 * la fila: un `width` en el propio QPIcon no reserva espacio, centra el dibujo dentro del SVG.
 */
const QPMenuRow = ({ icon, label, onPress, tone = 'neutral', testID }: QPMenuRowProps) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const ink = tone === 'neutral' ? theme.colors.primaryText : toneInk(theme, tone)
	return (
		<Pressable onPress={onPress} style={({ pressed }) => [styles.row, { gap: theme.spacing.smd }, pressed && styles.pressed]} accessibilityRole="button" testID={testID}>
			<View style={[styles.icon, { backgroundColor: tint(theme, tone), borderRadius: theme.borderRadius.control }]}>
				<QPIcon name={icon} size={16} color={ink} />
			</View>
			<Text style={[textStyles.h5, styles.label, { color: ink }]} numberOfLines={1}>{label}</Text>
		</Pressable>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
	pressed: { opacity: 0.6 },
	icon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
	label: { flex: 1 },
})

export default QPMenuRow
