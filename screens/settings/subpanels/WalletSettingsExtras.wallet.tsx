import { Linking, StyleSheet, Text } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'
import type { NavigationProp } from '@react-navigation/native'
import DeviceInfo from 'react-native-device-info'

import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles } from '../../../theme/themeUtils'
import QPCard from '../../../ui/particles/QPCard'
import QPSectionHeader from '../../../ui/particles/QPSectionHeader'
import WalletSettingsRow from './WalletSettingsRow'
import { ROUTES } from '../../../routes'
import type { SettingsStackParamList } from '../../../types/navigation'

const PRIVACY_URL = 'https://www.qvapay.com/privacy'
const SUPPORT_URL = 'https://www.qvapay.com/support'

const open = (url: string) => { Linking.openURL(url).catch(() => {}) }

/** Edición wallet-only: «Mi wallet» es el único menú, así que aquí van apariencia, ayuda y legales. */
const WalletSettingsExtras = () => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const navigation = useNavigation<NavigationProp<SettingsStackParamList>>()

	return (
		<>
			<QPSectionHeader title={t('settings.menu.groups.appearance')} variant="kicker" style={styles.sectionTitle} />
			<QPCard flush style={styles.card}>
				<WalletSettingsRow icon="palette" color="#8B5CF6" title={t('settings.menu.items.theme')} onPress={() => navigation.navigate(ROUTES.THEME)} />
				<WalletSettingsRow icon="font" color="#F59E0B" title={t('settings.menu.items.fontSize')} onPress={() => navigation.navigate(ROUTES.FONT_SIZE)} />
				<WalletSettingsRow icon="language" color="#3B82F6" title={t('settings.menu.items.language')} last onPress={() => navigation.navigate(ROUTES.LANGUAGE)} />
			</QPCard>

			<QPSectionHeader title={t('crypto.wallet.walletOnly.about.title')} variant="kicker" style={styles.sectionTitle} />
			<QPCard flush style={styles.card}>
				<WalletSettingsRow testID="wallet-only-support" icon="headset" color="#10B981" title={t('crypto.wallet.walletOnly.about.support')} onPress={() => open(SUPPORT_URL)} />
				<WalletSettingsRow testID="wallet-only-privacy" icon="shield-halved" color="#64748B" title={t('crypto.wallet.walletOnly.about.privacy')} onPress={() => open(PRIVACY_URL)} />
				<WalletSettingsRow testID="wallet-only-terms" icon="file-lines" color="#64748B" title={t('crypto.wallet.walletOnly.about.terms')} last onPress={() => open(ROUTES.TERMS_AND_CONDITIONS)} />
			</QPCard>
			<Text style={[textStyles.caption, styles.version, { color: theme.colors.tertiaryText }]}>v{DeviceInfo.getVersion()}</Text>
		</>
	)
}

const styles = StyleSheet.create({
	sectionTitle: { marginLeft: 4, marginBottom: 8, marginTop: 16 },
	card: { paddingHorizontal: 12 },
	version: { textAlign: 'center', marginTop: 12 },
})

export default WalletSettingsExtras
