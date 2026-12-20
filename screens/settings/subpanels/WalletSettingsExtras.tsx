import { StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'
import type { NavigationProp } from '@react-navigation/native'

import { useAuth } from '../../../auth/AuthContext'
import { useTheme } from '../../../theme/ThemeContext'
import QPCard from '../../../ui/particles/QPCard'
import QPSectionHeader from '../../../ui/particles/QPSectionHeader'
import WalletSettingsRow from './WalletSettingsRow'
import { ROUTES } from '../../../routes'
import type { RootStackParamList } from '../../../types/navigation'

/**
 * Lo que «Mi wallet» lleva además de la wallet. Sin sesión es el menú del modo wallet (se
 * abre desde el logo) y aquí vive la cuenta. La edición wallet-only pone otra cosa en su
 * lugar (`WalletSettingsExtras.wallet.tsx`).
 */
const WalletSettingsExtras = () => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const { isAuthenticated } = useAuth()
	const navigation = useNavigation<NavigationProp<RootStackParamList>>()

	if (isAuthenticated) return null
	return (
		<>
			<QPSectionHeader title={t('crypto.wallet.settings.account')} variant="kicker" style={styles.sectionTitle} />
			<QPCard flush style={styles.card}>
				<WalletSettingsRow testID="wallet-settings-signin" icon="right-to-bracket" color={theme.colors.primary} title={t('crypto.wallet.guest.signIn')} hint={t('crypto.wallet.settings.signInHint')} onPress={() => navigation.navigate(ROUTES.LOGIN_SCREEN)} />
				<WalletSettingsRow testID="wallet-settings-register" icon="user-plus" color="#10B981" title={t('crypto.wallet.guest.upsell.cta')} hint={t('crypto.wallet.settings.registerHint')} last onPress={() => navigation.navigate(ROUTES.REGISTER_SCREEN)} />
			</QPCard>
		</>
	)
}

const styles = StyleSheet.create({
	sectionTitle: { marginLeft: 4, marginBottom: 8, marginTop: 16 },
	card: { paddingHorizontal: 12 },
})

export default WalletSettingsExtras
