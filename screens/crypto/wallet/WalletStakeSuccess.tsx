import { useMemo } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { useEffectiveRegistry } from '../../../wallet/registry/appRpcRouter'
import { explorerTxUrl } from '../../../wallet/assets'
import { displayAmount } from '../../../wallet/chains/units'
import { isStakingKind } from '../../../wallet/staking/types'
import { useAssetCatalog } from './walletQueries'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../ui/particles/QPNotice'
import QPResultHero from '../../../ui/particles/QPResultHero'
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'

// Navigation
import { ROUTES } from '../../../routes'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletStakeSuccess'>

/** Acciones de ENTRADA: tras ellas se cuenta "qué pasa ahora" (activación, ciclo). */
const ENTRY_ACTIONS = new Set(['stake', 'delegate'])
/** Acciones de SALIDA: tras ellas se cuenta cuándo vuelve el dinero. */
const EXIT_ACTIONS = new Set(['unstake', 'revoke'])

/**
 * Tx de staking difundida: qué se hizo, qué pasa ahora en esa red, hash y
 * explorador. "Ver mi staking" vuelve a la ficha de staking del activo
 * (la que ya está en la pila si se llegó desde ella; nunca vuelve al formulario).
 */
const WalletStakeSuccess = ({ navigation, route }: Props) => {

	const { assetId, action, txid, amount, note } = route.params
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	const catalog = useAssetCatalog()
	const registry = useEffectiveRegistry()
	const asset = useMemo(() => catalog.find(a => a.id === assetId), [catalog, assetId])
	const explorer = asset ? explorerTxUrl(registry.chains[asset.chainKey], txid) : null
	const kind = asset && isStakingKind(asset.kind) ? asset.kind : null
	const next = !kind ? null
		: ENTRY_ACTIONS.has(action) ? t(`crypto.staking.success.next.${kind}`)
			: EXIT_ACTIONS.has(action) ? t(`crypto.staking.success.exit.${kind}`)
				: null

	return (
		<View style={[containerStyles.subContainer, { paddingBottom: theme.spacing.xl }]}>
			<View style={styles.body}>
				<QPResultHero
					icon={ENTRY_ACTIONS.has(action) ? 'seedling' : 'check'}
					title={t(`crypto.staking.success.title.${action}`)}
					body={next ?? undefined}
					figure={amount ? (
						<View style={[styles.amountRow, { gap: theme.spacing.sm, marginTop: theme.spacing.sm }]}>
							{asset && <QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} size={32} />}
							<Text style={[textStyles.h2, { color: theme.colors.primaryText }]}>{displayAmount(amount)} {asset?.symbol ?? ''}</Text>
						</View>
					) : undefined}
				/>
				{note === 'votePending' && (
					<QPNotice tone="warning" style={[styles.stretch, { marginTop: theme.spacing.md }]}>{t('crypto.staking.success.votePending')}</QPNotice>
				)}

				<QPCard style={[styles.stretch, { marginTop: theme.spacing.lg, paddingVertical: theme.spacing.xs }]}>
					<QPKeyValueRow label={t('crypto.staking.success.txid')} value={txid} mono copy copyMessage={t('crypto.wallet.send.hashCopied')} last />
				</QPCard>
			</View>

			<View style={{ gap: theme.spacing.sm }}>
				{!!explorer && <QPButton title={t('crypto.wallet.asset.openExplorer')} icon="up-right-from-square" variant="secondary" onPress={() => Linking.openURL(explorer).catch(() => {})} />}
				<QPButton title={t('crypto.staking.success.viewStaking')} onPress={() => navigation.popTo(ROUTES.WALLET_STAKE, { assetId })} testID="stake-success-view" />
				<QPButton title={t('crypto.staking.success.done')} variant="secondary" onPress={() => navigation.popToTop()} />
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
	stretch: { alignSelf: 'stretch' },
	amountRow: { flexDirection: 'row', alignItems: 'center' },
})

export default WalletStakeSuccess
