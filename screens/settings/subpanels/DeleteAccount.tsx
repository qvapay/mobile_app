import { View, Text, ScrollView, Linking } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, tint } from '../../../theme/themeUtils'

// Icons
import QPIcon from '../../../ui/particles/QPIcon'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPNotice from '../../../ui/particles/QPNotice'
import { QPBulletList } from '../../../ui/particles/QPList'

// Los text son claves de i18n resueltas en render (constante de módulo)
// Tipos
import type { IconName } from '../../../ui/icons/map'

/** Consecuencias listadas antes de borrar: icono + clave i18n. */
type Consequence = { icon: IconName, text: string }

const CONSEQUENCES: Consequence[] = [
	{
		icon: 'wallet',
		text: 'settings.deleteAccount.consequences.balance',
	},
	{
		icon: 'clock-rotate-left',
		text: 'settings.deleteAccount.consequences.history',
	},
	{
		icon: 'handshake',
		text: 'settings.deleteAccount.consequences.p2pOffers',
	},
	{
		icon: 'address-card',
		text: 'settings.deleteAccount.consequences.kycData',
	},
	{
		icon: 'user-slash',
		text: 'settings.deleteAccount.consequences.username',
	},
]

const handleOpenSupport = () => { Linking.openURL('https://support.qvapay.com') }

const DeleteAccount = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false}>

				<Text style={textStyles.h1}>{t('settings.deleteAccount.title')}</Text>
				<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
					{t('settings.deleteAccount.subtitle')}
				</Text>

				{/* Warning icon */}
				<View style={{ alignItems: 'center', paddingVertical: theme.spacing.xl }}>
					<View style={{
						width: 64,
						height: 64,
						borderRadius: 32,
						alignItems: 'center',
						justifyContent: 'center',
						backgroundColor: tint(theme, 'danger'),
					}}>
						<QPIcon name="triangle-exclamation" size={28} color={theme.colors.dangerText} />
					</View>
				</View>

				{/* Consequences */}
				<QPCard title={t('settings.deleteAccount.consequencesTitle')} style={{ marginBottom: theme.spacing.md }}>
					<QPBulletList tone="danger" items={CONSEQUENCES.map(item => ({ icon: item.icon, title: t(item.text) }))} />
				</QPCard>

				{/* Support info */}
				<QPNotice tone="info" icon="headset">{t('settings.deleteAccount.supportInfo')}</QPNotice>

			</ScrollView>

			<View style={containerStyles.bottomButtonContainer}>
				<QPButton
					title={t('settings.deleteAccount.contactSupport')}
					onPress={handleOpenSupport}
					variant="danger"
				/>
			</View>
		</View>
	)
}

export default DeleteAccount
