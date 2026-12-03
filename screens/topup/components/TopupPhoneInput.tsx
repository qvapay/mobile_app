import { View, Text, StyleSheet, ScrollView } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../../../ui/particles/QPIcon'
import QPChip from '../../../ui/particles/QPChip'

import QPPhoneInput from '../../../ui/QPPhoneInput'

import type { Theme } from '../../../theme/ThemeContext'
import type { TextStyles } from '../../../theme/themeUtils'

// Destino fijo: las recargas por tienda son solo para números cubanos
const CUBA = { flag: '🇨🇺', dial: '+53' }

type TopupPhoneInputProps = {
	/** Local digits as typed (no dial code). */
	phoneNumber: string
	/** Whether the number passes the Cuban mobile pattern. */
	phoneValid: boolean
	onChangePhone: (text: string) => void
	/** E.164 numbers previously topped up. */
	recentNumbers?: string[]
	/** Called with the E.164 number of a tapped chip. */
	onPickRecent?: (phone: string) => void
	theme: Theme
	textStyles: TextStyles
}

/**
 * Recipient phone input for store-billed top-ups: +53 locked chip, validation
 * hint and a row of recently used numbers (chips) for one-tap reuse.
 */
const TopupPhoneInput = ({ phoneNumber, phoneValid, onChangePhone, recentNumbers = [], onPickRecent, theme, textStyles }: TopupPhoneInputProps) => {
	const { t } = useTranslation()
	return (
	<View style={styles.section}>
		<View style={styles.label}>
			<QPIcon name="phone" size={14} color={theme.colors.primaryText} />
			<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
				{t('topup.phone.label')}
			</Text>
		</View>

		<QPPhoneInput
			lockedCountry={CUBA}
			valid={phoneValid}
			value={phoneNumber}
			onChangeText={onChangePhone}
			placeholder="5XXXXXXX"
			maxLength={8}
		/>

		{!phoneValid && phoneNumber.length > 0 ? (
			<View style={styles.hintRow}>
				<QPIcon name="circle-exclamation" size={12} color={theme.colors.dangerText} />
				<Text style={[textStyles.caption, { color: theme.colors.dangerText, marginLeft: theme.spacing.sm }]}>
					{t('topup.phone.invalidHint')}
				</Text>
			</View>
		) : (
			<View style={styles.hintRow}>
				<QPIcon name="circle-info" size={12} color={theme.colors.tertiaryText} />
				<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginLeft: theme.spacing.sm }]}>
					{t('topup.phone.onlyCuba')}
				</Text>
			</View>
		)}

		{recentNumbers.length > 0 && (
			<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.recentRow} contentContainerStyle={styles.recentContent} keyboardShouldPersistTaps="handled">
				{recentNumbers.map((phone) => (
					<QPChip key={phone} label={phone} icon="clock-rotate-left" size="md" onPress={() => onPickRecent?.(phone)} />
				))}
			</ScrollView>
		)}
	</View>
	)
}

const styles = StyleSheet.create({
	section: {
		marginBottom: 20,
	},
	label: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		marginBottom: 8,
	},
	hintRow: {
		flexDirection: 'row',
		alignItems: 'center',
		marginTop: 8,
		paddingHorizontal: 4,
	},
	recentRow: {
		marginTop: 12,
	},
	recentContent: {
		gap: 8,
	},
})

export default TopupPhoneInput
