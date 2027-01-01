import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { rowDivider, tint, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import type { WalletSummary } from '../../../wallet/WalletContext'
import { walletScope } from '../../../wallet/derive'
import { MAX_WALLETS } from '../../../wallet/walletList'

// UI
import QPAddress from '../../../ui/particles/QPAddress'
import { QPBadge } from '../../../ui/particles/QPBadge'
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPIcon from '../../../ui/particles/QPIcon'
import QPPressable from '../../../ui/particles/QPPressable'

// Navigation
import { ROUTES } from '../../../routes'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletList'>

/**
 * Las wallets del teléfono. Tocar una la pone en uso y vuelve; «Añadir wallet» lleva al alta con
 * `add`. Renombrar, ver las llaves y eliminar son de la que está en uso (Mi wallet).
 */
const WalletList = ({ navigation }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const { wallets, activeId, switchWallet } = useWallet()
	const [switching, setSwitching] = useState(false)
	const full = wallets.length >= MAX_WALLETS

	const choose = async (id: string) => {
		if (switching) return
		setSwitching(true)
		await switchWallet(id)
		navigation.goBack()
	}

	const badge = (wallet: WalletSummary) => {
		if (wallet.needsRecovery) return <QPBadge size="sm" tone="warning" label={t('crypto.wallet.list.needsRecovery')} />
		return wallet.isBackedUp ? null : <QPBadge size="sm" tone="warning" label={t('crypto.wallet.list.notBackedUp')} />
	}

	return (
		<View style={[containerStyles.subContainer, styles.container]}>
			<ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
				<QPCard flush style={styles.card}>
					{wallets.map((wallet, index) => {
						const selected = wallet.id === activeId
						const address = wallet.addresses ? walletScope(wallet.addresses) : ''
						return (
							<QPPressable
								key={wallet.id}
								testID={`wallet-list-item-${index}`}
								onPress={() => choose(wallet.id)}
								style={[styles.row, rowDivider(theme, index === wallets.length - 1)]}
								accessibilityRole="radio"
								accessibilityState={{ checked: selected }}
								accessibilityLabel={wallet.name}
							>
								<View style={[styles.icon, { backgroundColor: tint(theme, 'primary') }]}>
									<QPIcon name={wallet.keyFamily ? 'key' : 'wallet'} size={18} color={theme.colors.primaryInk} />
								</View>
								<View style={styles.texts}>
									<View style={styles.nameRow}>
										<Text style={[textStyles.h4, styles.name, { color: theme.colors.primaryText }]} numberOfLines={1}>{wallet.name}</Text>
										{badge(wallet)}
									</View>
									<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]} numberOfLines={1}>
										{wallet.keyFamily ? t('crypto.wallet.list.keyOf', { network: t(`crypto.wallet.settings.families.${wallet.keyFamily}`) }) : t('crypto.wallet.list.phrase')}
									</Text>
									{!!address && <QPAddress address={address} highlight={false} style={[textStyles.h6, { color: theme.colors.tertiaryText }]} numberOfLines={1} />}
								</View>
								{selected && <QPIcon name="circle-check" size={20} color={theme.colors.primaryInk} />}
							</QPPressable>
						)
					})}
				</QPCard>
			</ScrollView>
			{full && <Text style={[textStyles.h6, styles.limit, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.list.limit', { max: MAX_WALLETS })}</Text>}
			<QPButton testID="wallet-list-add" title={t('crypto.wallet.list.add')} icon="plus" disabled={full} onPress={() => navigation.navigate(ROUTES.WALLET_ONBOARDING, { add: true })} />
		</View>
	)
}

const styles = StyleSheet.create({
	container: { paddingBottom: 30, gap: 12 },
	scroll: { flex: 1 },
	content: { paddingVertical: 8 },
	card: { paddingHorizontal: 12 },
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	icon: { width: 40, height: 40, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
	texts: { flex: 1, gap: 2 },
	nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
	name: { flexShrink: 1 },
	limit: { textAlign: 'center' },
})

export default WalletList
