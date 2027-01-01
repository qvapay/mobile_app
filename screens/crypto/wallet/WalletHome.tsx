import { Fragment, useCallback, useEffect, useMemo, useRef } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import ReactNativeHapticFeedback from 'react-native-haptic-feedback'
import QPIcon from '../../../ui/particles/QPIcon'
import { useNavigation } from '@react-navigation/native'
import type { NavigationProp } from '@react-navigation/native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { assetPrice, togglePinned } from '../../../wallet/assets'
import type { AssetView } from '../../../wallet/assets'
import { usePriceMap, useTronForeignControl, useWalletAssets } from './walletQueries'
import { formatUsd } from './walletFormat'
import { useXStockShares } from '../stocks/xstocksQueries'

// Settings
import { useSettings } from '../../../settings/SettingsContext'

// Auth: sin sesión (modo wallet) se ocultan swap y P2P, que viven en el backend
import { useAuth } from '../../../auth/AuthContext'

// UI
import QPCard from '../../../ui/particles/QPCard'
import QPCtaCard from '../../../ui/particles/QPCtaCard'
import QPPressable from '../../../ui/particles/QPPressable'
import QPSkeletonList from '../../../ui/particles/QPSkeletonList'
import WalletCard from './WalletCard'
import WalletBalanceCard from './components/WalletBalanceCard'
import type { WalletAction } from './components/WalletBalanceCard'
import WalletAssetRow from './components/WalletAssetRow'
import TronControlWarning from './components/TronControlWarning'
import CustomNodeNotice, { useCustomNodeChains } from './components/CustomNodeNotice'
import { isDevBuild, isStakingEntryVisible, isStakingHubEnabled } from '../../../wallet/staking/capabilities'
import WalletLightningRow from './lightning/WalletLightningRow'
import { useLightningOverview } from './lightning/lightningQueries'
import { lightningRowIndex, lightningTotalUsd } from '../../../wallet/lightning/lightningModel'

// Navigation
import { ROUTES } from '../../../routes'
import type { MainTabParamList, RootStackParamList } from '../../../types/navigation'

type Nav = NavigationProp<RootStackParamList & MainTabParamList>

const SKELETON_ROWS = 4

type Props = { refreshSignal?: boolean }

/**
 * Home de la wallet self-custody en el tab Crypto (patrón Trust/SafePal):
 * total USD + botonera, lista de activos por red y acceso a "Gestionar
 * activos". Sin wallet o con el backup a medias, cede el sitio a WalletCard.
 *
 * `refreshSignal`: flanco de subida del pull-to-refresh del tab (mismo
 * contrato que BalanceCard en el Home), para revalidar saldos on-chain que no
 * cuelgan de la raíz `['crypto']`.
 */
const WalletHomeContent = ({ refreshSignal = false }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const navigation = useNavigation<Nav>()

	const { isReady, hasWallet, isBackedUp } = useWallet()
	const { isAuthenticated } = useAuth()
	const { visible, all, pinned, setPinned, total, isLoading, isHydrating, isError, failedChains, hasBalances, refetch } = useWalletAssets()
	// Redes cuyos saldos dice un nodo que añadió el usuario: se avisa siempre, junto al total
	const customNodeChains = useCustomNodeChains()
	const customNodeNames = useMemo(() => customNodeChains.map(key => all.find(asset => asset.chainKey === key)?.chainName ?? key.toUpperCase()), [customNodeChains, all])
	// Cuenta TRON con dueño ajeno: el saldo se ve pero no es movible — se avisa arriba del todo
	const tronControllers = useTronForeignControl()
	const prices = usePriceMap()
	// Lightning (saldo custodiado por QvaPay, dueño = la frase): suma al total y va en la lista
	// por su valor. Sin la función en el servidor, o mientras no se sabe si hay dirección, no se pinta
	const lightning = useLightningOverview()
	const lightningUsd = lightningTotalUsd(lightning.state, prices.BTC)
	// Con el servidor caído la fila se queda, con el último saldo que se supo si lo hay, y lo dice:
	// si desapareciera, quien tiene sats creería haberlos perdido
	const lightningFailed = lightning.registered === true && lightning.isStale
	const showLightning = lightning.available && (lightning.state !== null || lightning.registered === false || lightningFailed)
	// Lo que el usuario fijó va delante también de Lightning
	const pinnedCount = useMemo(() => visible.filter(asset => pinned.includes(asset.id)).length, [visible, pinned])
	const lightningIndex = useMemo(() => pinnedCount + lightningRowIndex(visible.slice(pinnedCount).map(asset => asset.usd), lightningUsd), [visible, pinnedCount, lightningUsd])

	const { getSetting, updateSetting } = useSettings()
	const showBalance = getSetting('privacy', 'showBalance', true) as boolean
	const toggleBalance = useCallback(() => { updateSetting('privacy', 'showBalance', !showBalance) }, [showBalance, updateSetting])

	const refetchLightning = lightning.refetch
	useEffect(() => { if (refreshSignal && hasWallet) { refetch(); refetchLightning() } }, [refreshSignal, hasWallet, refetch, refetchLightning])

	// Toast de error solo sin nada que pintar (convención de la app)
	const errorShownRef = useRef(false)
	useEffect(() => {
		if (isError && !errorShownRef.current) toast.error(t('crypto.wallet.home.loadError'))
		errorShownRef.current = isError
	}, [isError, t])

	// Acciones tokenizadas: la fila enseña ACCIONES y precio por acción (como "Tus acciones")
	const stockShares = useXStockShares(visible.some(asset => !!asset.stock))

	const openAsset = useCallback((asset: AssetView) => {
		// Una acción tokenizada abre su ficha (precio, gráfico, comprar/vender y, desde ahí,
		// enviar/recibir). Fuera de región la ficha se ve igual con comprar y vender
		// deshabilitados; el enlace a la wallet sigue, porque el token es del usuario
		if (asset.stock && asset.contract) {
			navigation.navigate(ROUTES.XSTOCK_DETAIL, { mint: asset.contract })
			return
		}
		navigation.navigate(ROUTES.WALLET_ASSET, { assetId: asset.id })
	}, [navigation])

	// Mantener pulsada una moneda la fija arriba; otra vez, la suelta
	const togglePin = useCallback((asset: AssetView) => {
		ReactNativeHapticFeedback.trigger('impactMedium', { enableVibrateFallback: false, ignoreAndroidSystemSettings: false })
		const next = togglePinned(pinned, asset.id)
		setPinned(next)
		toast(t(next.includes(asset.id) ? 'crypto.wallet.home.pinned' : 'crypto.wallet.home.unpinned', { asset: `${asset.symbol} (${asset.chainName})` }))
	}, [pinned, setPinned, t])

	const openLightning = useCallback(() => navigation.navigate(ROUTES.WALLET_LIGHTNING), [navigation])

	// Hasta hidratar la wallet y sembrar la foto de disco (milisegundos): nada antes que un skeleton de un frame
	if (!isReady || (hasWallet && isHydrating)) return null
	if (!hasWallet) return <WalletCard />

	// Recibir exige el backup confirmado: sin él, perder el teléfono = perder lo recibido
	const requireBackup = (next: () => void) => () => (isBackedUp ? next() : navigation.navigate(ROUTES.WALLET_BACKUP))

	// P2P es de cuenta: el modo wallet no lo muestra. El swap sí, para todos: sin sesión la
	// pantalla solo ofrece wallet ↔ wallet (el saldo QvaPay sale con la cuenta)
	const accountActions: WalletAction[] = [
		{ icon: 'arrow-right-arrow-left', testID: 'wallet-action-p2p', label: t('crypto.wallet.home.actions.p2p'), onPress: () => navigation.navigate(ROUTES.P2P_SCREEN) },
	]

	const actions: WalletAction[] = [
		{ icon: 'paper-plane', testID: 'wallet-action-send', label: t('crypto.wallet.home.actions.send'), onPress: requireBackup(() => navigation.navigate(ROUTES.WALLET_SEND, undefined)) },
		{ icon: 'qrcode', testID: 'wallet-action-receive', label: t('crypto.wallet.home.actions.receive'), onPress: requireBackup(() => navigation.navigate(ROUTES.WALLET_RECEIVE, undefined)) },
		// Exige el backup igual que Recibir: lo que entra del swap llega a esta wallet
		{ icon: 'arrows-rotate', testID: 'wallet-action-swap', label: t('crypto.wallet.home.actions.swap'), onPress: requireBackup(() => navigation.navigate(ROUTES.WALLET_SWAP, undefined)) },
		...(isAuthenticated ? accountActions : []),
	]

	// Sin sesión se entra DIRECTO al panel de la wallet: el menú de Ajustes que
	// quedaría debajo (initial:false) es el de la cuenta y cuelga del usuario
	const openSecurity = () => navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.WALLET_SETTINGS, initial: !isAuthenticated })

	// Staking: la tarjeta solo existe cuando alguna red ya sabe firmarlo (o en desarrollo)
	// y esta wallet tiene algo que poner a ganar (una clave privada solo tiene su red)
	const dev = isDevBuild()
	const showEarn = isStakingHubEnabled({ dev }) && all.some(asset => asset.hasStake || isStakingEntryVisible(asset, { dev }))
	const stakedTotal = visible.reduce((sum, asset) => {
		const price = asset.hasStake ? assetPrice(asset, prices) : null
		return price === null ? sum : sum + Number(asset.staked) * price
	}, 0)

	const notice = failedChains.length > 0 && hasBalances
		? t('crypto.wallet.home.staleChains', { count: failedChains.length })
		: null

	return (
		<View style={styles.container}>
			<WalletBalanceCard
				total={total + (lightningUsd ?? 0)}
				showBalance={showBalance}
				onToggleBalance={toggleBalance}
				loading={isLoading}
				actions={actions}
			/>

			{!!tronControllers && <TronControlWarning controllers={tronControllers} />}

			<CustomNodeNotice chains={customNodeNames} />

			{/* Ganar: justo bajo la botonera, a la vista sin bajar hasta el final de la lista */}
			{showEarn && (
				<QPCtaCard
					icon="seedling"
					tone="success"
					testID="wallet-home-earn"
					title={t('crypto.staking.hub.homeCardTitle')}
					body={stakedTotal > 0 && showBalance
						? t('crypto.staking.hub.homeCardStaked', { amount: formatUsd(stakedTotal) })
						: t('crypto.staking.hub.homeCardSubtitle')}
					onPress={() => navigation.navigate(ROUTES.WALLET_EARN)}
				/>
			)}

			{!isBackedUp && <WalletCard />}

			{/* Aviso fuera del héroe: el bloque saldo + botonera mide lo mismo que en el Home */}
			{!!notice && (
				<Text style={[styles.notice, { color: theme.colors.warningText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }]}>
					{notice}
				</Text>
			)}

			<QPCard flush style={{ paddingHorizontal: theme.spacing.smd }}>
				{isLoading
					? <QPSkeletonList rows={SKELETON_ROWS} style={styles.skeleton} />
					: visible.map((asset, index) => {
						const stock = asset.stock && asset.contract ? stockShares(asset.contract, asset.rawAmount) : null
						const lightningHere = showLightning && index === lightningIndex
						return (
							<Fragment key={asset.id}>
								{lightningHere && <WalletLightningRow state={lightning.state} failed={lightningFailed} usd={lightningUsd} showBalance={showBalance} isLast={false} onPress={openLightning} />}
								<WalletAssetRow
									asset={asset}
									prices={prices}
									stockShares={stock?.shares}
									stockPrice={stock?.price}
									showBalance={showBalance}
									isLast={index === visible.length - 1 && !(showLightning && lightningIndex >= visible.length)}
									pinned={index < pinnedCount}
									onPress={openAsset}
									onLongPress={togglePin}
								/>
							</Fragment>
						)
					})}
				{!isLoading && showLightning && lightningIndex >= visible.length && (
					<WalletLightningRow state={lightning.state} failed={lightningFailed} usd={lightningUsd} showBalance={showBalance} isLast onPress={openLightning} />
				)}

				<View style={[styles.footerRow, { borderTopColor: theme.colors.line }]}>
					<QPPressable onPress={() => navigation.navigate(ROUTES.WALLET_MANAGE_ASSETS)} testID="wallet-home-manage" style={styles.manage} accessibilityRole="button">
						<QPIcon name="sliders" size={14} color={theme.colors.primaryInk} />
						<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>
							{t('crypto.wallet.home.manageAssets')}
						</Text>
					</QPPressable>
					<View style={[styles.footerDivider, { backgroundColor: theme.colors.line }]} />
					<QPPressable onPress={openSecurity} testID="wallet-home-security" style={styles.manage} accessibilityRole="button">
						<QPIcon name="shield-halved" size={14} color={theme.colors.primaryInk} />
						<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>
							{t('crypto.wallet.home.security')}
						</Text>
					</QPPressable>
				</View>
			</QPCard>

		</View>
	)
}

const styles = StyleSheet.create({
	container: { gap: 12 },
	notice: { textAlign: 'center', paddingHorizontal: 20 },
	footerRow: { flexDirection: 'row', alignItems: 'stretch', borderTopWidth: StyleSheet.hairlineWidth },
	footerDivider: { width: StyleSheet.hairlineWidth, marginVertical: 12 },
	manage: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16 },
	skeleton: { paddingVertical: 12 },
})

/** Una por wallet: al cambiar de una a otra no queda nada de la anterior en pantalla. */
const WalletHome = (props: Props) => <WalletHomeContent key={useWallet().activeId ?? ''} {...props} />

export default WalletHome
