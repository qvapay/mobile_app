import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'

// UI
import QPIcon from '../../../../ui/particles/QPIcon'
import QPPressable from '../../../../ui/particles/QPPressable'

// Helpers
import { copyTextToClipboard } from '../../../../helpers'

/** La dirección Lightning en su propia línea, entera y en mono. Tocarla la copia. */
const LightningAddressRow = ({ address, testID }: { address: string, testID?: string }) => {

	const { t } = useTranslation()
	const { theme } = useTheme()

	return (
		<QPPressable onPress={() => copyTextToClipboard(address, { message: t('crypto.lightning.copied') })} style={styles.row} accessibilityRole="button" accessibilityLabel={t('crypto.lightning.copyAddress')} testID={testID}>
			<View style={styles.text}>
				<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>{t('crypto.lightning.yourAddress')}</Text>
				<Text numberOfLines={1} adjustsFontSizeToFit style={{ color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.monoMedium, fontSize: theme.typography.fontSize.md }}>{address}</Text>
			</View>
			<QPIcon name="copy" size={16} color={theme.colors.primaryInk} />
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
	text: { flex: 1, minWidth: 0 },
})

export default LightningAddressRow
