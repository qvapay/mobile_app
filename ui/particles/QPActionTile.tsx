import { StyleSheet, Text, View } from 'react-native'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'

// Theme
import { useTheme } from '../../theme/ThemeContext'

// UI
import QPPressable from './QPPressable'

/** Alto de la botonera bajo el héroe de saldo (Home, Savings, wallet). */
export const ACTION_ROW_HEIGHT = 56

export type ActionTileItem = {
	icon: IconName
	label: string
	onPress: () => void
	/** Atenuado (gate KYC, "próximamente"): sigue siendo tocable para explicar por qué. */
	dimmed?: boolean
	/** Identificador para E2E (Maestro). */
	testID?: string
}

/**
 * Tile de acción de la botonera: squircle 16, icono 17 arriba y label xs debajo. En claro va en
 * el RELLENO de marca con tinta blanca (Depositar, Retirar, Enviar, P2P son las acciones
 * principales y un gris sobre la página gris no se veía); en oscuro, `elevation` con el texto
 * del tema. Atenuado (gate KYC), el gris de siempre: se lee como «aún no». Ocupa todo su
 * contenedor (flex 1): el padre decide la fila (estática en la wallet, animada con parallax en
 * el Home).
 */
const QPActionTile = ({ icon, label, onPress, dimmed, testID }: ActionTileItem) => {

	const { theme } = useTheme()
	const filled = !theme.isDark && !dimmed
	const color = dimmed ? theme.colors.tertiaryText : filled ? theme.colors.buttonText : theme.colors.primaryText
	const backgroundColor = filled ? theme.colors.primary : theme.colors.elevation

	return (
		<QPPressable onPress={onPress} testID={testID} style={[styles.tile, { backgroundColor }]} accessibilityRole="button" accessibilityLabel={label}>
			<QPIcon name={icon} size={17} color={color} />
			<Text style={{ color, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.medium }}>
				{label}
			</Text>
		</QPPressable>
	)
}

/** Fila estática de tiles (la del Home es animada y usa QPActionTile por dentro). */
export const QPActionTileRow = ({ actions }: { actions: ActionTileItem[] }) => (
	<View style={styles.row}>
		{actions.map(action => (
			<View key={action.label} style={styles.slot}>
				<QPActionTile {...action} />
			</View>
		))}
	</View>
)

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		gap: 10,
		height: ACTION_ROW_HEIGHT,
	},
	slot: {
		flex: 1,
	},
	tile: {
		flex: 1,
		borderRadius: 16,
		borderCurve: 'continuous',
		alignItems: 'center',
		justifyContent: 'center',
		gap: 5,
	},
})

export default QPActionTile
