import { Text, View } from 'react-native'
import { useState, useReducer } from 'react'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles } from '../../../theme/themeUtils'

// UI Particles
import QPInput from '../../../ui/particles/QPInput'
import QPButton from '../../../ui/particles/QPButton'
import QPKeyboardView from '../../../ui/QPKeyboardView'
import QPCard from '../../../ui/particles/QPCard'
import QPNotice from '../../../ui/particles/QPNotice'
import { QPBulletList } from '../../../ui/particles/QPList'

// API
import { userApi } from '../../../api/userApi'
import { removeBiometricCredentials, hasBiometricCredentials } from '../../../api/client'

// Settings
import { useSettings } from '../../../settings/SettingsContext'

// Notifications
import { toast } from 'sonner-native'


// Tipos

/** Los tres campos de contraseña como una unidad. */
type PasswordForm = { currentPassword: string, newPassword: string, confirmPassword: string }

type PasswordFormAction =
	| { type: 'set', field: keyof PasswordForm, value: string }
	| { type: 'reset' }

// The three password inputs form one logical unit
const initialForm: PasswordForm = { currentPassword: '', newPassword: '', confirmPassword: '' }

function formReducer(state: PasswordForm, action: PasswordFormAction): PasswordForm {
	switch (action.type) {
		case 'set':
			return { ...state, [action.field]: action.value }
		case 'reset':
			return initialForm
		default:
			return state
	}
}

// Password Change Component
const Password = () => {

	// Contexts
	const { t } = useTranslation()
	const { theme } = useTheme()
	const { updateSettings } = useSettings()
	const textStyles = createTextStyles(theme)

	// Password form state
	const [form, dispatch] = useReducer(formReducer, initialForm)

	// Loading state
	const [isLoading, setIsLoading] = useState(false)

	// Button is enabled once both new passwords are filled and match — derive it, don't store it
	const canSubmit = form.newPassword && form.confirmPassword && form.newPassword === form.confirmPassword

	// Handle submit
	const handleSubmit = async () => {
		try {
			setIsLoading(true)
			const result = await userApi.changePassword({
				old_password: form.currentPassword,
				new_password: form.newPassword
			})
			if (result.success) {
				dispatch({ type: 'reset' })
				toast.success(t('settings.password.toasts.changed'))
				// Invalidate biometric credentials since password changed
				const has = await hasBiometricCredentials()
				if (has) {
					await removeBiometricCredentials()
					await updateSettings('security', { biometricsEnabled: false })
					toast.info(t('settings.password.toasts.biometricsDisabled'), { description: t('settings.password.toasts.biometricsDisabledDescription') })
				}
			} else { toast.error(t('settings.password.toasts.changeFailed'), { description: result.error }) }
		} catch (error) { toast.error(t('settings.password.toasts.changeFailed'), { description: (error as Error).message }) }
		finally { setIsLoading(false) }
	}

	return (
		<QPKeyboardView
			actions={
				<QPButton
					title={t('settings.password.submitButton')}
					onPress={handleSubmit}
					disabled={!canSubmit || isLoading}
					loading={isLoading}
				/>
			}
		>

			<Text style={textStyles.h1}>{t('settings.password.title')}</Text>
			<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>{t('settings.password.subtitle')}</Text>

			<View style={{ flex: 1, marginVertical: 20 }}>

				{/* Current Password */}
				<QPInput
					placeholder={t('settings.password.placeholders.current')}
					value={form.currentPassword}
					onChangeText={(value) => dispatch({ type: 'set', field: 'currentPassword', value })}
					prefixIconName="lock"
					suffixIconName="eye"
					autoCapitalize="none"
					textContentType="password"
					autoComplete="current-password"
					secureTextEntry
				/>

				{/* New Password */}
				<QPInput
					placeholder={t('settings.password.placeholders.new')}
					value={form.newPassword}
					onChangeText={(value) => dispatch({ type: 'set', field: 'newPassword', value })}
					prefixIconName="lock"
					suffixIconName="eye"
					autoCapitalize="none"
					textContentType="newPassword"
					autoComplete="password-new"
					secureTextEntry
				/>

				{/* Confirm New Password */}
				<QPInput
					placeholder={t('settings.password.placeholders.confirm')}
					value={form.confirmPassword}
					onChangeText={(value) => dispatch({ type: 'set', field: 'confirmPassword', value })}
					prefixIconName="lock"
					suffixIconName="eye"
					autoCapitalize="none"
					textContentType="newPassword"
					autoComplete="password-new"
					secureTextEntry
				/>

				{/* Password requirements */}
				<QPCard title={t('settings.password.requirementsTitle')} style={{ marginTop: theme.spacing.smd }}>
					<QPBulletList tone="primary" items={[
						{ icon: 'text-width', title: t('settings.password.requirements.minLength') },
						{ icon: 'font', title: t('settings.password.requirements.uppercase') },
						{ icon: 'hashtag', title: t('settings.password.requirements.number') },
					]} />
				</QPCard>

				{/* Security tip */}
				<QPNotice tone="info" icon="shield-halved" style={{ marginTop: theme.spacing.smd }}>{t('settings.password.securityTip')}</QPNotice>
			</View>

		</QPKeyboardView>
	)
}

export default Password
