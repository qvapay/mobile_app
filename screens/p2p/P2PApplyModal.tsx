import { View } from "react-native"
import { useTranslation } from "react-i18next"

import QPDialog from "../../ui/QPDialog"
import QPButton from "../../ui/particles/QPButton"
import P2PFlexibleTakeForm from "./P2PFlexibleTakeForm"
import { checkTakeAmount, takeBounds, formatCents } from "./p2pFlexible"

import type { Theme } from "../../theme/ThemeContext"
import type { TextStyles, ContainerStyles } from "../../theme/themeUtils"
import type { P2POffer } from "../../types/domain"

type P2PApplyModalProps = {
	visible: boolean
	onClose: () => void
	onConfirm: () => void
	loading?: boolean
	/**
	 * Oferta por rango: el modal pide la parte a tomar (entre `order_min` y
	 * min(`order_max`, disponible)) y enseña la contrapartida a la tasa de la oferta.
	 */
	flexible?: {
		offer: P2POffer
		amount: string
		setAmount: (value: string) => void
		balance: number
	} | null
	/** Lugar del efectivo («Playa, La Habana»): se dice en el momento de decidir. */
	place?: string | null
	/** Titular de la cuenta que paga, si se preguntó (p2pPayer.ts): se repite antes de aplicar. */
	payerName?: string | null
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

// Confirmation modal before applying to an offer (prevents accidental taps).
const P2PApplyModal = ({ visible, onClose, onConfirm, loading, flexible = null, place = null, payerName = null, theme, textStyles }: P2PApplyModalProps) => {

	const { t } = useTranslation()

	const offer = flexible?.offer
	const check = flexible && offer ? checkTakeAmount(flexible.amount, offer, flexible.balance) : null
	const bounds = offer ? takeBounds(offer) : null
	const question = flexible && bounds
		? t('p2p.flexible.apply.body', { min: formatCents(bounds.minCents), max: formatCents(bounds.maxCents) })
		: t('p2p.applyModal.body')
	const body = [
		question,
		place ? t('p2p.applyModal.cashPlace', { place }) : null,
		payerName ? t('p2p.payer.summary', { name: payerName }) : null,
	].filter(Boolean).join(' ')

	return (
		<QPDialog
			visible={visible}
			onClose={onClose}
			dismissable={!loading}
			icon="handshake"
			title={flexible ? t('p2p.flexible.apply.title') : t('p2p.applyModal.title')}
			body={body}
			actionsRow
			actions={(
				<>
					<View style={{ flex: 1 }}>
						<QPButton
							title={t('common.actions.cancel')}
							onPress={onClose}
							variant="secondary"
							disabled={loading}
						/>
					</View>
					<View style={{ flex: 1 }}>
						<QPButton
							title={flexible ? t('p2p.flexible.apply.confirm') : t('p2p.actionBar.apply')}
							onPress={onConfirm}
							icon="check"
							hold
							loading={loading}
							disabled={loading || (!!check && !check.ok)}
						/>
					</View>
				</>
			)}
		>
			{flexible && offer ? (
				<P2PFlexibleTakeForm
					offer={offer}
					amount={flexible.amount}
					setAmount={flexible.setAmount}
					balance={flexible.balance}
					theme={theme}
					textStyles={textStyles}
				/>
			) : null}
		</QPDialog>
	)
}

export default P2PApplyModal
