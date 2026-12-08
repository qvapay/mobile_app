import { useState, useRef, useEffect, useEffectEvent, useReducer } from 'react'
import { View, type ScrollViewInstance } from 'react-native'
import { useTranslation } from 'react-i18next'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { usePreventRemove } from '@react-navigation/native'

// i18n en call time para los toasts disparados dentro de efectos (usar el `t`
// del hook ahí obligaría a re-correr el fetch del destinatario al cambiar idioma)
import i18n from '../../i18n'

// Context and Theme
import { useAuth } from '../../auth/AuthContext'
import { useTheme } from '../../theme/ThemeContext'
import { createTextStyles, createContainerStyles } from '../../theme/themeUtils'

// UI Particles
import PinConfirmStep from './PinConfirmStep'
import QPButton from '../../ui/particles/QPButton'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPKeyboardView from '../../ui/QPKeyboardView'
import TransferSummaryCards from './TransferSummaryCards'
import usePinEntry from '../../hooks/usePinEntry'

// Gate de KYC (envíos >= $500)
import useKycGate, { KYC_TRANSFER_THRESHOLD } from '../../hooks/useKycGate'
import KycGateModal from '../../ui/KycGateModal'

// Certificación OFAC (destinatario nacional cubano)
import useOfacGate from '../../hooks/useOfacGate'
import { useOfacChecks } from '../../hooks/useOfacQueries'
import OfacAttestationModal from '../../ui/OfacAttestationModal'
import { isAttestationRequiredError } from '../../helpers/ofacCompliance'
import type { OfacCompliancePayload } from '../../helpers/ofacCompliance'

// API
import { userApi } from '../../api/userApi'
import { transferApi } from '../../api/transferApi'
import { withdrawApi } from '../../api/withdrawApi'

// Routes
import { ROUTES } from '../../routes'

// Toast
import { toast } from 'sonner-native'

// Online Status
import { useOnlineStatus } from '../../hooks/OnlineStatusContext'

// Nearby session — payment ack to the chargee's radar (no-op outside NearbyPay)
import { getActiveSession } from '../../nearby/session'

// Idempotencia: la clave va atada a los datos del envío (destinatario, importe,
// concepto), no a la pantalla — salir y volver con el mismo envío sin confirmar
// reutiliza la clave, y solo un 2xx la suelta
import { runIdempotent, retryOnNetworkFailure, isDuplicateReplay, isNetworkFailure } from '../../helpers/idempotency'

// Tope de cada reintento tras un fallo de red: al servidor le basta con 1–2 s, y si la
// red sigue caída no tiene sentido hacer esperar otros 20 s por intento
const RETRY_TIMEOUT_MS = 12000

// Tipos
import type { SendCarouselUser } from './sendQueries'
import type { RootStackParamList } from '../../types/navigation'

/** Flags del sub-flujo de PIN/OTP. */
type PinFlowState = { showPinStep: boolean, sendingPin: boolean }

/** Acción del setter genérico: escribe `value` en `field` del slice. */
type FieldAction<S> = { type: 'set', field: keyof S, value: S[keyof S] }

// PIN/OTP entry sub-flow state — one cohesive unit
function pinFlowReducer(state: PinFlowState, action: FieldAction<PinFlowState>): PinFlowState {
	switch (action.type) {
		case 'set':
			return { ...state, [action.field]: action.value }
		default:
			return state
	}
}
const initialPinFlow: PinFlowState = { showPinStep: false, sendingPin: false }

type Props = NativeStackScreenProps<RootStackParamList, 'SendConfirm'>

/**
 * Transfer confirmation: shows recipient + amount, then a PIN/OTP step before sending.
 * Route params: `send_amount`, `user_uuid` and optional `description` (may be a sticker).
 * Resolves the recipient via `userApi.searchUser`, requests the emailed 4-digit PIN
 * through `withdrawApi.requestPin` (or accepts a 6-digit TOTP when 2FA is enrolled),
 * and executes the transfer with `POST /transaction/transfer`.
 * On success it navigates to SendSuccess with the transfer summary.
 */
const SendConfirm = ({ navigation, route }: Props) => {

	// Contexts
	const { t } = useTranslation()
	const { user } = useAuth()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	// Params from route
	const { send_amount, user_uuid, description = '' } = route.params || {}

	// Gate de KYC — intercepta antes del paso de PIN
	const { requireKyc, gateVisible, gateMessage, closeGate } = useKycGate()

	// Gate OFAC — el backend dice si el destinatario es nacional cubano (solo el booleano)
	const { requireAttestation, modalProps: ofacModalProps } = useOfacGate()
	const complianceRef = useRef<OfacCompliancePayload | null>(null)

	// Online status
	const { trackUsers, untrackUsers, isUserOnline } = useOnlineStatus()

	// States
	const [recipientUser, setRecipientUser] = useState<SendCarouselUser | null>(null)
	const [isLoading, setIsLoading] = useState(false)
	const [isLoadingUser, setIsLoadingUser] = useState(true)

	// PIN/OTP flow flags (same-named setters keep every call site unchanged)
	const [pinFlow, dispatchPin] = useReducer(pinFlowReducer, initialPinFlow)
	const { showPinStep, sendingPin } = pinFlow
	const setShowPinStep = (value: boolean) => dispatchPin({ type: 'set', field: 'showPinStep', value })
	const setSendingPin = (value: boolean) => dispatchPin({ type: 'set', field: 'sendingPin', value })

	// PIN/OTP state (entered code, method toggle, code length) — box mechanics live in QPCodeInput
	const { pin, setPin, twoFactorMethod, codeLength, codeInputRef, handleMethodToggle } = usePinEntry()

	const hasOTP = !!user?.two_factor_secret
	const scrollViewRef = useRef<ScrollViewInstance | null>(null)

	// Un envío a la vez: el envío automático al completar el PIN y el toque en
	// «Confirmar» llegaban a mandar dos peticiones antes del re-render de isLoading
	const inFlightRef = useRef(false)
	// El envío terminó bien y la pantalla se va: el bloqueo de salida no aplica
	const leavingRef = useRef(false)

	// Mientras sale la petición no se puede dejar la pantalla: volver a entrar con
	// el envío aún sin respuesta era la vía de un segundo envío
	usePreventRemove(isLoading, ({ data }) => {
		if (leavingRef.current) { navigation.dispatch(data.action); return }
		toast(t('transactions.sendConfirm.toasts.sendingInProgress'))
	})

	// ¿Destinatario nacional cubano? Se precarga al resolver el destinatario y se
	// confirma al tocar Continuar (fail-closed: si falla, se pide la certificación)
	const { resolveTransferRequired, prefetchTransfer } = useOfacChecks()
	const [checkingOfac, setCheckingOfac] = useState(false)
	useEffect(() => { if (recipientUser?.uuid) prefetchTransfer(recipientUser.uuid) }, [recipientUser?.uuid, prefetchTransfer])

	// Track recipient for online status
	useEffect(() => {
		const id = recipientUser?.uuid
		if (id) trackUsers(id)
		return () => { if (id) untrackUsers(id) }
	}, [recipientUser?.uuid, trackUsers, untrackUsers])

	// Fetch recipient user data
	useEffect(() => {
		let cancelled = false
		const fetchRecipientUser = async () => {
			if (!user_uuid) {
				setIsLoadingUser(false)
				return
			}
			try {
				setIsLoadingUser(true)
				const result = await userApi.searchUser(user_uuid)
				if (cancelled) return
				// `searchUser` tipa el cuerpo como unknown: el endpoint devuelve la lista de perfiles
				if (result.success && (result.data as SendCarouselUser[]).length > 0) {
					setRecipientUser((result.data as SendCarouselUser[])[0])
				} else {
					toast.error(i18n.t('transactions.common.errorTitle'), { description: i18n.t('transactions.sendConfirm.recipientNotFound') })
					navigation.goBack()
				}
			} catch (error) {
				if (cancelled) return
				toast.error(i18n.t('transactions.common.errorTitle'), { description: i18n.t('transactions.sendConfirm.toasts.recipientLoadFailed') })
				navigation.goBack()
			} finally { if (!cancelled) setIsLoadingUser(false) }
		}
		fetchRecipientUser()
		return () => { cancelled = true }
	}, [user_uuid, navigation])

	// Request PIN via email
	const handleRequestPin = async () => {
		try {
			setSendingPin(true)
			const result = await withdrawApi.requestPin()
			if (result.success) {
				toast.success(t('transactions.sendConfirm.toasts.pinSentTitle'), { description: t('transactions.sendConfirm.toasts.pinSentBody') })
			} else {
				toast.error(result.error || t('transactions.sendConfirm.toasts.pinSendFailed'))
			}
		} catch (error) {
			toast.error(t('transactions.sendConfirm.toasts.pinRequestFailed'))
		} finally { setSendingPin(false) }
	}

	// Auto-submit when all digits entered (Effect Event: reads the latest
	// handler/flags without re-running the effect on every state change)
	const onPinComplete = useEffectEvent(() => {
		if (pin.length === codeLength && !isLoading) {
			executeTransaction()
		}
	})
	useEffect(() => { onPinComplete() }, [pin])

	// Auto-scroll to PIN section when it appears
	useEffect(() => {
		if (!showPinStep) return
		const timer = setTimeout(() => {
			scrollViewRef.current?.scrollToEnd({ animated: true })
			codeInputRef.current?.focus(0)
		}, 100)
		return () => clearTimeout(timer)
	}, [showPinStep, codeInputRef])

	// Re-scroll al enfocar una cajita: el teclado encoge el viewport y taparía el input
	const handlePinBoxFocus = () => {
		setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100)
	}

	// Execute the actual transaction
	const executeTransaction = async () => {

		if (!pin || pin.length !== codeLength) {
			toast.error(twoFactorMethod === 'pin' ? t('transactions.sendConfirm.toasts.enterPin4') : t('transactions.sendConfirm.toasts.enterOtp6'))
			return
		}

		if (inFlightRef.current) return
		inFlightRef.current = true

		try {
			setIsLoading(true)
			// El render corta antes con `if (!recipientUser)`, pero el estrechamiento
			// no alcanza a este handler (se define arriba del guard)
			const to = recipientUser!.uuid
			// Ante el 409 "en proceso" o un 429 se espera y reintenta una vez con la MISMA clave.
			// Ante un fallo de red (la respuesta no llegó) se repite en silencio con la misma clave:
			// el servidor devuelve el envío si ya se hizo (`duplicate: true`) o lo hace si no llegó
			let retried = false
			const result = await runIdempotent('transfer', { to, amount: String(send_amount), description }, async (idempotencyKey) => {
				const run = await retryOnNetworkFailure((attempt) => transferApi.transferMoney({
					amount: send_amount,
					description: description,
					to,
					pin: pin,
					idempotencyKey,
					compliance: complianceRef.current,
					timeoutMs: attempt > 0 ? RETRY_TIMEOUT_MS : undefined,
				}), { onRetry: (attempt) => { if (attempt === 1) { toast(t('transactions.sendConfirm.toasts.confirmingSend')) } } })
				if (run.retried) { retried = true }
				return run.result
			})

			if (result.success) {
				complianceRef.current = null
				// El backend devuelve el uuid en `transaction` (la tx entera en versiones viejas)
				const sent = result.data as { transaction?: unknown, uuid?: string } | undefined
				const txUuid = typeof sent?.transaction === 'string' ? sent.transaction : sent?.uuid
				getActiveSession()?.notifyPaymentSent({ toUuid: to, amount: send_amount, txUuid })
				// Nada queda armado: ni el PIN ni su paso
				setPin('')
				setShowPinStep(false)
				leavingRef.current = true
				// replace: SendConfirm sale de la pila y el atrás del éxito no puede volver
				// a ella. `amount`/`recipient` son params muertos (SendSuccess solo lee
				// `description` y `duplicate`), modelados en navigation.ts tal cual viajan
				// Un `duplicate` tras el reintento silencioso es ESTE envío, que llegó aunque su
				// respuesta se perdiera: se celebra como uno normal, no como «ya se había hecho»
				navigation.replace(ROUTES.SEND_SUCCESS, { amount: send_amount, recipient: recipientUser as Record<string, unknown>, description: description, duplicate: isDuplicateReplay(result) && !retried })
			} else if (isAttestationRequiredError((result.details as { code?: unknown } | undefined)?.code)) {
				// El backend exige la certificación: vuelta a Continuar ⇒ modal
				complianceRef.current = null
				setShowPinStep(false)
				setPin('')
				toast.error(t('transactions.common.errorTitle'), { description: result.error || t('transactions.sendConfirm.toasts.attestationRequired') })
			} else if (isNetworkFailure(result)) {
				// Ni los reintentos tuvieron respuesta: no sabemos si salió. Nunca «falló»
				toast.error(t('transactions.sendConfirm.toasts.unconfirmedTitle'), { description: t('transactions.sendConfirm.toasts.unconfirmedBody') })
			} else {
				toast.error(t('transactions.sendConfirm.toasts.transactionErrorTitle'), { description: result.error || t('transactions.sendConfirm.toasts.transactionFailed') })
			}
		} catch (error) {
			toast.error(t('transactions.common.errorTitle'), { description: (error as Error).message || t('transactions.sendConfirm.toasts.unexpectedError') })
		} finally {
			inFlightRef.current = false
			setIsLoading(false)
		}
	}

	// Loading state — global loading bar handles the indicator
	if (isLoadingUser) { return <View style={containerStyles.subContainer} /> }

	// Show error if no recipient user found
	if (!recipientUser) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'center' }]}>
				<QPEmptyState
					icon="user-slash"
					title={t('transactions.sendConfirm.userNotFound')}
					body={t('transactions.sendConfirm.recipientNotFound')}
					action={<QPButton title={t('common.actions.back')} onPress={() => navigation.goBack()} variant="secondary" size="lg" />}
				/>
			</View>
		)
	}

	return (
		<QPKeyboardView
			scrollViewRef={scrollViewRef}
			actionsContainerStyle={{ flexDirection: 'row', gap: 8 }}
			actions={
				<>
					<QPButton
						title=""
						onPress={() => navigation.goBack()}
						disabled={isLoading}
						variant="danger"
						style={{ width: 56, paddingHorizontal: 0 }}
						icon="xmark"
						accessibilityLabel={t('common.actions.cancel')}
					/>

					{showPinStep ? (
						<QPButton
							title={t('transactions.sendConfirm.confirmSend')}
							onPress={executeTransaction}
							hold
							loading={isLoading}
							disabled={isLoading || !pin || pin.length < codeLength}
							style={{ flex: 1 }}
							icon="check"
						/>
					) : (
						// El PIN se envía solo al teclear el último dígito: el gesto que compromete el
						// dinero es este, el que lo abre
						<QPButton
							title={t('common.actions.continue')}
							hold
							onPress={async () => {
								// Gate preventivo: el backend rechaza envíos >= $500 sin KYC
								if (!requireKyc({
									gated: Number(send_amount) >= KYC_TRANSFER_THRESHOLD,
									message: t('transactions.sendConfirm.kycGateMessage', { amount: KYC_TRANSFER_THRESHOLD }),
								})) return
								const openPinStep = () => { setShowPinStep(true); setPin('') }
								complianceRef.current = null
								setCheckingOfac(true)
								const required = await resolveTransferRequired(recipientUser.uuid)
								setCheckingOfac(false)
								if (!requireAttestation(
									{ required, scope: 'cuba_value', context: 'transfer' },
									payload => { complianceRef.current = payload; openPinStep() },
								)) return
								openPinStep()
							}}
							loading={checkingOfac}
							disabled={checkingOfac}
							style={{ flex: 1 }}
							icon="arrow-right"
						/>
					)}
				</>
			}
		>

			<View>

				<TransferSummaryCards
					recipientUser={recipientUser}
					sendAmount={send_amount}
					description={description}
					isUserOnline={isUserOnline}
					theme={theme}
					textStyles={textStyles}
					containerStyles={containerStyles}
				/>

				{/* PIN/OTP Step */}
				{showPinStep && (
					<PinConfirmStep
						pin={pin}
						onChangePin={setPin}
						codeLength={codeLength}
						twoFactorMethod={twoFactorMethod}
						hasOTP={hasOTP}
						sendingPin={sendingPin}
						onMethodToggle={handleMethodToggle}
						onRequestPin={handleRequestPin}
						onBoxFocus={handlePinBoxFocus}
						codeInputRef={codeInputRef}
						theme={theme}
						textStyles={textStyles}
						containerStyles={containerStyles}
					/>
				)}

			</View>

			{/* useKycGate expone `string | null` y el modal declara `string | undefined`
			    (mismo cast que ui/ActionButtons) */}
			<KycGateModal visible={gateVisible} message={gateMessage as string | undefined} onClose={closeGate} />
			<OfacAttestationModal {...ofacModalProps} />

		</QPKeyboardView>
	)
}

export default SendConfirm
