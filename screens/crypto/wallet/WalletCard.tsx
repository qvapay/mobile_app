import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../../../ui/particles/QPIcon'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { tint, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'

// UI
import QPCard from '../../../ui/particles/QPCard'
import QPPressable from '../../../ui/particles/QPPressable'

// Navigation
import { useNavigation } from '@react-navigation/native'
import { ROUTES } from '../../../routes'

/**
 * Card de la wallet self-custody en el dashboard del tab Crypto, para los
 * estados previos a la wallet activa: sin wallet (CTA crear/importar), backup
 * pendiente (retomarlo) y `recovery` (hay una wallet cuyas llaves no se pueden
 * usar: se restaura, no se crea otra). Con la wallet respaldada no pinta nada:
 * manda WalletHome (saldo + activos).
 */
const WalletCard = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const navigation = useNavigation()

	const { isReady, hasWallet, isBackedUp, recovery } = useWallet()

	// Sin hidratar no se decide nada; activa y respaldada, manda WalletHome
	if (!isReady || (hasWallet && isBackedUp)) return null

	return (
		<QPCard icon="key" title={t('crypto.wallet.card.title')}>

			{recovery ? (
				// Hay una wallet aquí cuyas llaves no se pueden usar: nada de «crear», se restaura
				<QPPressable testID="wallet-card-recovery" onPress={() => navigation.navigate(ROUTES.WALLET_ONBOARDING)} style={styles.ctaRow} accessibilityRole="button">
					<QPIcon name="triangle-exclamation" size={16} color={theme.colors.warningText} />
					<Text style={[textStyles.h5, styles.ctaText, { color: theme.colors.warningText }]}>{t('crypto.wallet.card.recovery')}</Text>
					<QPIcon name="chevron-right" size={12} color={theme.colors.secondaryText} />
				</QPPressable>
			) : !hasWallet ? (
				<QPPressable
					onPress={() => navigation.navigate(ROUTES.WALLET_ONBOARDING)}
					style={styles.ctaRow}
					accessibilityRole="button"
					// El botón no lleva rótulo: la etiqueta vive aquí para VoiceOver/TalkBack
					accessibilityLabel={t('crypto.wallet.card.create')}
				>
					<Text style={[textStyles.h5, styles.ctaText, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.card.subtitle')}</Text>
					<View style={[styles.ctaIcon, { backgroundColor: tint(theme, 'primary') }]}>
						<QPIcon name="plus" size={16} color={theme.colors.primaryInk} />
					</View>
				</QPPressable>
			) : !isBackedUp ? (
				<QPPressable onPress={() => navigation.navigate(ROUTES.WALLET_BACKUP)} style={styles.ctaRow}>
					<QPIcon name="triangle-exclamation" size={16} color={theme.colors.warningText} />
					<Text style={[textStyles.h5, styles.ctaText, { color: theme.colors.warningText }]}>{t('crypto.wallet.card.resumeBackup')}</Text>
					<QPIcon name="chevron-right" size={12} color={theme.colors.secondaryText} />
				</QPPressable>
			) : null}
		</QPCard>
	)
}

const styles = StyleSheet.create({
	ctaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
	// Botón-icono = squircle con radio proporcional (34→12), no círculo: la
	// píldora/círculo queda para estado, el squircle para acción.
	ctaIcon: { width: 34, height: 34, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
	ctaText: { flex: 1 },
})

export default WalletCard
