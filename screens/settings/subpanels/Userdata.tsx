import { useState, useEffect, useReducer, useCallback, useRef } from 'react'
import { Text, View } from 'react-native'
import { Trans, useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useFocusEffect, useNavigation } from '@react-navigation/native'

// i18n (call-time para el helper de módulo + locale de fechas)
import i18n, { getDateLocale } from '../../../i18n'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles } from '../../../theme/themeUtils'

// UI
import QPKeyboardView from '../../../ui/QPKeyboardView'

// UI Particles
import QPInput from '../../../ui/particles/QPInput'
import QPButton from '../../../ui/particles/QPButton'
import QPLoader from '../../../ui/particles/QPLoader'
import QPPressable from '../../../ui/particles/QPPressable'
import QPNotice from '../../../ui/particles/QPNotice'
import QPSectionHeader from '../../../ui/particles/QPSectionHeader'

// API
import { userApi } from '../../../api/userApi'

// Routes
import { ROUTES } from '../../../routes'

// Ficha CIP («Datos de tu cuenta») y verificación del SSN
import { USER_CIP_QUERY } from '../../../hooks/useOfacQueries'
import { DEPOSIT_ELIGIBILITY_KEY } from '../../../hooks/useDepositEligibilityQuery'
import useEmailChangeQuery, { EMAIL_CHANGE_KEY } from '../../../hooks/useEmailChangeQuery'
import useProfileRefresh from '../../../hooks/useProfileRefresh'
import usePullRefresh from '../../../hooks/usePullRefresh'
import CipSection from './userdata/CipSection'
import SsnVerificationBlock from './userdata/SsnVerificationBlock'
import { CIP_FIELD_LABEL_KEYS, EMPTY_CIP_FORM, buildCipPayload, cipFormFromProfile, cipMissingFields, isCipDirty, validateCip } from './userdata/cipForm'
import type { CipField, CipForm } from './userdata/cipForm'

// Notifications
import { toast } from 'sonner-native'

// User AuthContext
import { useAuth } from '../../../auth/AuthContext'


// Tipos
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native'
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack'
import type { SettingsStackParamList } from '../../../types/navigation'
import type { User } from '../../../types/domain'

/** Campos editables del perfil, como una unidad. */
type ProfileForm = {
	username: string
	name: string
	lastname: string
	email: string
	phone: string
	telegram: string
	twitter: string
	bio: string
}

type ProfileFormAction =
	| { type: 'set', field: keyof ProfileForm, value: string }
	| { type: 'loaded', data: User }

/** Banderas del perfil que la pantalla pinta como estado (no editables). */
type UserStatus = {
	/** MySQL manda boolean O 0/1 (BoolInt): se guarda tal cual. */
	kyc: boolean | number
	phone_verified: boolean | number
	telegram_id: string | number
	createdAt: string
}

// The editable profile fields are one logical form
const initialForm: ProfileForm = { username: '', name: '', lastname: '', email: '', phone: '', telegram: '', twitter: '', bio: '' }

function formReducer(state: ProfileForm, action: ProfileFormAction): ProfileForm {
	switch (action.type) {
		case 'set':
			return { ...state, [action.field]: action.value }
		case 'loaded':
			return {
				username: action.data.username || '',
				name: action.data.name || '',
				lastname: action.data.lastname || '',
				email: action.data.email || '',
				phone: action.data.phone || '',
				telegram: (action.data.telegram as string) || '',
				twitter: (action.data.twitter as string) || '',
				bio: action.data.bio || '',
			}
		default:
			return state
	}
}

// Format date for display (fuera de React: i18n.t en call-time)
const formatDate = (dateString?: string | null) => {
	if (!dateString) return i18n.t('settings.userdata.notAvailable')
	try {
		return new Date(dateString).toLocaleDateString(getDateLocale(), { year: 'numeric', month: 'long', day: 'numeric' })
	} catch (error) { return i18n.t('settings.userdata.notAvailable') }
}

// User Data Settings Component
const Userdata = ({ route }: NativeStackScreenProps<SettingsStackParamList, 'Userdata'>) => {

	// Contexts
	const { t } = useTranslation()
	const { updateUser } = useAuth()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const navigation = useNavigation<NativeStackNavigationProp<SettingsStackParamList>>()

	// States
	const [isLoading, setIsLoading] = useState(false)
	const [isLoadingData, setIsLoadingData] = useState(true)

	// Form fields
	const [form, dispatchForm] = useReducer(formReducer, initialForm)
	const { username, name, lastname, email, phone, telegram, twitter, bio } = form

	// User status fields
	const [userStatus, setUserStatus] = useState<UserStatus>({
		kyc: false,
		phone_verified: false,
		telegram_id: '',
		createdAt: ''
	})

	// Ficha CIP: la misma query que las atestaciones OFAC (noPersist: lleva PII). El
	// formulario sigue a la ficha mientras el usuario no la toque; tras guardar se
	// vuelve a sincronizar con lo que devuelva el servidor
	const queryClient = useQueryClient()
	const { data: cip } = useQuery(USER_CIP_QUERY)
	// El correo no se edita aquí: el servidor dice si se ofrece el cambio y si hay uno en curso
	const { data: emailChange } = useEmailChangeQuery()
	const emailChangePending = emailChange?.enabled ? emailChange.pending : null
	const [cipForm, setCipForm] = useState<CipForm>(EMPTY_CIP_FORM)
	const [cipLoaded, setCipLoaded] = useState<CipForm>(EMPTY_CIP_FORM)
	const [cipTouched, setCipTouched] = useState(false)
	const [cipHighlight, setCipHighlight] = useState<readonly CipField[]>([])
	// Se llega desde un aviso de ficha incompleta: la sección está al final, así que la
	// pantalla se desplaza hasta ella y resalta lo que falta
	const focusCip = route.params?.focus === 'cip'
	const scrollRef = useRef<ScrollViewInstance>(null)
	const cipSectionY = useRef(0)
	// Mientras nadie toque la pantalla se sigue a la sección: lo que carga encima la mueve
	const followCip = useRef(focusCip)
	const stopFollowingCip = useCallback(() => { followCip.current = false }, [])
	const scrollToCip = useCallback(() => {
		scrollRef.current?.scrollTo({ y: Math.max(0, cipSectionY.current - 8), animated: true })
	}, [])
	const onCipLayout = useCallback((event: LayoutChangeEvent) => {
		cipSectionY.current = event.nativeEvent.layout.y
		if (followCip.current) { scrollToCip() }
	}, [scrollToCip])
	// Comprar GOLD o verificar la identidad cambia lo que permite el bloque del SSN, y con
	// los 10 min de caché de la ficha lo seguiría negando: se pide al entrar y al volver
	useFocusEffect(useCallback(() => {
		// Sin cancelar la petición que ya lance el montaje con la caché caducada: serían dos
		queryClient.invalidateQueries({ queryKey: USER_CIP_QUERY.queryKey }, { cancelRefetch: false })
		queryClient.invalidateQueries({ queryKey: EMAIL_CHANGE_KEY }, { cancelRefetch: false })
	}, [queryClient]))
	// La ficha en caché al guardar: es la de ANTES, y hasta que llegue otra (o si la petición
	// falla) el formulario se queda con lo que el servidor ya aceptó
	const cipBeforeSaveRef = useRef<typeof cip>(undefined)
	useEffect(() => {
		if (!cip || cip === cipBeforeSaveRef.current) { return }
		const loaded = cipFormFromProfile(cip)
		setCipLoaded(loaded)
		if (cipTouched) { return }
		setCipForm(loaded)
		if (focusCip) {
			setCipHighlight(cip.cip_status === 'complete' ? [] : cipMissingFields(loaded, { hasSavedSsn: !!cip.ssn_itin_last4 }))
		}
	}, [cip, cipTouched, focusCip])
	const onCipChange = useCallback((patch: Partial<CipForm>) => {
		followCip.current = false
		setCipTouched(true)
		setCipForm(prev => ({ ...prev, ...patch }))
		// Tocar el campo resaltado apaga el resalte
		setCipHighlight(prev => prev.filter(field => !(field in patch)))
	}, [])
	// Un `block_reason` de dato faltante (NOT_US_PERSON, SSN_MISSING, ADDRESS_REQUIRED) señala el campo
	const highlightFromSsn = useCallback((field: 'usPerson' | 'ssn' | 'address') => {
		if (field === 'usPerson') { setCipHighlight(['usPerson']); return }
		if (field === 'ssn') { onCipChange({ usPerson: true }); setCipHighlight(['ssn']); return }
		onCipChange({ usPerson: true })
		setCipHighlight(['addrLine1'])
	}, [onCipChange])

	// Load user data on component mount
	useEffect(() => {
		loadUserData()
	}, [])

	// Tirar relee los ESTADOS (verificaciones, ficha CIP, cambio de correo), nunca el
	// formulario: pisaría lo que se está editando
	const refreshProfile = useProfileRefresh()
	const refreshControl = usePullRefresh(async () => {
		const [profile] = await Promise.all([
			refreshProfile(),
			queryClient.invalidateQueries({ queryKey: USER_CIP_QUERY.queryKey }),
			queryClient.invalidateQueries({ queryKey: EMAIL_CHANGE_KEY }),
		])
		if (profile) {
			setUserStatus({
				kyc: profile.kyc || false,
				phone_verified: profile.phone_verified || false,
				telegram_id: profile.telegram_id || '',
				createdAt: (profile.createdAt as string) || '',
			})
		}
	})

	// Load user data from API
	const loadUserData = async () => {
		try {
			setIsLoadingData(true)
			const result = await userApi.getUserProfile()
			if (result.success && result.data) {
				const userData = result.data
				dispatchForm({ type: 'loaded', data: userData })
				setUserStatus({
					kyc: userData.kyc || false,
					phone_verified: userData.phone_verified || false,
					telegram_id: userData.telegram_id || '',
					// `createdAt` (camelCase) llega por el índice unknown de `User`.
					createdAt: (userData.createdAt as string) || ''
				})
			// i18n.t en call-time: mantiene loadUserData estable para exhaustive-deps
			} else { toast.error(i18n.t('settings.userdata.toasts.loadFailed')) }
		} catch (error) {
			toast.error(i18n.t('settings.userdata.toasts.loadFailed'))
		} finally { setIsLoadingData(false) }
	}

	// Handle form submission
	const handleSubmit = async () => {
		if (!name || !lastname) {
			toast.error(t('settings.userdata.toasts.nameRequired'))
			return
		}
		if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			toast.error(t('settings.userdata.toasts.invalidEmail'))
			return
		}
		// La ficha CIP viaja solo si cambió (un perfil que nunca la tocó no crea una fila
		// vacía) y se valida ANTES: el backend guarda el perfil y luego valida `cip`, así
		// que su 400 dejaría nombre y bio escritos con la ficha sin tocar
		const sendCip = isCipDirty(cipForm, cipLoaded)
		if (sendCip) {
			const invalid = validateCip(cipForm, { hasSavedSsn: !!cip?.ssn_itin_last4 })
			if (invalid) {
				setCipHighlight([invalid.field])
				scrollToCip()
				toast.error(t(`settings.userdata.cip.errors.${invalid.key}`))
				return
			}
		}

		try {
			setIsLoading(true)
			const updateData = {
				name: name.trim(),
				lastname: lastname.trim(),
				bio: bio.trim(),
				telegram: telegram.trim(),
				twitter: twitter.trim(),
				...(sendCip && { cip: buildCipPayload(cipForm) }),
			}
			const result = await userApi.updateUser(updateData)
			if (result.success && result.data) {
				// El perfil se guarda aunque la ficha siga a medias (un país solo, o nada): decirlo,
				// que «Datos actualizados» a secas se leía como «dirección completada»
				const missing = cip && (sendCip || cip.cip_status !== 'complete')
					? cipMissingFields(cipForm, { hasSavedSsn: !!cip.ssn_itin_last4 })
					: []
				if (missing.length) {
					setCipHighlight(missing)
					scrollToCip()
					toast.warning(t('settings.userdata.toasts.updatedIncomplete'), {
						description: t('settings.userdata.toasts.missingFields', { fields: missing.map(field => t(CIP_FIELD_LABEL_KEYS[field])).join(', ') }),
					})
				} else { toast.success(t('settings.userdata.toasts.updated')) }
				if (sendCip) {
					// La ficha nueva (y el estado de la verificación, que un SSN distinto
					// reinicia) la trae el servidor; el SSN tecleado no se queda en pantalla
					cipBeforeSaveRef.current = cip
					setCipTouched(false)
					setCipForm(prev => ({ ...prev, ssn: '', ...(prev.usPerson && { addrCountry: 'US' }) }))
					// Con la casilla marcada el país que se guardó es US, se viera o no en el formulario
					setCipLoaded({ ...cipForm, ssn: '', ...(cipForm.usPerson && { addrCountry: 'US' }) })
					queryClient.invalidateQueries({ queryKey: USER_CIP_QUERY.queryKey })
					queryClient.invalidateQueries({ queryKey: DEPOSIT_ELIGIBILITY_KEY })
				}
				// userApi.updateUser declara `ApiResult<unknown>`: forma local del perfil devuelto.
				const userData = result.data as User
				dispatchForm({ type: 'set', field: 'username', value: userData.username || username })
				dispatchForm({ type: 'set', field: 'name', value: userData.name || name })
				dispatchForm({ type: 'set', field: 'lastname', value: userData.lastname || lastname })
				dispatchForm({ type: 'set', field: 'bio', value: userData.bio || bio })
				updateUser({ name: userData.name || name, lastname: userData.lastname || lastname })
				// La guarda de arriba mezcla `success` y `data`: TS no estrecha a ApiFailure.
			} else { toast.error((result as { error?: string }).error || t('settings.userdata.toasts.updateFailed')) }
		} catch (error) {
			toast.error(t('settings.userdata.toasts.updateFailed'))
		} finally { setIsLoading(false) }
	}

	// Loading state
	if (isLoadingData) { return (<QPLoader />) }

	return (
		<QPKeyboardView
			scrollViewRef={scrollRef}
			scrollViewProps={{ refreshControl, onScrollBeginDrag: stopFollowingCip }}
			actions={
				<QPButton
					title={t('settings.userdata.submitButton')}
					onPress={handleSubmit}
					disabled={!name || !lastname || isLoading}
					loading={isLoading}
				/>
			}
		>

			<Text style={textStyles.h1}>{t('settings.userdata.title')}</Text>
			<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>{t('settings.userdata.subtitle')}</Text>

			{/* Account section */}
			<View style={{ marginTop: 20 }}>
				<QPSectionHeader icon="user-tag" title={t('settings.userdata.sections.account')} style={{ marginBottom: theme.spacing.sm }} />
				<QPInput
					placeholder={t('settings.userdata.placeholders.username')}
					value={username}
					onChangeText={(value) => dispatchForm({ type: 'set', field: 'username', value })}
					editable={false}
					prefixIconName="user"
					style={{ opacity: 0.6 }}
					suffixIconName={userStatus.kyc ? 'circle-check' : undefined}
				/>
				<QPInput
					placeholder={t('settings.userdata.placeholders.email')}
					value={email}
					onChangeText={(value) => dispatchForm({ type: 'set', field: 'email', value })}
					keyboardType="email-address"
					autoCapitalize="none"
					editable={false}
					style={{ opacity: 0.6 }}
					prefixIconName="envelope"
				/>
				{emailChange?.enabled && (
					<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginBottom: 8 }}>
						{emailChangePending && (
							<Text style={[textStyles.caption, { color: theme.colors.warningText, flex: 1, marginRight: 12 }]}>
								{t('settings.userdata.emailChange.inProgress', { email: emailChangePending.new_email })}
							</Text>
						)}
						<QPPressable onPress={() => navigation.navigate(ROUTES.EMAIL_CHANGE)} hitSlop={8} testID="userdata-email-change">
							<Text style={[textStyles.caption, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium }]}>
								{t(emailChangePending ? 'settings.userdata.emailChange.view' : 'settings.userdata.emailChange.change')}
							</Text>
						</QPPressable>
					</View>
				)}
			</View>

			{/* Personal info section */}
			<View style={{ marginTop: 10 }}>
				<QPSectionHeader icon="id-card" title={t('settings.userdata.sections.personal')} style={{ marginBottom: theme.spacing.sm }} />
				<QPInput
					placeholder={t('settings.userdata.placeholders.name')}
					value={name}
					onChangeText={(value) => dispatchForm({ type: 'set', field: 'name', value })}
					prefixIconName="user"
					autoCapitalize="words"
				/>
				<QPInput
					placeholder={t('settings.userdata.placeholders.lastname')}
					value={lastname}
					onChangeText={(value) => dispatchForm({ type: 'set', field: 'lastname', value })}
					prefixIconName="user"
					autoCapitalize="words"
				/>
				<QPInput
					placeholder={t('settings.userdata.placeholders.bio')}
					value={bio}
					onChangeText={(value) => dispatchForm({ type: 'set', field: 'bio', value })}
					multiline
					numberOfLines={4}
					prefixIconName="user-pen"
					style={{ textAlignVertical: 'top', paddingTop: 15 }}
				/>
			</View>

			{/* Contact section */}
			<View style={{ marginTop: 10 }}>
				<QPSectionHeader icon="address-book" title={t('settings.userdata.sections.contact')} style={{ marginBottom: theme.spacing.sm }} />
				<QPInput
					placeholder={t('settings.userdata.placeholders.phone')}
					value={phone}
					onChangeText={(value) => dispatchForm({ type: 'set', field: 'phone', value })}
					keyboardType="phone-pad"
					prefixIconName="phone-volume"
					suffixIconName={userStatus.phone_verified ? 'circle-check' : undefined}
					editable={false}
					style={{ opacity: 0.6 }}
				/>
				<QPInput
					placeholder={t('settings.userdata.placeholders.telegram')}
					value={telegram}
					onChangeText={(value) => dispatchForm({ type: 'set', field: 'telegram', value })}
					autoCapitalize="none"
					prefixIconName="telegram"
					suffixIconName={userStatus.telegram_id ? 'circle-check' : undefined}
				/>
				<QPInput
					placeholder={t('settings.userdata.placeholders.twitter')}
					value={twitter}
					onChangeText={(value) => dispatchForm({ type: 'set', field: 'twitter', value })}
					autoCapitalize="none"
					prefixIconName="x-twitter"
				/>
			</View>

			{/* Ficha CIP: persona de EE. UU. + SSN/ITIN + dirección (BSA §1022.210) */}
			<CipSection
				form={cipForm}
				onChange={onCipChange}
				savedLast4={cip?.ssn_itin_last4 ?? null}
				complete={cip?.cip_status === 'complete'}
				highlight={cipHighlight}
				onLayout={onCipLayout}
			/>

			{/* Verificación del SSN: solo con la casilla GUARDADA (el servidor decide el resto) */}
			{cip?.us_person && <SsnVerificationBlock cip={cip} onHighlight={highlightFromSsn} hasUnsavedChanges={isCipDirty(cipForm, cipLoaded)} />}

			{/* Info card */}
			<QPNotice tone="info" style={{ marginTop: theme.spacing.smd, marginBottom: theme.spacing.md }}>{t('settings.userdata.info')}</QPNotice>

			{/* La frase vive en UNA clave; la fecha estilizada entra como <0> vía Trans */}
			<Text style={[textStyles.caption, { color: theme.colors.secondaryText, textAlign: 'center', marginBottom: 40 }]}>
				<Trans
					i18nKey="settings.userdata.memberSince"
					values={{ date: formatDate(userStatus.createdAt) }}
					components={[<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium }} />]}
				/>
			</Text>

		</QPKeyboardView>
	)
}

export default Userdata
