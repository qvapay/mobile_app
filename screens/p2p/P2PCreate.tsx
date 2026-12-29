import { useState, useEffect, useMemo, useReducer, useRef } from "react"
import type { ScrollViewInstance } from "react-native"
import { useTranslation } from "react-i18next"

// Theme
import { useTheme } from "../../theme/ThemeContext"
import { createTextStyles, createContainerStyles } from "../../theme/themeUtils"

// UI
import QPKeyboardView from "../../ui/QPKeyboardView"
import QPButton from "../../ui/particles/QPButton"
import QPCoinPicker from "../../ui/QPCoinPicker"
import P2PCreateForm from "./P2PCreateForm"
import SavedMethodsModal from "../../ui/SavedMethodsModal"
import P2PRequirementsGate from "./P2PRequirementsGate"
import useCipGate from "../../hooks/useCipGate"
import CipRequiredNotice from "../../ui/CipRequiredNotice"
import P2PPayerCard from "./P2PPayerCard"
import { usePaymentMethodsQuery } from "../../hooks/usePaymentMethodsQuery"
import { EMPTY_PAYER, payerApplies, payerChoiceComplete, payerPayload } from "./p2pPayer"
import type { PayerChoice } from "./p2pPayer"
import { missingP2PRequirements } from "./p2pRequirements"
import { checkCreateRange } from "./p2pFlexible"
import { resetForCoin } from "./p2pCreateRate"
import type { RateField } from "./p2pCreateRate"
import { EMPTY_REQUIREMENTS, P2P_MESSAGE_MAX, requirementsPayload } from "./p2pApplicantRequirements"
import type { ApplicantRequirements } from "./p2pApplicantRequirements"

// Toast
import { toast } from "sonner-native"

// API & Helpers
import useCoins from "../../hooks/useCoins"
import p2pApi from "../../api/p2pApi"
import { userApi } from "../../api/userApi"

// Idempotencia: clave estable por intento — un reintento tras timeout no duplica la oferta
import { makeIdempotencyKey, callWithDuplicateRetry, isNetworkFailure, safeRetryHint } from "../../helpers/idempotency"
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey'

// User context
import { useAuth } from "../../auth/AuthContext"

// Routes
import { ROUTES } from "../../routes"

import type { NativeStackScreenProps } from "@react-navigation/native-stack"
import type { RootStackParamList } from "../../types/navigation"
import type { Coin, CoinWorkingField, P2POffer } from "../../types/domain"
import { detailsToForm, methodsForCoin, unwrapMethodsPayload } from "../withdraw/paymentMethodDetails"
import { cashPlaceKeys, catalogCashPlace } from "./p2pCashPlace"
import type { SavedPaymentMethod } from "../withdraw/paymentMethodDetails"

/** Estado del formulario de creación (montos como string: son inputs). */
export type P2PCreateFormState = {
	type: "buy" | "sell"
	amount: string
	receive: string
	/** Tasa «1 QUSD = X moneda» (solo de la UI: el servidor recibe `amount` y `receive`). */
	rate: string
	/** Cuáles de los tres números tecleó la persona (los otros se calculan, ver p2pCreateRate). */
	rateTyped: RateField[]
	message: string
	advancedOpen: boolean
	onlyVIP: boolean
	privateOffer: boolean
	/** Por rango (KYC): cada contraparte toma una parte entre `orderMin` y `orderMax`. */
	flexible: boolean
	orderMin: string
	orderMax: string
	/** Requisitos para quien aplique (valores cerrados, ver p2pApplicantRequirements). */
	requirements: ApplicantRequirements
}

/** Setter por campo del formulario, atado al tipo de cada uno. */
export type SetP2PCreateField = <K extends keyof P2PCreateFormState>(field: K, value: P2PCreateFormState[K]) => void

/** Slice del selector de moneda. */
type CoinState = { availableCoins: Coin[], selectedCoin: Coin | null, showCoinPicker: boolean }

/** Slice del picker de métodos guardados. */
type SavedState = { showSavedMethods: boolean, savedMethods: SavedPaymentMethod[], savedMethodsLoading: boolean }

/** Acción genérica del reducer de campo, atada a las claves del slice que gobierna. */
type SetFieldAction<S> = { [K in keyof S]: { type: "set", field: K, value: S[K] } }[keyof S]

const keyFromFieldName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
const normalizeNumber = (val: string) => val.replace(",", ".")

// Generic field setter for the related-state slices below
function setFieldReducer<S extends object>(state: S, action: SetFieldAction<S>): S {
	switch (action.type) {
		case "set":
			return { ...state, [action.field]: action.value }
		default:
			return state
	}
}

/**
 * Form to publish a new P2P buy/sell offer (`POST /p2p/create`).
 * Coins come from `useCoins('p2p')` (caché compartida); the selected coin's
 * `working_data` JSON drives the dynamic payment-details fields (same pattern as
 * Withdraw), which can be pre-filled from saved payment methods
 * (`GET /user/payment-methods`). Gated by `user.p2p_enabled` (P2PRequirementsGate);
 * on 201 it navigates straight to the created offer (P2POffer).
 */
const P2PCreate = ({ navigation }: NativeStackScreenProps<RootStackParamList, 'P2PCreate'>) => {

	// Idioma activo
	const { t } = useTranslation()

	// User context
	const { user } = useAuth()

	// Theme
	const { theme } = useTheme()
	const { coins: coinCatalog, isLoading: loadingCoins } = useCoins('p2p')
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)

	// Offer form
	const scrollRef = useRef<ScrollViewInstance>(null)
	const [form, dispatchForm] = useReducer(setFieldReducer<P2PCreateFormState>, { type: "buy", amount: "", receive: "", rate: "", rateTyped: [], message: "", advancedOpen: false, onlyVIP: false, privateOffer: false, flexible: false, orderMin: "", orderMax: "", requirements: EMPTY_REQUIREMENTS } as P2PCreateFormState)
	const { type, amount, receive, message, onlyVIP, privateOffer, flexible, orderMin, orderMax, requirements } = form
	// Crear por rango exige KYC (403 FLEXIBLE_NOT_ENABLED si no; antes era solo VIP). En
	// la práctica siempre se cumple: el gate del P2P ya pide KYC para llegar aquí
	const canCreateFlexible = !!user?.kyc
	const setFormField: SetP2PCreateField = (field, value) => dispatchForm({ type: "set", field, value } as SetFieldAction<P2PCreateFormState>)

	// Coins selector (same-named setters keep call sites unchanged)
	const [coin, dispatchCoin] = useReducer(setFieldReducer<CoinState>, { availableCoins: [], selectedCoin: null, showCoinPicker: false } as CoinState)
	const { availableCoins, selectedCoin, showCoinPicker } = coin
	const setAvailableCoins = (value: Coin[]) => dispatchCoin({ type: "set", field: "availableCoins", value })
	const setSelectedCoin = (value: Coin | null) => dispatchCoin({ type: "set", field: "selectedCoin", value })
	const setShowCoinPicker = (value: boolean) => dispatchCoin({ type: "set", field: "showCoinPicker", value })

	// Saved payment methods picker
	const [saved, dispatchSaved] = useReducer(setFieldReducer<SavedState>, { showSavedMethods: false, savedMethods: [], savedMethodsLoading: false } as SavedState)
	const { showSavedMethods, savedMethods, savedMethodsLoading } = saved
	const setShowSavedMethods = (value: boolean) => dispatchSaved({ type: "set", field: "showSavedMethods", value })
	const setSavedMethods = (value: SavedPaymentMethod[]) => dispatchSaved({ type: "set", field: "savedMethods", value })
	const setSavedMethodsLoading = (value: boolean) => dispatchSaved({ type: "set", field: "savedMethodsLoading", value })

	const [isSending, setIsSending] = useState(false)
	const [workingForm, setWorkingForm] = useState<Record<string, string>>({})
	// El `!` es solo de tipos: la pantalla vive tras el gate de sesión iniciada
	// Los mismos cuatro requisitos que gatean el mercado: /p2p/create los vuelve
	// a comprobar, así que sin esto el formulario se rellena para nada. Se deriva
	// del perfil en cada render: quien completa un paso desde el gate y vuelve
	// tiene que encontrarse el formulario, no el gate congelado del montaje
	const p2pEnabled = useMemo(() => missingP2PRequirements(user!).length === 0, [user])

	// Clave de idempotencia del intento: sobrevive a timeouts, 5xx y toques
	// repetidos — solo rota tras éxito confirmado (evita ofertas dobles y el
	// doble débito de las ofertas sell)
	const idempotencyKeyRef = useIdempotencyKey()

	// Vender saldo exige la ficha CIP completa (403 CIP_REQUIRED); comprar no
	const cipGate = useCipGate("p2p_sell", { enabled: type === "sell" })

	// «¿Desde qué cuenta vas a pagar?»: publicar una COMPRA es pagar el fiat. Solo registro; lo
	// pide el servidor (`user.p2p_payer`) y la app espera a la elección (ver p2pPayer.ts)
	const [payer, setPayer] = useState<PayerChoice>(EMPTY_PAYER)
	const payerRequired = payerApplies(user, { action: "create", offerType: type, tick: selectedCoin?.tick })
	const payerMissing = payerRequired && !payerChoiceComplete(payer)
	const paymentMethods = usePaymentMethodsQuery(payerRequired)
	const payerMethods = useMemo(() => methodsForCoin(paymentMethods.data, selectedCoin?.tick), [paymentMethods.data, selectedCoin])
	// Otra moneda u otro lado: la cuenta elegida ya no vale
	useEffect(() => { setPayer(EMPTY_PAYER) }, [type, selectedCoin?.tick])

	// Button label derived from type + amount
	// `amount` es el string del input y se compara con 0 por coerción (JS lo hace
	// numérico): los casts preservan esa comparación tal cual, sin envolver en Number()
	const buttonText = type === "buy"
		? t('p2p.create.buyButton', { amount: (amount as unknown as number) > 0 ? "$" + amount : "" })
		: t('p2p.create.sellButton', { amount: (amount as unknown as number) > 0 ? "$" + amount : "" })

	// Catálogo desde la caché compartida (useCoins): sin espera al abrir
	useEffect(() => {
		if (coinCatalog.length) setAvailableCoins(coinCatalog)
	}, [coinCatalog])

	// Handle coin selection
	const handleCoinSelect = (selected: Coin) => {
		// La tasa y lo recibido van en la moneda de antes: con otra no significan nada
		if (selectedCoin && selectedCoin.tick !== selected.tick) {
			const next = resetForCoin(amount)
			setFormField("rate", next.rate)
			setFormField("receive", next.receive)
			setFormField("rateTyped", next.typed)
		}
		setSelectedCoin(selected)
		setShowCoinPicker(false)
		setWorkingForm({})
	}

	// Working data parsing (same logic as Withdraw)
	const workingFields = useMemo<CoinWorkingField[]>(() => {
		if (!selectedCoin || !selectedCoin.working_data) { return [] }
		try {
			const raw = typeof selectedCoin.working_data === "string" ? JSON.parse(selectedCoin.working_data) : selectedCoin.working_data
			if (Array.isArray(raw)) { return raw }
			return []
		} catch (e) { return [] }
	}, [selectedCoin])

	// Efectivo (USD/CUP/EUR CASH): provincia y municipio se eligen del catálogo del país
	const cashPlace = useMemo(() => cashPlaceKeys(selectedCoin?.tick, workingFields), [selectedCoin, workingFields])

	// Handle publish
	const handlePublish = async () => {

		if (type !== "buy" && type !== "sell") {
			toast.error(t('p2p.create.toasts.incompleteTitle'), { description: t('p2p.create.toasts.selectOption') })
			return
		}

		if (!selectedCoin) {
			toast.error(t('p2p.create.toasts.incompleteTitle'), { description: t('p2p.create.toasts.selectCoin') })
			return
		}

		// Basic validation
		if (!amount || !receive) {
			toast.error(t('p2p.create.toasts.incompleteTitle'), { description: t('p2p.create.toasts.completeAmounts') })
			return
		}
		const amt = parseFloat(normalizeNumber(amount))
		const rcv = parseFloat(normalizeNumber(receive))
		if (isNaN(amt) || isNaN(rcv) || amt <= 0 || rcv <= 0) {
			toast.error(t('p2p.create.toasts.invalidAmountsTitle'), { description: t('p2p.create.toasts.invalidAmountsBody') })
			return
		}
		// Working data required if coin has fields
		// Por rango: 0 < mínimo ≤ máximo ≤ total
		let range: { order_min: number, order_max: number } | null = null
		if (flexible && canCreateFlexible) {
			const check = checkCreateRange(amt, orderMin, orderMax)
			if (!check.ok) {
				toast.error(t('p2p.flexible.create.invalidTitle'), { description: t(`p2p.flexible.errors.${check.reason}`) })
				return
			}
			range = { order_min: check.order_min, order_max: check.order_max }
		}

		if (payerMissing) return // el botón ya está apagado; la tarjeta dice qué falta

		if (selectedCoin && workingFields.length > 0) {
			const allFilled = workingFields.every((field) => {
				const key = keyFromFieldName(field.name)
				const value = (workingForm[key] ?? "").toString().trim()
				return value.length > 0
			})
			if (!allFilled) {
				toast.error(t('p2p.create.toasts.missingDataTitle'), { description: t('p2p.create.toasts.missingDataBody') })
				return
			}
		}

		try {

			setIsSending(true)

			const detailsArray = workingFields.length > 0 ? workingFields.map((field) => ({ name: field.name, value: (workingForm[keyFromFieldName(field.name)] ?? "").toString().trim() })) : []
			const reqs = requirementsPayload(requirements)
			const payerBody = payerRequired ? payerPayload(payer) : null
			const payload = {
				type,
				coin: selectedCoin?.tick,
				amount: amt,
				receive: rcv,
				details: detailsArray,
				only_vip: onlyVIP ? 1 : 0,
				private: privateOffer ? 1 : 0,
				// El backend ignora el mensaje de quien no es GOLD; no se manda lo que no se ve
				message: user?.golden_check ? message.trim().slice(0, P2P_MESSAGE_MAX) : "",
				...(Object.keys(reqs).length ? { requirements: reqs } : {}),
				...(range ? { offer_kind: "flexible", ...range } : {}),
				...(payerBody ? { payer: payerBody } : {}),
				idempotency_key: idempotencyKeyRef.current,
			}
			// Ante el 409 "en proceso" se espera y reintenta una vez con la MISMA clave
			const res = await callWithDuplicateRetry(() => p2pApi.create(payload))

			if (res.success) {
				idempotencyKeyRef.current = makeIdempotencyKey()
				toast.success(t('p2p.create.toasts.successTitle'), {
					description: res.data?.duplicate
						? t('p2p.create.toasts.createdDuplicate')
						: t('p2p.create.toasts.created'),
				})
				// OJO: el backend envuelve la oferta creada en `{ p2p }`, pero p2pApi.create
				// la tipa como la oferta PELADA — cast local, sin tocar el tipo compartido
				navigation.navigate(ROUTES.P2P_OFFER_SCREEN, { p2p_uuid: (res.data as unknown as { p2p: P2POffer }).p2p.uuid })
			} else if (isNetworkFailure(res)) {
				toast.error(t('p2p.create.toasts.networkError'), { description: `${res.error || t('errors.network')}. ${safeRetryHint()}` })
			} else if (cipGate.handleRejection(res.details)) {
				// Faltan datos de la cuenta: el aviso lleva a Datos personales
			} else if ((res.details as { code?: string } | undefined)?.code === "FLEXIBLE_NOT_ENABLED") {
				toast.error(t('p2p.flexible.kycOnlyTitle'), { description: t('p2p.flexible.kycOnlyBody') })
			} else if ((res.details as { code?: string } | undefined)?.code === "FLEXIBLE_OFFER_EXISTS") {
				// Una oferta por rango viva por moneda y lado: la prosa del servidor ya lo explica
				toast.error(t('p2p.flexible.create.existsTitle'), { description: res.error })
			} else {
				const errMsg = res?.error || t('p2p.create.toasts.createFailedFallback')
				toast.error(t('p2p.create.toasts.createErrorTitle'), { description: errMsg })
			}

		} catch (err) {
			toast.error(t('p2p.create.toasts.createErrorTitle'), { description: (err as Error).message })
		} finally { setIsSending(false) }
	}

	// Handle launch saved payment methods
	const lauchSavedPaymentMethods = () => {
		if (!selectedCoin) {
			toast.error(t('p2p.create.toasts.selectCoinFirst'))
			return
		}
		setSavedMethodsLoading(true)
		userApi.getPaymentMethods()
			.then((res) => {
				if (res.success) {
					setSavedMethods(methodsForCoin(unwrapMethodsPayload(res.data), selectedCoin.tick))
					setShowSavedMethods(true)
				} else { toast.error(res.error || t('p2p.create.toasts.methodsLoadFailed')) }
			})
			.catch((e: Error) => { toast.error(e.message || t('p2p.create.toasts.networkError')) })
			.finally(() => setSavedMethodsLoading(false))
	}

	// Apply saved method into working form (misma lógica que la edición en Ajustes)
	const handleSelectSavedMethod = (method: SavedPaymentMethod) => {
		try {
			const next = detailsToForm(method?.details ?? method?.Details, workingFields)
			if (cashPlace) {
				// Un método guardado a mano («Habana», «10 de octubre») llega con los nombres del
				// catálogo; lo que no se reconoce queda vacío y se elige en el selector
				const place = catalogCashPlace({ province: next[cashPlace.provinceKey], municipality: next[cashPlace.municipalityKey] })
				next[cashPlace.provinceKey] = place.province
				next[cashPlace.municipalityKey] = place.municipality
			}
			setWorkingForm(next)
			setShowSavedMethods(false)
		} catch (e) { toast.error((e as Error).message || t('p2p.create.toasts.methodApplyFailed')) }
	}

	if (!p2pEnabled) {
		return <P2PRequirementsGate user={user!} navigation={navigation} theme={theme} textStyles={textStyles} containerStyles={containerStyles} />
	}

	return (
		<>
			<QPKeyboardView
				scrollViewRef={scrollRef}
				actions={
					<QPButton
						title={buttonText}
						onPress={handlePublish}
						// Publicar una venta bloquea el saldo que se vende
						hold={type === 'sell'}
						disabled={selectedCoin === null || amount === "" || receive === "" || isSending || cipGate.blocking || payerMissing}
						loading={isSending}
						variant={type === "buy" ? "success" : "danger"}
					/>
				}
			>
				<CipRequiredNotice requirement={cipGate.requirement} action="p2p_sell" onPress={cipGate.openCip} />
				<P2PCreateForm
					form={form}
					onField={setFormField}
					selectedCoin={selectedCoin}
					workingFields={workingFields}
					workingForm={workingForm}
					onChangeWorkingField={(key, value) => setWorkingForm((prev) => ({ ...prev, [key]: value }))}
					cashPlace={cashPlace}
					onOpenCoinPicker={() => setShowCoinPicker(true)}
					onLaunchSavedMethods={lauchSavedPaymentMethods}
					canCreateFlexible={canCreateFlexible}
					onRevealAdvanced={(y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true })}
					user={user!}
					theme={theme}
					textStyles={textStyles}
					containerStyles={containerStyles}
				/>
				{/* Quién paga el fiat (solo registro): justo encima del botón de publicar */}
				{payerRequired && (
					<P2PPayerCard methods={payerMethods} value={payer} onChange={setPayer} />
				)}
			</QPKeyboardView>

			{/* Coin Picker Modal */}
			<QPCoinPicker
				visible={showCoinPicker}
				onClose={() => setShowCoinPicker(false)}
				onSelect={handleCoinSelect}
				coins={availableCoins}
				selectedCoin={selectedCoin}
				isLoading={loadingCoins}
				showFees={false}
				recentKey="qp_recent_p2p_create_coins"
				defaultCoins={[
					{ tick: 'BANK_CUP', label: 'CUP' },
					{ tick: 'BANK_MLC', label: 'MLC' },
					{ tick: 'CLASICA', label: 'Clásica' },
				]}
			/>

			{/* Saved Payment Methods Modal */}
			<SavedMethodsModal
				visible={showSavedMethods}
				onClose={() => setShowSavedMethods(false)}
				loading={savedMethodsLoading}
				methods={savedMethods}
				onSelect={handleSelectSavedMethod}
				onManage={() => { setShowSavedMethods(false); navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.PAYMENT_METHODS, initial: false }) }}
				theme={theme}
				textStyles={textStyles}
			/>
		</>
	)
}

export default P2PCreate
