import { View } from 'react-native'

// Theme Context
import { useTheme } from '../theme/ThemeContext'
import { useContainerStyles } from '../theme/themeUtils'

// Particles
import QPSkeleton from './particles/QPSkeleton'

type TransactionSkeletonProps = {
	index?: number
	totalItems?: number
}

/**
 * Loading skeleton row mirroring QPTransaction's layout (avatar + two text
 * lines + amount), shown on Home while the transaction list loads. Applies
 * the same position-based corner rounding as the real rows — only the first
 * row rounds its top corners and only the last rounds the bottom — so the
 * skeleton group reads as one card. `QPSkeletonList` no sirve aquí: pinta filas sueltas y
 * no el grupo-tarjeta de QPTransaction, y Home intercala estas filas con las reales.
 *
 * @param props
 * @param [props.index=0] - Row position within the skeleton group.
 * @param [props.totalItems=0] - Total skeleton rows rendered.
 */
const TransactionSkeleton = ({ index = 0, totalItems = 0 }: TransactionSkeletonProps) => {

	// Context
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)

	// Same position-based corner rounding as QPTransaction
	const isFirst = index === 0
	const isLast = index === totalItems - 1
	const radius = theme.borderRadius.card
	const containerStyle = {
		borderRadius: 0,
		borderTopLeftRadius: isFirst ? radius : 0,
		borderTopRightRadius: isFirst ? radius : 0,
		borderBottomLeftRadius: isLast ? radius : 0,
		borderBottomRightRadius: isLast ? radius : 0,
		marginBottom: isLast ? theme.spacing.smd : 0,
		// Mismo aire por fila que QPTransaction para que no salte al hidratar
		paddingHorizontal: theme.spacing.smd,
		paddingVertical: theme.spacing.smd,
	}

	return (
		<View style={[containerStyles.box, { justifyContent: 'space-between' }, containerStyle]}>
			<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.smd }}>
				<QPSkeleton width={40} height={40} borderRadius={20} />
				<View style={{ gap: theme.spacing.sm }}>
					<QPSkeleton width={130} height={14} borderRadius={theme.borderRadius.badge} />
					<QPSkeleton width={80} height={10} borderRadius={theme.borderRadius.badge} />
				</View>
			</View>
			<QPSkeleton width={56} height={14} borderRadius={theme.borderRadius.badge} />
		</View>
	)
}

export default TransactionSkeleton
