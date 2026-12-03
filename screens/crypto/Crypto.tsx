import { useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native'
import type { RefreshControlProps, ScrollViewInstance } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { rowDivider, tint, useContainerStyles, useTextStyles } from '../../theme/themeUtils'

// Data (React Query)
import { useCryptoDashboard } from './cryptoQueries'
import WalletHome from './wallet/WalletHome'

// Acciones tokenizadas (xStocks): la pestaña Stocks pasa a ser comprable cuando la región lo permite
import { useXStockPortfolio, useXStocksAvailability } from './stocks/xstocksQueries'
import { sortByLiquidity } from './stocks/xstocksModel'
import { RegionNotice, StockRow } from './stocks/components/StockParts'

// Routes
import { ROUTES } from '../../routes'

// Barra inferior: nativa en iOS 26+, emulada (flotante) en el resto
import { supportsLiquidGlass } from '../../helpers/liquidGlass'
import useTabBarClearance from '../../hooks/useTabBarClearance'
import useTabScrollToTop from '../../hooks/useTabScrollToTop'

// Helpers

// UI
import QPSkeletonList from '../../ui/particles/QPSkeletonList'
import QPCoin from '../../ui/particles/QPCoin'
import QPCard from '../../ui/particles/QPCard'
import QPSegmented from '../../ui/particles/QPSegmented'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import Sparkline from '../../ui/Sparkline'
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'

// Icons
import QPIcon from '../../ui/particles/QPIcon'

// Tipos
import type { CompositeScreenProps } from '@react-navigation/native'
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { MainTabParamList, RootStackParamList } from '../../types/navigation'
import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles } from '../../theme/themeUtils'
import type { EnrichedCoin } from '../../types/domain'
import { displayTick } from '../../helpers/displayTick'

/** Crypto es un tab de MainStack y navega también a rutas del stack raíz. */
type CryptoProps = CompositeScreenProps<
	BottomTabScreenProps<MainTabParamList, 'Crypto'>,
	NativeStackScreenProps<RootStackParamList>
>

/**
 * Pestañas de mercado (labels = claves i18n resueltas en render). Pensado para
 * crecer: los activos del mundo real (RWA) entran como una entrada más aquí,
 * con su fuente de datos en `marketItems`.
 */
type MarketKey = 'crypto' | 'stocks'
const MARKET_TABS: { key: MarketKey, labelKey: string }[] = [
	{ key: 'crypto', labelKey: 'crypto.dashboard.tabs.crypto' },
	{ key: 'stocks', labelKey: 'crypto.dashboard.tabs.stocks' },
]

/** Fila del explorador: una cripto enriquecida (los campos que pinta). */
type ExploreRowItem = {
	tick: string
	name?: string
	price?: string | number
	change?: number
	priceHistory?: { value: number }[]
}

type ExploreRowProps = {
	item: ExploreRowItem
	theme: Theme
	textStyles: TextStyles
	isLast: boolean
}

const ExploreRow = ({ item, theme, textStyles, isLast }: ExploreRowProps) => {

	const price = Number(item.price || 0)
	const change = item.change || 0
	const isPositive = change >= 0
	const trendColor = isPositive ? theme.colors.successText : theme.colors.dangerText

	return (
		<View style={[styles.itemRow, rowDivider(theme, isLast)]}>
			<QPCoin coin={item.tick} size={36} />
			<View style={styles.itemInfo}>
				<Text style={[textStyles.h4, styles.itemName]}>{item.name}</Text>
				<Text style={[styles.itemSub, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular }]}>{displayTick(item.tick)}</Text>
			</View>
			<View style={styles.sparklineContainer}>
				{(item.priceHistory?.length as number) > 1 && (
					<Sparkline data={item.priceHistory} width={60} height={24} color={trendColor} />
				)}
			</View>
			<View style={styles.priceCol}>
				<Text style={[textStyles.h4, styles.itemPrice]}>
					${price >= 1
						? price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
						: price.toFixed(4)
					}
				</Text>
				{change !== 0 && (
					<View style={[styles.changeBadge, { backgroundColor: tint(theme, isPositive ? 'success' : 'danger'), borderRadius: theme.borderRadius.badge }]}>
						<QPIcon name={isPositive ? 'caret-up' : 'caret-down'} size={9} color={trendColor} />
						<Text style={[styles.changeBadgeText, { color: trendColor, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.semiBold }]}>
							{isPositive ? '+' : ''}{change.toFixed(2)}%
						</Text>
					</View>
				)}
			</View>
		</View>
	)
}

// --- Main Component ---

/**
 * Crypto tab: home de la wallet self-custody arriba y, al final, los mercados:
 * Cripto (las populares, de `useCryptoDashboard`) y Stocks (las xStocks). Las
 * medias del mercado P2P viven en el tab P2P (botón del header → P2PMarketModal)
 * y el ahorro se abre desde el BalanceCard del Home. Una cripto abre CoinDetail
 * (con `initialData` para pintar al instante) y una acción, XStockDetail.
 */
const Crypto = ({ navigation }: CryptoProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)
	const textStyles = useTextStyles(theme)

	// Fuera de iOS 26+ la barra inferior flota sobre el contenido: el final del
	// scroll se calcula contra ella (en iOS 26+ sigue el hueco fijo del estilo)
	const insets = useSafeAreaInsets()
	// Tocar Cripto estando ya en Cripto vuelve arriba
	const scrollRef = useRef<ScrollViewInstance>(null)
	useTabScrollToTop(scrollRef)

	const tabBarClearance = useTabBarClearance()
	const scrollContent = useMemo(
		() => (supportsLiquidGlass ? styles.scrollContent : [styles.scrollContent, { paddingBottom: insets.bottom + tabBarClearance + 24 }]),
		[insets.bottom, tabBarClearance]
	)

	const { coins, isLoading, refreshing, onRefresh } = useCryptoDashboard()
	const [market, setMarket] = useState<MarketKey>('crypto')
	const marketOptions = useMemo(() => MARKET_TABS.map(tab => ({ value: tab.key, label: t(tab.labelKey) })), [t])

	// La pestaña Stocks son exactamente las xStocks que ofrecemos (las fijadas en código), en
	// región o no: fuera se ven, con el aviso, pero comprar y vender quedan deshabilitados
	const { available: xstocksAvailable, isLoading: xstocksChecking } = useXStocksAvailability()
	const showXStocks = market === 'stocks'
	// Solo se cotiza con la pestaña Stocks a la vista: Jupiter cada 20 s si no
	const { positions: xstockPositions } = useXStockPortfolio({ enabled: showXStocks })
	const xstocksList = useMemo(() => sortByLiquidity(xstockPositions), [xstockPositions])

	// Pestaña Cripto: las cinco populares (cast local a la forma de ExploreRow)
	const exploreItems = coins.slice(0, 5) as ExploreRowItem[]

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView
				ref={scrollRef}
				style={styles.scroll}
				contentContainerStyle={scrollContent}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			>
				{/* Wallet self-custody: total, activos por red y gestión. Los
				    precios quedan al final. */}
				<WalletHome refreshSignal={refreshing} />

				{/* Mercados: Cripto · Stocks (y pronto RWA) */}
				<QPCard style={styles.card}>
					<QPSegmented variant="underline" options={marketOptions} value={market} onChange={setMarket} style={styles.tabs} />
					{showXStocks && (
						<>
							{!xstocksAvailable && !xstocksChecking && <RegionNotice style={styles.regionNotice} />}
							{xstocksList.map((position, i) => (
								<StockRow
									key={position.stock.mint}
									position={position}
									theme={theme}
									showShares={false}
									isLast={i === xstocksList.length - 1}
									onPress={() => navigation.navigate(ROUTES.XSTOCK_DETAIL, { mint: position.stock.mint })}
								/>
							))}
							<Pressable onPress={() => navigation.navigate(ROUTES.STOCKS_HOME)} style={styles.seeAll} hitSlop={6} accessibilityRole="button">
								<Text style={{ color: theme.colors.primaryInk, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.semiBold }}>{t('crypto.xstocks.openHome')}</Text>
							</Pressable>
						</>
					)}
					{!showXStocks && exploreItems.map((item, i) => {
						const rowProps = {
							item,
							theme,
							textStyles,
							isLast: i === exploreItems.length - 1,
						}
						return (
							<Pressable
								key={item.tick}
								onPress={() => navigation.navigate(ROUTES.COIN_DETAIL_SCREEN, {
									tick: item.tick,
									name: item.name,
									initialData: item as unknown as EnrichedCoin,
								})}
							>
								<ExploreRow {...rowProps} />
							</Pressable>
						)
					})}
					{!showXStocks && isLoading && <QPSkeletonList rows={3} style={styles.exploreSkeleton} />}
					{!showXStocks && !isLoading && exploreItems.length === 0 && <QPEmptyState icon="chart-line" title={t('crypto.dashboard.empty')} />}
				</QPCard>

			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	scroll: {
		flex: 1,
	},
	scrollContent: {
		paddingBottom: 100,
		gap: 12,
	},
	card: {
		paddingTop: 4,
		paddingBottom: 12,
	},
	// Item rows
	itemRow: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingVertical: 12,
		gap: 12,
	},
	itemInfo: {
		flex: 1,
	},
	itemName: {},
	itemSub: {
		marginTop: 1,
	},
	itemPrice: {
		textAlign: 'right',
	},
	seeAll: {
		alignItems: 'center',
		paddingTop: 12,
		paddingBottom: 4,
	},
	regionNotice: {
		marginTop: 12,
		marginBottom: 4,
	},
	// Mercados
	tabs: {
		marginBottom: 4,
	},
	priceCol: {
		width: 100,
		alignItems: 'flex-end',
	},
	sparklineContainer: {
		width: 60,
		height: 24,
		justifyContent: 'center',
		alignItems: 'center',
	},
	changeBadge: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 4,
		paddingHorizontal: 6,
		paddingVertical: 2,
		marginTop: 4,
		alignSelf: 'flex-end',
	},
	changeBadgeText: {},
	// Common
	exploreSkeleton: {
		marginVertical: 8,
	},
})

export default Crypto
