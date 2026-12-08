import { useTranslation } from 'react-i18next'
import { StyleSheet } from 'react-native'

import QPButton from './particles/QPButton'
import QPNotice from './particles/QPNotice'
import QPDialog from './QPDialog'
import type { Tone } from '../theme/themeUtils'
import type { IconName } from './icons/map'

export type QPConfirmDialogProps = {
	visible: boolean
	onClose: () => void
	onConfirm: () => void
	title: string
	body?: string
	icon?: IconName
	/** `danger` = irreversible o destructivo: botón rojo e icono rojo. */
	tone?: Tone
	/** Aviso de seguridad (solo en los pasos irreversibles). */
	warning?: string
	confirmLabel: string
	cancelLabel?: string
	loading?: boolean
	/** La acción mueve dinero: el botón de confirmar se mantiene en vez de tocarse (`QPButton hold`). */
	hold?: boolean
	testID?: string
}

/**
 * Confirmación de una acción (pagar, liberar, borrar, cancelar): título, una frase, aviso
 * opcional y dos botones, el principal del tono de la acción y «Volver» de contorno. Mientras
 * `loading`, no se cierra ni tocando fuera ni con atrás.
 */
const QPConfirmDialog = ({ visible, onClose, onConfirm, title, body, icon, tone = 'primary', warning, confirmLabel, cancelLabel, loading = false, hold = false, testID }: QPConfirmDialogProps) => {
	const { t } = useTranslation()
	const variant = tone === 'danger' ? 'danger' : tone === 'success' ? 'success' : 'primary'
	return (
		<QPDialog
			visible={visible}
			onClose={onClose}
			dismissable={!loading}
			icon={icon}
			tone={tone}
			title={title}
			body={body}
			testID={testID}
			actionsRow
			actions={(
				<>
					<QPButton title={cancelLabel ?? t('common.actions.back')} onPress={onClose} variant="secondary" size="lg" disabled={loading} style={styles.flex} testID={testID ? `${testID}-cancel` : undefined} />
					<QPButton title={confirmLabel} onPress={onConfirm} variant={variant} size="lg" loading={loading} disabled={loading} hold={hold} style={styles.flex} testID={testID ? `${testID}-confirm` : undefined} />
				</>
			)}
		>
			{warning ? <QPNotice tone="warning" size="sm">{warning}</QPNotice> : null}
		</QPDialog>
	)
}

const styles = StyleSheet.create({
	flex: { flex: 1, width: 'auto', marginVertical: 0 },
})

export default QPConfirmDialog
