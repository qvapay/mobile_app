import { StyleSheet, Text, View } from 'react-native'

import QPIcon from '../../../ui/particles/QPIcon'
import QPPressable from '../../../ui/particles/QPPressable'
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, rowDivider } from '../../../theme/themeUtils'
import type { IconName } from '../../../ui/icons/map'

type Props = {
	icon: IconName
	/** Relleno de la ficha del icono. */
	color: string
	title: string
	hint?: string
	last?: boolean
	testID?: string
	onPress: () => void
}

/** Fila de «Mi wallet» que abre otra pantalla. */
const WalletSettingsRow = ({ icon, color, title, hint, last = false, testID, onPress }: Props) => {
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	return (
		<QPPressable testID={testID} onPress={onPress} style={[styles.row, rowDivider(theme, last)]}>
			<View style={[styles.icon, { backgroundColor: color }]}>
				<QPIcon name={icon} size={13} color="#FFFFFF" />
			</View>
			<View style={styles.texts}>
				<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{title}</Text>
				{!!hint && <Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{hint}</Text>}
			</View>
			<QPIcon name="chevron-right" size={13} color={theme.colors.tertiaryText} />
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	icon: { width: 26, height: 26, borderRadius: 8, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
	texts: { flex: 1, gap: 2 },
})

export default WalletSettingsRow
