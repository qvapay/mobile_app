import { useMemo } from 'react'
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import QPIcon from '../../../ui/particles/QPIcon'
import type { IconName } from '../../../ui/icons/map'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { useEffectiveRegistry } from '../../../wallet/registry/appRpcRouter'
import { assetPrice, explorerTxUrl } from '../../../wallet/assets'
import { displayAmount } from '../../../wallet/chains/units'
import { isZeroTransfer } from '../../../wallet/dust'
import { useAssetCatalog, usePriceMap } from './walletQueries'
import { formatUsd } from './walletFormat'
import { useStakeAccountSet } from './stakingQueries'
import { isNeutralStakeActivity, STAKE_ACTIVITY_ICON, stakeActivityOf } from '../../../wallet/staking/activity'

// Helpers
import { getShortDateTime } from '../../../helpers'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../ui/particles/QPNotice'
import { QPStatusBadge } from '../../../ui/particles/QPBadge'
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'

// Navigation
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { WalletTx } from '../../../types/domain'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletTxDetail'>

const DIRECTION_ICON: Record<WalletTx['direction'], IconName> = { in: 'arrow-down', out: 'arrow-up', self: 'arrows-rotate' }

/**
 * Detalle de un movimiento on-chain de la wallet: cantidad y valor al precio
 * actual, estado, fecha, contrapartes y hash (copiables), comisión y red. El
 * explorador queda como botón, no como único destino del toque.
 */
const WalletTxDetail = ({ route }: Props) => {

	const { assetId, tx } = route.params
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	const catalog = useAssetCatalog()
	const registry = useEffectiveRegistry()
	const prices = usePriceMap()
	const asset = useMemo(() => catalog.find(a => a.id === assetId), [catalog, assetId])
	const chain = asset ? registry.chains[asset.chainKey] : undefined
	const explorer = explorerTxUrl(chain, tx.hash)

	const isFee = tx.kind === 'fee'
	const failed = tx.status === 'failed'
	// Una transferencia de 0 no la hizo el usuario (R-04): se dice, y sus direcciones no se copian
	const spoof = isZeroTransfer(tx)
	// Un "Enviado" a una stake account propia es un movimiento de staking (sigue siendo suyo)
	const stakeAccounts = useStakeAccountSet(asset)
	const activity = stakeActivityOf(tx, stakeAccounts)
	const badgeColor = failed ? theme.colors.danger : isFee ? theme.colors.secondaryText : tx.direction === 'in' ? theme.colors.successText : theme.colors.primary
	const sign = isNeutralStakeActivity(activity) || spoof ? '' : isFee || tx.direction === 'out' ? '−' : tx.direction === 'in' ? '+' : ''
	// Valor al precio de HOY (no al del momento de la tx): se dice en la etiqueta
	const price = asset ? assetPrice(asset, prices) : null
	const usd = price !== null && Number.isFinite(Number(tx.amount)) ? Number(tx.amount) * price : null
	const nativeSymbol = chain?.native.symbol ?? ''

	const title = spoof ? t('crypto.wallet.asset.spoof') : activity ? t(`crypto.staking.activity.${activity}`) : isFee ? t('crypto.wallet.asset.feeEntry') : t(`crypto.wallet.asset.direction.${tx.direction}`)
	const statusKey = tx.status === 'confirmed' ? 'crypto.wallet.txDetail.confirmed' : `crypto.wallet.asset.status.${tx.status}`

	return (
		<ScrollView style={containerStyles.subContainer} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

			<View style={styles.hero}>
				<View style={styles.heroIcon}>
					{asset && <QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} size={56} ringColor={theme.colors.background} />}
					<View style={[styles.badge, { backgroundColor: badgeColor, borderColor: theme.colors.background }]}>
						<QPIcon name={failed ? 'xmark' : activity ? STAKE_ACTIVITY_ICON[activity] : isFee ? 'fire' : DIRECTION_ICON[tx.direction]} size={11} color={theme.colors.buttonText} />
					</View>
				</View>
				<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{title}</Text>
				<Text style={[textStyles.amount, styles.heroAmount, { color: failed ? theme.colors.dangerText : theme.colors.primaryText, fontSize: theme.typography.fontSize.displaySm }]}>{sign}{displayAmount(tx.amount)} {tx.symbol}</Text>
				<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{usd !== null ? t('crypto.wallet.txDetail.usdNow', { value: formatUsd(usd) }) : ' '}</Text>
				<QPStatusBadge status={tx.status} label={t(statusKey)} style={styles.status} />
			</View>

			{/* Una transferencia de 0 (spoof): sus direcciones ni se copian ni se seleccionan */}
			<QPCard style={{ paddingVertical: theme.spacing.xs }}>
				<QPKeyValueRow label={t('crypto.wallet.txDetail.date')} value={getShortDateTime(tx.time * 1000)} />
				<QPKeyValueRow label={t('crypto.wallet.txDetail.network')} value={asset?.chainName ?? ''} />
				{!!tx.from && <QPKeyValueRow label={t('crypto.wallet.send.fromLabel')} value={tx.from} address copy={!spoof} />}
				{!!tx.to && <QPKeyValueRow label={isFee ? t('crypto.wallet.txDetail.contract') : t('crypto.wallet.send.toLabel')} value={tx.to} address copy={!spoof} />}
				{!!tx.fee && !isFee && <QPKeyValueRow label={t('crypto.wallet.send.networkFee')} value={`${displayAmount(tx.fee)} ${nativeSymbol}`} numeric />}
				<QPKeyValueRow label={t('crypto.wallet.txDetail.hash')} value={tx.hash} mono copy copyMessage={t('crypto.wallet.send.hashCopied')} last />
			</QPCard>

			{spoof && <QPNotice testID="tx-spoof-hint" tone="warning">{t('crypto.wallet.txDetail.spoofHint')}</QPNotice>}

			{tx.status === 'pending' && <QPNotice tone="warning" icon="clock">{t('crypto.wallet.txDetail.pendingHint')}</QPNotice>}

			<View style={styles.spacer} />

			{!!explorer && (
				<QPButton title={t('crypto.wallet.asset.openExplorer')} icon="up-right-from-square" onPress={() => Linking.openURL(explorer).catch(() => toast.error(t('crypto.wallet.asset.explorerFailed')))} />
			)}
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	content: { gap: 12, paddingTop: 8, paddingBottom: 24, flexGrow: 1 },
	hero: { alignItems: 'center', gap: 4, paddingBottom: 8 },
	heroIcon: { marginBottom: 8 },
	badge: { position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
	heroAmount: { marginTop: 2 },
	status: { alignSelf: 'center', marginTop: 4 },
	spacer: { flex: 1 },
})

export default WalletTxDetail
