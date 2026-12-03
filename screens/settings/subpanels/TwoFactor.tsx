import { useState, useEffect, useReducer, useCallback } from 'react'
import { StyleSheet, Text, View, Alert } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation, usePreventRemove } from '@react-navigation/native'
import i18n from '../../../i18n'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, tint } from '../../../theme/themeUtils'

// UI Particles
import QPButton from '../../../ui/particles/QPButton'
import QPLoader from '../../../ui/particles/QPLoader'
import QPKeyboardView from '../../../ui/QPKeyboardView'
import QPCard from '../../../ui/particles/QPCard'
import QPResultHero from '../../../ui/particles/QPResultHero'
import { QPBulletList } from '../../../ui/particles/QPList'
import TwoFactorSetupView from './TwoFactorSetupView'
import TwoFactorRecoveryCodesView from './TwoFactorRecoveryCodesView'
import TwoFactorDeactivateView from './TwoFactorDeactivateView'

// API
import { userApi } from '../../../api/userApi'

// Notifications
import { toast } from 'sonner-native'

// User AuthContext
import { useAuth } from '../../../auth/AuthContext'
import useProfileRefresh from '../../../hooks/useProfileRefresh'
import usePullRefresh from '../../../hooks/usePullRefresh'

// Clipboard
import { copyTextToClipboard } from '../../../helpers'

// Icons
import QPIcon from '../../../ui/particles/QPIcon'

// Tipos
/** Flujo de alta de 2FA: activo + secreto/URL generados + código tecleado. */
type TwoFactorSetup = { active: boolean, secret: string, otpauthUrl: string, code: string }

type TwoFactorSetupAction =
	| { type: 'started', secret: string, otpauthUrl: string }
	| { type: 'setCode', code: string }
	| { type: 'reset' }

// The 2FA setup flow (active + generated secret/url + entered code) is one unit
const initialSetup: TwoFactorSetup = { active: false, secret: '', otpauthUrl: '', code: '' }

function setupReducer(state: TwoFactorSetup, action: TwoFactorSetupAction): TwoFactorSetup {
	switch (action.type) {
		case 'started':
			return { active: true, secret: action.secret, otpauthUrl: action.otpauthUrl, code: '' }
		case 'setCode':
			return { ...state, code: action.code }
		case 'reset':
			return initialSetup
		default:
			return state
	}
}

// Two Factor Component
const TwoFactor = () => {

	// Contexts
	const { t } = useTranslation()
	const { updateUser } = useAuth()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const navigation = useNavigation()
	// States
	const [isLoading, setIsLoading] = useState(false)
	const [isLoadingData, setIsLoadingData] = useState(true)
	const [is2FAEnabled, setIs2FAEnabled] = useState(false)
	// Códigos de recuperación: el servidor los da UNA vez, al activar. Solo viven aquí
	const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
	// Desactivar pide el código en pantalla: `null` = no se está desactivando
	const [deactivateCode, setDeactivateCode] = useState<string | null>(null)

	// Setup flow state
	const [setup, dispatchSetup] = useReducer(setupReducer, initialSetup)
	const { active: isSettingUp, secret, otpauthUrl, code: verificationCode } = setup

	// Salir sin guardarlos los pierde para siempre: se avisa antes de cerrar la pantalla
	usePreventRemove(recoveryCodes.length > 0, ({ data }) => {
		Alert.alert(
			t('settings.twoFactor.recovery.leaveTitle'),
			t('settings.twoFactor.recovery.leaveBody'),
			[
				{ text: t('common.actions.cancel'), style: 'cancel' },
				{ text: t('settings.twoFactor.recovery.leaveConfirm'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
			]
		)
	})

	// El estado sale del perfil, que se vuelca también en el AuthContext: Enviar y Retirar
	// deciden por él si piden el código de la app
	const refreshProfile = useProfileRefresh()
	const loadUserData = useCallback(async () => {
		try {
			const profile = await refreshProfile()
			// Check if 2FA is enabled (two_factor_secret is '***' if enabled)
			if (profile) { setIs2FAEnabled(profile.two_factor_secret === '***') }
			// i18n.t en call-time: mantiene loadUserData estable para exhaustive-deps
			else { toast.error(i18n.t('settings.twoFactor.toasts.loadFailed')) }
		} finally {
			setIsLoadingData(false)
		}
	}, [refreshProfile])

	// Load user data on component mount
	useEffect(() => { loadUserData() }, [loadUserData])
	const refreshControl = usePullRefresh(loadUserData)

	// Generate 2FA secret
	const handleGenerate2FA = async () => {
		try {
			setIsLoading(true)
			const result = await userApi.generate2FA()

			if (result.success && result.data) {
				dispatchSetup({ type: 'started', secret: result.data.secret, otpauthUrl: result.data.otpauth_url })
				toast.success(t('settings.twoFactor.toasts.secretGenerated'), { description: t('settings.twoFactor.toasts.secretGeneratedDescription') })
			} else {
				// La guarda de arriba mezcla `success` y `data`, así que aquí TS no estrecha a ApiFailure.
				toast.error(t('settings.twoFactor.toasts.errorTitle'), { description: (result as { error?: string }).error || t('settings.twoFactor.toasts.generateFailed') })
			}
		} catch (error) {
			toast.error(t('settings.twoFactor.toasts.errorTitle'), { description: (error as Error).message })
		} finally {
			setIsLoading(false)
		}
	}

	// Activate 2FA
	const handleActivate2FA = async () => {
		if (!verificationCode || verificationCode.length !== 6) {
			toast.error(t('settings.twoFactor.toasts.errorTitle'), { description: t('settings.twoFactor.toasts.enterCode6') })
			return
		}

		try {
			setIsLoading(true)
			const result = await userApi.activate2FA({ code: verificationCode, secret })

			if (result.success) {
				setIs2FAEnabled(true)
				setRecoveryCodes(result.data?.recovery_codes ?? [])
				dispatchSetup({ type: 'reset' })

				// Update user context
				if (updateUser) {
					updateUser({ two_factor_secret: '***' })
				}

				toast.success(t('settings.twoFactor.toasts.activated'), { description: t('settings.twoFactor.toasts.activatedDescription') })
			} else {
				toast.error(t('settings.twoFactor.toasts.invalidCode'), { description: result.error || t('settings.twoFactor.toasts.invalidCodeDescription') })
			}
		} catch (error) {
			toast.error(t('settings.twoFactor.toasts.errorTitle'), { description: (error as Error).message })
		} finally {
			setIsLoading(false)
		}
	}

	// Deactivate 2FA: exige el factor (TOTP o código de recuperación), con la sesión no basta
	const handleDeactivate2FA = async () => {
		try {
			setIsLoading(true)
			const result = await userApi.deactivate2FA({ code: (deactivateCode ?? '').trim() })

			if (result.success) {
				setIs2FAEnabled(false)
				setDeactivateCode(null)

				// Update user context
				if (updateUser) {
					updateUser({ two_factor_secret: null })
				}

				toast.success(t('settings.twoFactor.toasts.deactivated'), { description: t('settings.twoFactor.toasts.deactivatedDescription') })
			} else if ((result.details as { code?: string } | undefined)?.code === 'OTP_REQUIRED') {
				setDeactivateCode('')
				toast.error(t('settings.twoFactor.toasts.invalidCode'), { description: t('settings.twoFactor.toasts.invalidCodeDescription') })
			} else {
				toast.error(t('settings.twoFactor.toasts.errorTitle'), { description: result.error || t('settings.twoFactor.toasts.deactivateFailed') })
			}
		} catch (error) {
			toast.error(t('settings.twoFactor.toasts.errorTitle'), { description: (error as Error).message })
		} finally {
			setIsLoading(false)
		}
	}

	// Cancel setup
	const handleCancelSetup = () => { dispatchSetup({ type: 'reset' }) }

	// Copy secret to clipboard
	const handleCopySecret = () => {
		copyTextToClipboard(secret, { message: t('settings.twoFactor.toasts.copiedTitle'), description: t('settings.twoFactor.toasts.copiedDescription') })
	}

	// Loading state
	if (isLoadingData) { return <QPLoader /> }

	// 2FA recién activado: los códigos de recuperación, que no se vuelven a ver
	if (recoveryCodes.length > 0) {
		return <TwoFactorRecoveryCodesView codes={recoveryCodes} onDone={() => setRecoveryCodes([])} />
	}

	// Desactivar: pedir el código
	if (is2FAEnabled && deactivateCode !== null) {
		return (
			<TwoFactorDeactivateView
				code={deactivateCode}
				onChangeCode={setDeactivateCode}
				onConfirm={handleDeactivate2FA}
				onCancel={() => setDeactivateCode(null)}
				isLoading={isLoading}
			/>
		)
	}

	// 2FA is enabled - show status
	if (is2FAEnabled && !isSettingUp) {
		return (
			<QPKeyboardView
				scrollViewProps={{ refreshControl }}
				actions={
					<QPButton
						title={t('settings.twoFactor.deactivateButton')}
						onPress={() => setDeactivateCode('')}
						variant="dangerOutline"
					/>
				}
			>

				<QPResultHero
					icon="shield-halved"
					tone="success"
					title={t('settings.twoFactor.enabled.title')}
					body={t('settings.twoFactor.enabled.subtitle')}
					style={styles.statusContainer}
				/>

				<QPCard style={{ marginTop: theme.spacing.lg }}>
					<QPBulletList items={[{ title: t('settings.twoFactor.enabled.info'), icon: 'circle-check' }]} />
				</QPCard>

			</QPKeyboardView>
		)
	}

	// Setting up 2FA - show QR code
	if (isSettingUp) {
		return (
			<TwoFactorSetupView
				otpauthUrl={otpauthUrl}
				secret={secret}
				verificationCode={verificationCode}
				onChangeCode={(text: string) => dispatchSetup({ type: 'setCode', code: text.replace(/[^0-9]/g, '').slice(0, 6) })}
				onActivate={handleActivate2FA}
				onCancel={handleCancelSetup}
				onCopySecret={handleCopySecret}
				isLoading={isLoading}
				theme={theme}
				textStyles={textStyles}
				containerStyles={containerStyles}
			/>
		)
	}

	// 2FA not enabled - show setup option
	return (
		<QPKeyboardView
				scrollViewProps={{ refreshControl }}
			actions={
				<QPButton
					title={t('settings.twoFactor.setupButton')}
					onPress={handleGenerate2FA}
					loading={isLoading}
					disabled={isLoading}
				/>
			}
		>

			<Text style={textStyles.h1}>{t('settings.twoFactor.title')}</Text>
			<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
				{t('settings.twoFactor.subtitle')}
			</Text>

			<View style={[styles.statusContainer, { marginTop: theme.spacing.lg }]}>
				<View style={[styles.statusIcon, { backgroundColor: tint(theme, 'warning') }]}>
					<QPIcon name="shield" size={28} color={theme.colors.warningText} />
				</View>

				<Text style={[textStyles.h3, { color: theme.colors.warningText, marginTop: theme.spacing.md }]}>
					{t('settings.twoFactor.notEnabled.status')}
				</Text>
			</View>

			<QPCard title={t('settings.twoFactor.notEnabled.benefitsTitle')} style={{ marginTop: theme.spacing.lg }}>
				<QPBulletList
					tone="primary"
					items={[
						{ title: t('settings.twoFactor.notEnabled.benefit1'), icon: 'lock' },
						{ title: t('settings.twoFactor.notEnabled.benefit2'), icon: 'mobile-screen' },
						{ title: t('settings.twoFactor.notEnabled.benefit3'), icon: 'clock' },
					]}
				/>
			</QPCard>

		</QPKeyboardView>
	)
}

const styles = StyleSheet.create({
	statusContainer: {
		alignItems: 'center',
		paddingVertical: 32
	},
	statusIcon: {
		width: 64,
		height: 64,
		borderRadius: 32,
		alignItems: 'center',
		justifyContent: 'center'
	}
})

export default TwoFactor
