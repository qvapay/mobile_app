import { StyleSheet, View } from 'react-native'
import QPIcon from '../../../../../ui/particles/QPIcon'

// Theme
import { useTheme } from '../../../../../theme/ThemeContext'
import { useTextStyles } from '../../../../../theme/themeUtils'

// UI
import QPButton from '../../../../../ui/particles/QPButton'
import QPNotice from '../../../../../ui/particles/QPNotice'
import QPFitText from '../../../../../ui/particles/QPFitText'
import SwapDetails from './SwapDetails'
import type { SwapDetailRow } from './SwapDetails'
import SwapSheet from './SwapSheet'
import QPSheetScroll from '../../../../../ui/QPSheetScroll'
import QPAssetBadge from '../../../../../ui/particles/QPAssetBadge'
import type { QPAssetIconKind } from '../../../../../ui/particles/QPAssetBadge'

export type SwapReviewSide = { amount: string, symbol: string, icon: QPAssetIconKind }

type Props = {
	visible: boolean
	title: string
	from: SwapReviewSide
	to: SwapReviewSide
	rate: string
	badge?: string
	rows: SwapDetailRow[]
	notice: string
	confirmLabel: string
	onConfirm: () => void
	confirmDisabled?: boolean
	busy?: boolean
	onClose: () => void
	/** Paso extra dentro de la hoja (PIN/OTP del sentido saldo → wallet). */
	children?: React.ReactNode
}

/**
 * Revisión antes de firmar (el "Review swap" de Uniswap / "Preview conversion" de Binance):
 * qué sale, qué llega, todos los detalles abiertos y un único botón de confirmar. Mientras
 * firma o envía no se puede cerrar.
 */
const SwapReviewSheet = ({ visible, title, from, to, rate, badge, rows, notice, confirmLabel, onConfirm, confirmDisabled, busy, onClose, children }: Props) => {

	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	// Sin línea de nombre debajo: el badge ya dice qué activo y en qué red, y el símbolo va
	// pegado al importe. Repetirlo en texto solo alargaba la hoja
	const side = (value: SwapReviewSide) => (
		<View style={styles.side}>
			<QPFitText style={[textStyles.amount, styles.sideAmount, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.xxxl }]}>{`${value.amount} ${value.symbol}`}</QPFitText>
			<QPAssetBadge icon={value.icon} size={40} ringColor={theme.colors.background} />
		</View>
	)

	return (
		// `avoidKeyboard` + `QPSheetScroll`: el paso del PIN (saldo → wallet) es lo último de la
		// hoja y abre el teclado solo. Sin subir la hoja, el PIN se tecleaba debajo del teclado
		<SwapSheet visible={visible} title={title} onClose={onClose} dismissable={!busy} avoidKeyboard>
			<QPSheetScroll contentContainerStyle={styles.content}>
				{side(from)}
				<View style={[styles.arrow, { backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.control }]}>
					<QPIcon name="arrow-down" size={13} color={theme.colors.secondaryText} />
				</View>
				{side(to)}

				<View style={[styles.divider, { backgroundColor: theme.colors.line }]} />
				<SwapDetails rate={rate} badge={badge} rows={rows} collapsible={false} />

				<QPNotice tone="info" icon="shield-halved">{notice}</QPNotice>

				{children}

				<View style={styles.actions}>
					<QPButton title={confirmLabel} onPress={onConfirm} disabled={confirmDisabled || busy} loading={busy} hold />
				</View>
			</QPSheetScroll>
		</SwapSheet>
	)
}

const styles = StyleSheet.create({
	content: { gap: 12, paddingBottom: 4 },
	side: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
	sideAmount: { flexShrink: 1 },
	// `alignSelf` explícito: con ancho fijo en una columna, el elemento se va al borde
	arrow: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
	divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
	actions: { marginTop: 4 },
})

export default SwapReviewSheet
