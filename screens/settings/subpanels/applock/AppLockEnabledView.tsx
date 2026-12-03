import { View, Text, ScrollView, StyleSheet, Switch } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../../../../ui/particles/QPIcon'

import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import QPChip from '../../../../ui/particles/QPChip'
import QPResultHero from '../../../../ui/particles/QPResultHero'
import FaceIDIcon from '../../../../ui/particles/FaceIDIcon'

// Tipos
import type { Theme } from '../../../../theme/ThemeContext'
import type { TextStyles, ContainerStyles } from '../../../../theme/themeUtils'
import type { Settings } from '../../../../settings/settingsConstants'

type AppLockEnabledViewProps = {
	security: Settings['security']
	/** El dispositivo soporta biometría (independiente de cómo se inició sesión). */
	biometricsAvailable: boolean
	onToggleBiometrics: (enabled: boolean) => void
	/** 'FaceID' | 'TouchID' | 'Fingerprint' | null (enum BIOMETRY_TYPE del keychain, comparado como string). */
	biometryType: string | null
	onTimeoutSelect: (minutes: number) => void
	onChangePin: () => void
	onDisable: () => void
	/** Hay una wallet en el teléfono: el PIN protege su frase y el bloqueo no se puede desactivar. */
	walletProtected: boolean
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

const TIMEOUT_OPTIONS = [
	{ label: '1 min', value: 1 },
	{ label: '2 min', value: 2 },
	{ label: '5 min', value: 5 },
	{ label: '10 min', value: 10 },
	{ label: '15 min', value: 15 },
	{ label: '30 min', value: 30 },
]

// App-lock enabled state: auto-lock timeout selector, biometric info, change/disable actions.
const AppLockEnabledView = ({ security, biometricsAvailable, biometryType, onToggleBiometrics, onTimeoutSelect, onChangePin, onDisable, walletProtected, theme, textStyles, containerStyles }: AppLockEnabledViewProps) => {

	const { t } = useTranslation()

	return (
	<View style={[containerStyles.subContainer, { justifyContent: 'space-between' }]}>
		<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false}>

			<Text style={textStyles.h1}>{t('settings.appLock.title')}</Text>
			<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
				{t('settings.appLock.protected')}
			</Text>

			{/* Status icon */}
			<QPResultHero icon="lock" tone="success" title={t('settings.appLock.enabled.active')} style={{ paddingVertical: theme.spacing.xl }} />

			{/* Auto-lock timeout */}
			<QPCard style={{ marginBottom: theme.spacing.md }}>
				<Text style={[textStyles.h4, { marginBottom: theme.spacing.sm }]}>{t('settings.appLock.enabled.timeoutTitle')}</Text>
				<Text style={[textStyles.body, { color: theme.colors.secondaryText, marginBottom: theme.spacing.md }]}>
					{t('settings.appLock.enabled.timeoutDescription')}
				</Text>
				<View style={styles.timeoutGrid}>
					{TIMEOUT_OPTIONS.map((option) => (
						<QPChip
							key={option.value}
							label={option.label}
							size="md"
							variant="solid"
							selected={security.autoLockTimeout === option.value}
							onPress={() => onTimeoutSelect(option.value)}
						/>
					))}
				</View>
			</QPCard>

			{/* Biometría propia del bloqueo: interruptor (se arma tras el primer PIN correcto) */}
			{biometricsAvailable && (
				<QPCard style={{ marginBottom: theme.spacing.md }}>
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.smd }}>
						{biometryType === 'FaceID' ? (
							<FaceIDIcon size={20} color={theme.colors.primaryInk} />
						) : (
							<QPIcon name="fingerprint" size={20} color={theme.colors.primaryInk} />
						)}
						<Text style={[textStyles.h4, { flex: 1, marginBottom: 0 }]}>
							{t('settings.appLock.enabled.biometricToggle', { label: biometryType === 'FaceID' ? 'Face ID' : biometryType === 'TouchID' ? 'Touch ID' : t('settings.biometrics.fingerprint') })}
						</Text>
						<Switch value={security.appLockBiometrics !== false} onValueChange={onToggleBiometrics} trackColor={{ false: theme.colors.tertiaryText, true: theme.colors.primary }} />
					</View>
					<Text style={[textStyles.body, { color: theme.colors.secondaryText, marginTop: theme.spacing.sm }]}>
						{t('settings.appLock.enabled.biometricHint')}
					</Text>
				</QPCard>
			)}

		</ScrollView>

		{/* Actions */}
		<View style={containerStyles.bottomButtonContainer}>
			<QPButton title={t('settings.appLock.enabled.changePinButton')} onPress={onChangePin} />
			{walletProtected ? (
				<Text testID="applock-wallet-protected" style={[textStyles.body, styles.walletProtected, { color: theme.colors.secondaryText }]}>
					{t('settings.appLock.enabled.walletProtected')}
				</Text>
			) : (
				<QPButton title={t('settings.appLock.enabled.disableButton')} onPress={onDisable} style={{ marginTop: theme.spacing.smd }} variant="dangerOutline" />
			)}
		</View>
	</View>
	)
}

const styles = StyleSheet.create({
	timeoutGrid: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		gap: 8,
	},
	walletProtected: {
		textAlign: 'center',
		marginTop: 12,
	},
})

export default AppLockEnabledView
