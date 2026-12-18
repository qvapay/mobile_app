import { useCallback, useEffect, useLayoutEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { useIsFocused, useNavigation } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { View, Text, ScrollView, useWindowDimensions } from "react-native"

// Theme
import { useTheme } from "../../theme/ThemeContext"
import { createContainerStyles, createTextStyles, scaleType } from "../../theme/themeUtils"

// UI Particles
import P2POfferItem from "../../ui/P2POfferItem"
import QPLoader from "../../ui/particles/QPLoader"

// Icons
import QPIcon from '../../ui/particles/QPIcon'

// Lottie
import LottieView from "lottie-react-native"

// Reanimated — anima el swap card informativa ↔ card de trade
import Animated, { FadeIn, FadeInDown, FadeOutUp, useReducedMotion } from "react-native-reanimated"

// User context
import { useAuth } from "../../auth/AuthContext"

// Pull-to-refresh
import { createHiddenRefreshControl } from "../../ui/QPRefreshIndicator"

// Hooks + sections
import { useKeyboardHeight } from "../../hooks/useKeyboardHeight"
import useP2PChat from "./useP2PChat"
import useP2PChatSSE from "./useP2PChatSSE"
import useP2POfferDetail from "./useP2POfferDetail"
import useP2PAttachments from "./useP2PAttachments"
import { canShowAttachments, canSubmitMarkPaid } from "./p2pAttachments"
import P2POfferDetailsCard from "./P2POfferDetailsCard"
import QPNotice from "../../ui/particles/QPNotice"
import { payTargetNotice, showPayTargetNotice } from "./p2pPayTarget"
import QPEmptyState from "../../ui/particles/QPEmptyState"
import P2POfferChatDock from "./P2POfferChatDock"
import P2POfferConfirm from "./P2POfferConfirm"
import P2PHeaderTitle from "./P2PHeaderTitle"
import P2PPeerRow from "./P2PPeerRow"
import P2PEditModal from "./P2PEditModal"
import P2PApplyModal from "./P2PApplyModal"
import P2PPayerCard from "./P2PPayerCard"
import { usePaymentMethodsQuery } from "../../hooks/usePaymentMethodsQuery"
import { methodsForCoin } from "../withdraw/paymentMethodDetails"
import { payerDisplayName } from "./p2pPayer"
import P2PFlexibleTakeForm from "./P2PFlexibleTakeForm"
import P2PTradeProgress from "./P2PTradeProgress"
import P2PTradeAttachments, { P2PProofPickers, P2PProofRows } from "./P2PTradeAttachments"
import P2PActionBar from "./P2PActionBar"
import P2PFlexibleOrders from "./P2PFlexibleOrders"
import P2PPausedNotice from "./P2PPausedNotice"
import P2PRateSheet from "./P2PRateSheet"
import P2PUserModerationSheet from "./P2PUserModerationSheet"
import useUserModeration from "./useUserModeration"
import { isBlockRestrictionError } from "./userModeration"
import { isTradeRoomStatus, tradeHeaderModel } from "./p2pTradeRoom"
import { offerPlaceText } from "./p2pOfferCard"

import type { ReactElement } from "react"
import type { RefreshControlProps } from "react-native"
import type { NavigationProp } from "@react-navigation/native"
import type { NativeStackScreenProps } from "@react-navigation/native-stack"
import type { RootStackParamList } from "../../types/navigation"

const PAY_TARGET_STYLE = { marginVertical: 4 }

/**
 * P2P offer detail + trade room — orchestrates the offer-detail hook, the chat hook
 * and the presentational sections (progress / details / modals / action bar). The
 * chat lives in its own sheet (P2PChatSheet) behind a floating bubble with an
 * unread badge — the screen owns the chat state so messages keep flowing and the
 * badge stays accurate while the sheet is closed.
 * Expects `route.params.p2p_uuid`; also deep-linked from qvapay.com/p2p/:p2p_uuid.
 * Range offers: `route.params.order` (list rows, pushes) opens one order — its own
 * trade room, chat and dispute; without it the screen is the offer overview.
 * `route.params.rate` (push of a closed deal) pops the rating sheet once the deal can be rated.
 * The offer polls `GET /p2p/{uuid}` while active and focused (status has no SSE): 5s for
 * a party of a live trade, 15s otherwise. Chat is real-time over SSE (`useP2PChatSSE`)
 * with a polling fallback, and only for the deal's parties (owner/peer — the server
 * answers 403 to anyone else); trade actions drive `/p2p/{uuid}/apply|paid|received|cancel|rate`.
 * The share header item is configured in App.tsx — iOS 26 liquid-glass via
 * `unstable_headerRightItems`, `headerRight` fallback on Android.
 */
const P2POffer = ({ route }: NativeStackScreenProps<RootStackParamList, 'P2POffer'>) => {

	const { t } = useTranslation()
	const { user } = useAuth()
	const navigation = useNavigation()
	// Sin foco (otra pantalla encima) la ficha no consulta: al volver, una consulta al momento
	const focused = useIsFocused()

	const { theme } = useTheme()
	const reducedMotion = useReducedMotion()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const insets = useSafeAreaInsets()
	const { height: windowHeight } = useWindowDimensions()

	const { p2p_uuid, order: routeOrder = null, rate: promptRate = false } = route.params

	// Shared ref breaking the hook cycle: SSE needs the offer status, the offer's 5s
	// interval needs to know whether the chat stream is live (to skip its chat fetch)
	const chatStreamLiveRef = useRef(false)

	// The chat depends on the offer (a range offer's chat is per ORDER) and the offer's
	// poll/refresh call the chat: the offer gets a stable trampoline into the chat
	const fetchChatRef = useRef<() => void | Promise<void>>(() => { })
	const fetchChat = useCallback(() => fetchChatRef.current(), [])

	// Offer lifecycle, derived flags and trade actions (chat fetch injected for polling/refresh)
	// `useNavigation()` devuelve el prop tipado por la declaración global, cuyo
	// getState() se estrecha distinto al NavigationProp<RootStackParamList> puro
	const offer = useP2POfferDetail({ p2p_uuid, orderUuid: routeOrder, promptRate, user, navigation: navigation as unknown as NavigationProp<RootStackParamList>, focused, fetchChat, chatStreamLiveRef })
	const chatOrder = offer.selectedOrder?.uuid ?? null

	// Chat (messages, composer, stickers, auto-scroll ref): solo para las partes del trato
	// que se ve. Sin rol todavía (la oferta cargando) no se pide nada
	const chat = useP2PChat({ p2p_uuid, order: chatOrder, enabled: offer.isChatParty })
	// La vista de una oferta por rango no tiene chat (cada orden tiene el suyo):
	// sin esto el poll de 5s pediría el chat de la oferta madre en vano
	useEffect(() => {
		fetchChatRef.current = offer.isFlexibleOverview ? () => { } : chat.fetchChat
	}, [offer.isFlexibleOverview, chat.fetchChat])

	// Real-time chat over SSE while the trade is active, for its parties only; falls back to
	// polling if the stream drops
	useP2PChatSSE({
		p2p_uuid,
		order: chatOrder,
		enabled: offer.isChatParty,
		status: offer.isFlexibleOverview ? undefined : offer.p2p?.status,
		appendMessage: chat.appendMessage,
		fetchChat: chat.fetchChat,
		connectedRef: chatStreamLiveRef,
	})
	const {
		p2p, rawP2p, isLoading, error, refreshing,
		isFlexible, isFlexibleOverview, selectedOrder, flexibleLocked, canBackToOffer,
		requirementsLocked, requirementsMissing,
		pause, pausedLocked, hasLiveOrders, togglePause,
		applyAmount, setApplyAmount, openOrder, backToOffer,
		payerRequired, payerReady, payerChoice, setPayerChoice,
		isOwner, isPayer, isReceiver, status, counterparty,
		canCancel, canDispute, canMarkPaid, canConfirmReceived, canRatePeer, myRating, canEditMyRating,
		canApply, statusMessage, peerStats, peerReviewsCount, isUserOnline,
		loading, txIdInput, setTxIdInput, showApplyConfirm, setShowApplyConfirm, edit, setEdit,
		confirmModal, closeConfirmModal, confirmModalAction,
		rateTarget, openRateSheet, closeRateSheet, submitRate,
		onRefresh, openPeerProfile, handleCancel, handleDispute, handleMarkPaid, handleConfirmReceived,
		handleApply, handleApplyConfirm, handleShareIntent, openEditModal, handleEdit,
	} = offer

	// «¿Desde qué cuenta vas a pagar?»: los métodos guardados de la moneda de la oferta (misma
	// caché que el librito de Retirar y P2PCreate), solo cuando el servidor pide la pregunta
	const paymentMethods = usePaymentMethodsQuery(payerRequired)
	const payerMethods = methodsForCoin(paymentMethods.data, rawP2p?.coin)

	// Comprobantes del trato (privados: nunca entran en la caché del detalle)
	const proofs = useP2PAttachments({
		p2p_uuid,
		order: chatOrder,
		enabled: canShowAttachments({ isFlexibleOverview, isPayer, isReceiver, status }),
		messageCount: chat.messages.length,
	})
	const markPaidReady = canSubmitMarkPaid({ txId: txIdInput, ownProofs: proofs.ownCount, proofReplaces: proofs.proofReplaces })
	// El comprobante lo manda quien paga el fiat
	const canAttachProof = proofs.canUpload && isPayer

	// Reportar · bloquear a la contraparte desde el menú ⋯ del chat (como el chat de la web).
	// El estado de bloqueo solo se pide con un trato en marcha (hay contraparte)
	const moderation = useUserModeration(counterparty ?? null, { enabled: !!counterparty && !!user })

	// Keyboard height tracking
	const { keyboardHeight, keyboardVisible } = useKeyboardHeight()

	// Aviso «paga solo a la tarjeta o al número del trato»: espejo de la web (p2pPayTarget)
	const payTarget = p2p && showPayTargetNotice({ isPayer, status, isFlexibleOverview }) ? payTargetNotice({ tick: p2p.coin, type: p2p.type }) : null

	// Título de la pantalla: moneda + monto + lado del trato, con la cuenta atrás de la
	// ventana de pago. Se setea solo cuando cambia uno de estos primitivos (el timer se
	// auto-tickea, no hay setOptions por segundo). Sin oferta va '' y nunca undefined:
	// un headerTitle undefined cae al nombre de la ruta y se leía «P2POffer»
	const windowExpiresAt = status === "processing" ? p2p?.payment_window_expires_at || null : null
	const header = p2p ? tradeHeaderModel(p2p, isOwner, isFlexibleOverview) : null
	const side = header?.side
	const headerAmount = header?.amount ?? ""
	const coinLogo = header?.coinLogo ?? null
	const coinName = header?.coinName ?? ""
	const paused = !!pause
	useLayoutEffect(() => {
		navigation.setOptions({
			headerTitleAlign: "center",
			headerTitle: side
				? () => <P2PHeaderTitle side={side} amount={headerAmount} coinLogo={coinLogo} coinName={coinName} status={status} expiresAt={windowExpiresAt} paused={paused} />
				: "",
		})
	}, [navigation, side, headerAmount, coinLogo, coinName, status, windowExpiresAt, paused])

	// Loading state check - only show loader if no cached data
	if (isLoading && !p2p) { return (<QPLoader />) }
	if (error) {
		return (
			<View style={containerStyles.subContainer}>
				{/* OJO: el hook solo guarda strings en `error` — los accesos .error/.message
				    son restos defensivos que nunca disparan; el cast preserva el runtime */}
				<QPEmptyState
					variant="card"
					icon="circle-exclamation"
					title={t('p2p.offer.loadFailed')}
					body={isBlockRestrictionError(error)
						? t('p2p.moderation.offerBlocked')
						: String((error as { error?: string, message?: string }).error || (error as { error?: string, message?: string }).message || error)}
					style={{ marginVertical: 8 }}
				/>
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<View style={[{ flex: 1 }, keyboardVisible && { paddingBottom: keyboardHeight }]}>
				<ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false} refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>} >

					{/* Una sola card arriba: la informativa (open/cancelled/revision) se
					    TRANSFORMA en la card de trade al aplicar — el swap anima la salida
					    de una y la entrada de la otra (también al revertir a open) */}
					{!isFlexibleOverview && (isPayer || isReceiver) && isTradeRoomStatus(status) ? (
						<Animated.View key="trade-progress" entering={reducedMotion ? undefined : FadeInDown.duration(300)} exiting={FadeOutUp.duration(180)}>
							<P2PTradeProgress
								p2p={p2p}
								status={status}
								isPayer={isPayer}
								isReceiver={isReceiver}
								counterparty={counterparty}
								canMarkPaid={canMarkPaid}
								txIdInput={txIdInput}
								setTxIdInput={setTxIdInput}
								proofReplaces={proofs.proofReplaces}
								txIdAccessory={canAttachProof ? <P2PProofPickers uploading={proofs.uploading} onPickImage={proofs.pickImage} onPickPdf={proofs.pickPdf} theme={theme} /> : null}
								txIdFooter={proofs.attachments.length > 0 ? <P2PProofRows attachments={proofs.attachments} openingUuid={proofs.openingUuid} onOpen={proofs.open} theme={theme} textStyles={textStyles} /> : null}
								theme={theme}
								textStyles={textStyles}
								containerStyles={containerStyles}
							/>
						</Animated.View>
					) : (
						p2p && (
							<Animated.View key="offer-header" entering={reducedMotion ? undefined : FadeIn.duration(200)} exiting={FadeOutUp.duration(180)}>
								<P2POfferItem offer={p2p} show_buttons={false} show_user={false} show_date expand_message show_range={!selectedOrder} style={{ marginVertical: 4, marginBottom: 4 }} />
							</Animated.View>
						)
					)}

					{/* Paga solo a la tarjeta o al número del trato (caso d9e161da): solo quien paga, en curso */}
					{payTarget ? (
						<QPNotice tone="warning" title={t(payTarget.titleKey)} style={PAY_TARGET_STYLE} testID="p2p-pay-target">
							{t(payTarget.messageKey)}
						</QPNotice>
					) : null}

					{/* Payment details + registered TX id (+ banner only for revision — the stepper covers the rest) */}
					<P2POfferDetailsCard p2p={p2p} statusMessage={status === "revision" ? statusMessage : null} theme={theme} textStyles={textStyles} containerStyles={containerStyles} />

					{/* Mientras se puede marcar pagado, los comprobantes viven junto al campo del ID */}
					{proofs.available && !canMarkPaid && (
						<P2PTradeAttachments
							attachments={proofs.attachments}
							canUpload={canAttachProof}
							isReceiver={isReceiver}
							status={status}
							uploading={proofs.uploading}
							openingUuid={proofs.openingUuid}
							onPickImage={proofs.pickImage}
							onPickPdf={proofs.pickPdf}
							onOpen={proofs.open}
							theme={theme}
							textStyles={textStyles}
							containerStyles={containerStyles}
						/>
					)}

					{isFlexibleOverview && rawP2p ? (
						/* Oferta por rango sin orden elegida: resumen + órdenes (cada una, su trade) */
						<>
							{!isOwner && rawP2p.User && (
								<P2PPeerRow
									targetUser={rawP2p.User}
									wrapStyle={[containerStyles.card, { marginVertical: 4, paddingVertical: 8, paddingHorizontal: 12 }]}
									peerStats={peerStats}
									peerReviewsCount={peerReviewsCount}
									isOnline={isUserOnline(rawP2p.User?.uuid)}
									onPress={openPeerProfile}
									theme={theme}
									textStyles={textStyles}
								/>
							)}
							{!isOwner && rawP2p.User?.p2p_message ? (
								<View style={[containerStyles.card, { marginVertical: 4 }]}>
									<View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
										<QPIcon name="file-lines" size={12} color={theme.colors.secondaryText} />
										<Text style={[textStyles.h7, { color: theme.colors.secondaryText, textTransform: "uppercase", letterSpacing: 0.5 }]}>{t('p2p.offer.advertiserTerms')}</Text>
									</View>
									<Text style={[textStyles.h6, { color: theme.colors.primaryText, lineHeight: scaleType(theme, 20) }]}>{rawP2p.User.p2p_message}</Text>
								</View>
							) : null}

							<P2PFlexibleOrders offer={rawP2p} isOwner={isOwner} currentUserUuid={user?.uuid} onOpenOrder={openOrder} onRateOrder={openRateSheet} theme={theme} textStyles={textStyles} containerStyles={containerStyles} />

							{isOwner && pause ? (
								<P2PPausedNotice pause={pause} hasLiveOrders={hasLiveOrders} theme={theme} textStyles={textStyles} />
							) : isOwner && status === "open" && !(rawP2p.Orders || []).length ? (
								<View style={{ flex: 1, paddingVertical: 12, alignItems: "center", justifyContent: "center" }}>
									<Text style={[textStyles.h6, { color: theme.colors.secondaryText, textAlign: "center" }]}>{t('p2p.flexible.searchingTakers')}</Text>
									<LottieView source={require("../../assets/lotties/searching.json")} autoPlay loop style={{ width: 250, height: 250 }} />
								</View>
							) : canApply ? (
								/* El monto a tomar vive aquí, a la vista (como en la web): el modal
								   de confirmación lo repite por si hay que ajustarlo antes de tomar */
								<View style={[containerStyles.card, { marginVertical: 4 }]}>
									<Text style={[textStyles.h6, { color: theme.colors.primaryText, marginBottom: 4 }]}>{t('p2p.flexible.applyQuestion')}</Text>
									<P2PFlexibleTakeForm
										offer={rawP2p}
										amount={applyAmount}
										setAmount={setApplyAmount}
										balance={Number(user?.balance ?? 0)}
										hint
										theme={theme}
										textStyles={textStyles}
									/>
								</View>
							) : null}
						</>
					) : status === "open" ? (
						isOwner ? (pause ? (
							<P2PPausedNotice pause={pause} theme={theme} textStyles={textStyles} />
						) : (
							<View style={{ flex: 1, paddingVertical: 12, alignItems: "center", justifyContent: "center" }}>
								<Text style={[textStyles.h6, { color: theme.colors.secondaryText, textAlign: "center" }]}>{t('p2p.offer.searchingPeer')}</Text>
								<LottieView source={require("../../assets/lotties/searching.json")} autoPlay loop style={{ width: 250, height: 250 }} />
							</View>
						)) : (
							<>
								{p2p?.User && (
									<P2PPeerRow
										targetUser={p2p.User}
										wrapStyle={[containerStyles.card, { marginVertical: 4, paddingVertical: 8, paddingHorizontal: 12 }]}
										peerStats={peerStats}
										peerReviewsCount={peerReviewsCount}
										isOnline={isUserOnline(p2p.User?.uuid)}
										onPress={openPeerProfile}
										theme={theme}
										textStyles={textStyles}
									/>
								)}

								{/* Advertiser terms (from their P2P settings) — read before applying */}
								{p2p?.User?.p2p_message ? (
									<View style={[containerStyles.card, { marginVertical: 4 }]}>
										<View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
											<QPIcon name="file-lines" size={14} color={theme.colors.secondaryText} />
											<Text style={[textStyles.kicker, { color: theme.colors.secondaryText }]}>{t('p2p.offer.advertiserTerms')}</Text>
										</View>
										<Text style={[textStyles.h6, { color: theme.colors.primaryText, lineHeight: scaleType(theme, 20) }]}>{p2p.User.p2p_message}</Text>
									</View>
								) : null}

								{!pausedLocked && (
									<View style={{ flex: 1, paddingVertical: 12, alignItems: "center", justifyContent: "center" }}>
										<Text style={[textStyles.h6, { color: theme.colors.secondaryText, textAlign: "center" }]}>{t('p2p.offer.applyQuestion')}</Text>
									</View>
								)}
							</>
						)
					) : (
						/* Trade activo: la contraparte inline; el chat vive en su propia
						   hoja (burbuja flotante abajo) para no estrangular la pantalla */
						counterparty && (
							<P2PPeerRow
								targetUser={counterparty}
								wrapStyle={[containerStyles.card, { marginVertical: 4, paddingVertical: 8, paddingHorizontal: 12 }]}
								peerStats={peerStats}
								peerReviewsCount={peerReviewsCount}
								isOnline={isUserOnline(counterparty?.uuid)}
								onPress={openPeerProfile}
								theme={theme}
								textStyles={textStyles}
							/>
						)
					)}

					{/* Quién paga el fiat (solo registro): justo encima de «Aplicar», que espera a la elección */}
					{payerRequired && (
						<P2PPayerCard methods={payerMethods} value={payerChoice} onChange={setPayerChoice} />
					)}

				</ScrollView>

				{/* Edit Offer Modal */}
				<P2PEditModal
					visible={edit.show}
					onClose={() => setEdit("show", false)}
					edit={edit}
					setEdit={setEdit}
					p2p={rawP2p}
					user={user}
					onSubmit={handleEdit}
					windowHeight={windowHeight}
					theme={theme}
					textStyles={textStyles}
					containerStyles={containerStyles}
				/>

				{/* Apply Confirmation Modal */}
				<P2PApplyModal
					visible={showApplyConfirm}
					onClose={() => setShowApplyConfirm(false)}
					onConfirm={handleApplyConfirm}
					loading={loading.apply}
					flexible={isFlexible && rawP2p ? { offer: rawP2p, amount: applyAmount, setAmount: setApplyAmount, balance: Number(user?.balance ?? 0) } : null}
					place={offerPlaceText(rawP2p ?? p2p)}
					payerName={payerRequired ? payerDisplayName(payerChoice, payerMethods, t('p2p.payer.savedFallback')) : null}
					theme={theme}
					textStyles={textStyles}
					containerStyles={containerStyles}
				/>

				{/* Trade-action confirmation (cancel / mark-paid / release) with explicit summary + warning */}
				<P2POfferConfirm
					action={confirmModal}
					onClose={closeConfirmModal}
					onConfirm={confirmModalAction}
					p2p={p2p}
					counterparty={counterparty}
					isOrder={!!selectedOrder}
					loading={loading}
				/>

				{/* Valoración del trato cerrado (oferta fija u orden por rango): crear se oculta si ya está
				    valorado (p. ej. lo trajo el refetch); editar abre precargada con mi valoración */}
				<P2PRateSheet
					target={rateTarget && (rateTarget.mode === "edit" || !rateTarget.rated) ? rateTarget : null}
					loading={loading.rate}
					onClose={closeRateSheet}
					onSubmit={submitRate}
					theme={theme}
					textStyles={textStyles}
					containerStyles={containerStyles}
				/>

				{/* Reportar · bloquear/desbloquear a la contraparte (desde el ⋯ de la hoja del chat) */}
				<P2PUserModerationSheet
					target={moderation.sheet}
					blocked={moderation.blocked}
					busy={moderation.busy}
					onClose={moderation.close}
					onReport={moderation.report}
					onBlock={moderation.block}
					onUnblock={moderation.unblock}
					theme={theme}
					textStyles={textStyles}
					containerStyles={containerStyles}
				/>

				{/* Burbuja flotante del chat + hoja del chat (badge de no leídos incluido) */}
				<P2POfferChatDock
					enabled={!!p2p && status !== "open" && !isFlexibleOverview}
					chat={chat}
					onMoreCounterparty={counterparty ? () => moderation.open("menu") : undefined}
					insets={insets}
					theme={theme}
					textStyles={textStyles}
					containerStyles={containerStyles}
					chatPanelProps={{
						user,
						counterparty,
						peerStats,
						peerReviewsCount,
						isUserOnline,
						openPeerProfile,
						messages: chat.messages,
						chatLoading: chat.chatLoading,
						chatError: chat.chatError,
						chatText: chat.chatText,
						setChatText: chat.setChatText,
						selectedImage: chat.selectedImage,
						setSelectedImage: chat.setSelectedImage,
						sendingImage: chat.sendingImage,
						showStickerPanel: chat.showStickerPanel,
						setShowStickerPanel: chat.setShowStickerPanel,
						visibleTimestamps: chat.visibleTimestamps,
						chatScrollRef: chat.chatScrollRef,
						messageAnimations: chat.messageAnimations,
						handleSendChat: chat.handleSendChat,
						handlePickImage: chat.handlePickImage,
						handleSendImage: chat.handleSendImage,
						handleSendSticker: chat.handleSendSticker,
						toggleTimestamp: chat.toggleTimestamp,
						onChatScrollBeginDrag: chat.onChatScrollBeginDrag,
						onChatScroll: chat.onChatScroll,
						onChatMomentumScrollEnd: chat.onChatMomentumScrollEnd,
						onChatContentSizeChange: chat.onChatContentSizeChange,
					}}
				/>

				{/* Action Buttons - Fixed at bottom */}
				<P2PActionBar
					p2p={p2p}
					isOwner={isOwner}
					isPayer={isPayer}
					isReceiver={isReceiver}
					canApply={canApply}
					applyBlocked={!payerReady}
					canCancel={canCancel}
					canMarkPaid={canMarkPaid}
					canConfirmReceived={canConfirmReceived}
					canRatePeer={canRatePeer}
					myRating={myRating?.rating ?? null}
					canEditRating={canEditMyRating}
					rateUsername={counterparty?.username ?? null}
					canDispute={canDispute}
					canBackToOffer={canBackToOffer}
					flexibleLocked={flexibleLocked}
					requirementsLocked={requirementsLocked}
					requirementsMissing={requirementsMissing}
					paused={paused}
					pausedLocked={pausedLocked}
					isOrder={!!selectedOrder}
					onDispute={handleDispute}
					onBackToOffer={backToOffer}
					loading={loading}
					markPaidReady={markPaidReady}
					onApply={handleApply}
					onCancel={handleCancel}
					onMarkPaid={handleMarkPaid}
					onConfirmReceived={handleConfirmReceived}
					onEdit={openEditModal}
					onShare={handleShareIntent}
					onTogglePause={togglePause}
					onRate={(stars) => openRateSheet(undefined, stars)}
					keyboardVisible={keyboardVisible}
					insets={insets}
					theme={theme}
					textStyles={textStyles}
					containerStyles={containerStyles}
				/>
			</View>
		</View>
	)
}

export default P2POffer
