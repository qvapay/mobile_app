import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react'
import type { ReactElement } from 'react'
import { View, Text, StyleSheet, ScrollView } from 'react-native'
import type { RefreshControlProps } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Async Storage
import AsyncStorage from '@react-native-async-storage/async-storage'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import { rowDivider, scaleType, useContainerStyles, useTextStyles } from '../../theme/themeUtils'

// Auth Context
import { useAuth } from '../../auth/AuthContext'

// API
import { transferApi } from '../../api/transferApi'
import { getApiBaseUrl } from '../../api/apiHost'

// PDF download
import { openAuthedFile } from '../../helpers/openAuthedFile'

// Helpers
import { getShortDateTime, statusText, getFirstChunk } from '../../helpers'
import { displayName } from '../../helpers/displayName'

// Routes
import { ROUTES } from '../../routes'

// Toast
import { toast } from 'sonner-native'
import QPButton from '../../ui/particles/QPButton'
import ProfileContainer from '../../ui/ProfileContainer'
import AppHeroContainer from '../../ui/AppHeroContainer'
import TransactionSticker from '../../ui/particles/TransactionSticker'

// Stickers
import { parseTransactionDescription } from '../../helpers/stickers'

// Lightning Address: cobros que entraron al saldo de sats
import { isSatsCreditDescription } from '../../helpers/lightningAddress'
import TransactionSkeleton from '../../ui/TransactionSkeleton'

// Pull-to-refresh
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'

// Detail UI + related cards
import QPCard from '../../ui/particles/QPCard'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import QPNotice from '../../ui/particles/QPNotice'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPSectionHeader from '../../ui/particles/QPSectionHeader'
import { QPStatusBadge } from '../../ui/particles/QPBadge'
import RelatedTransactionCards from './RelatedTransactionCards'
import { repeatTransferParams } from './repeatTransfer'
import QPFitText from '../../ui/particles/QPFitText'

// Tipos
import type { Transaction as TransactionModel, TxP2P, TxCart, TxService } from '../../types/domain'
import type { RootStackParamList } from '../../types/navigation'

/**
 * Relaciones en forma LISTA (PascalCase) que esta pantalla normaliza pero que
 * `types/domain.ts` aún no modela con ese nombre: `P2P` y `Cart` (el tipo solo
 * declara sus gemelas en minúscula) y `BuyedService`, tipado allí como `object`.
 * Se leen vía cast local, sin tocar el tipo compartido.
 */
type ListShapeExtras = { P2P?: TxP2P | null, Cart?: TxCart | null, BuyedService?: TxService | null }

// Cache key prefix for transactions
const TRANSACTION_CACHE_KEY = 'transaction_cache_'

// Normalize transaction data: list API returns PascalCase, detail API returns lowercase
const normalizeTransaction = (tx: TransactionModel): TransactionModel => ({
	...tx,
	user: tx.user ?? tx.User ?? null,
	paid_by: tx.paid_by ?? tx.PaidBy ?? null,
	app: tx.app ?? tx.App ?? null,
	wallet: tx.wallet ?? tx.Wallet ?? null,
	p2p: tx.p2p ?? (tx as ListShapeExtras).P2P ?? null,
	cart: tx.cart ?? (tx as ListShapeExtras).Cart ?? null,
	withdraw: tx.withdraw ?? tx.Withdraw ?? null,
	service: tx.service ?? (tx as ListShapeExtras).BuyedService ?? null,
})

type Props = NativeStackScreenProps<RootStackParamList, 'Transaction'>

/**
 * Transaction detail / receipt screen.
 * Accepts `route.params.transaction` (list-item shape, normalized from PascalCase),
 * rendered instantly, or just `uuid` (push tap / Lightning Address payment), shown
 * as a skeleton until the AsyncStorage cache or `GET /transaction/{uuid}` answers. Can download the PDF receipt via
 * `GET /transaction/{uuid}/pdf` (blob-util with the Keychain bearer token).
 * The header goes transparent when the counterparty's cover image is shown;
 * sticker descriptions (`:sticker:<name>`) render their animation.
 */
const Transaction = ({ route, navigation }: Props) => {

	// Dos entradas: la lista manda la transacción entera (se pinta al instante);
	// el toque de una push (o un cobro de la Lightning Address) manda solo `uuid`
	// y la pantalla la carga de la caché/servidor enseñando un esqueleto mientras
	const { transaction, uuid: uuidParam } = route.params ?? {}
	const uuid = transaction?.uuid ?? uuidParam ?? ''
	const [transactionDetails, setTransactionDetails] = useState<TransactionModel | null>(() => (transaction ? normalizeTransaction(transaction) : null))
	const [loading, setLoading] = useState(false)
	const [loadFailed, setLoadFailed] = useState(false)

	// Contexts
	const { t } = useTranslation()
	const { user } = useAuth()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const insets = useSafeAreaInsets()

	// Determine the other user early so we can configure the header
	const user_uuid_early = user?.uuid || ''
	const paid_by_uuid_early = transactionDetails?.paid_by?.uuid || ''
	const otherUserEarly = transactionDetails ? ((user_uuid_early === paid_by_uuid_early) ? transactionDetails.user : transactionDetails.paid_by) : null

	// Make header transparent when the profile header is shown (otherUser
	// exists). The route options in App.tsx already predict this from the nav
	// params so the first frame is correct; this layout effect (pre-paint) only
	// covers shapes the route-level guess can't see. Never flips back to opaque.
	// The white tint is only forced when a cover photo actually sits behind the
	// header — over the plain background the theme's default tint stays legible.
	useLayoutEffect(() => {
		if (otherUserEarly) {
			navigation.setOptions({
				headerTransparent: true,
				headerStyle: { backgroundColor: 'transparent' },
				// `cover_photo_url` viaja en el perfil extendido y no está en EmbeddedUser
				...((otherUserEarly as { cover_photo_url?: string | null }).cover_photo_url && { headerTintColor: theme.colors.almostWhite }),
			})
		}
	}, [otherUserEarly, navigation, theme])

	// Fetch transaction details from API and update cache
	const fetchTransaction = useCallback(async () => {
		if (!uuid) { setLoadFailed(true); return }
		const cacheKey = `${TRANSACTION_CACHE_KEY}${uuid}`
		setLoading(true)
		setLoadFailed(false)
		try {
			const response = await transferApi.getTransactionDetails(uuid)
			if (response.success) {
				// El endpoint envuelve la transacción en otro `data` (`{ data: {...} }`);
				// `transferApi` tipa el cuerpo como la transacción pelada
				const freshData = (response.data as unknown as { data: TransactionModel }).data
				if (freshData) {
					setTransactionDetails(normalizeTransaction(freshData))
					try {
						await AsyncStorage.setItem(cacheKey, JSON.stringify(freshData))
					} catch (cacheError) {
						// error caching transaction
					}
				} else { setLoadFailed(true) }
			} else { setLoadFailed(true) }
		} catch (error) {
			setLoadFailed(true)
		} finally { setLoading(false) }
	}, [uuid])

	// Load cached data first, then fetch fresh data from server
	useEffect(() => {
		let cancelled = false
		const loadCachedThenFetch = async () => {
			const cacheKey = `${TRANSACTION_CACHE_KEY}${uuid}`
			try {
				const cachedData = await AsyncStorage.getItem(cacheKey)
				if (cancelled) return
				if (cachedData) { setTransactionDetails(normalizeTransaction(JSON.parse(cachedData))) }
			} catch (error) {
				// error loading cached transaction
			}
			if (!cancelled) fetchTransaction()
		}
		loadCachedThenFetch()
		return () => { cancelled = true }
	}, [uuid, fetchTransaction])

	// Guarda de reentrada de la descarga del PDF (declarada antes del primer return: orden de hooks)
	const downloadingRef = useRef(false)

	// Sin transacción aún (llegada por `uuid`): esqueleto, o el error con reintento
	if (!transactionDetails) {
		return (
			<View style={[containerStyles.container, { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.smd }]}>
				{loadFailed && !loading ? (
					<QPEmptyState icon="circle-exclamation" title={t('transactions.detail.loadFailed')} onRetry={fetchTransaction} style={styles.loadFailed} />
				) : (
					<>
						<TransactionSkeleton index={0} totalItems={3} />
						<TransactionSkeleton index={1} totalItems={3} />
						<TransactionSkeleton index={2} totalItems={3} />
					</>
				)}
			</View>
		)
	}

	// Determine transaction type and colors
	const user_uuid = user?.uuid || ''
	const paid_by_uuid = transactionDetails.paid_by?.uuid || ''
	const isPaidByMe = user_uuid === paid_by_uuid
	const transactionSign = isPaidByMe ? '-' : '+'
	const transactionColor = isPaidByMe ? theme.colors.danger : theme.colors.successText

	// Get the other user (not the current user)
	const otherUser = isPaidByMe ? transactionDetails.user : transactionDetails.paid_by

	// «Repetir»: solo en una transferencia que YO envié a otro usuario; abre Send
	// relleno y el envío sigue pasando por SendConfirm + PIN. `push` y no
	// `navigate`: con un Send debajo en la pila, navigate volvería a él y sus
	// params iniciales no se leerían
	const repeatParams = repeatTransferParams(transactionDetails, user?.uuid, { isGold: !!user?.golden_check })
	const handleRepeat = () => { if (repeatParams) navigation.push(ROUTES.SEND, repeatParams) }
	const showDownload = !!((transactionDetails.user && transactionDetails.paid_by) || transactionDetails.withdraw)

	// Format amount
	// Los decimales del backend viajan como string o number (alias Decimal)
	const amountFloat = parseFloat(transactionDetails.amount as string)
	const amountFixed = amountFloat.toFixed(2)

	// Handle PDF download — `downloading` is a re-entrancy guard only (never shown in
	// the UI), so a ref prevents the whole detail screen re-rendering on each toggle.
	const handleDownloadPDF = async () => {
		if (downloadingRef.current) return
		downloadingRef.current = true
		try {

			const result = await openAuthedFile({
				url: `${getApiBaseUrl()}/transaction/${transactionDetails.uuid}/pdf`,
				fileName: `transaction-${transactionDetails.uuid}.pdf`,
				mime: 'application/pdf',
			})
			if (result === 'no-token') { toast.error(t('transactions.common.errorTitle'), { description: t('transactions.detail.toasts.tokenFailed') }) }
			else if (result === 'opened') { toast.success(t('transactions.detail.toasts.successTitle'), { description: t('transactions.detail.toasts.pdfDownloaded') }) }
			else { toast.error(t('transactions.common.errorTitle'), { description: t('transactions.detail.toasts.pdfFailed') }) }
		} catch (error) {
			toast.error(t('transactions.common.errorTitle'), { description: t('transactions.detail.toasts.pdfFailed') })
		} finally { downloadingRef.current = false }
	}

	return (
		<View style={containerStyles.container}>
			{/* Cast del refreshControl: `createHiddenRefreshControl` declara
			    `ReactElement` (props `unknown`) y ScrollView pide
			    `ReactElement<RefreshControlProps>` — el elemento ES un RefreshControl */}
			<ScrollView style={[styles.scrollView, { paddingHorizontal: theme.spacing.md }]} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} refreshControl={createHiddenRefreshControl(loading, fetchTransaction) as ReactElement<RefreshControlProps>} contentInsetAdjustmentBehavior="never">

				{/* Cabecera: el comercio si la transacción es de una App (como en la web);
				    si no, el perfil de la contraparte */}
				{transactionDetails.app
					? <AppHeroContainer app={transactionDetails.app} />
					: otherUser && <ProfileContainer user={otherUser} />}

				{/* Amount Section */}
				<View style={styles.amountSection}>
					<QPFitText style={[textStyles.amount, { color: transactionColor, fontSize: theme.typography.fontSize.display }]}>
						{transactionSign}${amountFixed}
					</QPFitText>
				</View>

				{/* Transaction Details Card */}
				<QPSectionHeader title={t('transactions.detail.detailsTitle')} style={{ marginBottom: theme.spacing.sm }} />

				<QPCard style={{ paddingVertical: theme.spacing.xs }}>

					<QPKeyValueRow label={t('transactions.detail.id')} value={getFirstChunk(transactionDetails.uuid)} copy={transactionDetails.uuid} />

					<QPKeyValueRow label={t('transactions.detail.amount')} value={`$${amountFixed}`} numeric />

					<QPKeyValueRow label={t('transactions.detail.status')}>
						<QPStatusBadge status={transactionDetails.status} label={statusText(transactionDetails.status)} />
					</QPKeyValueRow>

					{transactionDetails.description && (() => {
						const parsed = parseTransactionDescription(transactionDetails.description)
						return (
							<View style={[styles.noteRow, { paddingVertical: theme.spacing.smd, gap: theme.spacing.sm }, rowDivider(theme)]}>
								<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('transactions.detail.note')}</Text>
								{parsed.type === 'sticker' ? (
									<TransactionSticker name={parsed.sticker} size={96} />
								) : (
									<Text style={[textStyles.h6, { color: theme.colors.primaryText, lineHeight: scaleType(theme, 20) }]}>{transactionDetails.description}</Text>
								)}
							</View>
						)
					})()}

					{isSatsCreditDescription(transactionDetails.description) && (
						<QPNotice tone="warning" icon="bolt" size="sm" style={{ marginVertical: theme.spacing.sm }}>{t('transactions.detail.satsCreditNote')}</QPNotice>
					)}

					<QPKeyValueRow label={t('transactions.detail.date')} value={getShortDateTime(transactionDetails.created_at)} last />

				</QPCard>

				<RelatedTransactionCards t={transactionDetails} navigation={navigation} />

				{/* Action Buttons - repetir (transferencias enviadas) y el comprobante
				    (transferencias entre usuarios o retiros). marginTop auto + flexGrow en
				    el contentContainer: con espacio libre los botones bajan al fondo (con
				    safe area); con contenido largo fluyen normal. */}
				{(repeatParams || showDownload) && (
					<View style={[containerStyles.bottomButtonContainer, { marginTop: 'auto', paddingBottom: insets.bottom + theme.spacing.md }]}>
						{repeatParams && (
							<QPButton
								title={t('transactions.detail.repeat')}
								icon="repeat"
								onPress={handleRepeat}
								accessibilityLabel={otherUser ? t('transactions.detail.repeatA11y', { amount: repeatParams.send_amount, name: displayName(otherUser) }) : undefined}
								testID="transaction-repeat"
							/>
						)}
						{showDownload && (
							<QPButton
								title={t('transactions.detail.download')}
								icon="download"
								variant={repeatParams ? 'secondary' : undefined}
								onPress={handleDownloadPDF}
							/>
						)}
					</View>
				)}

			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	loadFailed: { flex: 1 },
	scrollView: {
		flex: 1,
	},
	scrollContent: {
		flexGrow: 1,
	},
	amountSection: {
		alignItems: 'center',
		paddingVertical: 20,
	},
	noteRow: {
		flexDirection: 'column',
		alignItems: 'flex-start',
	},
})

export default Transaction
