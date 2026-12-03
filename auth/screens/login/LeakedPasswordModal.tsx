import { Text, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'

import QPButton from '../../../ui/particles/QPButton'
import QPDialog from '../../../ui/QPDialog'
import { createTextStyles } from '../../../theme/themeUtils'
import type { Theme } from '../../../theme/ThemeContext'

/**
 * Slice de estado del modal de contraseña filtrada (vive en Login).
 * `message` puede llegar undefined cuando el backend no manda prosa de error.
 */
export type LeakedModalState = {
	visible: boolean
	blocked: boolean
	message?: string
	count: number
}

type LeakedPasswordModalProps = {
	state: LeakedModalState
	theme: Theme
	onReset: () => void
	onDismiss: () => void
}

// Security-warning modal shown when the backend flags a leaked/compromised password.
// `state` is the leakedModal slice: { visible, blocked, message, count }. Bloqueada, no
// se cierra ni con el fondo ni con el atrás: la única salida es restablecerla.
const LeakedPasswordModal = ({ state, theme, onReset, onDismiss }: LeakedPasswordModalProps) => {

	const { t } = useTranslation()
	const textStyles = createTextStyles(theme)

	return (
		<QPDialog
			visible={state.visible}
			onClose={onDismiss}
			dismissable={!state.blocked}
			icon="shield-halved"
			tone={state.blocked ? 'danger' : 'warning'}
			title={state.blocked ? t('auth.login.leakedModal.titleBlocked') : t('auth.login.leakedModal.titleWarning')}
			body={state.message}
			actions={(
				<>
					<QPButton
						title={state.blocked ? t('auth.login.leakedModal.resetPassword') : t('auth.login.leakedModal.changePassword')}
						onPress={onReset}
						variant={state.blocked ? 'danger' : 'primary'}
					/>
					{!state.blocked && (
						<QPButton title={t('common.actions.notNow')} onPress={onDismiss} variant="ghost" />
					)}
				</>
			)}
		>
			{state.count > 0 ? (
				<Text style={[textStyles.caption, styles.count, { color: theme.colors.tertiaryText }]}>
					{t('auth.login.leakedModal.seenInBreaches', { count: state.count, formattedCount: state.count.toLocaleString() })}
				</Text>
			) : null}
		</QPDialog>
	)
}

const styles = StyleSheet.create({
	count: { textAlign: 'center' },
})

export default LeakedPasswordModal
