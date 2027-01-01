import { StyleSheet, Text } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'
import type { NavigationProp } from '@react-navigation/native'

import { useTheme } from '../../../../theme/ThemeContext'
import { useWallet } from '../../../../wallet/WalletContext'
import QPIcon from '../../../../ui/particles/QPIcon'
import QPPressable from '../../../../ui/particles/QPPressable'
import { ROUTES } from '../../../../routes'
import type { RootStackParamList } from '../../../../types/navigation'

/** Tope del chip: centrado en la barra de un teléfono de 360, no llega a los botones de los lados. */
const MAX_WIDTH = 160

/** Nombre de la wallet en uso, centrado en la barra superior: tocarlo abre «Mis wallets» (cambiar y añadir). */
const WalletSwitcher = () => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const navigation = useNavigation<NavigationProp<RootStackParamList>>()
	const { wallets, activeId } = useWallet()
	const active = wallets.find(wallet => wallet.id === activeId)
	if (!active) return null
	return (
		<QPPressable
			testID="wallet-switcher"
			onPress={() => navigation.navigate(ROUTES.WALLET_LIST)}
			hitSlop={8}
			style={[styles.chip, { backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.control }]}
			accessibilityRole="button"
			accessibilityLabel={t('crypto.wallet.list.switchLabel', { name: active.name })}
		>
			<QPIcon name={active.keyFamily ? 'key' : 'wallet'} size={14} color={theme.colors.secondaryText} />
			<Text numberOfLines={1} style={[styles.name, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }]}>{active.name}</Text>
			<QPIcon name="chevron-down" size={12} color={theme.colors.secondaryText} />
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, maxWidth: MAX_WIDTH },
	name: { flexShrink: 1 },
})

export default WalletSwitcher
