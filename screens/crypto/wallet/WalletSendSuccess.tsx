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
import { useAssetCatalog } from './walletQueries'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPResultHero from '../../../ui/particles/QPResultHero'
import { ADDRESS_SLOT, InlineAddress } from '../../../ui/particles/QPAddress'
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'

// Navigation
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletSendSuccess'>

/** Tx difundida: hash, destino y salida al explorador. `Listo` vuelve a la wallet. */
const WalletSendSuccess = ({ navigation, route }: Props) => {

	const { assetId, txid, amount, to } = route.params
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	const catalog = useAssetCatalog()
	const registry = useEffectiveRegistry()
	const asset = useMemo(() => catalog.find(a => a.id === assetId), [catalog, assetId])
	const explorer = asset ? explorerTxUrl(registry.chains[asset.chainKey], txid) : null

	return (
		<View style={[containerStyles.subContainer, { paddingBottom: theme.spacing.xl }]}>
			<View style={styles.body}>
				<QPResultHero
					icon="check"
					title={t('crypto.wallet.send.successTitle')}
					body={t('crypto.wallet.send.successSubtitle')}
					figure={(
						<View style={[styles.amountRow, { gap: theme.spacing.sm, marginTop: theme.spacing.sm }]}>
							{asset && <QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} size={32} />}
							<Text style={[textStyles.h2, { color: theme.colors.primaryText }]}>−{displayAmount(amount)} {asset?.symbol ?? ''}</Text>
						</View>
					)}
				>
					<Text style={[textStyles.h6, styles.centered, { color: theme.colors.secondaryText }]}>
						<InlineAddress text={t('crypto.wallet.asset.to', { address: ADDRESS_SLOT })} address={to} visible={{ head: 8, tail: 8 }} style={textStyles.h6} />
					</Text>
				</QPResultHero>

				<QPCard style={[styles.card, { marginTop: theme.spacing.lg, paddingVertical: theme.spacing.xs }]}>
					<QPKeyValueRow label={t('crypto.wallet.txDetail.hash')} value={txid} mono copy copyMessage={t('crypto.wallet.send.hashCopied')} last />
				</QPCard>
			</View>

			<View style={{ gap: theme.spacing.sm }}>
				{!!explorer && <QPButton title={t('crypto.wallet.asset.openExplorer')} icon="up-right-from-square" variant="secondary" onPress={() => Linking.openURL(explorer).catch(() => {})} />}
				<QPButton title={t('crypto.wallet.send.done')} onPress={() => navigation.popToTop()} />
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
	centered: { textAlign: 'center' },
	card: { alignSelf: 'stretch' },
	amountRow: { flexDirection: 'row', alignItems: 'center' },
})

export default WalletSendSuccess
