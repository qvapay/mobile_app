import { Text, Platform, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../theme/ThemeContext'
import { useTextStyles } from '../theme/themeUtils'

// UI
import QPDialog from './QPDialog'
import QPButton from './particles/QPButton'

// Helper
import { openStore, markPromptShown } from '../helpers/versionCheck'

type UpdatePromptModalProps = {
	visible: boolean
	currentVersion?: string
	latestVersion?: string
	storeUrl?: string
	onDismiss: () => void
}

/**
 * "New version available" modal driven by `helpers/versionCheck` from
 * AppNavigator/Home. Es un `QPDialog` (velo, fade, statusBarTranslucent, el
 * fondo cierra). Both paths — update and "Ahora no" — call `markPromptShown()`
 * so the prompt respects its cooldown; updating then deep-links to the App
 * Store or Google Play via `openStore`.
 *
 * Pasa por la puerta (`useModalGate`, dentro de QPDialog): cuenta en
 * `modalPresence` hasta que termina de irse, y las Novedades (modal nativo en
 * iOS) esperan a eso para presentarse.
 *
 * @param props
 * @param props.visible - Controls modal visibility.
 * @param [props.currentVersion] - Installed app version (absent until the check resolves).
 * @param [props.latestVersion] - Store version being offered.
 * @param [props.storeUrl] - Platform store URL passed to `openStore`.
 * @param props.onDismiss - Hides the modal (called on both paths).
 */
const UpdatePromptModal = ({ visible, currentVersion, latestVersion, storeUrl, onDismiss }: UpdatePromptModalProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const { height: windowHeight } = useWindowDimensions()

	const storeName = Platform.OS === 'ios' ? 'App Store' : 'Google Play'

	const handleUpdate = async () => {
		await markPromptShown()
		// Cast local: openStore declara `url: string` en su JSDoc pero guarda
		// internamente el caso vacío (`if (url)`) — undefined es seguro
		await openStore(storeUrl as string)
		onDismiss()
	}

	const handleDismiss = async () => {
		await markPromptShown()
		onDismiss()
	}

	return (
		<QPDialog
			visible={visible}
			onClose={handleDismiss}
			icon="circle-arrow-up"
			title={t('ui.updatePrompt.title')}
			body={t('ui.updatePrompt.body', { latestVersion, storeName })}
			style={{ maxHeight: windowHeight * 0.75 }}
			actions={(
				<>
					<QPButton title={t('ui.updatePrompt.updateNow')} onPress={handleUpdate} size="lg" />
					<QPButton title={t('common.actions.notNow')} onPress={handleDismiss} variant="ghost" size="lg" />
				</>
			)}
		>
			<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, textAlign: 'center' }]}>
				{t('ui.updatePrompt.currentVersion', { currentVersion })}
			</Text>
		</QPDialog>
	)
}

export default UpdatePromptModal
