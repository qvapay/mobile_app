/**
 * Piezas comunes de la sección de acciones (estilo Robinhood): logo, fila con píldora de
 * precio, línea de variación y la hoja de riesgos. Verde y rojo son TINTA (`successText` /
 * `dangerText`); el fondo de la píldora es el tinte del tono (`tint`), nunca `success` sólido con texto.
 */
import { memo } from 'react'
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import { useTranslation } from 'react-i18next'
import FastImage from '@d11/react-native-fast-image'
import QPIcon from '../../../../ui/particles/QPIcon'

import QPButton from '../../../../ui/particles/QPButton'
import QPPressable from '../../../../ui/particles/QPPressable'
import QPNotice from '../../../../ui/particles/QPNotice'
import { QPBulletList } from '../../../../ui/particles/QPList'
import QPDialog from '../../../../ui/QPDialog'
import { rowDivider, tint } from '../../../../theme/themeUtils'
import { displayAmount } from '../../../../wallet/chains/units'
import type { Theme } from '../../../../theme/ThemeContext'
import type { XStock } from '../../../../wallet/xstocks'
import type { XStockPosition } from '../xstocksModel'

/** Logo oficial del emisor (mismo que enseña su metadata on-chain). */
export const stockLogoUrl = (stock: XStock) => `https://xstocks-metadata.backed.fi/logos/tokens/${stock.symbol}.png`

export const formatUsd = (value: number | null | undefined, digits = 2): string => {
	if (value === null || value === undefined || !Number.isFinite(value)) return '—'
	const abs = Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
	return `${value < 0 ? '-' : ''}$${abs}`
}

export const formatSignedUsd = (value: number): string => `${value >= 0 ? '+' : '-'}${formatUsd(Math.abs(value))}`

export const formatPct = (value: number): string => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`

/** Tinta de tendencia: plano o desconocido cuenta como subida (como Robinhood). */
export const trendInk = (theme: Theme, change: number | null | undefined) =>
	(change ?? 0) < 0 ? theme.colors.dangerText : theme.colors.successText

/** Fondo suave de la tendencia (el mismo criterio que `trendInk`). */
const trendTint = (theme: Theme, change: number | null | undefined) =>
	tint(theme, (change ?? 0) < 0 ? 'danger' : 'success')

export const StockLogo = memo(({ stock, size = 40 }: { stock: XStock, size?: number }) => (
	<FastImage source={{ uri: stockLogoUrl(stock) }} style={{ width: size, height: size, borderRadius: size / 2 }} resizeMode={FastImage.resizeMode.cover} />
))

/** "▲ $1.23 (0.45%) Hoy" — la línea bajo el héroe. */
export const ChangeLine = ({ amount, pct, label, theme }: { amount: number, pct: number, label: string, theme: Theme }) => {
	const ink = trendInk(theme, amount)
	return (
		<View style={styles.changeLine}>
			<QPIcon name={amount < 0 ? 'caret-down' : 'caret-up'} size={12} color={ink} />
			<Text style={{ color: ink, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.medium }}>
				{formatSignedUsd(amount)} ({formatPct(pct)})
			</Text>
			<Text style={{ color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.regular }}>{label}</Text>
		</View>
	)
}

/**
 * Fila: logo, símbolo y (acciones que tienes | nombre), y a la derecha la píldora con el
 * precio teñida por la variación del día.
 */
export const StockRow = memo(({ position, theme, showShares, onPress, isLast }: { position: XStockPosition, theme: Theme, showShares: boolean, onPress: () => void, isLast: boolean }) => {
	const { t } = useTranslation()
	const { stock, quote } = position
	const ink = trendInk(theme, quote?.change24h)
	return (
		<QPPressable onPress={onPress} style={[styles.row, rowDivider(theme, isLast)]}>
			<StockLogo stock={stock} />
			<View style={styles.rowInfo}>
				<Text style={{ color: theme.colors.primaryText, fontSize: theme.typography.fontSize.md, fontFamily: theme.typography.fontFamily.semiBold }}>{stock.underlying}</Text>
				<Text numberOfLines={1} style={{ color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.regular }}>
					{showShares ? t('crypto.xstocks.sharesCount', { shares: displayAmount(position.shares, 4) }) : stock.name}
				</Text>
			</View>
			<View style={styles.rowRight}>
				<View style={[styles.pricePill, { backgroundColor: trendTint(theme, quote?.change24h), borderRadius: theme.borderRadius.control }]}>
					<Text style={{ color: ink, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.semiBold }}>
						{showShares && position.value !== null ? formatUsd(position.value) : formatUsd(quote?.price)}
					</Text>
				</View>
				{quote?.change24h !== null && quote?.change24h !== undefined && (
					<Text style={{ color: ink, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.medium }}>{formatPct(quote.change24h)}</Text>
				)}
			</View>
		</QPPressable>
	)
})

/**
 * Fuera de región las acciones se VEN (precios, gráfico, tu posición) pero no se compran ni
 * venden: el servidor lo decide por el país de la IP (y, con sesión, el de la ficha) y
 * respondería 451 al cotizar. `compact` = solo el título (tarjetas pequeñas).
 */
export const RegionNotice = ({ compact = false, style }: { theme?: Theme, compact?: boolean, style?: StyleProp<ViewStyle> }) => {
	const { t } = useTranslation()
	return (
		<QPNotice testID="xstocks-region-notice" tone="warning" icon="earth-americas" size={compact ? 'sm' : 'md'} title={t('crypto.xstocks.unavailable.title')} style={style}>
			{compact ? undefined : t('crypto.xstocks.unavailable.body')}
		</QPNotice>
	)
}

const RISK_POINTS = ['token', 'issuer', 'noRights', 'hours', 'dividends', 'region'] as const

/**
 * Riesgos de las acciones tokenizadas. Se enseña antes de la primera compra (y bajo demanda
 * desde el detalle). Tarjeta centrada con el patrón de modales de la app.
 */
export const RiskSheet = ({ visible, onClose, onAccept }: { visible: boolean, onClose: () => void, onAccept?: () => void, theme?: Theme }) => {
	const { t } = useTranslation()
	const { height } = useWindowDimensions()
	const points = RISK_POINTS.map(key => t(`crypto.xstocks.risks.points.${key}`))
	return (
		<QPDialog
			visible={visible}
			onClose={onClose}
			title={t('crypto.xstocks.risks.title')}
			align="left"
			actions={<QPButton title={onAccept ? t('crypto.xstocks.risks.accept') : t('crypto.xstocks.risks.close')} onPress={onAccept ?? onClose} size="lg" />}
		>
			<ScrollView style={[styles.riskScroll, { maxHeight: height * 0.45 }]}>
				<QPBulletList items={points} icon="circle-info" tone="neutral" />
			</ScrollView>
		</QPDialog>
	)
}

const styles = StyleSheet.create({
	changeLine: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 6,
	},
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
		paddingVertical: 12,
	},
	rowInfo: {
		flex: 1,
		gap: 2,
	},
	rowRight: {
		alignItems: 'flex-end',
		gap: 3,
	},
	pricePill: {
		paddingHorizontal: 10,
		paddingVertical: 4,
		minWidth: 84,
		alignItems: 'center',
	},
	riskScroll: {
		flexGrow: 0,
	},
})
