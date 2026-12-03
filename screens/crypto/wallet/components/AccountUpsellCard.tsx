import { Text } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'
import type { NavigationProp } from '@react-navigation/native'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'

// UI
import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import QPEmptyState from '../../../../ui/particles/QPEmptyState'
import QPPressable from '../../../../ui/particles/QPPressable'

// Navigation
import { ROUTES } from '../../../../routes'
import type { RootStackParamList } from '../../../../types/navigation'

type Props = {
	/**
	 * `full`: tarjeta de WalletOnly con todo lo que añade la cuenta.
	 * `history`: hueco del historial en WalletAsset (el proxy exige sesión).
	 */
	variant?: 'full' | 'history'
}

/**
 * Invitación a crear la cuenta QvaPay desde el modo wallet (sin sesión). La
 * wallet sigue siendo la misma al registrarse: la seed vive en el teléfono y
 * WalletContext registra sus direcciones públicas en cuanto hay sesión.
 */
const AccountUpsellCard = ({ variant = 'full' }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const navigation = useNavigation<NavigationProp<RootStackParamList>>()

	const openRegister = () => navigation.navigate(ROUTES.REGISTER_SCREEN)

	if (variant === 'history') {
		return (
			<QPEmptyState
				testID="account-upsell-history"
				variant="card"
				icon="clock-rotate-left"
				title={t('crypto.wallet.guest.historyLocked')}
				style={{ paddingVertical: theme.spacing.mdl }}
				action={(
					<QPPressable onPress={openRegister} style={{ paddingVertical: theme.spacing.xs, paddingHorizontal: theme.spacing.smd }} accessibilityRole="button">
						<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>{t('crypto.wallet.guest.upsell.cta')}</Text>
					</QPPressable>
				)}
			/>
		)
	}

	return (
		<QPCard testID="account-upsell-full" icon="user-plus" title={t('crypto.wallet.guest.upsell.title')} subtitle={t('crypto.wallet.guest.upsell.body')}>
			<QPButton title={t('crypto.wallet.guest.upsell.cta')} onPress={openRegister} size="lg" />
		</QPCard>
	)
}

export default AccountUpsellCard
