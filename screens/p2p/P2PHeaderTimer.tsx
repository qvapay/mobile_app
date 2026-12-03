import { View, Text, StyleSheet } from "react-native"
import QPIcon from '../../ui/particles/QPIcon'

import { useTheme } from "../../theme/ThemeContext"
import { createTextStyles } from "../../theme/themeUtils"

import usePaymentWindow from "./usePaymentWindow"

/**
 * Payment-window countdown, the second line of the P2POffer header title
 * (P2PHeaderTitle). Self-ticking: the screen sets the title ONCE per window via
 * navigation.setOptions instead of re-setting it every second.
 * Urgency by color: green while comfortable, warning under 15 minutes, danger
 * under 5 and at zero.
 */
type P2PHeaderTimerProps = {
	/** ISO del fin de la ventana de pago; null/undefined = no se pinta nada. */
	expiresAt?: string | null
}

const P2PHeaderTimer = ({ expiresAt }: P2PHeaderTimerProps) => {

	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const { label, expired, tone } = usePaymentWindow(expiresAt)

	if (!label) return null

	const color = expired || tone === "low"
		? theme.colors.dangerText
		: tone === "warn" ? theme.colors.warningText : theme.colors.successText

	return (
		<View style={styles.row}>
			<QPIcon name="stopwatch" size={12} color={color} />
			<Text style={[textStyles.h7, { color, fontVariant: ["tabular-nums"], fontFamily: theme.typography.fontFamily.medium }]}>
				{label}
			</Text>
		</View>
	)
}

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
	},
})

export default P2PHeaderTimer
