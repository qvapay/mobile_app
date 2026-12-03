import { StyleSheet } from "react-native"
import { useTranslation } from "react-i18next"

import QPCard from "../../ui/particles/QPCard"
import QPKeyValueRow from "../../ui/particles/QPKeyValueRow"
import QPNotice from "../../ui/particles/QPNotice"

import type { Theme } from "../../theme/ThemeContext"
import type { TextStyles, ContainerStyles } from "../../theme/themeUtils"
import type { NoticeTone } from "../../ui/particles/QPNotice"
import type { P2POffer } from "../../types/domain"
import type { StatusMessage } from "./useP2POfferDetail"

/** Par etiqueta/valor de los datos de pago del anunciante (cuatro alias históricos). */
type OfferDetail = { name?: string, key?: string, value?: string, val?: string }

type P2POfferDetailsCardProps = {
	p2p: P2POffer | null
	/** Solo llega en `revision`: el resto de la guía activa vive en P2PTradeProgress. */
	statusMessage?: StatusMessage | null
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

/**
 * El aviso de estado llega con un COLOR del tema (lo compone `useP2POfferDetail`); aquí se
 * traduce a su tono para pintarlo con `QPNotice`.
 */
const noticeTone = (theme: Theme, color: string): NoticeTone => {
	if (color === theme.colors.danger) return "danger"
	if (color === theme.colors.warning) return "warning"
	if (color === theme.colors.success || color === theme.colors.successFill) return "success"
	return "info"
}

// Payment-details card + TX id row + status banner (the screen only passes
// statusMessage for `revision` — active-trade guidance lives in P2PTradeProgress).
// Cada fila se copia entera de un toque (QPKeyValueRow `copy`).
const P2POfferDetailsCard = ({ p2p, statusMessage, theme }: P2POfferDetailsCardProps) => {

	const { t } = useTranslation()

	return (
		<>
			{p2p && p2p.details && (() => {
				const rawDetails = (p2p && (p2p.details || p2p.Details)) || null
				const details: OfferDetail[] = Array.isArray(rawDetails)
					? rawDetails
					: (rawDetails && typeof rawDetails === "object") ? Object.entries(rawDetails).map(([k, v]) => ({ name: k, value: String(v ?? "") })) : []

				if (!details || details.length === 0) return null

				return (
					<QPCard title={t('p2p.details.paymentData')} style={styles.card}>
						{details.map((d, i) => {
							const fullValue = d.value || d.val || ""
							const fieldName = d.name || d.key || ""
							const isWallet = fieldName === "Wallet" || d.key === "Wallet"
							return (
								<QPKeyValueRow
									key={fieldName || fullValue}
									label={fieldName}
									value={fullValue}
									address={isWallet}
									copy={fullValue}
									last={i === details.length - 1}
								/>
							)
						})}
					</QPCard>
				)
			})()}

			{/* TX ID - shown after buyer marks as paid */}
			{p2p?.tx_id ? (
				<QPCard style={[styles.card, styles.txCard]}>
					<QPKeyValueRow label={t('p2p.details.txId')} value={p2p.tx_id} mono copy={p2p.tx_id} last />
				</QPCard>
			) : null}

			{/* Status Message (solo en revisión: lo compone useP2POfferDetail según el estado) */}
			{statusMessage && (
				<QPNotice tone={noticeTone(theme, statusMessage.color)} icon={statusMessage.icon} title={statusMessage.text} style={styles.card} />
			)}
		</>
	)
}

const styles = StyleSheet.create({
	card: {
		marginVertical: 4,
	},
	txCard: {
		paddingVertical: 4,
	},
})

export default P2POfferDetailsCard
