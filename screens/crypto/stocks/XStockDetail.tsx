import { useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import QPIcon from '../../../ui/particles/QPIcon'

import { getDateLocale } from '../../../i18n'
import { useTheme } from '../../../theme/ThemeContext'
import { scaleType, tint, useContainerStyles } from '../../../theme/themeUtils'
import { ROUTES } from '../../../routes'
import QPBalance from '../../../ui/particles/QPBalance'
import QPButton from '../../../ui/particles/QPButton'
import QPLoader from '../../../ui/particles/QPLoader'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import PriceChartPro from '../../../ui/charts/PriceChartPro'
import { displayAmount } from '../../../wallet/chains/units'
import { xStockByMint } from '../../../wallet/xstocks'
import { useStockHistoryQuery } from '../cryptoQueries'
import { ChangeLine, RegionNotice, RiskSheet, StockLogo, formatPct, formatUsd, trendInk } from './components/StockParts'
import { useXStockPortfolio, useXStocksAvailability } from './xstocksQueries'

import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { Theme } from '../../../theme/ThemeContext'
import type { RawPricePoint } from '../../../ui/charts/pricePoints'
import type { ScrubPoint } from '../../../ui/charts/PriceChartPro'
import type { XStock } from '../../../wallet/xstocks'

type Props = NativeStackScreenProps<RootStackParamList, 'XStockDetail'>

/** Valores del API de histórico del subyacente (`/stocks/{tick}?timeframe=`). */
const TIMEFRAMES = ['24H', '1W', '1M', '1Y'] as const

const formatScrubTime = (time: number) => {
	const ms = time > 1e12 ? time : time * 1000
	const date = new Date(ms)
	const locale = getDateLocale()
	return `${date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}, ${date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`
}

/** Título de la cabecera: logo, nombre y ticker del subyacente. */
const HeaderTitle = ({ stock, theme }: { stock: XStock, theme: Theme }) => (
	<View style={styles.headerTitle} accessible accessibilityRole="header" accessibilityLabel={`${stock.name}, ${stock.underlying}`}>
		<StockLogo stock={stock} size={24} />
		<Text numberOfLines={1} style={{ color: theme.colors.primaryText, fontSize: theme.typography.fontSize.md, fontFamily: theme.typography.fontFamily.medium }}>{stock.name}</Text>
		<Text style={{ color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.regular }}>{stock.underlying}</Text>
	</View>
)

/** `headerTitle` como función: native-stack la invoca, no la monta como componente. */
const headerTitleFor = (stock: XStock, theme: Theme) => () => <HeaderTitle stock={stock} theme={theme} />

/**
 * Detalle de una acción tokenizada, estilo Robinhood: el precio en grande sigue al dedo sobre
 * el gráfico, TODA la pantalla toma el color de la tendencia del periodo, tu posición debajo y
 * Comprar/Vender fijos abajo. El logo y el nombre van en la cabecera.
 *
 * El precio en vivo es el del TOKEN (Jupiter, 24/7); el gráfico es el del subyacente (bolsa de
 * EE. UU.): fuera de horario pueden separarse un poco, y eso se dice en los riesgos.
 */
const XStockDetail = ({ navigation, route }: Props) => {

	const { mint } = route.params
	const stock = xStockByMint(mint)
	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)
	const insets = useSafeAreaInsets()

	const [timeframe, setTimeframe] = useState<typeof TIMEFRAMES[number]>('24H')
	const [scrub, setScrub] = useState<ScrubPoint | null>(null)
	const [riskOpen, setRiskOpen] = useState(false)

	const { positions } = useXStockPortfolio()
	// Fuera de región la ficha se ve entera, pero comprar y vender darían 451: deshabilitados
	const { available, isLoading: checkingRegion } = useXStocksAvailability()
	const tradeBlocked = !available
	const position = positions.find(p => p.stock.mint === mint) ?? null
	const quote = position?.quote ?? null
	const history = useStockHistoryQuery(stock?.underlying ?? '', timeframe)
	const points = useMemo(() => (history.data ?? []) as RawPricePoint[], [history.data])

	// Variación del PERIODO elegido: 24H de la cotización viva; el resto, del propio histórico
	const periodChange = useMemo(() => {
		if (timeframe === '24H' && quote?.change24h !== null && quote?.change24h !== undefined && quote) {
			const previous = quote.price / (1 + quote.change24h / 100)
			return { amount: quote.price - previous, pct: quote.change24h }
		}
		const first = Number(points[0]?.value)
		const last = quote?.price ?? Number(points[points.length - 1]?.value)
		if (!(first > 0) || !(last > 0)) return null
		return { amount: last - first, pct: ((last - first) / first) * 100 }
	}, [timeframe, quote, points])

	const ink = trendInk(theme, periodChange?.amount)
	const trendTone = (periodChange?.amount ?? 0) < 0 ? 'danger' as const : 'success' as const
	const heroValue = scrub ? scrub.value : quote?.price ?? 0
	const held = (position?.raw ?? 0n) > 0n

	const trade = useCallback((side: 'buy' | 'sell') => navigation.navigate(ROUTES.XSTOCK_TRADE, { mint, side }), [navigation, mint])

	useLayoutEffect(() => {
		if (stock) navigation.setOptions({ headerTitle: headerTitleFor(stock, theme) })
	}, [navigation, stock, theme])

	if (!stock) return null

	return (
		<View style={[containerStyles.subContainer, styles.noHPad]}>
			<ScrollView contentContainerStyle={[styles.content, { paddingBottom: (tradeBlocked ? 200 : 120) + insets.bottom }]} showsVerticalScrollIndicator={false}>
				<View style={styles.hero}>
					<QPBalance animated={!scrub} amount={heroValue} fractionDigits={2} fontSize={theme.typography.fontSize.display} theme={theme} />
					{scrub ? (
						<Text style={{ color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.medium }}>{formatScrubTime(scrub.time)}</Text>
					) : periodChange ? (
						<ChangeLine amount={periodChange.amount} pct={periodChange.pct} label={t(`crypto.xstocks.periods.${timeframe}`)} theme={theme} />
					) : null}
				</View>

				<View style={styles.chart}>
					{points.length > 1
						? <PriceChartPro data={points} trendColor={ink} onScrub={setScrub} height={230} />
						: <View style={styles.chartPlaceholder}>{history.isFetching && <QPLoader />}</View>}
				</View>

				{/* Periodos: el activo toma el color de la tendencia, como el gráfico */}
				<View style={styles.pills}>
					{TIMEFRAMES.map(tf => {
						const active = tf === timeframe
						return (
							<Pressable key={tf} onPress={() => setTimeframe(tf)} style={[styles.pill, { borderRadius: theme.borderRadius.control }, active && { backgroundColor: tint(theme, trendTone) }]} accessibilityRole="button" accessibilityState={{ selected: active }}>
								<Text style={{ color: active ? ink : theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.semiBold }}>{t(`crypto.xstocks.timeframes.${tf}`)}</Text>
							</Pressable>
						)
					})}
				</View>

				<View style={styles.sections}>
					{held && position && (
						<QPCard title={t('crypto.xstocks.detail.yourPosition')} style={styles.card}>
							<QPKeyValueRow label={t('crypto.xstocks.detail.shares')} value={displayAmount(position.shares, 6)} numeric />
							<QPKeyValueRow label={t('crypto.xstocks.detail.marketValue')} value={formatUsd(position.value)} numeric />
							<QPKeyValueRow label={t('crypto.xstocks.detail.todayReturn')} value={position.dayChange === null ? '—' : `${formatUsd(position.dayChange)} (${formatPct(quote?.change24h ?? 0)})`} numeric />
							{/* El token es del usuario: enviarlo, recibirlo y su historial viven en su pantalla de activo */}
							<Pressable
								onPress={() => navigation.navigate(ROUTES.WALLET_ASSET, { assetId: position.assetId })}
								style={styles.walletLink}
								hitSlop={6}
								accessibilityRole="button"
								testID="xstock-manage-in-wallet"
							>
								<Text style={{ color: theme.colors.primaryInk, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.medium }}>{t('crypto.xstocks.detail.manageInWallet')}</Text>
								<QPIcon name="chevron-right" size={12} color={theme.colors.primaryInk} />
							</Pressable>
						</QPCard>
					)}

					<QPCard title={t('crypto.xstocks.detail.stats')} style={styles.card}>
						<QPKeyValueRow label={t('crypto.xstocks.detail.tokenPrice')} value={formatUsd(quote?.price)} numeric />
						<QPKeyValueRow label={t('crypto.xstocks.detail.liquidity')} value={formatUsd(quote?.liquidity, 0)} numeric />
						<QPKeyValueRow label={t('crypto.xstocks.detail.token')} value={stock.symbol} />
						<QPKeyValueRow label={t('crypto.xstocks.detail.network')} value="Solana" />
						<QPKeyValueRow label={t('crypto.xstocks.detail.issuer')} value="Backed Finance (xStocks)" last />
					</QPCard>

					<QPCard title={t('crypto.xstocks.detail.about')} style={styles.card}>
						<Text style={[{ color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, lineHeight: scaleType(theme, 20), fontFamily: theme.typography.fontFamily.regular }]}>
							{t('crypto.xstocks.detail.aboutBody', { name: stock.name, underlying: stock.underlying, symbol: stock.symbol })}
						</Text>
						<Pressable onPress={() => setRiskOpen(true)} style={styles.riskLink} hitSlop={8}>
							<QPIcon name="triangle-exclamation" size={14} color={theme.colors.primaryInk} />
							<Text style={{ color: theme.colors.primaryInk, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.medium }}>{t('crypto.xstocks.detail.risksLink')}</Text>
						</Pressable>
					</QPCard>
				</View>
			</ScrollView>

			{/* Comprar / Vender fijos abajo, fuera del scroll */}
			<View style={[styles.footerWrap, { paddingBottom: insets.bottom + 12, backgroundColor: theme.colors.background }]}>
				{tradeBlocked && !checkingRegion && <RegionNotice />}
				<View style={styles.footerRow}>
					{held && (
						<QPButton
							title={t('crypto.xstocks.sell')}
							onPress={() => trade('sell')}
							variant="secondary"
							style={styles.footerButton}
							disabled={tradeBlocked}
						/>
					)}
					<QPButton title={t('crypto.xstocks.buy')} onPress={() => trade('buy')} style={styles.footerButton} disabled={!quote || tradeBlocked} />
				</View>
			</View>

			<RiskSheet visible={riskOpen} onClose={() => setRiskOpen(false)} />
		</View>
	)
}

const styles = StyleSheet.create({
	noHPad: {
		paddingHorizontal: 0,
	},
	content: {
		gap: 16,
	},
	hero: {
		paddingHorizontal: 20,
		paddingTop: 8,
		gap: 4,
	},
	headerTitle: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
	},
	chart: {
		minHeight: 230,
	},
	chartPlaceholder: {
		height: 230,
		justifyContent: 'center',
		alignItems: 'center',
	},
	pills: {
		flexDirection: 'row',
		justifyContent: 'space-around',
		paddingHorizontal: 20,
	},
	pill: {
		paddingHorizontal: 14,
		paddingVertical: 8,
	},
	sections: {
		paddingHorizontal: 16,
		gap: 12,
	},
	card: {
		paddingVertical: 12,
	},
	riskLink: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 6,
		marginTop: 12,
	},
	walletLink: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		paddingTop: 12,
		paddingBottom: 2,
	},
	footerWrap: {
		position: 'absolute',
		left: 0,
		right: 0,
		bottom: 0,
		gap: 12,
		paddingHorizontal: 16,
		paddingTop: 12,
	},
	footerRow: {
		flexDirection: 'row',
		gap: 12,
	},
	footerButton: {
		flex: 1,
	},
})

export default XStockDetail
