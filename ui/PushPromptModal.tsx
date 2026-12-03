import { useTranslation } from 'react-i18next'

// UI
import QPDialog from './QPDialog'
import QPButton from './particles/QPButton'

type PushPromptModalProps = {
	visible: boolean
	onAccept: () => void
	onDismiss: () => void
}

/**
 * Soft pre-permission prompt for push notifications, shown at high-intent
 * moments (after onboarding, after a successful send) via `usePushPrompt`
 * before the real OS permission dialog. Es un `QPDialog`: el botón atrás de
 * Android y el toque fuera cuentan como «Ahora no».
 *
 * @param props
 * @param props.visible - Controls modal visibility.
 * @param props.onAccept - Proceed to the native notification permission request.
 * @param props.onDismiss - "Ahora no" / back button handler.
 */
const PushPromptModal = ({ visible, onAccept, onDismiss }: PushPromptModalProps) => {

	const { t } = useTranslation()

	return (
		<QPDialog
			visible={visible}
			onClose={onDismiss}
			icon="bell"
			title={t('ui.pushPrompt.title')}
			body={t('ui.pushPrompt.body')}
			actions={(
				<>
					<QPButton title={t('ui.pushPrompt.enable')} onPress={onAccept} size="lg" />
					<QPButton title={t('common.actions.notNow')} onPress={onDismiss} variant="ghost" size="lg" />
				</>
			)}
		/>
	)
}

export default PushPromptModal
