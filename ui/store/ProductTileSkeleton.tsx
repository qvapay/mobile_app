import { View, StyleSheet } from 'react-native'

import QPSkeleton from '../particles/QPSkeleton'
import { useTheme } from '../../theme/ThemeContext'
import { surfaceCard } from '../../theme/themeUtils'

/** Hueco de un `ProductTile` mientras llega la página: misma tarjeta, imagen cuadrada y dos líneas. */
const ProductTileSkeleton = () => {
	const { theme } = useTheme()
	return (
		<View style={[surfaceCard(theme), styles.tile]}>
			<QPSkeleton width="100%" height="auto" borderRadius={0} style={styles.image} />
			<View style={styles.body}>
				<QPSkeleton width="80%" height={12} borderRadius={theme.borderRadius.badge} />
				<QPSkeleton width="45%" height={14} borderRadius={theme.borderRadius.badge} />
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	tile: {
		overflow: 'hidden',
	},
	image: {
		aspectRatio: 1,
	},
	body: {
		paddingHorizontal: 12,
		paddingVertical: 8,
		gap: 8,
	},
})

export default ProductTileSkeleton
