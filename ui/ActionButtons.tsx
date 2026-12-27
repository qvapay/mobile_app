import { StyleSheet, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import type { NavigationProp } from '@react-navigation/native'

// Tipos de navegación: el navigation llega del Home (tab dentro del stack raíz),
// así que resuelve tanto rutas del stack (Add/Withdraw/Send) como el salto al
// tab hermano P2P
import type { RootStackParamList, MainTabParamList } from '../types/navigation'

// Auth & KYC gate
import { useAuth } from '../auth/AuthContext'
import useKycGate from '../hooks/useKycGate'
import KycGateModal from './KycGateModal'

// UI
import { QPActionTileRow, ACTION_ROW_HEIGHT } from './particles/QPActionTile'
import type { ActionTileItem } from './particles/QPActionTile'

// Routes
import { ROUTES } from '../routes'

type ActionButtonsProps = {
	navigation: NavigationProp<RootStackParamList & MainTabParamList>
}

/**
 * Botonera del Home bajo el saldo: los 4 tiles de la cuenta (Depositar /
 * Extraer / Enviar / P2P), la misma fila que la wallet (`QPActionTileRow`).
 *
 * @param props
 * @param props.navigation - React Navigation object.
 */
const ActionButtons = ({ navigation }: ActionButtonsProps) => {

	const { t } = useTranslation()

	// Extraer requiere identidad verificada: sin KYC el tile se atenúa y el
	// toque abre el KycGateModal (con salto a verificación) en vez de navegar
	const { user } = useAuth()
	const kycVerified = !!user?.kyc
	// El hook aún es JS y su @returns no declara forma — cast local al contrato real
	const { requireKyc, gateVisible, gateMessage, closeGate } = useKycGate() as {
		requireKyc: (opts: { gated?: boolean, message?: string }) => boolean
		gateVisible: boolean
		gateMessage: string | null
		closeGate: () => void
	}

	const actions: ActionTileItem[] = [
		{ icon: 'plus', label: t('ui.actionButtons.account.deposit'), onPress: () => navigation.navigate(ROUTES.ADD) },
		{
			icon: 'turn-up',
			label: t('ui.actionButtons.account.withdraw'),
			dimmed: !kycVerified,
			onPress: () => {
				if (!requireKyc({ message: t('ui.actionButtons.kycGateMessage') })) return
				navigation.navigate(ROUTES.WITHDRAW)
			},
		},
		{ icon: 'paper-plane', label: t('ui.actionButtons.account.send'), onPress: () => navigation.navigate(ROUTES.SEND) },
		// P2P es un tab hermano del Home dentro de MainStack, así que el
		// navigate directo lo resuelve el tab navigator
		{ icon: 'arrow-right-arrow-left', label: t('ui.actionButtons.account.trade'), onPress: () => navigation.navigate(ROUTES.P2P_SCREEN) },
	]

	return (
		<View style={styles.container}>
			<QPActionTileRow actions={actions} />
			<KycGateModal visible={gateVisible} message={gateMessage as string | undefined} onClose={closeGate} />
		</View>
	)
}

const styles = StyleSheet.create({
	container: {
		height: ACTION_ROW_HEIGHT,
	},
})

export default ActionButtons
