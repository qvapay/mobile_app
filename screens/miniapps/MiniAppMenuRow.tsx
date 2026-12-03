import { Text, Pressable, StyleSheet } from 'react-native'
import QPIcon from '../../ui/particles/QPIcon'

import { useTheme } from '../../theme/ThemeContext'
import { useTextStyles } from '../../theme/themeUtils'

/** Iconos de los menús de mini-app; `star-outline` = la estrella de «marcar como favorita». */
export type MiniAppMenuIcon = 'share-nodes' | 'rotate-right' | 'arrow-up-right-from-square' | 'user-slash' | 'mobile-screen-button' | 'star' | 'star-outline' | 'xmark' | 'right-from-bracket'

type MiniAppMenuRowProps = {
	icon: MiniAppMenuIcon
	label: string
	onPress: () => void
	danger?: boolean
	/** Color propio del icono (la estrella de favorita); el texto no cambia. */
	iconColor?: string
	testID?: string
}

/** Fila de los menús de mini-app (⋯ del host y long-press del Home y del catálogo). */
const MiniAppMenuRow = ({ icon, label, onPress, danger = false, iconColor, testID }: MiniAppMenuRowProps) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const color = danger ? theme.colors.dangerText : theme.colors.primaryText
	return (
		<Pressable onPress={onPress} style={[styles.row, { minHeight: theme.controlHeight.lg, gap: theme.spacing.smd }]} accessibilityRole="button" testID={testID}>
			{icon === 'star-outline'
				? <QPIcon name="star" size={16} color={iconColor ?? color} style={styles.icon} />
				: <QPIcon name={icon} size={16} color={iconColor ?? color} style={styles.icon} />}
			<Text style={[textStyles.h5, { color }]}>{label}</Text>
		</Pressable>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
	icon: { width: 16 },
})

export default MiniAppMenuRow
