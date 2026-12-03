import { View, Text, Pressable, TextInput } from 'react-native'
import { useTranslation } from 'react-i18next'

import QPIcon from '../../ui/particles/QPIcon'

import type { Theme } from '../../theme/ThemeContext'
import { hexToRgba } from '../../theme/themeUtils'
import type { TextStyles } from '../../theme/themeUtils'

// Bitcoin orange, mismo tono del pill de sats del header (MainStack / PhoneTopupBrand)
const SATS_COLOR = '#F7931A'

type WithdrawSatsCardProps = {
	amountSats: string
	onChangeAmountSats: (text: string) => void
	availableSats: number
	btcPrice: number
	minSats: number
	locked?: boolean
	theme: Theme
	textStyles: TextStyles
}

/**
 * Amount card for redeeming cashback satoshis over Lightning (Withdraw with
 * source 'satoshis'): shows the available sats with their approximate USD value
 * at the live BTC price, an integer sats input with a MAX chip, and a locked
 * read-only mode when the scanned invoice already fixes the amount.
 */
const WithdrawSatsCard = ({ amountSats, onChangeAmountSats, availableSats, btcPrice, minSats, locked, theme, textStyles }: WithdrawSatsCardProps) => {

	const { t } = useTranslation()
	const satsNumber = Number(amountSats) || 0
	const approxUsd = btcPrice > 0 ? (satsNumber / 1e8) * btcPrice : 0
	const availableUsd = btcPrice > 0 ? (availableSats / 1e8) * btcPrice : 0

	return (
		<View style={{ backgroundColor: hexToRgba(SATS_COLOR, 0.09), borderRadius: theme.borderRadius.card, paddingHorizontal: theme.spacing.mdl, paddingVertical: theme.spacing.md, borderWidth: 1.5, borderColor: SATS_COLOR }}>

			<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
				<Text style={[textStyles.h6, { color: theme.colors.tertiaryText }]}>{t('withdraw.satsCard.title')}</Text>
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
					<QPIcon name="bolt" size={12} color={SATS_COLOR} />
					<Text style={[textStyles.h7, { color: SATS_COLOR, fontFamily: theme.typography.fontFamily.semiBold }]}>
						{t('withdraw.satsCard.available', { sats: availableSats.toLocaleString() })}
					</Text>
					{availableUsd > 0 && (
						<Text style={[textStyles.h7, { color: theme.colors.tertiaryText }]}>≈ ${availableUsd.toFixed(2)}</Text>
					)}
				</View>
			</View>

			<View style={{ paddingVertical: theme.spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
				<View style={{ flex: 1 }}>
					<TextInput
						value={String(amountSats ?? '')}
						onChangeText={onChangeAmountSats}
						placeholder="0"
						placeholderTextColor={theme.colors.placeholder}
						keyboardType="number-pad"
						editable={!locked}
						style={[textStyles.h2, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.xxxl, fontFamily: theme.typography.fontFamily.semiBold, padding: 0, margin: 0 }]}
					/>
				</View>
				{!locked && (
					<Pressable
						onPress={() => onChangeAmountSats(String(availableSats))}
						accessibilityRole="button"
						style={{ paddingHorizontal: theme.spacing.smd, paddingVertical: theme.spacing.sm, borderRadius: theme.borderRadius.full, backgroundColor: hexToRgba(SATS_COLOR, 0.19) }}
					>
						<Text style={[textStyles.h7, { color: SATS_COLOR, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('withdraw.satsCard.max')}</Text>
					</Pressable>
				)}
			</View>

			<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
				{locked
					? t('withdraw.index.lockedByInvoice', { sats: satsNumber.toLocaleString() })
					: satsNumber > 0 && approxUsd > 0
						? t('withdraw.satsCard.approx', { usd: approxUsd.toFixed(2) })
						: t('withdraw.satsCard.minimum', { sats: minSats.toLocaleString() })}
			</Text>
		</View>
	)
}

export default WithdrawSatsCard
