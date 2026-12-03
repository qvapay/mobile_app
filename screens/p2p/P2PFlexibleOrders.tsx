import { View, Text, StyleSheet } from "react-native"
import QPIcon from '../../ui/particles/QPIcon'
import { useTranslation } from "react-i18next"

import QPAvatar from "../../ui/particles/QPAvatar"
import { QPStatusBadge } from "../../ui/particles/QPBadge"
import QPCard from "../../ui/particles/QPCard"
import QPPressable from "../../ui/particles/QPPressable"
import QPRate from "../../ui/particles/QPRate"
import { timeAgo } from "../../helpers"
import { formatCents, isActiveOrder, toCents } from "./p2pFlexible"
import { canEditRating, canRateOrder, myRatingOf } from "./p2pRating"

import type { Theme } from "../../theme/ThemeContext"
import type { TextStyles, ContainerStyles } from "../../theme/themeUtils"
import type { P2POffer, P2POrder } from "../../types/domain"
import { displayTick } from '../../helpers/displayTick'

type P2PFlexibleOrdersProps = {
	offer: P2POffer
	isOwner: boolean
	currentUserUuid?: string | null
	onOpenOrder: (uuid: string) => void
	/** Abre la hoja de valoración de esa orden (completada y aún sin valorar). */
	onRateOrder: (uuid: string) => void
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

/**
 * Vista de una oferta por rango sin orden seleccionada: cuánto queda y cuánto
 * hay comprometido, y la lista de órdenes (el dueño ve todas; un taker, las
 * suyas). Cada fila abre esa orden — su pago, chat y disputa son propios.
 * Las vivas van primero: son las que piden acción. Una orden completada se
 * valora aparte: chip "Valorar" si aún no la valoré, mis estrellas si ya.
 */
const P2PFlexibleOrders = ({ offer, isOwner, currentUserUuid = null, onOpenOrder, onRateOrder, theme, textStyles }: P2PFlexibleOrdersProps) => {

	const { t } = useTranslation()

	const orders = [...(offer.Orders || [])].sort((a, b) => {
		const live = Number(isActiveOrder(b)) - Number(isActiveOrder(a))
		return live !== 0 ? live : new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
	})
	const summary = offer.OrdersSummary
	const coinName = offer.Coin?.name || displayTick(offer.coin)

	return (
		<>
			{/* Inventario: lo que queda, lo comprometido y el balance de órdenes (solo al dueño) */}
			{isOwner && (
				<QPCard style={styles.card}>
					<View style={styles.statsRow}>
						<View style={styles.stat}>
							<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>{t('p2p.flexible.available')}</Text>
							<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>${formatCents(toCents(offer.available_amount))}</Text>
						</View>
						<View style={styles.stat}>
							<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>{t('p2p.flexible.reserved')}</Text>
							<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>${formatCents(toCents(offer.reserved_amount))}</Text>
						</View>
						<View style={styles.stat}>
							<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>{t('p2p.flexible.total')}</Text>
							<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>${formatCents(toCents(offer.amount))}</Text>
						</View>
					</View>
					{summary && (
						<Text style={[textStyles.h7, { color: theme.colors.secondaryText, marginTop: 8 }]}>
							{t('p2p.flexible.summary', { active: summary.active, completed: summary.completed, cancelled: summary.cancelled })}
						</Text>
					)}
				</QPCard>
			)}

			{orders.length > 0 && (
				<QPCard style={[styles.card, styles.listCard]}>
					<Text style={[textStyles.kicker, styles.sectionTitle, { color: theme.colors.secondaryText }]}>
						{isOwner ? t('p2p.flexible.ordersTitle') : t('p2p.flexible.myOrdersTitle')}
					</Text>
					{orders.map((order: P2POrder, i) => {
						const canRate = canRateOrder(offer, order, currentUserUuid)
						const mine = order.status === "completed" ? myRatingOf(offer, order) : null
						return (
							<QPPressable
								key={order.uuid}
								onPress={() => onOpenOrder(order.uuid)}
								style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.line }]}
								accessibilityRole="button"
							>
								{isOwner && <QPAvatar user={order.Taker} size={32} />}
								<View style={{ flex: 1 }}>
									<Text style={[textStyles.h6, { color: theme.colors.primaryText }]} numberOfLines={1}>
										{isOwner ? `@${order.Taker?.username || "—"}` : `$${formatCents(toCents(order.amount))}`}
									</Text>
									<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]} numberOfLines={1}>
										{isOwner ? `$${formatCents(toCents(order.amount))} · ` : ""}{order.receive} {coinName} · {timeAgo(order.created_at)}
									</Text>
								</View>
								{canRate ? (
									/* Estrellas vacías: su propio pressable (en el Responder gana el más interno, así que no abre la orden) */
									<QPPressable onPress={() => onRateOrder(order.uuid)} style={styles.myStars} accessibilityRole="button" accessibilityLabel={t('p2p.rating.rowRate')}>
										<QPRate value={0} size={11} spacing={2} readOnly />
									</QPPressable>
								) : mine && canEditRating(mine) ? (
									/* En plazo: tocar mis estrellas abre la hoja para cambiarlas (no abre la orden) */
									<QPPressable onPress={() => onRateOrder(order.uuid)} style={styles.myStars} accessibilityRole="button" accessibilityLabel={`${t('p2p.rating.yourRating')}. ${t('p2p.rating.edit.action')}`}>
										<QPRate value={mine.rating} size={11} spacing={2} readOnly />
									</QPPressable>
								) : mine ? (
									<View accessibilityLabel={t('p2p.rating.yourRating')}>
										<QPRate value={mine.rating} size={11} spacing={2} readOnly />
									</View>
								) : (
									<QPStatusBadge status={order.status} label={t(`p2p.flexible.orderStatus.${order.status}`)} style={styles.badge} />
								)}
								<QPIcon name="angle-right" size={14} color={theme.colors.tertiaryText} />
							</QPPressable>
						)
					})}
				</QPCard>
			)}
		</>
	)
}

const styles = StyleSheet.create({
	card: { marginVertical: 4 },
	listCard: { paddingVertical: 4 },
	myStars: { paddingVertical: 4 },
	statsRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
	stat: { flex: 1, gap: 2 },
	sectionTitle: { marginTop: 8, marginBottom: 4 },
	row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
	badge: { alignSelf: "center" },
})

export default P2PFlexibleOrders
