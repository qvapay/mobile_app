import { View, Text, StyleSheet } from "react-native"
import { useTranslation } from "react-i18next"
import type { EdgeInsets } from "react-native-safe-area-context"

import QPButton from "../../ui/particles/QPButton"
import QPPressable from "../../ui/particles/QPPressable"
import QPRate from "../../ui/particles/QPRate"
import QPIcon from '../../ui/particles/QPIcon'

import type { Theme } from "../../theme/ThemeContext"
import type { TextStyles, ContainerStyles } from "../../theme/themeUtils"
import type { P2POffer } from "../../types/domain"
import type { TradeActionLoading } from "./useP2POfferDetail"

type P2PActionBarProps = {
	p2p: P2POffer | null
	isOwner: boolean
	isPayer: boolean
	isReceiver: boolean
	canApply: boolean
	/** «Aplicar» visible pero apagado: falta decir desde qué cuenta se paga (p2pPayer.ts). */
	applyBlocked?: boolean
	canCancel: boolean
	canMarkPaid: boolean
	canConfirmReceived: boolean
	/** Trato cerrado y aún sin valorar: estrellas vacías que abren la hoja de valoración. */
	canRatePeer: boolean
	/** Mi valoración del trato (estrellas de solo lectura), o null. */
	myRating?: number | null
	/** Mi valoración sigue en plazo (`editable_until`): tocar las estrellas la edita (`onRate`). */
	canEditRating?: boolean
	/** A quién se valora (solo para el texto del botón). */
	rateUsername?: string | null
	/** Orden por rango, quien recibe el fiat: en vez de cancelar abre disputa. */
	canDispute?: boolean
	/** Taker en una orden ya cerrada: volver a la oferta. */
	canBackToOffer?: boolean
	/** Por rango sin permiso para tomarla: aviso VIP en lugar del botón. */
	flexibleLocked?: boolean
	/** El servidor dice que no cumplo los requisitos del maker: aviso con lo que falta en lugar del botón. */
	requirementsLocked?: boolean
	/** Lo que falta (`requirements_missing` del detalle). */
	requirementsMissing?: { key: string, required: number, actual: number }[]
	/** La oferta del dueño está en pausa: el botón Pausar pasa a Reactivar. */
	paused?: boolean
	/** En pausa y quien mira no es el dueño: aviso en lugar del botón de aplicar. */
	pausedLocked?: boolean
	/** La pantalla muestra una orden de una oferta por rango (no la oferta entera). */
	isOrder?: boolean
	loading: TradeActionLoading
	/** Hay ID del pago o un comprobante que el servidor acepta en su lugar. */
	markPaidReady: boolean
	onApply: () => void
	onCancel: () => void
	onMarkPaid: () => void
	onConfirmReceived: () => void
	onEdit: () => void
	onShare: () => void
	onTogglePause?: () => void
	/** Abre la hoja: al crear, con las estrellas que se tocaron ya marcadas. */
	onRate: (stars?: number) => void
	onDispute?: () => void
	onBackToOffer?: () => void
	keyboardVisible: boolean
	insets: EdgeInsets
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

// Fixed bottom action bar — surfaces only the actions valid for the viewer's role
// and the offer's current status (apply / cancel / mark-paid / confirm / pause+edit+share / rate).
// Rating opens the rating sheet; once rated, the viewer's own stars show and, while the
// backend's edit window is open, tapping them reopens the sheet to change the rating.
const P2PActionBar = ({
	p2p, isOwner, isPayer, isReceiver,
	canApply, applyBlocked = false, canCancel, canMarkPaid, canConfirmReceived, canRatePeer, myRating = null, canEditRating = false, rateUsername = null,
	canDispute = false, canBackToOffer = false, flexibleLocked = false, requirementsLocked = false, requirementsMissing = [], paused = false, pausedLocked = false, isOrder = false,
	loading, markPaidReady,
	onApply, onCancel, onMarkPaid, onConfirmReceived, onEdit, onShare, onTogglePause, onRate, onDispute, onBackToOffer,
	keyboardVisible, insets, theme, textStyles, containerStyles,
}: P2PActionBarProps) => {

	const { t } = useTranslation()

	return (
		<View style={[containerStyles.bottomButtonContainer, { flexDirection: 'row', paddingTop: 8, paddingBottom: keyboardVisible ? 4 : insets.bottom + 4, gap: 8 }]}>

			{canApply && (
				<QPButton
					title={t('p2p.actionBar.apply')}
					onPress={onApply}
					style={styles.actionButton}
					icon="check"
					loading={loading.apply}
					disabled={loading.apply || applyBlocked}
					testID="p2p-apply"
				/>
			)}

			{canCancel && (
				<QPButton
					title=""
					onPress={onCancel}
					variant="danger"
					accessibilityLabel={t('common.actions.cancel')}
					style={[styles.iconButton, { marginRight: 8 }]}
					icon="xmark"
					loading={loading.cancel}
					disabled={loading.cancel}
				/>
			)}

			{flexibleLocked && (
				<View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 56 }}>
					<QPIcon name="gem" size={14} color={theme.colors.gold} />
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText, textAlign: 'center', flexShrink: 1 }]}>{t('p2p.flexible.kycOnlyBody')}</Text>
				</View>
			)}

			{!flexibleLocked && requirementsLocked && (
				<View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 56 }} testID="requirements-locked">
					<QPIcon name="lock" size={14} color={theme.colors.warningText} />
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText, textAlign: 'center', flexShrink: 1 }]}>
						{t('p2p.actionBar.requirementsNotMet', { list: requirementsMissing.map(m => t(`ui.offerItem.requirement.${m.key}`, { value: m.key === 'min_rating' ? Number(m.required).toFixed(1) : m.required })).join(' · ') })}
					</Text>
				</View>
			)}

			{pausedLocked && (
				<View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 56 }} testID="paused-locked">
					<QPIcon name="pause" size={14} color={theme.colors.warningText} />
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText, textAlign: 'center', flexShrink: 1 }]}>{t('p2p.actionBar.pausedLocked')}</Text>
				</View>
			)}

			{canDispute && (
				<QPButton
					title={t('p2p.flexible.openDispute')}
					onPress={onDispute!}
					variant="secondary"
					style={styles.actionButton}
					textStyle={{ color: theme.colors.warningText }}
					icon="scale-balanced"
					iconColor={theme.colors.warningText}
					loading={loading.cancel}
					disabled={loading.cancel}
				/>
			)}

			{canMarkPaid && isPayer && (
				<QPButton
					title={t('p2p.actionBar.markPaid')}
					onPress={onMarkPaid}
					variant="success"
					style={styles.actionButton}
					icon="check"
					loading={loading.markPaid}
					disabled={loading.markPaid || !markPaidReady}
				/>
			)}

			{canConfirmReceived && isReceiver && (
				<QPButton
					title={t('p2p.actionBar.paymentReceived')}
					onPress={onConfirmReceived}
					style={styles.actionButton}
					icon="money-bill-1-wave"
					loading={loading.received}
				/>
			)}

			{/* Pause + Edit + Share - Owner of open offer */}
			{p2p?.status === "open" && isOwner && (
				<>
					<QPButton
						title={paused ? t('p2p.actionBar.resume') : t('p2p.actionBar.pause')}
						onPress={onTogglePause}
						variant={paused ? "primary" : "secondary"}
						style={[{ paddingHorizontal: 8 }, styles.actionButton]}
						icon={paused ? "play" : "pause"}
						loading={loading.pause}
						fitTitle
						testID="p2p-pause-toggle"
					/>
					<QPButton
						title=""
						onPress={onEdit}
						variant="secondary"
						accessibilityLabel={t('p2p.editModal.title')}
						style={styles.iconButton}
						icon="pen-to-square"
					/>
					<QPButton
						title=""
						onPress={onShare}
						variant="soft"
						accessibilityLabel={t('common.actions.share')}
						style={styles.iconButton}
						icon="share"
					/>
				</>
			)}

			{p2p?.status === "cancelled" && (
				<View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{isOrder ? t('p2p.flexible.orderCancelled') : t('p2p.actionBar.offerCancelled')}</Text>
				</View>
			)}

			{canBackToOffer && (
				<QPButton
					title={t('p2p.flexible.backToOffer')}
					onPress={onBackToOffer!}
					style={styles.actionButton}
					icon="arrow-left"
				/>
			)}

			{/* Sin valorar: estrellas vacías; la que se toque abre la hoja con esa puntuación */}
			{canRatePeer && (
				<View
					style={styles.myRating}
					accessibilityLabel={rateUsername ? t('p2p.rating.rateButton', { username: rateUsername }) : t('p2p.rating.rateButtonFallback')}
					testID="p2p-rate-stars"
				>
					<QPRate value={0} size={22} onRate={(stars) => onRate(stars)} />
				</View>
			)}

			{!canRatePeer && myRating ? (
				<QPPressable
					onPress={canEditRating ? () => onRate() : undefined}
					disabled={!canEditRating}
					variant={canEditRating ? "scale" : "none"}
					style={styles.myRating}
					accessibilityRole={canEditRating ? "button" : undefined}
					accessibilityLabel={canEditRating ? `${t('p2p.rating.yourRating')}. ${t('p2p.rating.edit.action')}` : t('p2p.rating.yourRating')}
					testID="p2p-my-rating"
				>
					<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>{t('p2p.rating.yourRating')}</Text>
					<QPRate value={myRating} size={22} readOnly />
				</QPPressable>
			) : null}

		</View>
	)
}

const styles = StyleSheet.create({
	myRating: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 56 },
	actionButton: {
		flex: 1,
	},
	// Botón de solo icono: cuadrado de 56 (squircle del tamaño xl)
	iconButton: {
		width: 56,
		paddingHorizontal: 0,
	},
})

export default P2PActionBar
