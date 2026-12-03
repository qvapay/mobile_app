import { View, Text, ScrollView, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPPressable from '../../ui/particles/QPPressable'
import QPDialog from '../../ui/QPDialog'

import { useTheme } from '../../theme/ThemeContext'
import { useTextStyles } from '../../theme/themeUtils'
import QPIcon from '../../ui/particles/QPIcon'
import TransactionSticker from '../../ui/particles/TransactionSticker'

// Stickers
import { QVAPAY_STICKERS } from '../../helpers/stickers'

type StickerPickerModalProps = {
	visible: boolean
	onClose: () => void
	/** Recibe el nombre de fichero del sticker (`joy.webm`). */
	onSelect: (sticker: string) => void
	isGold: boolean
}

// Sticker grid picker (GOLD-gated). Calls onSelect(stickerName) on tap.
const StickerPickerModal = ({ visible, onClose, onSelect, isGold }: StickerPickerModalProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	return (
		<QPDialog visible={visible} onClose={onClose} title={t('transactions.stickers.title')} align="left" showClose>
			<View>
				<ScrollView showsVerticalScrollIndicator={false} bounces={false} style={{ maxHeight: 360 }}>
					<View style={[styles.grid, { gap: theme.spacing.sm }]}>
						{QVAPAY_STICKERS.map((sticker) => (
							<QPPressable
								key={sticker}
								disabled={!isGold}
								onPress={() => onSelect(sticker)}
								style={[styles.gridItem, { backgroundColor: theme.colors.elevation, borderRadius: theme.borderRadius.card }]}
								accessibilityLabel={sticker.replace('.webm', '')}
							>
								<TransactionSticker name={sticker} size={52} />
							</QPPressable>
						))}
					</View>
				</ScrollView>

				{!isGold && (
					<View style={[styles.lockOverlay, { backgroundColor: 'rgba(0,0,0,0.85)', borderRadius: theme.borderRadius.card, padding: theme.spacing.lg }]}>
						<QPIcon name="crown" size={28} color={theme.colors.gold} />
						<Text style={[textStyles.h5, { color: theme.colors.almostWhite, marginTop: theme.spacing.smd, textAlign: 'center' }]}>{t('transactions.stickers.goldRequired')}</Text>
						<Text style={[textStyles.h6, { color: theme.colors.almostWhite, opacity: 0.8, marginTop: theme.spacing.xs, textAlign: 'center' }]}>{t('transactions.stickers.goldNeeded')}</Text>
					</View>
				)}
			</View>
		</QPDialog>
	)
}

const styles = StyleSheet.create({
	grid: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		justifyContent: 'flex-start',
	},
	gridItem: {
		width: '18%',
		aspectRatio: 1,
		alignItems: 'center',
		justifyContent: 'center',
	},
	lockOverlay: {
		...StyleSheet.absoluteFill,
		justifyContent: 'center',
		alignItems: 'center',
	},
})

export default StickerPickerModal
