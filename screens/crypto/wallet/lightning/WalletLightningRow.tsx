import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { rowDivider, tint, useTextStyles } from '../../../../theme/themeUtils'

// UI
import QPIcon from '../../../../ui/particles/QPIcon'
import QPPressable from '../../../../ui/particles/QPPressable'
import { SATS_COLOR } from '../../../settings/subpanels/lightning/satsColor'

// Modelo
import { formatSat, lightningTotalSat } from '../../../../wallet/lightning/lightningModel'
import { getDateLocale } from '../../../../i18n'
import { formatUsd } from '../walletFormat'
import type { WalletLnState } from '../../../../types/domain'

type Props = {
	/** null = la frase aún no tiene dirección: la fila invita a activarla. */
	state: WalletLnState | null
	/** El servidor no contesta: lo que se ve (si hay algo) es lo último que se supo. */
	failed?: boolean
	/** Saldo + lo pendiente de convertir, en USD (lo que suma al total). */
	usd: number | null
	showBalance: boolean
	isLast: boolean
	onPress: () => void
}

/**
 * Fila de la Lightning en la home de la wallet, con la forma de una fila de activo: icono ·
 * «Lightning» + la marca de que lo guarda QvaPay · sats + valor. Con el auto-convert puesto,
 * debajo va lo pendiente de convertir. Sin dirección, invita a activarla.
 */
const WalletLightningRow = ({ state, failed = false, usd, showBalance, isLast, onPress }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const sub = [styles.sub, { color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }]
	const pending = state?.mode === 'stable' && state.pending.usd !== null && state.pending.usd > 0 ? state.pending.usd : null

	return (
		<QPPressable onPress={onPress} style={[styles.row, rowDivider(theme, isLast)]} accessibilityRole="button" accessibilityLabel={t('crypto.lightning.title')} testID={failed ? 'wallet-lightning-row-failed' : 'wallet-lightning-row'}>
			<View style={[styles.icon, { backgroundColor: tint(theme, 'warning'), borderRadius: theme.borderRadius.full }]}>
				<QPIcon name="bolt" size={18} color={SATS_COLOR} />
			</View>

			<View style={styles.info}>
				<View style={styles.titleRow}>
					<Text style={[textStyles.h4, { color: theme.colors.primaryText }]} numberOfLines={1}>{t('crypto.lightning.title')}</Text>
					<View style={[styles.pill, { backgroundColor: theme.colors.elevation, borderRadius: theme.borderRadius.badge }]}>
						<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.xs }} numberOfLines={1}>
							{t('crypto.lightning.custodyPill')}
						</Text>
					</View>
				</View>
				<Text style={[sub, failed && { color: theme.colors.warningText }]} numberOfLines={1}>
					{failed || !state
						? t(!failed ? 'crypto.lightning.row.activate' : state ? 'crypto.lightning.row.stale' : 'crypto.lightning.loadError')
						: pending !== null && showBalance
							? t('crypto.lightning.row.pending', { amount: formatUsd(pending) })
							: state.address.address}
				</Text>
			</View>

			{state
				? (
					<View style={styles.amounts}>
						<Text style={[textStyles.h4, { color: theme.colors.primaryText }]} numberOfLines={1}>
							{showBalance ? t('crypto.lightning.sats', { amount: formatSat(lightningTotalSat(state), getDateLocale()) }) : '••••'}
						</Text>
						<Text style={sub} numberOfLines={1}>{showBalance ? (usd === null ? '—' : formatUsd(usd)) : '••••'}</Text>
					</View>
				)
				: <QPIcon name="chevron-right" size={12} color={theme.colors.tertiaryText} />}
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
	info: { flex: 1, minWidth: 0 },
	titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
	pill: { paddingHorizontal: 6, paddingVertical: 2, flexShrink: 1 },
	sub: { marginTop: 2 },
	amounts: { alignItems: 'flex-end', maxWidth: '45%' },
})

export default memo(WalletLightningRow)
