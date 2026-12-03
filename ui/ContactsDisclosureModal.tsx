import { Text, ScrollView, Pressable, StyleSheet, Linking } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../theme/ThemeContext'
import { scaleType, useTextStyles } from '../theme/themeUtils'

// UI
import QPDialog from './QPDialog'
import QPButton from './particles/QPButton'

const PRIVACY_URL = 'https://www.qvapay.com/privacy'

type ContactsDisclosureModalProps = {
	visible: boolean
	onAccept: () => void
	onDecline: () => void
}

/**
 * Pre-permission disclosure modal shown before requesting device-contacts
 * access (Settings > Contacts screen). Explains that phone numbers are
 * uploaded only to match friends already on QvaPay, links to the privacy
 * policy, and offers accept/decline. Es un `QPDialog`; el botón atrás de
 * Android y el toque fuera disparan `onDecline`.
 *
 * @param props
 * @param props.visible - Controls modal visibility.
 * @param props.onAccept - User consented; proceed to the OS permission prompt.
 * @param props.onDecline - User declined (also fired by back button).
 */
const ContactsDisclosureModal = ({ visible, onAccept, onDecline }: ContactsDisclosureModalProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	return (
		<QPDialog
			visible={visible}
			onClose={onDecline}
			icon="address-book"
			title={t('ui.contactsDisclosure.title')}
			actions={(
				<>
					<QPButton title={t('ui.contactsDisclosure.accept')} onPress={onAccept} size="lg" />
					<QPButton title={t('ui.contactsDisclosure.decline')} onPress={onDecline} variant="ghost" size="lg" />
				</>
			)}
		>
			<ScrollView style={styles.scrollArea} bounces={false}>
				<Text style={[textStyles.body, { color: theme.colors.secondaryText, textAlign: 'center', lineHeight: scaleType(theme, 22) }]}>
					{t('ui.contactsDisclosure.body')}
				</Text>
			</ScrollView>
			<Pressable onPress={() => Linking.openURL(PRIVACY_URL)} style={styles.privacyLink} accessibilityRole="link">
				<Text style={[textStyles.body, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, textAlign: 'center' }]}>
					{t('ui.contactsDisclosure.privacyLink')}
				</Text>
			</Pressable>
		</QPDialog>
	)
}

const styles = StyleSheet.create({
	scrollArea: {
		maxHeight: 200,
	},
	privacyLink: {
		marginTop: 12,
		paddingVertical: 4,
	},
})

export default ContactsDisclosureModal
