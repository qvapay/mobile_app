import { Alert, type TextInputInstance } from 'react-native'
/**
 * Máquina de estados del alta de cuenta: posición del wizard, formulario,
 * códigos de verificación, la sesión SILENCIOSA que se abre al verificar el
 * email y los handlers de cada paso (registro, PIN de email, teléfono por
 * Telegram, KYC nativo, push y cierre de sesión).
 *
 * Se extrajo de `Register.tsx` (cuerpo de ~410 líneas, de las que ~250 eran
 * esto) para que la pantalla se quede con la composición de los pasos, que ya
 * viven en `register/RegisterSteps.tsx`.
 *
 * Invariante clave preservada: la sesión abierta con el PIN del correo NO
 * flipea `isAuthenticated` — el token va al Keychain y `completeSession()`
 * cierra el flow al final.
 */

import { usePreventRemove } from '@react-navigation/native'
import { useState, useRef, useEffect, useEffectEvent, useReducer } from 'react'
import { useTranslation } from 'react-i18next'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { Me } from '../../../types/domain'

// Routes
import { ROUTES } from '../../../routes'

// Auth Context
import { useAuth } from '../../AuthContext'
import usePinCountdown from '../../hooks/usePinCountdown'

// API — el wizard autentica en silencio tras verificar el email y solo
// completa la sesión (flip de isAuthenticated) al final del flow
import { authApi } from '../../../api/authApi'
import { userApi } from '../../../api/userApi'
import { setAuthToken } from '../../../api/client'

// Step transitions (direction-aware, shared with Onboard)
import useStepTransitions from '../../../hooks/useStepTransitions'

// Push notifications (permiso del sistema + flags de prompts)
import usePushPrompt from '../../../hooks/usePushPrompt'

// Flujo de verificación de identidad nativo (SDK embebido, fallback a navegador)
import useKycVerification, { KYC_USER_PATCH } from '../../../hooks/useKycVerification'
import { markKycOnHold } from '../../../hooks/useKycPrompt'

// Atribución de instalación (Android Install Referrer): código del referidor
// y source de adquisición capturados en el primer arranque
import { getStoredAttribution, mapSourceToEnum } from '../../../helpers/installReferrer'
import type { InstallAttribution } from '../../../helpers/installReferrer'

import type { StepKey } from './RegisterSteps'

// Por dónde salió el código del teléfono (Telegram, WhatsApp o el de antes)
import { phoneCodeChannel } from '../../../helpers/phoneCodeChannel'

// Países (dial code para el paso del código de teléfono)
import { countries } from '../../../labels/countries'

// Registro a medias: si Android mata la app mientras el usuario está en el
// correo, al volver se le ofrece confirmar la cuenta desde Login
import { savePendingRegistration, clearPendingRegistration, readPendingRegistration, isPendingEmail } from '../../pendingRegistration'

// Notifications
import { toast } from 'sonner-native'

// El backend no manda código para el correo repetido, solo esta prosa (es/en)
const EMAIL_IN_USE_RE = /ya est[áa] en uso|already (in use|registered|taken)/i

// Un dato por pantalla, estilo fintech: el orden es el del flow
export const STEPS: readonly StepKey[] = ['name', 'email', 'password', 'emailPin', 'phone', 'phoneCode', 'kyc', 'push']

// Email validation
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Campos de alta de cuenta: un único form lógico repartido entre pasos. */
type RegisterForm = {
	name: string
	lastname: string
	email: string
	password: string
	invite: string
	phone: string
	country: string
}

type RegisterFormAction = { type: 'set', field: string, value: string }

// The account-creation fields are one logical form
const initialForm: RegisterForm = { name: '', lastname: '', email: '', password: '', invite: '', phone: '', country: 'CU' }

function formReducer(state: RegisterForm, action: RegisterFormAction): RegisterForm {
	switch (action.type) {
		case 'set':
			return { ...state, [action.field]: action.value } as RegisterForm
		default:
			return state
	}
}

/**
 * Wizard de alta de cuenta: estado, validación derivada y handlers.
 *
 * @param navigation - Navegación del stack (salida a Login y fin del flow).
 * @returns Paso actual, formulario, banderas de UI y las acciones de cada paso.
 */
export default function useRegisterFlow(navigation: NativeStackNavigationProp<RootStackParamList, 'Register'>) {

	// Idioma activo
	const { t } = useTranslation()

	// Auth Context
	const { register, clearError, completeSession } = useAuth()

	// Verificación de identidad nativa (paso kyc del wizard)
	const { launchKyc } = useKycVerification()

	// Wizard position + direction-aware transitions
	const [step, setStep] = useState(0)
	const { direction, makeStepEnter } = useStepTransitions()
	const stepKey = STEPS[step]

	// Form state
	const [form, dispatch] = useReducer(formReducer, initialForm)
	const { name, lastname, email, password, invite, phone, country } = form
	const setField = (field: string) => (value: string) => dispatch({ type: 'set', field, value })

	// Verification codes (email PIN + Telegram phone code)
	const [emailPin, setEmailPin] = useState('')
	const [phoneCode, setPhoneCode] = useState('')

	// UI state
	const [isLoading, setIsLoading] = useState(false)
	const [finishing, setFinishing] = useState(false)
	const [showInvite, setShowInvite] = useState(false)
	// El usuario ya abrió la sesión de Didit en el navegador — el primario del
	// paso KYC pasa de "Verificar identidad" a "Continuar"
	const [kycOpened, setKycOpened] = useState(false)

	// La sesión silenciosa (accessToken + me) vive aquí entre la verificación del
	// email y el final del flow — nunca se renderiza
	const sessionRef = useRef<{ accessToken: string, me: Me } | null>(null)
	const verifyingRef = useRef(false)
	const finishingRef = useRef(false)
	// Lo que el KYC del paso adelantó del perfil: se funde en la sesión al terminar.
	// Aún no hay usuario al que aplicarlo (updateUser no hace nada sin él), y el
	// `me` de la sesión es de ANTES de verificar, así que sin esto la aprobación
	// se perdía hasta el siguiente /user/extended
	const kycPatchRef = useRef<Partial<Me> | null>(null)
	const lastnameInputRef = useRef<TextInputInstance | null>(null)

	// Atribución de instalación: si el referrer de Play trajo un código de
	// invitación, se aplica solo (visible para el usuario); el utm_source viaja
	// como `source` al crear la cuenta
	const attributionRef = useRef<InstallAttribution | null>(null)
	useEffect(() => {
		let cancelled = false;
		(async () => {
			const attribution = await getStoredAttribution()
			if (cancelled || !attribution) return
			attributionRef.current = attribution
			if (attribution.invite) {
				dispatch({ type: 'set', field: 'invite', value: attribution.invite })
				setShowInvite(true)
			}
		})()
		return () => { cancelled = true }
	}, [])

	// Resend countdown for the phone code
	const { label: countdownLabel, isDisabled: resendDisabled, start: startCountdown } = usePinCountdown()

	// Push notifications — si el permiso ya está concedido el paso se omite
	const { isPushEnabled, enablePush, dismissOnboardPrompt } = usePushPrompt()

	// Derived validation
	const nameValid = name.trim().length >= 2 && lastname.trim().length >= 2
	const emailValid = EMAIL_REGEX.test(email.trim())
	const passwordRules = [
		{ ok: password.length >= 8 && password.length <= 20, label: t('auth.register.password.rules.length') },
		{ ok: /[A-Z]/.test(password) && /[a-z]/.test(password), label: t('auth.register.password.rules.cases') },
		{ ok: /\d/.test(password), label: t('auth.register.password.rules.number') },
		{ ok: /[!@#$%^&*(),.?":{}|<>]/.test(password), label: t('auth.register.password.rules.special') },
	]
	const passwordValid = passwordRules.every(r => r.ok)
	const countryData = countries.find(c => c.code === country)

	// Navegación interna del wizard
	const goTo = (index: number) => {
		direction.value = index > step ? 1 : -1
		setStep(index)
	}

	// El chevron nativo del header (y el swipe/hardware back) navega DENTRO del
	// wizard: email/password retroceden un paso, phoneCode vuelve al teléfono y
	// phone (ya autenticado) entra a la app. En name se permite salir; en emailPin
	// la cuenta ya existe, así que salir se confirma y explica cómo terminarla.
	// beforeRemove + preventDefault desincroniza el stack en native-stack (la
	// pantalla ya salió nativamente) — usePreventRemove bloquea el pop nativo.
	// finishing libera el bloqueo para que el flip a MainStack pueda desmontar la pantalla
	const backIntercepted = !finishing && ['email', 'password', 'emailPin', 'phone', 'phoneCode', 'kyc', 'push'].includes(stepKey)
	usePreventRemove(backIntercepted, ({ data }) => {
		if (stepKey === 'emailPin') {
			Alert.alert(t('auth.register.leaveEmailPin.title'), t('auth.register.leaveEmailPin.body'), [
				{ text: t('auth.register.leaveEmailPin.stay'), style: 'cancel' },
				{ text: t('auth.register.leaveEmailPin.leave'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
			])
		}
		else if (stepKey === 'email' || stepKey === 'password') goTo(step - 1)
		else if (stepKey === 'phone') goToKycStep()
		else if (stepKey === 'phoneCode') goTo(STEPS.indexOf('phone'))
		else if (stepKey === 'kyc') goToPushOrFinish()
		else if (stepKey === 'push') finish()
	})

	// Atrás visible del split-button (además del chevron del header) — solo en
	// los pasos donde retroceder es realmente retroceder: email/password vuelven
	// un paso y phoneCode vuelve al teléfono. En emailPin ya no hay vuelta atrás
	// (la cuenta existe) y en phone/push el "atrás" del header es en realidad
	// avanzar, así que el slot queda cerrado
	const canGoBack = ['email', 'password', 'phoneCode'].includes(stepKey)
	const wizardBack = () => {
		if (stepKey === 'phoneCode') goTo(STEPS.indexOf('phone'))
		else if (canGoBack) goTo(step - 1)
	}

	// Crear la cuenta (fin del tramo de datos)
	const handleRegister = async () => {
		try {
			clearError()
			setIsLoading(true)
			const result = await register({
				name: name.trim(),
				lastname: lastname.trim(),
				email: email.trim(),
				password,
				invite: invite.trim() || undefined,
				source: mapSourceToEnum(attributionRef.current?.utmSource),
				terms: true
			})
			if (result.success) {
				savePendingRegistration(email.trim())
				// El alta ya mandó un código: «Reenviar» espera su minuto
				startCountdown(60)
				goTo(STEPS.indexOf('emailPin'))
			} else {
				const message = result.error || t('auth.register.toasts.registerFailed')
				// Correo ya registrado: lo normal es que sea su propia cuenta a medias
				// (la app se cerró en el paso del código). Se le lleva a confirmarla
				const inUse = EMAIL_IN_USE_RE.test(String(message)) || isPendingEmail(await readPendingRegistration(), email)
				if (inUse) {
					toast.error(message, {
						description: t('auth.register.toasts.emailInUseHint'),
						action: { label: t('auth.register.toasts.emailInUseAction'), onClick: () => navigation.navigate(ROUTES.LOGIN_SCREEN, { email: email.trim() }) },
					})
				} else {
					toast.error(message)
				}
			}
		} catch (err) {
			toast.error(t('auth.register.toasts.connectionError'))
		} finally { setIsLoading(false) }
	}

	// El login con el PIN del correo verifica el email Y devuelve la sesión en una
	// sola llamada (backend: login con two_factor_code == pin activa emailVerified).
	// La sesión se guarda en silencio; isAuthenticated no flipea hasta finish().
	const handleVerifyEmailPin = async () => {
		if (verifyingRef.current) return
		verifyingRef.current = true
		setIsLoading(true)
		try {
			const result = await authApi.login({ email: email.trim(), password, two_factor_code: emailPin })
			if (result.success && result.accessToken) {
				// `me` es opcional en LoginResult (el brazo 202 comparte forma con el
				// 200), pero un 200 con accessToken SIEMPRE lo trae: cast local
				sessionRef.current = { accessToken: result.accessToken, me: result.me as Me }
				await setAuthToken(result.accessToken)
				clearPendingRegistration()
				goTo(STEPS.indexOf('phone'))
			} else {
				// La condición compuesta de arriba no estrecha a la rama de fallo:
				// `error` solo existe ahí, así que se lee con cast local
				toast.error((result as { error?: string }).error || t('auth.register.toasts.wrongPin'))
				setEmailPin('')
			}
		} catch (err) {
			toast.error(t('auth.register.toasts.verificationConnectionError'))
		} finally {
			setIsLoading(false)
			verifyingRef.current = false
		}
	}

	// Reenviar el código del correo (el del alta caduca a los 10 minutos).
	// request-pin vale también para una cuenta con el correo sin confirmar
	const handleResendEmailPin = async () => {
		setIsLoading(true)
		try {
			const result = await authApi.requestPin({ email: email.trim(), password })
			if (result.success) {
				toast.success(t('auth.register.toasts.emailCodeResent'))
				setEmailPin('')
				startCountdown(60)
			} else {
				toast.error(String(result.error || t('auth.register.toasts.codeSendFailed')))
			}
		} catch {
			toast.error(t('auth.register.toasts.codeSendFailed'))
		} finally { setIsLoading(false) }
	}

	// Enviar (o reenviar) el código de teléfono vía Telegram
	const handleSendPhoneCode = async (isResend = false) => {
		if (phone.trim().length < 7) {
			toast.error(t('auth.register.toasts.phoneTooShort'))
			return
		}
		setIsLoading(true)
		try {
			const result = await userApi.verifyPhone({ phone: phone.trim(), country, verify: false })
			if (result.success) {
				const channel = phoneCodeChannel(result.data)
				toast.success(t(channel === 'whatsapp' ? 'auth.register.toasts.codeSentWhatsapp' : channel === 'reused' ? 'auth.register.toasts.codeReused' : 'auth.register.toasts.codeSentTelegram'))
				startCountdown(60)
				if (!isResend) { goTo(STEPS.indexOf('phoneCode')) }
			} else {
				// OJO: `error` de userApi SIEMPRE es un string; los accesos `.error`/
				// `.message` son ramas muertas de una forma vieja del backend. Se
				// preservan tal cual con casts locales (bug latente, no se toca aquí)
				const errorMsg = (result.error as unknown as { error?: string })?.error || (result.error as unknown as { message?: string })?.message || result.error || t('auth.register.toasts.codeSendFailed')
				toast.error(String(errorMsg))
			}
		} catch (err) {
			toast.error(t('auth.register.toasts.codeSendFailed'))
		} finally { setIsLoading(false) }
	}

	// Verificar el código de teléfono y entrar
	const handleVerifyPhoneCode = async () => {
		if (verifyingRef.current) return
		verifyingRef.current = true
		setIsLoading(true)
		try {
			const result = await userApi.verifyPhone({ phone: phone.trim(), country, code: phoneCode, verify: true })
			if (result.success) {
				toast.success(t('auth.register.toasts.phoneVerified'))
				goToKycStep()
			} else {
				// Mismo caso que en handleSendPhoneCode: `.error`/`.message` son ramas
				// muertas sobre un string — casts locales para conservar el runtime
				const errorMsg = (result.error as unknown as { error?: string })?.error || (result.error as unknown as { message?: string })?.message || result.error || t('auth.register.toasts.wrongCode')
				toast.error(String(errorMsg))
				setPhoneCode('')
			}
		} catch (err) {
			toast.error(t('auth.register.toasts.verificationConnectionError'))
		} finally {
			setIsLoading(false)
			verifyingRef.current = false
		}
	}

	// Tras el teléfono (verificado u omitido) viene la verificación de
	// identidad — la sesión silenciosa permite pedir la URL de Didit aquí
	const goToKycStep = () => { goTo(STEPS.indexOf('kyc')) }

	// Tras el KYC (iniciado u omitido) viene la invitación a las push;
	// si el permiso ya está concedido no hay nada que pedir y se entra directo
	const goToPushOrFinish = () => {
		if (isPushEnabled) { finish() } else { goTo(STEPS.indexOf('push')) }
	}

	// Lanza el flujo de verificación NATIVO (useKycVerification). Solo se avanza el
	// wizard cuando ya no queda nada que hacer aquí (aprobada, en revisión, retenida);
	// un rechazo ordinario o un estado ilegible se quedan en el paso, que sigue
	// ofreciendo reintentar y "Ahora no". Solo el fallback a navegador conserva el
	// estado kycOpened de la vuelta manual
	const handleStartKyc = async () => {
		setIsLoading(true)
		try {
			const resp = await launchKyc()

			if (resp.kind === 'native') {
				// Cada resultado legible sustituye al anterior; uno que no sabemos leer
				// (`unknown`) tampoco deja en pie un rechazo de un intento previo. Cancelar
				// no cambia nada en el servidor, así que no toca lo que hubiera
				if (resp.outcome === 'approved' || resp.outcome === 'pending' || resp.outcome === 'declined') {
					kycPatchRef.current = KYC_USER_PATCH[resp.outcome]
				} else if (resp.outcome === 'unknown') {
					kycPatchRef.current = null
				}
				if (resp.outcome === 'approved') {
					toast.success(t('auth.register.toasts.kycApproved'))
					goToPushOrFinish()
				} else if (resp.outcome === 'pending') {
					toast.info(t('auth.register.toasts.kycInReview'))
					goToPushOrFinish()
				} else if (resp.outcome === 'declined') {
					// El backend deja reintentar un rechazo ordinario (foto borrosa,
					// documento vencido): decirle "en revisión" y empujarlo al siguiente
					// paso le quitaba la única oportunidad de repetirlo aquí mismo.
					toast.error(t('auth.register.toasts.kycRetry'))
				}
				// cancelled / unknown: sin ruido, el paso sigue ofreciendo verificar o "Ahora no"
			} else if (resp.kind === 'browser') {
				setKycOpened(true)
			} else if (resp.kind === 'request-error') {
				// 400 ya verificado y 409 en revisión: nada que hacer en el alta.
				if (resp.status === 409 || resp.status === 400) {
					// 400 = ya verificado (p. ej. terminó en el navegador y volvió): la
					// sesión entra verificada en vez de esperar al siguiente perfil
					if (resp.status === 400) kycPatchRef.current = KYC_USER_PATCH.approved
					if (resp.status === 409) toast.info(t('auth.register.toasts.kycInReview'))
					goToPushOrFinish()
				} else if (resp.status === 403 && resp.reason) {
					// Retén real (compliance o tope de intentos). Un 403 sin reason no es
					// un caso cerrado, así que cae al toast reintentable de abajo.
					markKycOnHold(true)
					toast.error(String(resp.message || t('auth.register.toasts.kycStartFailed')))
					goToPushOrFinish()
				} else {
					toast.error(String(resp.message || t('auth.register.toasts.kycStartFailed')))
				}
			} else if (resp.errorType === 'cameraAccessDenied') {
				// Reintentar no arregla un permiso negado: el mismo aviso que en Ajustes
				toast.error(t('settings.kyc.toasts.errorTitle'), { description: t('settings.kyc.toasts.cameraDenied') })
			} else {
				// sdk-error: reintentable desde el propio paso
				toast.error(String(resp.message || t('auth.register.toasts.kycStartFailed')))
			}
		} catch {
			toast.error(t('auth.register.toasts.connectionError'))
		} finally { setIsLoading(false) }
	}

	// Activar las push y entrar — dismissOnboardPrompt evita que Onboard u otros
	// flows vuelvan a mostrar la misma invitación
	const handleEnablePush = async () => {
		setIsLoading(true)
		try {
			await enablePush()
			await dismissOnboardPrompt()
		} catch { /* push enable failed */ }
		finish()
	}

	// Declinar la invitación — se marca como mostrada y se entra a la app
	const handleSkipPush = async () => {
		try { await dismissOnboardPrompt() } catch { /* storage write failed */ }
		finish()
	}

	// Completar la sesión guardada → isAuthenticated flipea y la app entra sola
	// a MainStack (useAppNavigation reconcilia). Sin sesión, fallback a Login.
	const finish = async () => {
		if (finishingRef.current) return
		finishingRef.current = true
		if (!sessionRef.current) {
			navigation.navigate(ROUTES.LOGIN_SCREEN)
			return
		}
		setFinishing(true)
		setIsLoading(true)
		try {
			const { accessToken, me } = sessionRef.current
			await completeSession({ accessToken, me: kycPatchRef.current ? { ...me, ...kycPatchRef.current } : me, email: email.trim() })
		} catch {
			// No dejar la pantalla muerta: liberar el lock para poder reintentar
			finishingRef.current = false
			setFinishing(false)
			setIsLoading(false)
			toast.error(t('auth.register.toasts.finishFailed'))
		}
	}

	// Auto-submit del PIN de email al completar los 4 dígitos (Effect Event:
	// lee el handler/step más recientes sin re-disparar el efecto)
	const onEmailPinComplete = useEffectEvent(() => { if (stepKey === 'emailPin' && emailPin.length === 4) { handleVerifyEmailPin() } })
	useEffect(() => { onEmailPinComplete() }, [emailPin])

	// Auto-submit del código de teléfono al completar los 6 dígitos
	const onPhoneCodeComplete = useEffectEvent(() => { if (stepKey === 'phoneCode' && phoneCode.length === 6) { handleVerifyPhoneCode() } })
	useEffect(() => { onPhoneCodeComplete() }, [phoneCode])
	return {
		// Posición del wizard
		step, stepKey, makeStepEnter, goTo, canGoBack, wizardBack,
		// Formulario y códigos
		name, lastname, email, password, invite, phone, country, setField, countryData,
		emailPin, setEmailPin, phoneCode, setPhoneCode,
		// Validación derivada
		nameValid, emailValid, passwordRules, passwordValid,
		// Banderas de UI
		isLoading, showInvite, setShowInvite, kycOpened, lastnameInputRef,
		// Reenvío del código de teléfono
		resendDisabled, countdownLabel,
		// Acciones por paso
		handleRegister, handleVerifyEmailPin, handleResendEmailPin, handleSendPhoneCode, handleVerifyPhoneCode,
		handleStartKyc, handleEnablePush, handleSkipPush, goToKycStep, goToPushOrFinish,
	}
}
