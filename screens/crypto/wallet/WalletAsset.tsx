import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import { FlashList } from '@shopify/flash-list'
import QPIcon from '../../../ui/particles/QPIcon'
import type { IconName } from '../../../ui/icons/map'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import type { Theme } from '../../../theme/ThemeContext'
import { tint, toneInk, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'
import type { Tone } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { useEffectiveRegistry } from '../../../wallet/registry/appRpcRouter'
import { addressForKind, assetPrice, explorerAddressUrl } from '../../../wallet/assets'
import { displayAmount } from '../../../wallet/chains/units'
import { DUST_USD_THRESHOLD, isZeroTransfer, splitDust } from '../../../wallet/dust'
import { activityTypesFor, filterActivity } from '../../../wallet/activityFilter'
import type { ActivityDirection, ActivityType } from '../../../wallet/activityFilter'
import { markHistoryFresh, useAssetBalanceWatch, usePriceMap, useTronForeignControl, useWalletAssets, useWalletHistory } from './walletQueries'
import { useXStockShares } from '../stocks/xstocksPrices'
import { formatUsd, isRecentTx, shortTxDate } from './walletFormat'
import { canSendAsset } from './walletSendActions'
import useCanSwapAsset from './useCanSwapAsset'
import { isDevBuild, isStakingEntryVisible } from '../../../wallet/staking/capabilities'
import { isNeutralStakeActivity, STAKE_ACTIVITY_ICON, stakeActivityOf } from '../../../wallet/staking/activity'
import type { StakeActivity } from '../../../wallet/staking/activity'
import { useStakeAccountSet, useStakingConfig } from './stakingQueries'
import type { ApiError } from '../../../api/unwrap'

// Catálogo de monedas de QvaPay (el mismo que ya alimenta los precios de esta pantalla)
import useCoins from '../../../hooks/useCoins'

// Settings
import { useSettings } from '../../../settings/SettingsContext'

// Auth: sin sesión (modo wallet) no hay historial, intercambio ni energía — son del backend
import { useAuth } from '../../../auth/AuthContext'
import AccountUpsellCard from './components/AccountUpsellCard'
import ActivityFilterSheet from './components/ActivityFilterSheet'
import TronControlWarning from './components/TronControlWarning'
import CustomNodeNotice, { useCustomNodeChains } from './components/CustomNodeNotice'

// Helpers
import { timeAgo } from '../../../helpers'
import { serverNow } from '../../../helpers/serverClock'

// UI
import { ADDRESS_SLOT, InlineAddress } from '../../../ui/particles/QPAddress'
import QPFitText from '../../../ui/particles/QPFitText'
import QPButton from '../../../ui/particles/QPButton'
import QPChip from '../../../ui/particles/QPChip'
import QPIconButton from '../../../ui/particles/QPIconButton'
import QPPressable from '../../../ui/particles/QPPressable'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPSectionHeader from '../../../ui/particles/QPSectionHeader'
import QPSkeletonList from '../../../ui/particles/QPSkeletonList'
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'

// Navigation
import { ROUTES } from '../../../routes'
import { WALLET_ONLY } from '../../../edition'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { WalletTx } from '../../../types/domain'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletAsset'>


const NO_TYPES: ActivityType[] = []

const DIRECTION_ICON: Record<WalletTx['direction'], IconName> = {
	in: 'arrow-down',
	out: 'arrow-up',
	self: 'arrows-rotate',
}

const DIRECTIONS: readonly ActivityDirection[] = ['all', 'in', 'out']
/** Con un filtro puesto: filas que se intenta reunir solas, y cuántas veces antes de dejarlo al botón. */
const FILTERED_MIN_ROWS = 10
const FILTERED_AUTO_LOADS = 2

type TxRowProps = {
	tx: WalletTx, theme: Theme, onPress: (tx: WalletTx) => void, activity?: StakeActivity | null
	/** Nombre de validador/SR por dirección (registry): "Votaste · P2P.org" en vez de una dirección. */
	names?: Record<string, string>
}

const TxRow = ({ tx, theme, onPress, activity = null, names }: TxRowProps) => {
	const { t } = useTranslation()
	const failed = tx.status === 'failed'
	const isFee = tx.kind === 'fee'
	// Una transferencia de 0 no la hizo el usuario: es como se cuela una dirección parecida en
	// su historial. Ni «Enviado» ni «Recibido»: se dice lo que es
	const spoof = isZeroTransfer(tx)
	// Meter en staking, salir o votar NO es dinero que se fue: sigue siendo del usuario (sin signo, color neutro)
	const staked = isNeutralStakeActivity(activity)
	// Comisión: fila atenuada (no es dinero que fue a nadie, se quemó en la red)
	const amountColor = failed ? theme.colors.dangerText : isFee || spoof ? theme.colors.secondaryText : staked ? theme.colors.primaryInk : tx.direction === 'in' ? theme.colors.successText : theme.colors.primaryText
	const iconTone: Tone = failed ? 'danger' : spoof ? 'warning' : isFee ? 'neutral' : tx.direction === 'in' ? 'success' : 'primary'
	const counterpart = tx.direction === 'in' ? tx.from : tx.to
	// Con nombre en el registry, el nombre; si no, la dirección (en mono, dentro de la frase)
	const counterpartName = counterpart ? names?.[counterpart] ?? null : null
	const counterpartKey = tx.direction === 'in' ? 'crypto.wallet.asset.from' : 'crypto.wallet.asset.to'
	const sign = staked || spoof ? '' : tx.direction === 'in' ? '+' : tx.direction === 'out' ? '−' : ''

	return (
		<QPPressable onPress={() => onPress(tx)} style={[styles.txRow, { borderBottomColor: theme.colors.line }]}>
			<View style={[styles.txIcon, { backgroundColor: tint(theme, iconTone) }]}>
				<QPIcon name={failed ? 'xmark' : spoof ? 'triangle-exclamation' : activity ? STAKE_ACTIVITY_ICON[activity] : isFee ? 'fire' : DIRECTION_ICON[tx.direction]} size={16} color={toneInk(theme, iconTone)} />
			</View>
			<View style={styles.txInfo}>
				<Text style={{ color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }} numberOfLines={1}>
					{spoof ? t('crypto.wallet.asset.spoof') : activity ? t(`crypto.staking.activity.${activity}`) : isFee ? t('crypto.wallet.asset.feeEntry') : t(`crypto.wallet.asset.direction.${tx.direction}`)}
				</Text>
				<Text style={[{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }, styles.txSub]} numberOfLines={1}>
					{isFee
						? <InlineAddress text={t('crypto.wallet.asset.feeEntrySub', { address: ADDRESS_SLOT })} address={tx.to ?? ''} visible={{ head: 6, tail: 6 }} />
						: counterpart
							? counterpartName ? t(counterpartKey, { address: counterpartName }) : <InlineAddress text={t(counterpartKey, { address: ADDRESS_SLOT })} address={counterpart} visible={{ head: 6, tail: 6 }} />
							: null}
				</Text>
			</View>
			<View style={styles.txAmounts}>
				<Text style={{ color: amountColor, fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.md, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
					{sign}{displayAmount(tx.amount)} {tx.symbol}
				</Text>
				{tx.status !== 'confirmed' && (
					<Text style={[{ color: failed ? theme.colors.dangerText : theme.colors.warningText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.xs }, styles.txSub]}>
						{t(`crypto.wallet.asset.status.${tx.status}`)}
					</Text>
				)}
				{tx.time > 0 && (
					<Text style={[{ color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xxs }, styles.txSub]} numberOfLines={1}>
						{isRecentTx(tx.time, serverNow()) ? t('crypto.wallet.asset.ago', { time: timeAgo(tx.time * 1000) }) : shortTxDate(tx.time, serverNow())}
					</Text>
				)}
			</View>
		</QPPressable>
	)
}

/** Atajo al detalle de mercado en la cabecera (Android e iOS anteriores a 26). */
const MarketButton = ({ label, color, onPress }: { label: string, color: string, onPress: () => void }) => (
	<Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}>
		<QPIcon name="chart-line" size={18} color={color} />
	</Pressable>
)

type ActionProps = { icon: IconName, label: string, onPress: () => void, dimmed?: boolean, theme: Theme, testID?: string }

const Action = ({ icon, label, onPress, dimmed, theme, testID }: ActionProps) => {
	const color = dimmed ? theme.colors.tertiaryText : theme.colors.primaryText
	return (
		<QPPressable onPress={onPress} testID={testID} style={[styles.action, { backgroundColor: theme.colors.elevation }]} accessibilityRole="button" accessibilityLabel={label}>
			<QPIcon name={icon} size={17} color={color} />
			<Text numberOfLines={1} style={{ color, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.medium }}>{label}</Text>
		</QPPressable>
	)
}

/**
 * Detalle de un activo en su red: saldo, valor, acciones y actividad on-chain
 * (historial paginado del proxy de qpweb; tocar un movimiento abre el
 * explorador). Si el historial no está disponible (backend sin desplegar o
 * proveedor caído), la pantalla sigue siendo útil: saldo + explorador.
 */
const WalletAsset = ({ navigation, route }: Props) => {

	const { assetId } = route.params
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	const { addresses, isBackedUp } = useWallet()
	const { isAuthenticated } = useAuth()
	const registry = useEffectiveRegistry()
	const { all, isLoading: balancesLoading, refetch: refetchBalances } = useWalletAssets()
	const prices = usePriceMap()
	const asset = useMemo(() => all.find(a => a.id === assetId), [all, assetId])
	// Con este activo delante su saldo se relee cada pocos segundos: un cobro se ve casi al llegar
	useAssetBalanceWatch(asset)
	// El saldo de este activo lo dice un nodo que añadió el usuario: se avisa siempre
	const customNodeChains = useCustomNodeChains()
	const customNode = !!asset && customNodeChains.includes(asset.chainKey)
	const chain = asset ? registry.chains[asset.chainKey] : undefined
	const address = asset && addresses ? addressForKind(addresses, asset.kind) : null
	// Acción tokenizada: aquí se envía y se recibe en TOKENS (crudo); las acciones van debajo
	const stockShares = useXStockShares(!!asset?.stock)
	const shares = asset?.stock && asset.contract ? stockShares(asset.contract, asset.rawAmount).shares : null

	// La moneda del catálogo detrás de este activo, si la hay: es lo que abre el detalle de
	// mercado. QUSD y STX no están en el catálogo, así que ahí el botón no aparece en vez de
	// llevar a una pantalla sin precio ni gráfico. Misma query que usa `usePriceMap`, sin
	// petición extra
	const { coins } = useCoins('all')
	const marketCoin = useMemo(
		() => (asset?.priceTick ? coins.find(coin => coin.tick === asset.priceTick) ?? null : null),
		[coins, asset?.priceTick],
	)

	const { getSetting, updateSettings } = useSettings()
	const showBalance = getSetting('privacy', 'showBalance', true) as boolean
	const hideDust = getSetting('crypto', 'hideDust', true) as boolean
	const dustMinUsd = getSetting('crypto', 'dustMinUsd', DUST_USD_THRESHOLD) as number
	const savedHiddenTypes = getSetting('crypto', 'hiddenActivityTypes', NO_TYPES) as ActivityType[]
	// Lo guardado vale para todas las monedas; aquí solo cuenta lo que esta puede tener
	const types = activityTypesFor(asset)
	const hiddenTypes = useMemo(() => savedHiddenTypes.filter(type => types.includes(type)), [savedHiddenTypes, types])
	const [direction, setDirection] = useState<ActivityDirection>('all')
	const [filtersOpen, setFiltersOpen] = useState(false)
	// "Mostrar" en la fila de ocultos revela el dust solo mientras dura esta pantalla
	const [revealDust, setRevealDust] = useState(false)

	const history = useWalletHistory(asset)
	// Stake accounts propias: convierten un "Enviado" a una de ellas en "Staking"
	const stakeAccounts = useStakeAccountSet(asset)
	const stakingConfig = useStakingConfig(asset?.contract === null ? asset.chainKey : undefined)
	const targetNames = useMemo(() => Object.fromEntries((stakingConfig?.targets ?? []).map(target => [target.id, target.name])), [stakingConfig])
	const allItems = history.items
	const priceForDust = asset ? assetPrice(asset, prices) : null
	const matching = useMemo(
		() => filterActivity(allItems, { direction, hiddenTypes, activityOf: tx => stakeActivityOf(tx, stakeAccounts) }),
		[allItems, direction, hiddenTypes, stakeAccounts],
	)
	const { visible: items, dust } = useMemo(
		() => (hideDust && !revealDust ? splitDust(matching, priceForDust, dustMinUsd) : { visible: matching, dust: [] as WalletTx[] }),
		[matching, hideDust, revealDust, priceForDust, dustMinUsd],
	)
	const sheetFiltered = hiddenTypes.length > 0 || (hideDust && dustMinUsd > DUST_USD_THRESHOLD)
	const filtered = direction !== 'all' || sheetFiltered
	const toggleType = (type: ActivityType) => {
		updateSettings('crypto', { hiddenActivityTypes: savedHiddenTypes.includes(type) ? savedHiddenTypes.filter(other => other !== type) : [...savedHiddenTypes, type] })
	}
	const setMinUsd = (usd: number) => {
		setRevealDust(false)
		updateSettings('crypto', usd > 0 ? { hideDust: true, dustMinUsd: usd } : { hideDust: false })
	}
	const resetFilters = () => {
		setDirection('all')
		setRevealDust(false)
		updateSettings('crypto', { hideDust: true, dustMinUsd: DUST_USD_THRESHOLD, hiddenActivityTypes: [] })
	}
	const hiddenDustCount = hideDust && !revealDust ? dust.length : 0
	const historyStatus = (history.error as ApiError | null)?.status
	// 401 sin sesión = qpweb anterior al historial público: se ofrece la cuenta, no un error
	// (en iOS no hay cuenta que ofrecer: ahí es un error como otro, o la pantalla se queda en blanco)
	const historyNeedsAccount = !WALLET_ONLY && !isAuthenticated && historyStatus === 401 && allItems.length === 0
	const historyUnavailable = history.isError && allItems.length === 0 && !historyNeedsAccount

	const { hasMore, isLoadingMore, loadMore } = history
	// El scroll pide más solo; el botón queda para cuando no puede (la lista no llena la pantalla,
	// lo que llegó es polvo oculto o la petición falló)
	const onLoadMore = useCallback(async () => {
		if (!await loadMore()) toast.error(t('crypto.wallet.asset.loadMoreFailed'))
	}, [loadMore, t])

	// Con un filtro, una página entera puede no dejar ninguna fila: la lista no crece y el scroll no
	// vuelve a pedir. Se busca un poco más atrás y, si no basta, queda el botón
	const autoLoads = useRef(0)
	useEffect(() => { autoLoads.current = 0 }, [assetId, direction, hiddenTypes, dustMinUsd, hideDust])
	useEffect(() => {
		if (!filtered || items.length >= FILTERED_MIN_ROWS || !hasMore || isLoadingMore || autoLoads.current >= FILTERED_AUTO_LOADS) return
		autoLoads.current += 1
		loadMore().then(ok => { if (!ok) autoLoads.current = FILTERED_AUTO_LOADS })
	}, [filtered, items.length, hasMore, isLoadingMore, loadMore])

	// Energía y ancho de banda: solo tienen sentido en TRON, y ahí son la
	// diferencia entre un envío de USDT gratis y uno que quema ~13 TRX
	const isTron = asset?.kind === 'tron'
	// Cuenta TRON cuyo dueño es otra dirección: la frase no firma, así que fuera todo lo que
	// mueve fondos (y la energía, que se pagaría para nada). Queda el explorador para comprobarlo
	const tronControllers = useTronForeignControl()
	const tronBlocked = isTron && !!tronControllers
	// El explorador cede su sitio al intercambio cuando el activo tiene alguna salida
	const canSwap = useCanSwapAsset(asset) && !tronBlocked
	// Staking: solo nativos de SOL/TRX/STX, cuando la red ya sabe firmarlo (o en desarrollo). Quien ya
	// tiene algo en staking (p. ej. STX bloqueado desde otra wallet) entra igual: ahí ve su cuenta atrás
	const canEarn = !!asset && !tronBlocked && (isStakingEntryVisible(asset, { dev: isDevBuild() }) || asset.hasStake)

	const [refreshing, setRefreshing] = useState(false)
	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		if (asset) markHistoryFresh(asset.id)
		try { await Promise.all([refetchBalances(), history.refetch()]) } finally { setRefreshing(false) }
	}, [refetchBalances, history, asset])

	useLayoutEffect(() => {
		if (!asset) return
		const openMarket = marketCoin && !WALLET_ONLY
			? () => navigation.navigate(ROUTES.COIN_DETAIL_SCREEN, { tick: marketCoin.tick, name: marketCoin.name, initialData: marketCoin })
			: null
		navigation.setOptions({
			headerTitle: `${asset.symbol} · ${asset.chainName}`,
			// Atajo al precio: el mismo detalle que abre la moneda desde el listado del tab
			...(openMarket && {
				headerRight: () => <MarketButton label={t('crypto.wallet.asset.market')} color={theme.colors.primaryText} onPress={openMarket} />,
				// iOS 26+: item nativo, compatible con el blur del header
				...(Platform.OS === 'ios' && {
					unstable_headerRightItems: () => [{
						type: 'button',
						label: t('crypto.wallet.asset.market'),
						icon: { type: 'sfSymbol', name: 'chart.line.uptrend.xyaxis' },
						onPress: openMarket,
					}],
				}),
			}),
		})
	}, [navigation, asset, marketCoin, theme, t])

	const openUrl = useCallback((url: string | null) => {
		if (!url) return
		Linking.openURL(url).catch(() => toast.error(t('crypto.wallet.asset.explorerFailed')))
	}, [t])

	const openTx = useCallback((tx: WalletTx) => navigation.navigate(ROUTES.WALLET_TX_DETAIL, { assetId, tx }), [navigation, assetId])

	// Estable a propósito: las celdas de FlashList solo se saltan el redibujado si
	// `renderItem` es la misma función (y esta pantalla se redibuja con saldos y precios)
	const renderTx = useCallback(({ item }: { item: WalletTx }) => (
		<TxRow tx={item} theme={theme} onPress={openTx} activity={stakeActivityOf(item, stakeAccounts)} names={targetNames} />
	), [theme, openTx, stakeAccounts, targetNames])

	if (!asset) {
		return (
			<View style={[containerStyles.subContainer, styles.center]}>
				{balancesLoading ? <ActivityIndicator color={theme.colors.primary} /> : <Text style={[textStyles.h4, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.asset.notFound')}</Text>}
			</View>
		)
	}

	const price = assetPrice(asset, prices)

	const header = (
		<View>
			<View style={styles.hero}>
				<QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} size={56} ringColor={theme.colors.background} />
				<QPFitText style={[textStyles.amount, styles.heroAmount, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.displaySm }]}>
					{showBalance ? `${asset.totalLabel} ${asset.symbol}` : `•••• ${asset.symbol}`}
				</QPFitText>
				<Text style={[textStyles.h4, { color: theme.colors.secondaryText }]}>
					{showBalance && asset.usd !== null ? `≈ ${formatUsd(asset.usd)}` : ' '}
				</Text>
				{showBalance && shares !== null && shares !== asset.amount && (
					<Text style={[{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }, styles.priceLine]}>
						{t('crypto.xstocks.sharesCount', { shares: displayAmount(shares, 6) })}
					</Text>
				)}
				{/* Con staking, el héroe es el TOTAL: se desglosa qué se puede mover ya y qué está trabajando */}
				{showBalance && asset.hasStake && (
					<Text style={[{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }, styles.priceLine]}>
						{t('crypto.staking.asset.available', { amount: asset.amountLabel, symbol: asset.symbol })} · {t('crypto.staking.hub.stakedLine', { amount: asset.stakedLabel, symbol: asset.symbol })}
					</Text>
				)}
				{price !== null && (
					<Text style={[{ color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }, styles.priceLine]}>
						{t('crypto.wallet.asset.price', { symbol: asset.symbol, price: formatUsd(price, { compactSmall: true }) })}
					</Text>
				)}
			</View>

			{tronBlocked && (
				<View style={styles.tronWarning}>
					<TronControlWarning controllers={tronControllers} />
				</View>
			)}

			{customNode && (
				<View style={styles.tronWarning}>
					<CustomNodeNotice chains={[asset.chainName]} />
				</View>
			)}

			<View style={styles.actions}>
				<Action
					theme={theme}
					icon="paper-plane"
					testID="asset-action-send"
					label={t('crypto.wallet.home.actions.send')}
					dimmed={!canSendAsset(asset) || tronBlocked}
					onPress={() => tronBlocked ? toast.error(t('crypto.wallet.tronControl.blocked')) : !canSendAsset(asset) ? toast(t('crypto.wallet.home.sendSoon')) : isBackedUp ? navigation.navigate(ROUTES.WALLET_SEND, { assetId: asset.id }) : navigation.navigate(ROUTES.WALLET_BACKUP)}
				/>
				<Action
					theme={theme}
					icon="qrcode"
					testID="asset-action-receive"
					label={t('crypto.wallet.home.actions.receive')}
					onPress={() => (isBackedUp ? navigation.navigate(ROUTES.WALLET_RECEIVE, { assetId: asset.id }) : navigation.navigate(ROUTES.WALLET_BACKUP))}
				/>
				{canSwap && (
					<Action
						theme={theme}
						icon="arrows-rotate"
						testID="asset-action-swap"
						label={t('crypto.wallet.home.actions.swap')}
						onPress={() => (isBackedUp ? navigation.navigate(ROUTES.WALLET_SWAP, { assetId: asset.id }) : navigation.navigate(ROUTES.WALLET_BACKUP))}
					/>
				)}
				{isTron && isAuthenticated && !tronBlocked && (
					<Action
						theme={theme}
						icon="bolt"
						testID="asset-action-energy"
						label={t('crypto.energy.resources.energy')}
						onPress={() => navigation.navigate(ROUTES.WALLET_ENERGY, undefined)}
					/>
				)}
				{canEarn && (
					<Action
						theme={theme}
						icon="seedling"
						testID="asset-action-earn"
						label={t('crypto.staking.entry')}
						onPress={() => navigation.navigate(ROUTES.WALLET_STAKE, { assetId: asset.id })}
					/>
				)}
				{!canSwap && (
					<Action theme={theme} icon="up-right-from-square" testID="asset-action-explorer" label={t('crypto.wallet.asset.explorer')} onPress={() => openUrl(address ? explorerAddressUrl(chain, address) : null)} />
				)}
			</View>

			<QPSectionHeader
				title={t('crypto.wallet.asset.activity')}
				style={styles.sectionTitle}
				action={allItems.length > 0 && (
					<QPIconButton icon="filter" size={32} variant={sheetFiltered ? 'soft' : 'plain'} tone={sheetFiltered ? 'primary' : 'neutral'} label={t(sheetFiltered ? 'crypto.wallet.asset.filters.openActive' : 'crypto.wallet.asset.filters.title')} onPress={() => setFiltersOpen(true)} testID="activity-filter" />
				)}
			/>

			{allItems.length > 0 && (
				<View style={styles.pills}>
					{DIRECTIONS.map(value => (
						<QPChip key={value} size="md" label={t(`crypto.wallet.asset.filters.direction.${value}`)} selected={direction === value} onPress={() => setDirection(value)} testID={`activity-${value}`} />
					))}
				</View>
			)}

			{historyNeedsAccount && <AccountUpsellCard variant="history" />}

			{history.isInitialLoading && (
				<QPSkeletonList rows={3} style={styles.historySkeleton} />
			)}

			{historyUnavailable && (
				<QPEmptyState
					variant="card"
					icon="clock-rotate-left"
					title={t(historyStatus === 503 || historyStatus === 404 ? 'crypto.wallet.asset.historyUnavailable' : 'crypto.wallet.asset.historyError')}
					style={styles.emptyBox}
					action={(
						<QPPressable onPress={() => openUrl(address ? explorerAddressUrl(chain, address) : null)} style={styles.emptyCta}>
							<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>{t('crypto.wallet.asset.openExplorer')}</Text>
						</QPPressable>
					)}
				/>
			)}

			{history.isReady && !history.isError && allItems.length === 0 && !hasMore && (
				<QPEmptyState variant="card" icon="inbox" title={t('crypto.wallet.asset.empty', { symbol: asset.symbol })} style={styles.emptyBox} />
			)}

			{filtered && allItems.length > 0 && items.length === 0 && !isLoadingMore && (
				<QPEmptyState
					variant="card"
					icon="filter"
					title={t(hasMore ? 'crypto.wallet.asset.filters.emptySoFar' : 'crypto.wallet.asset.filters.empty')}
					style={styles.emptyBox}
					action={<QPButton variant="ghost" size="md" title={t('crypto.wallet.asset.filters.reset')} onPress={resetFilters} testID="activity-filters-clear" />}
				/>
			)}
		</View>
	)

	return (
		<View style={containerStyles.subContainer}>
			<FlashList
				data={items}
				keyExtractor={(tx, index) => `${tx.hash}:${index}`}
				renderItem={renderTx}
				extraData={[stakeAccounts, targetNames]}
				ListHeaderComponent={header}
				ListFooterComponent={
					<>
						{hiddenDustCount > 0 && (
							<QPPressable onPress={() => setRevealDust(true)} style={styles.dustRow} accessibilityRole="button">
								<QPIcon name="eye-slash" size={12} color={theme.colors.tertiaryText} />
								<Text style={[textStyles.h6, { color: theme.colors.tertiaryText }]}>{t('crypto.wallet.asset.dustHidden', { count: hiddenDustCount })}</Text>
								<Text style={[textStyles.h6, { color: theme.colors.primaryInk }]}>{t('crypto.wallet.asset.dustShow')}</Text>
							</QPPressable>
						)}
						{isLoadingMore && <ActivityIndicator style={styles.footer} color={theme.colors.primary} />}
						{hasMore && !isLoadingMore && (
							<QPButton variant="ghost" size="md" title={t('crypto.wallet.asset.loadMore')} onPress={onLoadMore} testID="wallet-history-more" />
						)}
					</>
				}
				onEndReached={() => { if (hasMore && !isLoadingMore) loadMore() }}
				onEndReachedThreshold={0.5}
				showsVerticalScrollIndicator={false}
				contentContainerStyle={styles.listContent}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh)}
			/>
			<ActivityFilterSheet
				visible={filtersOpen}
				onClose={() => setFiltersOpen(false)}
				types={types}
				hiddenTypes={hiddenTypes}
				onToggleType={toggleType}
				minUsd={hideDust ? dustMinUsd : 0}
				onMinUsd={setMinUsd}
				onReset={resetFilters}
				canReset={filtered || !hideDust}
			/>
		</View>
	)
}

const styles = StyleSheet.create({
	center: { alignItems: 'center', justifyContent: 'center' },
	listContent: { paddingBottom: 40 },
	hero: { alignItems: 'center', paddingTop: 12, paddingBottom: 18, gap: 4 },
	heroAmount: { marginTop: 10 },
	actions: { flexDirection: 'row', gap: 10, height: 56 },
	tronWarning: { marginBottom: 16 },
	action: { flex: 1, borderRadius: 16, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', gap: 5 },
	sectionTitle: { marginTop: 24, marginBottom: 8 },
	pills: { flexDirection: 'row', gap: 8, marginBottom: 4 },
	historySkeleton: { marginTop: 8 },
	emptyBox: { paddingVertical: 20, marginTop: 8 },
	emptyCta: { paddingVertical: 4, paddingHorizontal: 12 },
	txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
	// Indicador de estado, no acción: círculo (el squircle queda para botones)
	txIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
	txInfo: { flex: 1, minWidth: 0 },
	txSub: { marginTop: 2 },
	priceLine: { marginTop: 4 },
	txAmounts: { alignItems: 'flex-end', maxWidth: '50%' },
	footer: { paddingVertical: 16 },
	dustRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14 },
})

export default WalletAsset
