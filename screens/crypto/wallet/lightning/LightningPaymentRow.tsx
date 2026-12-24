import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { rowDivider, tint } from '../../../../theme/themeUtils'

// UI
import QPIcon from '../../../../ui/particles/QPIcon'
import type { IconName } from '../../../../ui/icons/map'
import QPPressable from '../../../../ui/particles/QPPressable'

// Modelo
import { formatSat, paymentDirection, paymentTime, paymentTotalSat, paymentTotalUsd } from '../../../../wallet/lightning/lightningModel'
import { formatUsd } from '../walletFormat'
import { getDateLocale } from '../../../../i18n'
import type { WalletLnPayment, WalletLnPaymentKind } from '../../../../types/domain'

const ICON: Record<WalletLnPaymentKind, IconName> = {
	receive: 'arrow-down',
	send: 'arrow-up',
	conversion: 'arrows-rotate',
	payout: 'paper-plane',
}

type Props = {
	payment: WalletLnPayment
	/** Símbolo y red del pago a la wallet («USDT · TRON»), solo en `payout`. */
	payoutLabel?: string | null
	showBalance: boolean
	last: boolean
	onPress: (payment: WalletLnPayment) => void
}

/**
 * Un movimiento de la Lightning de la wallet. Un cobro suma, un pago resta (con su comisión: lo
 * que bajó el saldo); convertir y pagar a la propia wallet no son gastos y van sin signo. Lo
 * pendiente o fallido lo dice el subtítulo.
 */
const LightningPaymentRow = ({ payment, payoutLabel, showBalance, last, onPress }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const direction = paymentDirection(payment)
	const sign = direction === 'in' ? '+' : direction === 'out' ? '−' : ''
	const amountColor = payment.status === 'failed'
		? theme.colors.tertiaryText
		: direction === 'in' ? theme.colors.successText : theme.colors.primaryText
	const date = new Date(paymentTime(payment)).toLocaleString(getDateLocale(), { dateStyle: 'medium', timeStyle: 'short' })
	const status = payment.status === 'succeeded' ? null : t(`crypto.lightning.payments.status.${payment.status}`)
	const title = payment.kind === 'payout' && payoutLabel
		? t('crypto.lightning.payments.kind.payoutTo', { asset: payoutLabel })
		: t(`crypto.lightning.payments.kind.${payment.kind}`)
	const amount = payment.kind === 'payout' && payment.payout
		? `${payment.payout.amount} ${payoutLabel?.split(' ')[0] ?? ''}`.trim()
		: t('crypto.lightning.sats', { amount: formatSat(paymentTotalSat(payment), getDateLocale()) })
	const usd = paymentTotalUsd(payment)

	return (
		<QPPressable onPress={() => onPress(payment)} style={[styles.row, rowDivider(theme, last)]} accessibilityRole="button" testID={`ln-payment-${payment.id}`}>
			<View style={[styles.icon, { backgroundColor: tint(theme, direction === 'in' ? 'success' : 'neutral'), borderRadius: theme.borderRadius.control }]}>
				<QPIcon name={ICON[payment.kind]} size={15} color={direction === 'in' ? theme.colors.successText : theme.colors.secondaryText} />
			</View>
			<View style={styles.texts}>
				<Text numberOfLines={1} style={{ color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }}>{title}</Text>
				{!!payment.description && payment.kind !== 'payout' && (
					<Text numberOfLines={1} style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{payment.description}</Text>
				)}
				<Text numberOfLines={1} style={{ color: status ? theme.colors.warningText : theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>
					{status ? `${status} · ${date}` : date}
				</Text>
			</View>
			<View style={styles.amount}>
				<Text numberOfLines={1} style={[{ color: amountColor, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }, payment.status === 'failed' && styles.struck]}>
					{showBalance ? `${sign}${amount}` : '••••'}
				</Text>
				{showBalance && usd !== null && payment.kind !== 'payout' && (
					<Text style={{ color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>≈ {formatUsd(usd)}</Text>
				)}
			</View>
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	struck: { textDecorationLine: 'line-through' },
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	icon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
	texts: { flex: 1, minWidth: 0, gap: 2 },
	amount: { alignItems: 'flex-end', gap: 2, maxWidth: '45%' },
})

export default memo(LightningPaymentRow)
