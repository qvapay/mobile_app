import { Text, View, Pressable, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'

import QPInput from '../../../ui/particles/QPInput'
import QPButton from '../../../ui/particles/QPButton'
import QPKeyboardView from '../../../ui/QPKeyboardView'
import useMaxBrightness from '../../../hooks/useMaxBrightness'
import QPQRCode from '../../../ui/particles/QPQRCode'
import QPIcon from '../../../ui/particles/QPIcon'
import { tint } from '../../../theme/themeUtils'

// Tipos
import type { Theme } from '../../../theme/ThemeContext'
import type { TextStyles, ContainerStyles } from '../../../theme/themeUtils'

type TwoFactorSetupViewProps = {
	/** URL otpauth:// que se pinta como QR. */
	otpauthUrl: string
	/** Secreto en texto para alta manual. */
	secret: string
	verificationCode: string
	onChangeCode: (text: string) => void
	onActivate: () => void
	onCancel: () => void
	onCopySecret: () => void
	isLoading?: boolean
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

// 2FA setup screen: QR code, manual secret, and the 6-digit verification input.
const TwoFactorSetupView = ({ otpauthUrl, secret, verificationCode, onChangeCode, onActivate, onCancel, onCopySecret, isLoading, theme, textStyles, containerStyles }: TwoFactorSetupViewProps) => {
	const { t } = useTranslation()
	// El QR del autenticador se escanea con otro dispositivo: brillo al máximo mientras se enseña
	useMaxBrightness()
	return (
	<QPKeyboardView
		actions={
			<>
				<QPButton
					title={t('settings.twoFactor.setup.activateButton')}
					onPress={onActivate}
					loading={isLoading}
					disabled={isLoading || verificationCode.length !== 6}
				/>
				<QPButton
					title={t('common.actions.cancel')}
					onPress={onCancel}
					disabled={isLoading}
					variant="secondary"
				/>
			</>
		}
		actionsContainerStyle={{ gap: theme.spacing.smd }}
	>

		<Text style={textStyles.h1}>{t('settings.twoFactor.setup.title')}</Text>
		<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
			{t('settings.twoFactor.setup.subtitle')}
		</Text>

		{/* QR Code */}
		<QPQRCode data={otpauthUrl} size={200} style={styles.qr} />

		{/* Manual secret */}
		<View style={[containerStyles.card, { marginTop: theme.spacing.mdl }]}>
			<Text style={[textStyles.h5, { color: theme.colors.secondaryText, marginBottom: theme.spacing.sm }]}>
				{t('settings.twoFactor.setup.manualEntry')}
			</Text>
			<Pressable onPress={onCopySecret} style={[styles.secretContainer, { backgroundColor: tint(theme, 'primary'), borderRadius: theme.borderRadius.control }]}>
				<Text style={[styles.secretText, { color: theme.colors.primaryInk, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.monoMedium }]} selectable>
					{secret}
				</Text>
				<QPIcon name="copy" size={16} color={theme.colors.primaryInk} />
			</Pressable>
		</View>

		{/* Verification code input */}
		<View style={{ marginTop: theme.spacing.mdl }}>
			<Text style={[textStyles.h5, { color: theme.colors.secondaryText, marginBottom: theme.spacing.sm }]}>
				{t('settings.twoFactor.setup.enterCode')}
			</Text>
			<QPInput
				value={verificationCode}
				onChangeText={onChangeCode}
				placeholder="000000"
				keyboardType="number-pad"
				maxLength={6}
				prefixIconName="key"
				style={[styles.codeInput, { fontSize: theme.typography.fontSize.xxl }]}
			/>
		</View>

	</QPKeyboardView>
	)
}

const styles = StyleSheet.create({
	qr: {
		marginTop: 20,
	},
	secretContainer: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		padding: 12,
	},
	secretText: {
		letterSpacing: 1,
		flex: 1,
		marginRight: 8
	},
	codeInput: {
		textAlign: 'center',
		letterSpacing: 8
	}
})

export default TwoFactorSetupView
