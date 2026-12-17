import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated'
import QPIcon from '../../../../../ui/particles/QPIcon'

// Theme
import { useTheme } from '../../../../../theme/ThemeContext'

// UI
import QPPressable from '../../../../../ui/particles/QPPressable'
import QPBadge from '../../../../../ui/particles/QPBadge'
import QPKeyValueRow from '../../../../../ui/particles/QPKeyValueRow'

export type SwapDetailRow = { key: string, label: string, value: string, highlight?: boolean }

type Props = {
	/** Línea siempre visible: la tasa ("1 QUSD = 1 USD"). */
	rate: string
	/** Píldora junto a la tasa ("Sin comisión"). */
	badge?: string
	rows: SwapDetailRow[]
	/** Abierto de inicio (la hoja de revisión lo enseña todo). */
	expanded?: boolean
	collapsible?: boolean
}

/**
 * Tasa + detalles del swap: comisión, comisión de red, destino, tiempo, límite. Plegable en
 * el formulario (como el "1 ETH = … ▾" de Uniswap) y abierto en la revisión.
 */
const SwapDetails = ({ rate, badge, rows, expanded = false, collapsible = true }: Props) => {

	const { theme } = useTheme()
	const reducedMotion = useReducedMotion()
	const [open, setOpen] = useState(expanded)
	const small = { fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }

	const header = (
		<View style={styles.header}>
			<QPIcon name="circle-info" size={13} color={theme.colors.tertiaryText} />
			<Text style={[small, styles.rate, { color: theme.colors.primaryText }]}>{rate}</Text>
			{!!badge && <QPBadge label={badge} tone="success" pill />}
			{collapsible && <QPIcon name={open ? 'chevron-up' : 'chevron-down'} size={11} color={theme.colors.secondaryText} />}
		</View>
	)

	return (
		<View style={styles.container}>
			{collapsible
				? <QPPressable variant="opacity" onPress={() => setOpen(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}>{header}</QPPressable>
				: header}
			{(open || !collapsible) && (
				<Animated.View entering={reducedMotion ? undefined : FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={styles.rows}>
					{rows.map((row, index) => (
						<QPKeyValueRow key={row.key} label={row.label} value={row.value} tone={row.highlight ? 'success' : undefined} last={index === rows.length - 1} />
					))}
				</Animated.View>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	container: { paddingHorizontal: 4 },
	header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
	rate: { flex: 1 },
	rows: { paddingBottom: 4 },
})

export default SwapDetails
