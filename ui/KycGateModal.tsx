import { useNavigation } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'

// Routes
import { ROUTES } from '../routes'

// UI
import QPDialog from './QPDialog'
import QPButton from './particles/QPButton'

type KycGateModalProps = {
	visible: boolean
	message?: string
	onClose: () => void
}

/**
 * Modal "Verifícate primero": intercepta acciones que el backend rechazaría
 * sin KYC (envíos grandes, retiros grandes, ahorro) y ofrece el salto directo
 * a la pantalla de verificación. Es un `QPDialog` (velo, fade, el fondo cierra).
 * Gobernado por `useKycGate`.
 *
 * @param props
 * @param props.visible - Muestra el modal.
 * @param [props.message] - Explicación del gate (por qué se interceptó).
 * @param props.onClose - Cierra el modal (backdrop, "Ahora no", o al ir a verificar).
 */
const KycGateModal = ({ visible, message, onClose }: KycGateModalProps) => {

	const { t } = useTranslation()
	const navigation = useNavigation()

	const goVerify = () => {
		onClose()
		navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.KYC, initial: false })
	}

	return (
		<QPDialog
			visible={visible}
			onClose={onClose}
			icon="shield-halved"
			title={t('ui.kycGate.title')}
			body={message || t('ui.kycGate.defaultMessage')}
			actions={(
				<>
					<QPButton title={t('ui.kycGate.verifyNow')} onPress={goVerify} size="lg" />
					<QPButton title={t('common.actions.notNow')} onPress={onClose} variant="ghost" size="lg" />
				</>
			)}
		/>
	)
}

export default KycGateModal
