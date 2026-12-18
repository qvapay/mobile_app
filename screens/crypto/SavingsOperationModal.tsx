import { View, Text, Modal, Pressable, TextInput, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../theme/themeUtils'
import QPButton from '../../ui/particles/QPButton'
import QPIconButton from '../../ui/particles/QPIconButton'
import QPModalCard from '../../ui/QPModalCard'
import { formatMoney } from '../../helpers'
import { sanitizeAmountInput, parseAmountInput } from '../../helpers/amountInput'
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight'
import type { ModalGate } from '../../ui/useModalGate'

/** `deposit` = pagar la deuda: es el único depósito que queda. */
export type SavingsOperation = 'deposit' | 'withdraw'

type Props = {
	/** Presentación del `<Modal>`: la lleva la pantalla, que espera a que se vaya para salir. */
	gate: ModalGate
	operation: SavingsOperation
	amount: string
	loading: boolean
	/** Lo máximo para ESTA operación: lo que se debe (o lo que hay para pagarlo), o lo ahorrado al retirar. */
	available: number
	/** Lo mínimo que acepta el servidor. */
	minAmount: number
	onChangeAmount: (amount: string) => void
	onClose: () => void
	onSubmit: () => void
}

/** Copy e icono de cada operación: el modal decide UNA vez en vez de preguntar en cada línea. */
const OPERATION_UI = {
	deposit: { titleKey: 'crypto.savings.payDebt', availableKey: 'crypto.savings.maxPayment', icon: 'arrow-down' },
	withdraw: { titleKey: 'crypto.common.withdraw', availableKey: 'crypto.savings.inSavings', icon: 'arrow-up' },
} as const

/** Modal centrado de retiro del ahorro o pago de su deuda (monto, "usar máximo" y envío). */
const SavingsOperationModal = ({ gate, operation, amount, loading, available, minAmount, onChangeAmount, onClose, onSubmit }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)
	const textStyles = useTextStyles(theme)
	const { height: windowHeight } = useWindowDimensions()
	const { keyboardHeight, keyboardVisible } = useKeyboardHeight()

	const ui = OPERATION_UI[operation]
	const close = () => { if (!loading) onClose() }

	if (!gate.mounted) return null

	return (
		<Modal visible={gate.visible} onShow={gate.onShow} onDismiss={gate.onDismiss} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
			{/* Overlay + card canónicos del theme (el overlay trae el padding
			    horizontal que mantiene la card dentro de los márgenes). Con el
			    teclado abierto el overlay cede su altura como paddingBottom para
			    re-centrar la card en el espacio restante — KeyboardAvoidingView
			    no es fiable dentro de un Modal statusBarTranslucent en Android */}
			<Pressable
				style={[containerStyles.modalOverlay, keyboardVisible && { paddingBottom: keyboardHeight + theme.spacing.md }]}
				onPress={close}
			>
				<QPModalCard style={{ maxHeight: keyboardVisible ? windowHeight - keyboardHeight - 48 : windowHeight * 0.75 }}>

					{/* Header */}
					<View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: theme.spacing.lg }}>
						<Text style={[textStyles.h4, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
							{t(ui.titleKey)}
						</Text>
						<QPIconButton icon="xmark" label={t('common.actions.close')} onPress={close} size={32} />
					</View>

					{/* Available balance hint */}
					<Text style={{ color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular, textAlign: 'center', marginBottom: theme.spacing.sm }}>
						{t(ui.availableKey, { amount: formatMoney(available) })}
					</Text>

					{/* Amount input */}
					<View style={{ alignItems: 'center', marginBottom: theme.spacing.lg }}>
						<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
							{/* Símbolo al patrón de QPBalance: gris medio y un paso menor que las cifras */}
							<Text style={{ color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xxxl, fontFamily: theme.typography.fontFamily.semiBold, marginRight: 4 }}>$</Text>
							<TextInput
								value={amount}
								onChangeText={(text) => onChangeAmount(sanitizeAmountInput(text))}
								placeholder="0.00"
								placeholderTextColor={theme.colors.tertiaryText}
								keyboardType="decimal-pad"
								autoFocus
								style={{
									color: theme.colors.primaryText,
									fontSize: theme.typography.fontSize.displayMd,
									fontFamily: theme.typography.fontFamily.semiBold,
									minWidth: 80,
									textAlign: 'center',
									padding: 0,
								}}
							/>
						</View>
					</View>

					{/* Max button */}
					<Pressable
						onPress={() => onChangeAmount(available.toFixed(2))}
						style={{ alignSelf: 'center', marginBottom: theme.spacing.lg }}
						hitSlop={8}
						accessibilityRole="button"
					>
						<Text style={{ color: theme.colors.primaryInk, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.semiBold }}>{t('crypto.savings.useMax')}</Text>
					</Pressable>

					{/* Submit */}
					<QPButton
						title={t(ui.titleKey)}
						icon={ui.icon}
						onPress={onSubmit}
						hold
						loading={loading}
						disabled={loading || !amount || parseAmountInput(amount) < minAmount}
					/>

				</QPModalCard>
			</Pressable>
		</Modal>
	)
}

export default SavingsOperationModal
