import { useEffect, useReducer, useRef, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, Linking } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { rowDivider, scaleType, tint, toneInk, useContainerStyles } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'

// API (deposit/withdraw — las lecturas viven en React Query)
import { savingApi } from '../../api/savingApi'
import { duplicateNotice, isDuplicateReplay, isNetworkFailure, safeRetryHint } from '../../helpers/idempotency'
import { useQueryClient } from '@tanstack/react-query'
import { trimToFirstPage } from '../../api/queryUtils'
import { useSavingsSummaryQuery } from '../../hooks/useSavingsSummaryQuery'
import { useSavingsMovementsQuery } from './cryptoQueries'
import { balanceAfterMove, debtPaymentMin, exceedsAmount, savingsDebt, savingsRejection, savingsVisible } from '../../helpers/savings'

// UI
import QPButton from '../../ui/particles/QPButton'
import QPLoader from '../../ui/particles/QPLoader'
import QPBalance from '../../ui/particles/QPBalance'
import QPCard from '../../ui/particles/QPCard'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPNotice from '../../ui/particles/QPNotice'
import QPSectionHeader from '../../ui/particles/QPSectionHeader'
import SavingsOperationModal from './SavingsOperationModal'
import type { SavingsOperation } from './SavingsOperationModal'
import { getSavingsTotals } from './savingsTotals'
import { useModalGate } from '../../ui/useModalGate'

// Icons
import QPIcon from '../../ui/particles/QPIcon'

// User context
import { useAuth } from '../../auth/AuthContext'

// Gate de KYC (solo el pago de la deuda: retirar no lo exige)
import useKycGate from '../../hooks/useKycGate'
import KycGateModal from '../../ui/KycGateModal'

// Toast
import { toast } from 'sonner-native'

// Routes
import { ROUTES } from '../../routes'

// Helpers
import { formatMoney, timeAgo } from '../../helpers'
import { parseAmountInput } from '../../helpers/amountInput'

// Tipos
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../types/navigation'
import type { Theme } from '../../theme/ThemeContext'
import type { SavingsMovement, SavingsSummary } from '../../types/domain'
import type { IconName } from '../../ui/icons/map'

type SavingsProps = NativeStackScreenProps<RootStackParamList, 'Savings'>

type ModalState = { open: boolean, type: SavingsOperation, amount: string, loading: boolean }

type ModalAction =
	| { type: 'open', modalType: SavingsOperation }
	| { type: 'close' }
	| { type: 'setAmount', amount: string }
	| { type: 'setLoading', loading: boolean }

// The pay-debt/withdraw modal is one piece of state: which operation, the amount, and its loading
// flag. Closing keeps the operation so the copy doesn't change while it fades out
const initialModal: ModalState = { open: false, type: 'withdraw', amount: '', loading: false }

function modalReducer(state: ModalState, action: ModalAction): ModalState {
	switch (action.type) {
		case 'open':
			return { open: true, type: action.modalType, amount: '', loading: false }
		case 'close':
			return { ...state, open: false }
		case 'setAmount':
			return { ...state, amount: action.amount }
		case 'setLoading':
			return { ...state, loading: action.loading }
		default:
			return state
	}
}

/**
 * Savings account screen. Savings takes no deposits (Dec 17, 2026), so what it offers
 * depends on the balance (rules in `helpers/savings`):
 * - positive: balance, history and "Withdraw" (no KYC: the backend doesn't ask for it);
 * - negative (admin-managed debt): "Pay debt", capped at what is owed, through `/saving/deposit`;
 * - zero: an empty state — an old link or push can still land here.
 * Moves go out from a centered card modal and refresh the savings summary and the main
 * balance; one that leaves the account at zero goes back to Home.
 */
const Savings = ({ route, navigation }: SavingsProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)
	const { user } = useAuth()

	// Resumen (query compartida con BalanceCard/Invest) + movimientos. El
	// summary de route.params pinta al instante mientras la query revalida
	const queryClient = useQueryClient()
	const summaryQuery = useSavingsSummaryQuery()
	const movementsQuery = useSavingsMovementsQuery(20)
	// `route.params.savings` está modelado como `Record<string, unknown>` en
	// types/navigation: es el mismo resumen que la query — cast local
	const savings = summaryQuery.data || (route.params?.savings as SavingsSummary | undefined) || null
	const transactions = movementsQuery.data || []
	const isLoading = !savings && summaryQuery.isPending

	// Modal state
	const [modal, dispatchModal] = useReducer(modalReducer, initialModal)
	const { open: modalOpen, type: modalType, amount: modalAmount, loading: modalLoading } = modal
	const modalGate = useModalGate(modalOpen)

	const checkingBalance = Number(user?.balance || 0)
	const savingsBalance = Number(savings?.balance || 0)
	const debt = savingsDebt(savings)
	const inDebt = debt > 0

	// Gate de KYC: el backend lo exige para depositar (pagar la deuda), no para retirar
	const { requireKyc, gateVisible, gateMessage, closeGate } = useKycGate()

	const openModal = (type: SavingsOperation) => {
		if (!requireKyc({ gated: type === 'deposit', message: t('crypto.savings.kycGateMessage') })) return
		dispatchModal({ type: 'open', modalType: type })
	}

	// Deep-action desde la botonera del Home ({ action: 'deposit'|'withdraw' }):
	// abre el modal correspondiente en cuanto hay resumen. `deposit` solo vale con
	// deuda y `withdraw` con saldo: un enlace viejo no abre lo que ya no existe
	const initialAction = route?.params?.action
	const hasSummary = savings != null
	useEffect(() => {
		if (!hasSummary) return
		if ((initialAction === 'deposit' && inDebt) || (initialAction === 'withdraw' && savingsBalance > 0)) { openModal(initialAction) }
	}, [initialAction, hasSummary]) // eslint-disable-line react-hooks/exhaustive-deps

	// La cuenta quedó en cero: al Home, cuando el modal ya se ha ido del todo (en iOS
	// desmontar un <Modal> a media salida lo deja zombi y bloquea todos los demás)
	const goHome = () => navigation.popTo(ROUTES.MAIN_STACK, { screen: ROUTES.HOME_SCREEN })
	const [settled, setSettled] = useState(false)
	useEffect(() => {
		if (settled && !modalOpen && !modalGate.mounted) goHome()
	}, [settled, modalOpen, modalGate.mounted]) // eslint-disable-line react-hooks/exhaustive-deps

	const available = modalType === 'deposit' ? Math.min(checkingBalance, debt) : savingsBalance
	const minAmount = modalType === 'deposit' ? debtPaymentMin(debt) : 1

	// Invalidar la raíz de ahorros refresca resumen y movimientos aquí y la página 2
	// del BalanceCard. La invalidación de ['home'] cubre el feed y ['home','profile']:
	// su efecto vuelca el perfil (y el saldo nuevo) en AuthContext
	const refreshAfterMove = () => {
		queryClient.invalidateQueries({ queryKey: ['savings'] })
		queryClient.invalidateQueries({ queryKey: ['home'] })
		// Recorte a página 1 antes de invalidar: cada lista infinita del
		// histórico refresca con UNA petición, no una por página cargada
		queryClient.setQueriesData({ queryKey: ['transactions'] }, trimToFirstPage)
		queryClient.invalidateQueries({ queryKey: ['transactions'] })
	}

	// Un solo movimiento a la vez. La clave de idempotencia la pone `savingApi` atada al importe:
	// repetir el MISMO movimiento tras un corte devuelve el original, no lo hace dos veces
	const movingRef = useRef(false)
	const handleModalSubmit = async () => {
		if (movingRef.current) return
		const amount = parseAmountInput(modalAmount)
		if (!amount || amount < minAmount) {
			toast.error(t('crypto.savings.toasts.minAmount', { amount: formatMoney(minAmount) }))
			return
		}
		if (modalType === 'deposit' && exceedsAmount(amount, debt)) {
			toast.error(t('crypto.savings.toasts.debtCap'))
			return
		}
		if (modalType === 'deposit' && exceedsAmount(amount, checkingBalance)) {
			toast.error(t('crypto.savings.toasts.insufficientBalance'))
			return
		}
		if (modalType === 'withdraw' && exceedsAmount(amount, savingsBalance)) {
			toast.error(t('crypto.savings.toasts.insufficientSavings'))
			return
		}

		movingRef.current = true
		dispatchModal({ type: 'setLoading', loading: true })
		try {
			const res = modalType === 'deposit'
				? await savingApi.deposit(amount)
				: await savingApi.withdraw(amount)
			if (res.success) {
				// Un movimiento que ya estaba hecho (su respuesta se perdió) no se celebra como
				// nuevo, y su saldo es el de entonces: ahí decide el resumen que se relee
				const left = isDuplicateReplay(res) ? null : balanceAfterMove(res.data)
				const emptied = left != null && !savingsVisible(left)
				if (isDuplicateReplay(res)) { toast.info(duplicateNotice()) }
				else if (modalType === 'withdraw') { toast.success(t('crypto.savings.toasts.withdrawDone')) }
				else { toast.success(emptied ? t('crypto.savings.toasts.debtPaid') : t('crypto.savings.toasts.debtPayment')) }
				dispatchModal({ type: 'close' })
				if (emptied) setSettled(true)
				refreshAfterMove()
			} else if (savingsRejection(res.details)) {
				// El resumen de la pantalla estaba viejo: la deuda es otra o ya no existe
				toast.error(savingsRejection(res.details) === 'closed' ? t('crypto.savings.closedTitle') : t('crypto.savings.toasts.debtCap'))
				dispatchModal({ type: 'close' })
				refreshAfterMove()
			} else if (isNetworkFailure(res)) {
				// Sin respuesta el movimiento pudo hacerse igual: reintentar va con la misma clave
				toast.error(`${res.error || t('crypto.savings.toasts.networkError')}. ${safeRetryHint()}`)
			} else {
				toast.error(res.error || t('crypto.savings.toasts.operationError'))
			}
		} catch (e) {
			toast.error((e as Error)?.message || t('crypto.savings.toasts.networkError'))
		} finally {
			movingRef.current = false
			dispatchModal({ type: 'setLoading', loading: false })
		}
	}

	if (isLoading) return <QPLoader />

	// Sin resumen no se sabe si hay saldo: se dice que falló, nunca «no tienes ahorros»
	if (!savings) {
		return (
			<View style={[containerStyles.subContainer, styles.centered]}>
				<QPEmptyState icon="vault" title={t('api.saving.summaryLoadFailed')} onRetry={() => { summaryQuery.refetch() }} />
			</View>
		)
	}

	const { rate, totalDeposited, totalWithdrawn, totalEarned, hasHistory } = getSavingsTotals(savings)

	const operationModal = (
		<SavingsOperationModal
			gate={modalGate}
			operation={modalType}
			amount={modalAmount}
			loading={modalLoading}
			available={available}
			minAmount={minAmount}
			onChangeAmount={(amount) => dispatchModal({ type: 'setAmount', amount })}
			onClose={() => dispatchModal({ type: 'close' })}
			onSubmit={handleModalSubmit}
		/>
	)

	if (!savingsVisible(savingsBalance)) {
		return (
			<View style={containerStyles.subContainer}>
				<View style={styles.centered}>
					<QPEmptyState
						icon="vault"
						title={t('crypto.savings.emptyTitle')}
						body={t('crypto.savings.closedTitle')}
						action={<QPButton title={t('crypto.savings.goHome')} onPress={goHome} size="sm" style={styles.goHome} testID="savings-go-home" />}
					/>
				</View>
				{/* Tras retirar todo, el modal aún puede estar saliendo */}
				{operationModal}
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView
				style={styles.scroll}
				contentContainerStyle={styles.scrollContent}
				showsVerticalScrollIndicator={false}
			>
				<QPNotice tone={inDebt ? 'warning' : 'info'} title={t('crypto.savings.closedTitle')} testID="savings-closed-notice">
					{inDebt ? t('crypto.savings.closedDebtBody') : t('crypto.savings.closedBody')}
				</QPNotice>

				{/* Hero */}
				<View style={styles.hero}>
					<View style={[styles.heroIcon, { backgroundColor: tint(theme, 'primary') }]}>
						<QPIcon name="vault" size={24} color={theme.colors.primaryInk} />
					</View>
					{/* Mismo particle que el BalanceCard del Home: símbolo gris menor,
					    cifras en negro/blanco (o danger si hay deuda — QPBalance lo
					    detecta por el prefijo "-") */}
					<QPBalance amount={savingsBalance} fontSize={theme.typography.fontSize.display} theme={theme} style={styles.heroBalance} />
					<Text style={[styles.heroRate, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.regular }]}>
						<Text style={{ color: theme.colors.successText, fontFamily: theme.typography.fontFamily.semiBold }}>{rate}%</Text> {t('crypto.common.perYear')}
					</Text>
				</View>

				{/* Action buttons */}
				<View style={styles.buttonsRow}>
					{/* Mismo lenguaje que las pills del morph del BalanceCard:
					    squircle, 56 de alto y el verde del servicio de ahorro */}
					{inDebt && (
						<QPButton
							title={t('crypto.savings.payDebt')}
							icon="arrow-down"
							onPress={() => openModal('deposit')}
							variant="success"
							style={styles.actionButton}
						/>
					)}
					<QPButton
						title={t('crypto.common.withdraw')}
						icon="arrow-up"
						onPress={() => openModal('withdraw')}
						variant="success"
						disabled={inDebt}
						style={styles.actionButton}
					/>
				</View>

				{/* Stats */}
				{hasHistory && (
					<QPCard style={styles.statsCard}>
						<QPKeyValueRow label={t('crypto.savings.totalDeposited')} value={`$${totalDeposited}`} numeric />
						<QPKeyValueRow label={t('crypto.savings.totalWithdrawn')} value={`$${totalWithdrawn}`} numeric />
						<QPKeyValueRow label={t('crypto.savings.earnings')} value={`$${totalEarned}`} tone="success" numeric last />
					</QPCard>
				)}

				{/* Separator */}
				<View style={[styles.separator, { borderBottomColor: theme.colors.line }]} />

				{/* Activity */}
				<QPSectionHeader title={t('crypto.savings.activity')} style={styles.sectionTitle} />
				{transactions.length > 0 ? (
					<QPCard style={styles.activityCard}>
						{transactions.map((tx, index) => (
							<ActivityRow key={tx.id} tx={tx} theme={theme} isLast={index === transactions.length - 1} />
						))}
					</QPCard>
				) : (
					<QPEmptyState icon="clock-rotate-left" title={t('crypto.savings.emptyActivity')} />
				)}

				{/* Separator */}
				<View style={[styles.separator, { borderBottomColor: theme.colors.line }]} />

				{/* Disclaimer */}
				<View style={styles.disclaimer}>
					<QPIcon name="shield-halved" size={20} color={theme.colors.tertiaryText} />
					<Text style={[styles.disclaimerText, { color: theme.colors.tertiaryText, fontSize: theme.typography.fontSize.xs, lineHeight: scaleType(theme, 18), fontFamily: theme.typography.fontFamily.regular }]}>
						{t('crypto.savings.disclaimer')}
					</Text>
					<Text
						style={[styles.disclaimerLink, { color: theme.colors.primaryInk, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.medium }]}
						onPress={() => Linking.openURL(ROUTES.TERMS_AND_CONDITIONS)}
					>
						{t('crypto.savings.termsOfService')}
					</Text>
				</View>
			</ScrollView>

			{operationModal}

			{/* `useKycGate` entrega `string | null` y el modal declara `string | undefined`: cast local */}
			<KycGateModal visible={gateVisible} message={gateMessage as string | undefined} onClose={closeGate} />
		</View>
	)
}

// Las etiquetas son claves i18n resueltas en render (constante de módulo). El backend
// manda `withdraw`; `withdrawal` se queda por las respuestas viejas. `admin_debit` es el
// cargo que crea una deuda
const WITHDRAW_TX = { icon: 'arrow-up', tone: 'warning', labelKey: 'crypto.savings.txTypes.withdrawal', positive: false } as const
const txConfig: Record<string, { icon: IconName, tone: Tone, labelKey: string, positive: boolean }> = {
	deposit: { icon: 'arrow-down', tone: 'success', labelKey: 'crypto.savings.txTypes.deposit', positive: true },
	withdraw: WITHDRAW_TX,
	withdrawal: WITHDRAW_TX,
	roundup: { icon: 'arrow-down', tone: 'success', labelKey: 'crypto.savings.txTypes.roundup', positive: true },
	earning: { icon: 'coins', tone: 'primary', labelKey: 'crypto.savings.txTypes.earning', positive: true },
	admin_debit: { icon: 'arrow-up', tone: 'warning', labelKey: 'crypto.savings.txTypes.adminDebit', positive: false },
}

const ActivityRow = ({ tx, theme, isLast }: { tx: SavingsMovement, theme: Theme, isLast: boolean }) => {
	const { t } = useTranslation()
	const config = txConfig[tx.type] || txConfig.deposit
	const isPositive = config.positive
	const sign = isPositive ? '+' : '-'

	return (
		<View style={[styles.activityRow, rowDivider(theme, isLast)]}>
			<View style={[styles.activityIcon, { backgroundColor: tint(theme, config.tone) }]}>
				<QPIcon name={config.icon} size={14} color={toneInk(theme, config.tone)} />
			</View>
			<View style={styles.activityInfo}>
				<Text style={[styles.activityLabel, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.medium }]}>{tx.description || t(config.labelKey)}</Text>
				<Text style={[styles.activityDate, { color: theme.colors.tertiaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular }]}>{timeAgo(tx.createdAt)}</Text>
			</View>
			<Text style={[styles.activityAmount, { color: isPositive ? theme.colors.successText : theme.colors.primaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.semiBold }]}>
				{sign}${Math.abs(tx.amount).toFixed(2)}
			</Text>
		</View>
	)
}

const styles = StyleSheet.create({
	scroll: {
		flex: 1,
	},
	scrollContent: {
		paddingBottom: 40,
	},
	centered: {
		flex: 1,
		justifyContent: 'center',
	},
	goHome: {
		width: 'auto',
		paddingHorizontal: 20,
	},
	// Hero
	hero: {
		alignItems: 'center',
		paddingTop: 20,
		paddingBottom: 24,
	},
	heroIcon: {
		width: 48,
		height: 48,
		borderRadius: 24,
		justifyContent: 'center',
		alignItems: 'center',
		marginBottom: 16,
	},
	// QPBalance trae el alto/margen del keypad — aquí el héroe es más compacto
	heroBalance: {
		height: 'auto',
		marginBottom: 4,
	},
	heroRate: {},
	// Buttons
	buttonsRow: {
		flexDirection: 'row',
		gap: 12,
		marginBottom: 20,
	},
	// QPButton xl = squircle de 56 (la botonera del Home)
	actionButton: {
		flex: 1,
		marginVertical: 0,
	},
	// Stats
	statsCard: {
		paddingVertical: 4,
		marginBottom: 8,
	},
	// Separator
	separator: {
		borderBottomWidth: StyleSheet.hairlineWidth,
		marginVertical: 16,
	},
	// Activity
	sectionTitle: {
		marginBottom: 16,
	},
	activityCard: {
		paddingVertical: 4,
		marginBottom: 8,
	},
	activityRow: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingVertical: 12,
		gap: 12,
	},
	activityIcon: {
		width: 34,
		height: 34,
		borderRadius: 17,
		justifyContent: 'center',
		alignItems: 'center',
	},
	activityInfo: {
		flex: 1,
		gap: 2,
	},
	activityLabel: {},
	activityDate: {},
	activityAmount: {},
	// Disclaimer
	disclaimer: {
		alignItems: 'center',
		paddingVertical: 8,
		gap: 8,
	},
	disclaimerText: {
		textAlign: 'center',
		paddingHorizontal: 16,
	},
	disclaimerLink: {},
})

export default Savings
