import { StyleSheet, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import QPSkeleton from './QPSkeleton'

/**
 * Esqueleto de una lista de filas (avatar o icono + dos líneas). Lo que se pinta mientras llega
 * la primera página; nunca un spinner en medio de la pantalla.
 */
const QPSkeletonList = ({ rows = 5, avatar = true, style }: { rows?: number, avatar?: boolean, style?: StyleProp<ViewStyle> }) => {
	const { theme } = useTheme()
	return (
		<View style={[{ gap: theme.spacing.md }, style]} accessibilityLabel="loading">
			{Array.from({ length: rows }, (_, i) => (
				<View key={i} style={styles.row}>
					{avatar ? <QPSkeleton width={40} height={40} borderRadius={20} /> : null}
					<View style={styles.lines}>
						<QPSkeleton width="60%" height={12} borderRadius={theme.borderRadius.badge} />
						<QPSkeleton width="35%" height={10} borderRadius={theme.borderRadius.badge} />
					</View>
					<QPSkeleton width={56} height={12} borderRadius={theme.borderRadius.badge} />
				</View>
			))}
		</View>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
	lines: { flex: 1, gap: 8 },
})

export default QPSkeletonList
