import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { LinearTransition } from 'react-native-reanimated'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { rowDivider, useTextStyles } from '../../../../theme/themeUtils'

// UI
import QPIcon from '../../../../ui/particles/QPIcon'
import QPPressable from '../../../../ui/particles/QPPressable'
import QPAssetIcon from '../../../../ui/particles/QPAssetIcon'
import { StockLogo } from '../../stocks/components/StockParts'
import { xStockByMint } from '../../../../wallet/xstocks'
import AmountFlow from './AmountFlow'

// Wallet
import { assetPrice } from '../../../../wallet/assets'
import type { AssetView, PriceMap } from '../../../../wallet/assets'
import { formatUsd } from '../walletFormat'

type Props = {
	asset: AssetView
	prices: PriceMap
	/** Acción tokenizada: ACCIONES (con el multiplicador de dividendos) en lugar del saldo en tokens. */
	stockShares?: string
	/** Acción tokenizada: precio POR ACCIÓN (el del `PriceMap` es por unidad cruda). */
	stockPrice?: number | null
	showBalance: boolean
	isLast: boolean
	/** Fijada arriba por el usuario: lleva un marcapáginas. */
	pinned?: boolean
	onPress: (asset: AssetView) => void
	/** Mantener pulsada: fijar o soltar. */
	onLongPress?: (asset: AssetView) => void
}

/**
 * Fila de activo: logo+red · símbolo + red y precio · cantidad + valor USD.
 * Con saldo oculto (ajuste `privacy.showBalance`) se enmascaran cantidad y
 * valor, no el precio (es dato público). Cantidad y USD ruedan (AmountFlow)
 * y la fila anima su posición: al refrescar, un activo que sube de valor se
 * desliza a su sitio en vez de saltar (la lista se ordena por USD).
 */
const WalletAssetRow = ({ asset, prices, stockShares, stockPrice, showBalance, isLast, pinned = false, onPress, onLongPress }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	// Una acción se lee en acciones y precio por acción, la misma cifra que "Tus acciones"
	const price = asset.stock ? stockPrice ?? null : assetPrice(asset, prices)
	const amount = asset.stock && stockShares !== undefined ? stockShares : asset.total

	return (
		<Animated.View layout={LinearTransition.duration(350)}>
		<QPPressable
			onPress={() => onPress(asset)}
			onLongPress={onLongPress ? () => onLongPress(asset) : undefined}
			testID={`wallet-asset-${asset.id}`}
			style={[styles.row, rowDivider(theme, isLast)]}
			accessibilityRole="button"
			accessibilityLabel={`${asset.symbol} ${asset.chainName}${pinned ? `, ${t('crypto.wallet.home.pinnedLabel')}` : ''}`}
		>
			{/* Una acción tokenizada lleva el logo del emisor, no el de una moneda del CDN */}
			{asset.stock && xStockByMint(asset.contract)
				? <StockLogo stock={xStockByMint(asset.contract)!} />
				: <QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} />}

			<View style={styles.info}>
				<View style={styles.titleRow}>
					<Text style={[textStyles.h4, { color: theme.colors.primaryText }]} numberOfLines={1}>{asset.symbol}</Text>
					<View style={[styles.networkPill, { backgroundColor: theme.colors.elevation, borderRadius: theme.borderRadius.badge }]}>
						<Text style={[styles.networkText, { color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.xs }]} numberOfLines={1}>
							{asset.chainName}
						</Text>
					</View>
					{pinned && <QPIcon name="bookmark" size={12} color={theme.colors.primaryInk} />}
				</View>
				<Text style={[styles.sub, { color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }]} numberOfLines={1}>
					{price === null ? '—' : formatUsd(price, { compactSmall: true })}
				</Text>
			</View>

			<View style={styles.amounts}>
				{showBalance
					? <AmountFlow amount={amount} style={[textStyles.h4, { color: theme.colors.primaryText }]} />
					: <Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>••••</Text>}
				{showBalance && asset.usd !== null
					? <AmountFlow amount={String(asset.usd)} prefix="$" fractionDigits={2} style={[styles.sub, { color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }]} />
					: <Text style={[styles.sub, { color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }]}>{showBalance ? '—' : '••••'}</Text>}
			</View>
		</QPPressable>
		</Animated.View>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	info: { flex: 1, minWidth: 0 },
	titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
	networkPill: { paddingHorizontal: 6, paddingVertical: 2, flexShrink: 1 },
	networkText: {},
	sub: { marginTop: 2 },
	amounts: { alignItems: 'flex-end', maxWidth: '45%' },
})

export default memo(WalletAssetRow)
