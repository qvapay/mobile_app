import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import Animated, { SlideInDown, SlideOutDown, FadeIn, FadeOut, Easing, useReducedMotion } from 'react-native-reanimated'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import { useTextStyles } from '../../theme/themeUtils'

// UI
import QPAmountCard from '../../ui/QPAmountCard'
import QPButton from '../../ui/particles/QPButton'

import { sanitizeAmountInput } from '../../helpers/amountInput'

type ChargeSheetProps = {
	/** Prefill (e.g. amount typed in Keypad). */
	initialAmount?: string
	onConfirm: (amount: string) => void
	onClose: () => void
}

/** Montos rápidos de cobro. Fijos, no porcentajes: lo que se cobra no depende del saldo propio. */
const CHARGE_QUICK_AMOUNTS = [10, 25, 50, 100] as const

/**
 * Charge-mode sheet for NearbyPay. Rendered as an internal animated overlay —
 * NOT a navigation route — so the radar screen never blurs and the transport
 * keeps announcing while the user types the amount.
 *
 * @param props
 * @param [props.initialAmount] - Prefill (e.g. amount typed in Keypad).
 * @param props.onConfirm
 * @param props.onClose
 */
const ChargeSheet = ({ initialAmount = '', onConfirm, onClose }: ChargeSheetProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const reducedMotion = useReducedMotion()
	const textStyles = useTextStyles(theme)
	const [amount, setAmount] = useState(initialAmount)

	const numericAmount = parseFloat(amount) || 0
	const canConfirm = numericAmount > 0

	const quickChips = useMemo(() => CHARGE_QUICK_AMOUNTS.map(value => ({
		key: String(value),
		label: `$${value}`,
		onPress: () => setAmount(String(value)),
	})), [])

	return (
		<View style={StyleSheet.absoluteFill}>
			<Animated.View entering={reducedMotion ? undefined : FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={styles.backdrop}>
				<Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
			</Animated.View>

			<Animated.View
				entering={reducedMotion ? undefined : SlideInDown.duration(280).easing(Easing.out(Easing.cubic))}
				exiting={SlideOutDown.duration(180).easing(Easing.in(Easing.cubic))}
				style={[styles.sheet, { backgroundColor: theme.colors.background }]}
			>
				<View style={[styles.handle, { backgroundColor: theme.colors.tertiaryText }]} />

				<Text style={[textStyles.h4, { color: theme.colors.primaryText, textAlign: 'center', marginBottom: 4 }]}>
					{t('misc.nearby.chargeNearby')}
				</Text>
				<Text style={[textStyles.body, { color: theme.colors.secondaryText, textAlign: 'center', marginBottom: 16 }]}>
					{t('misc.nearby.sheet.subtitle')}
				</Text>

				{/* La misma tarjeta de monto que Send, Depósito, Retiro, P2P y Swap. Sin saldo
				    abajo: al cobrar, lo que uno tiene no cuenta */}
				<QPAmountCard
					label={t('misc.nearby.sheet.amountPlaceholder')}
					token={{ symbol: 'QUSD', icon: { kind: 'wallet', logoTick: 'qusd', networkTick: null } }}
					amount={amount}
					onChangeAmount={(text: string) => setAmount(sanitizeAmountInput(text))}
					chips={quickChips}
					fiatLabel=""
					balanceLabel=""
					accessibilityLabel={t('misc.nearby.sheet.amountPlaceholder')}
				/>

				<QPButton
					title={canConfirm ? t('misc.nearby.sheet.chargeAmount', { amount }) : t('misc.nearby.sheet.charge')}
					onPress={() => canConfirm && onConfirm(amount)}
					disabled={!canConfirm}
					icon="bolt"
					style={styles.confirmButton}
				/>
			</Animated.View>
		</View>
	)
}

const styles = StyleSheet.create({
	backdrop: {
		...StyleSheet.absoluteFill,
		backgroundColor: 'rgba(0, 0, 0, 0.4)',
	},
	sheet: {
		position: 'absolute',
		left: 0,
		right: 0,
		bottom: 0,
		borderTopLeftRadius: 16,
		borderTopRightRadius: 16,
		paddingHorizontal: 20,
		paddingBottom: 34,
		paddingTop: 8,
	},
	handle: {
		alignSelf: 'center',
		width: 36,
		height: 4,
		borderRadius: 2,
		opacity: 0.4,
		marginBottom: 12,
	},
	confirmButton: {
		marginTop: 16,
	},
})

export default ChargeSheet
