import { useCallback, useMemo, useState } from 'react'
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { tint, useContainerStyles, useTextStyles } from '../../../../theme/themeUtils'

// UI
import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import QPEmptyState from '../../../../ui/particles/QPEmptyState'
import QPIcon from '../../../../ui/particles/QPIcon'
import QPNotice from '../../../../ui/particles/QPNotice'
import QPPressable from '../../../../ui/particles/QPPressable'
import QPSkeletonList from '../../../../ui/particles/QPSkeletonList'
import { createHiddenRefreshControl } from '../../../../ui/QPRefreshIndicator'
import { SATS_COLOR } from '../../../settings/subpanels/lightning/satsColor'
import LightningAddressRow from './LightningAddressRow'
import LightningPaymentRow from './LightningPaymentRow'
import LightningPaymentSheet from './LightningPaymentSheet'
import LightningSetup from './LightningSetup'
import WalletAuthModal from '../components/WalletAuthModal'

// Datos
import { useSettings } from '../../../../settings/SettingsContext'
import { useWallet } from '../../../../wallet/WalletContext'
import { useEffectiveRegistry } from '../../../../wallet/registry/appRpcRouter'
import { explorerTxUrl } from '../../../../wallet/assets'
import { formatPercent, formatSat, pendingProgress, satsToUsd } from '../../../../wallet/lightning/lightningModel'
import { getDateLocale } from '../../../../i18n'
import { useAssetCatalog, usePriceMap } from '../walletQueries'
import { formatUsd } from '../walletFormat'
import { useLightningOverview, useLightningPayments } from './lightningQueries'
import { useLightningActions } from './useLightningActions'
import { lightningErrorText } from './lightningErrors'
import type { WalletLnPayment } from '../../../../types/domain'

// Navigation
import { ROUTES } from '../../../../routes'
import type { RootStackParamList } from '../../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletLightning'>

/**
 * Lightning de la wallet: saldo en sats, la dirección `nombre@qvpay.me`, qué pasa con lo que
 * llega (quedarse los sats o convertirlo a una estable de esta wallet) y los movimientos.
 * Sin dirección, la misma pantalla ofrece activarla (`LightningSetup`).
 */
const WalletLightning = ({ navigation }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const locale = getDateLocale()

	const { isBackedUp } = useWallet()
	const overview = useLightningOverview()
	const { config, state, registered } = overview
	const payments = useLightningPayments(!!state)
	const prices = usePriceMap()
	const catalog = useAssetCatalog()
	const registry = useEffectiveRegistry()
	const { getSetting } = useSettings()
	const showBalance = getSetting('privacy', 'showBalance', true) as boolean

	const [refreshing, setRefreshing] = useState(false)
	const [detail, setDetail] = useState<WalletLnPayment | null>(null)
	const [convertAuth, setConvertAuth] = useState(false)
	const [converting, setConverting] = useState(false)
	const { convert } = useLightningActions()

	const items = useMemo(() => payments.data?.pages.flatMap(page => page.items) ?? [], [payments.data])
	const target = state?.target ? catalog.find(asset => asset.id === state.target!.asset) ?? null : null
	const targetLabel = target ? `${target.symbol} · ${target.chainName}` : null
	const payoutLabelOf = useCallback((payment: WalletLnPayment) => {
		const asset = payment.payout ? catalog.find(a => a.id === payment.payout!.asset) : null
		return asset ? `${asset.symbol} · ${asset.chainName}` : null
	}, [catalog])

	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		overview.refetch()
		await payments.refetch().catch(() => {})
		setRefreshing(false)
	}, [overview, payments])

	const openPayment = useCallback((payment: WalletLnPayment) => {
		const txid = payment.payout?.txid
		if (payment.kind === 'payout' && txid) {
			const asset = catalog.find(a => a.id === payment.payout!.asset)
			const url = asset ? explorerTxUrl(registry.chains[asset.chainKey], txid) : null
			if (url) { Linking.openURL(url).catch(() => {}); return }
		}
		setDetail(payment)
	}, [catalog, registry])

	// Convertir YA lo pendiente, sin esperar al umbral: mueve dinero (mantener + PIN + firma)
	const onConvertAuthorized = async () => {
		setConvertAuth(false)
		if (converting) return
		setConverting(true)
		const result = await convert()
		setConverting(false)
		if (result.success) toast.success(t('crypto.lightning.pending.converted'))
		else toast.error(lightningErrorText(t, result))
	}

	const requestBackup = () => navigation.navigate(ROUTES.WALLET_BACKUP, { resume: true })

	if (overview.checking) {
		return <View style={containerStyles.subContainer}><QPSkeletonList rows={4} /></View>
	}

	if (!overview.available) {
		return (
			<View style={[containerStyles.subContainer, styles.center]}>
				<QPEmptyState icon="bolt" title={t('crypto.lightning.unavailable.title')} body={t('crypto.lightning.unavailable.body')} onRetry={overview.refetch} />
			</View>
		)
	}

	if (registered === false && config) return <LightningSetup config={config} isBackedUp={isBackedUp} onBackup={requestBackup} />

	if (!state) {
		return (
			<View style={containerStyles.subContainer}>
				{overview.isError
					? <QPEmptyState icon="bolt" title={t('crypto.lightning.loadError')} onRetry={overview.refetch} />
					: <QPSkeletonList rows={4} />}
			</View>
		)
	}

	const btcPrice = prices.BTC ?? null
	const balanceUsd = satsToUsd(state.balance_sat, btcPrice)
	const stable = state.mode === 'stable' && !!state.target
	const progress = stable ? pendingProgress(state.pending.usd, state.target?.threshold_usd) : 0
	// Lo pendiente tiene que llegar al mínimo de la red de destino (el servidor lo vuelve a mirar)
	const targetMin = config?.targets.find(option => option.asset === state.target?.asset)?.min_threshold_usd ?? null
	const canConvert = stable && state.pending.sat > 0 && (targetMin === null || (state.pending.usd ?? 0) >= targetMin)

	return (
		<ScrollView
			style={containerStyles.subContainer}
			contentContainerStyle={styles.content}
			showsVerticalScrollIndicator={false}
			refreshControl={createHiddenRefreshControl(refreshing, onRefresh)}
			testID="wallet-lightning"
		>
			<View style={styles.hero}>
				<View style={[styles.heroIcon, { backgroundColor: tint(theme, 'warning'), borderRadius: theme.borderRadius.full }]}>
					<QPIcon name="bolt" size={22} color={SATS_COLOR} />
				</View>
				<Text style={[textStyles.amount, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.displaySm }]} testID="ln-balance">
					{showBalance ? t('crypto.lightning.sats', { amount: formatSat(state.balance_sat, locale) }) : '••••'}
				</Text>
				{showBalance && balanceUsd !== null && (
					<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>≈ {formatUsd(balanceUsd)}</Text>
				)}
			</View>

			<View style={styles.actions}>
				<View style={styles.action}>
					<QPButton title={t('crypto.lightning.receive')} icon="qrcode" onPress={() => (isBackedUp ? navigation.navigate(ROUTES.WALLET_LIGHTNING_RECEIVE) : requestBackup())} testID="ln-receive" />
				</View>
				<View style={styles.action}>
					<QPButton title={t('crypto.lightning.send')} icon="paper-plane" variant="secondary" onPress={() => navigation.navigate(ROUTES.WALLET_LIGHTNING_SEND, undefined)} disabled={state.balance_sat <= 0} testID="ln-send" />
				</View>
			</View>

			{!state.receiving && (
				<QPNotice tone="warning" title={t('crypto.lightning.notReceiving.title')} testID="ln-not-receiving">
					{t(`crypto.lightning.notReceiving.reasons.${state.reason_code ?? 'OTHER'}`, { defaultValue: t('crypto.lightning.notReceiving.reasons.OTHER') })}
				</QPNotice>
			)}

			<QPCard>
				<LightningAddressRow address={state.address.address} testID="ln-address" />
			</QPCard>

			<QPCard>
				<QPPressable onPress={() => navigation.navigate(ROUTES.WALLET_LIGHTNING_SETTINGS)} style={styles.modeRow} accessibilityRole="button" testID="ln-mode">
					<View style={[styles.modeIcon, { backgroundColor: tint(theme, stable ? 'success' : 'warning'), borderRadius: theme.borderRadius.control }]}>
						<QPIcon name={stable ? 'arrows-rotate' : 'bolt'} size={16} color={stable ? theme.colors.successText : SATS_COLOR} />
					</View>
					<View style={styles.flex}>
						<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>{t('crypto.lightning.mode.label')}</Text>
						<Text style={{ color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }}>
							{stable && targetLabel ? t('crypto.lightning.mode.stableTo', { asset: targetLabel }) : t('crypto.lightning.mode.sats')}
						</Text>
					</View>
					<QPIcon name="chevron-right" size={12} color={theme.colors.tertiaryText} />
				</QPPressable>

				{stable && !!state.target && (
					<View style={[styles.pending, { borderTopColor: theme.colors.line }]}>
						<View style={styles.pendingHead}>
							<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>
								{t('crypto.lightning.pending.label')}
							</Text>
							<Text style={{ color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>
								{showBalance
									? t('crypto.lightning.pending.ofThreshold', {
										amount: state.pending.usd === null ? '—' : `${state.pending.usd_locked ? '' : '≈ '}${formatUsd(state.pending.usd)}`,
										threshold: formatUsd(state.target.threshold_usd),
									})
									: '••••'}
							</Text>
						</View>
						<View style={[styles.bar, { backgroundColor: theme.colors.elevation, borderRadius: theme.borderRadius.full }]}>
							<View style={[styles.barFill, { width: `${Math.round(progress * 100)}%`, backgroundColor: theme.colors.success, borderRadius: theme.borderRadius.full }]} />
						</View>
						<Text style={{ color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>
							{t('crypto.lightning.pending.hint', { asset: targetLabel ?? '', fee: formatPercent(state.fees.bps, getDateLocale()) })}
						</Text>
						{state.pending.sat > 0 && (
							<QPButton
								title={t('crypto.lightning.pending.convertNow')}
								variant="secondary"
								size="md"
								hold
								disabled={!canConvert}
								loading={converting}
								onPress={() => setConvertAuth(true)}
								testID="ln-convert-now"
							/>
						)}
						{state.pending.sat > 0 && !canConvert && targetMin !== null && (
							<Text style={{ color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>
								{t('crypto.lightning.pending.minToConvert', { min: formatUsd(targetMin) })}
							</Text>
						)}
					</View>
				)}
			</QPCard>

			<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('crypto.lightning.payments.title')}</Text>
			<QPCard flush style={{ paddingHorizontal: theme.spacing.smd }}>
				{payments.isLoading
					? <QPSkeletonList rows={3} style={styles.skeleton} />
					: items.length === 0
						// Un fallo no es «no hay movimientos»
						? payments.isError
							? <QPEmptyState variant="plain" icon="bolt" title={t('crypto.lightning.loadError')} onRetry={() => { payments.refetch().catch(() => {}) }} />
							: <QPEmptyState variant="plain" icon="bolt" title={t('crypto.lightning.payments.empty')} body={t('crypto.lightning.payments.emptyBody')} />
						: items.map((payment, index) => (
							<LightningPaymentRow
								key={payment.id}
								payment={payment}
								payoutLabel={payoutLabelOf(payment)}
								showBalance={showBalance}
								last={index === items.length - 1}
								onPress={openPayment}
							/>
						))}
			</QPCard>
			{payments.hasNextPage && (
				<QPButton title={t('crypto.lightning.payments.more')} variant="ghost" size="md" loading={payments.isFetchingNextPage} onPress={() => { payments.fetchNextPage().catch(() => toast.error(t('crypto.lightning.loadError'))) }} />
			)}

			<QPNotice tone="neutral" icon="shield-halved" size="sm">{t('crypto.lightning.custody')}</QPNotice>

			<WalletAuthModal visible={convertAuth} subtitle={t('crypto.lightning.pending.authSubtitle', { asset: targetLabel ?? '' })} onClose={() => setConvertAuth(false)} onAuthorized={onConvertAuthorized} />
			<LightningPaymentSheet payment={detail} payoutLabel={detail ? payoutLabelOf(detail) : null} onClose={() => setDetail(null)} />
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	center: { alignItems: 'center', justifyContent: 'center' },
	content: { gap: 12, paddingTop: 8, paddingBottom: 32 },
	hero: { alignItems: 'center', gap: 6, paddingVertical: 8 },
	heroIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
	actions: { flexDirection: 'row', gap: 8 },
	action: { flex: 1 },
	flex: { flex: 1, minWidth: 0 },
	modeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
	modeIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
	pending: { gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
	pendingHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
	bar: { height: 6, overflow: 'hidden' },
	barFill: { height: 6 },
	skeleton: { paddingVertical: 12 },
})

export default WalletLightning
