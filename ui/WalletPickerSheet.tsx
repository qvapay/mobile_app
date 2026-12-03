import { View, Text, ScrollView, Pressable, StyleSheet, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../theme/ThemeContext'
import { tint, useTextStyles } from '../theme/themeUtils'

import QPIcon from './particles/QPIcon'
import QPIconButton from './particles/QPIconButton'
import QPNotice from './particles/QPNotice'
import QPEmptyState from './particles/QPEmptyState'
import QPDialog from './QPDialog'

import { openInWallet } from '../helpers/walletDeeplinks'

// Entrada del registro de wallets (helpers/walletDeeplinks, aún JS): aquí solo
// se leen id y name — el resto viaja opaco hacia openInWallet
type InstalledWallet = { id: string, name: string } & Record<string, unknown>

// Contexto del depósito que se reenvía a openInWallet
type WalletDepositCtx = {
	address: string
	amount?: string | number
	memo?: string
	coin: string
	network?: string
}

type WalletPickerSheetProps = {
	visible: boolean
	wallets: InstalledWallet[]
	ctx?: WalletDepositCtx
	onClose?: () => void
	onOpened?: (wallet: InstalledWallet, ok: boolean) => void
}

/**
 * "Open in your wallet" picker for crypto deposits (Add screen): lists the
 * installed wallets detected by `helpers/walletDeeplinks` and launches the
 * chosen one via its universal link with the deposit context (address, amount,
 * memo). Shows a warning strip when the coin requires a memo, since deep links
 * can't always carry it. Centered-card overlay; backdrop tap dismisses.
 *
 * @param props
 * @param props.visible - Controls modal visibility.
 * @param props.wallets - Installed compatible wallets (empty state if none).
 * @param props.ctx - Deposit context forwarded to `openInWallet` (includes optional `memo`).
 * @param props.onClose - Dismiss handler.
 * @param props.onOpened - Fired after a launch attempt with its result.
 */
const WalletPickerSheet = ({ visible, wallets, ctx, onClose, onOpened }: WalletPickerSheetProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const { height: windowHeight } = useWindowDimensions()

	const handlePick = async (wallet: InstalledWallet) => {
		const ok = await openInWallet(wallet, ctx as WalletDepositCtx)
		onClose?.()
		onOpened?.(wallet, ok)
	}

	const needsMemo = !!ctx?.memo

	return (
		<QPDialog visible={visible} onClose={() => onClose?.()} style={{ maxHeight: windowHeight * 0.75 }}>
			<View style={styles.header}>
				<Text style={[textStyles.h4, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, flex: 1 }]}>{t('ui.walletPicker.title')}</Text>
				<QPIconButton icon="xmark" label={t('common.actions.close')} onPress={onClose} size={32} />
			</View>

			{needsMemo && (
				<QPNotice tone="warning" size="sm" style={styles.memoWarning}>
					{t('ui.walletPicker.memoWarning')}
				</QPNotice>
			)}

			<ScrollView showsVerticalScrollIndicator={false} bounces={false}>
				{wallets?.length ? (
					wallets.map((w) => (
						<Pressable key={w.id} onPress={() => handlePick(w)} style={({ pressed }) => [styles.walletRow, { backgroundColor: pressed ? theme.colors.elevation : 'transparent' }]}>
							<View style={[styles.iconCircle, { backgroundColor: tint(theme, 'primary') }]}>
								<QPIcon name="wallet" size={16} color={theme.colors.primaryInk} />
							</View>
							<Text style={[textStyles.h5, { color: theme.colors.primaryText, flex: 1, marginLeft: 12 }]} numberOfLines={1}>
								{w.name}
							</Text>
							<QPIcon name="arrow-up-right-from-square" size={16} color={theme.colors.secondaryText} />
						</Pressable>
					))
				) : (
					<QPEmptyState icon="wallet" title={t('ui.walletPicker.empty')} />
				)}
			</ScrollView>
		</QPDialog>
	)
}

const styles = StyleSheet.create({
	header: {
		flexDirection: 'row',
		justifyContent: 'space-between',
		alignItems: 'center',
		gap: 8,
		marginBottom: 12,
	},
	memoWarning: {
		marginBottom: 12,
	},
	walletRow: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingVertical: 12,
		paddingHorizontal: 8,
		borderRadius: 8,
	},
	iconCircle: {
		width: 36,
		height: 36,
		borderRadius: 18,
		alignItems: 'center',
		justifyContent: 'center',
	},
})

export default WalletPickerSheet
