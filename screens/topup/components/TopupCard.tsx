import { Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native'
import { useTranslation } from 'react-i18next'

import type { Theme } from '../../../theme/ThemeContext'
import { surfaceCard, tint } from '../../../theme/themeUtils'
import type { TextStyles } from '../../../theme/themeUtils'

type TopupCardProps = {
	/** CUP amount label from TOPUP_CATALOG (e.g. '$100 CUP'). */
	label: string
	/** Localized store price (e.g. 'US$0.99'); undefined while loading. */
	price?: string
	selected: boolean
	/** Backend reports the product as not purchasable. */
	unavailable?: boolean
	onPress: () => void
	theme: Theme
	textStyles: TextStyles
}

/**
 * Selectable amount card for one top-up product: CUP amount on top, localized
 * store price (from react-native-iap) below. While the store price hasn't
 * loaded yet a small spinner takes its place.
 */
const TopupCard = ({ label, price, selected, unavailable = false, onPress, theme, textStyles }: TopupCardProps) => {
	const { t } = useTranslation()
	return (
	<Pressable
		onPress={onPress}
		disabled={unavailable}
		style={[
			surfaceCard(theme),
			styles.card,
			selected && { backgroundColor: tint(theme, 'primary'), borderWidth: 1, borderColor: theme.colors.primary },
			unavailable && { opacity: 0.4 },
		]}
	>
		<Text style={[textStyles.h4, { color: selected ? theme.colors.primaryInk : theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
			{label}
		</Text>
		{price ? (
			<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: 4 }]}>{price}</Text>
		) : (
			<ActivityIndicator size="small" color={theme.colors.tertiaryText} style={{ marginTop: 4 }} />
		)}
		{unavailable && (
			<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: 4 }]}>{t('topup.card.unavailable')}</Text>
		)}
	</Pressable>
	)
}

const styles = StyleSheet.create({
	card: {
		flexBasis: '47%',
		flexGrow: 1,
		alignItems: 'center',
		paddingVertical: 20,
		paddingHorizontal: 12,
	},
})

export default TopupCard
