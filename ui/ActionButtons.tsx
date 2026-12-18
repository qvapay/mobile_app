import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import Animated, { useAnimatedReaction, useAnimatedStyle } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import type { SharedValue } from 'react-native-reanimated'
import type { NavigationProp } from '@react-navigation/native'

// Theme Context
import { useTheme } from '../theme/ThemeContext'
import type { Theme } from '../theme/ThemeContext'

// Tipos de navegación: el navigation llega del Home (tab dentro del stack raíz),
// así que resuelve tanto rutas del stack (Add/Withdraw/Send/Savings) como el
// salto al tab hermano P2P
import type { RootStackParamList, MainTabParamList } from '../types/navigation'

// Auth & KYC gate
import { useAuth } from '../auth/AuthContext'
import useKycGate from '../hooks/useKycGate'
import KycGateModal from './KycGateModal'

// Ahorros: la fila solo existe con saldo o deuda (misma query que el BalanceCard)
import { useSavingsSummaryQuery } from '../hooks/useSavingsSummaryQuery'
import { savingsDebt, savingsVisible } from '../helpers/savings'

// UI
import QPPressable from './particles/QPPressable'
import QPActionTile, { ACTION_ROW_HEIGHT } from './particles/QPActionTile'
import type { ActionTileItem } from './particles/QPActionTile'

// Icons
import QPIcon from './particles/QPIcon'

// Routes
import { ROUTES } from '../routes'

// Misma altura que los botones de acción de Savings y la botonera de la wallet
const ROW_HEIGHT = ACTION_ROW_HEIGHT

// Acción de una fila (los tiles de cuenta añaden `dimmed` para el gate KYC)
type ActionItem = ActionTileItem

type TileProps = ActionItem & {
	index: number
	pageProgress?: SharedValue<number>
	theme: Theme
}

// Tile de la cuenta principal (QPActionTile: el MISMO de la wallet). El desplazamiento
// es un parallax escalonado por índice: cada tile sale un poco más lejos que
// el anterior, siguiendo el dedo en tiempo real (pageProgress 0→1).
const AccountTile = ({ icon, label, onPress, index, pageProgress, dimmed }: TileProps) => {
	const style = useAnimatedStyle(() => {
		const p = pageProgress ? pageProgress.value : 0
		return {
			opacity: 1 - p,
			transform: [
				{ translateX: -(24 + index * 18) * p },
				{ scale: 1 - 0.06 * p },
			],
		}
	})
	return (
		<Animated.View style={[styles.tileSlot, style]}>
			<QPActionTile icon={icon} label={label} onPress={onPress} dimmed={dimmed} />
		</Animated.View>
	)
}

// Pill de ahorros: mismo diseño que los botones de acción de la pantalla
// Savings (squircle 16, alto 56, verde successFill con su tinta, icono 18 y
// texto md). Entra desde la derecha con el parallax escalonado, en espejo.
const SavingsPill = ({ icon, label, onPress, index, pageProgress, theme }: TileProps) => {
	const style = useAnimatedStyle(() => {
		const p = pageProgress ? pageProgress.value : 0
		return {
			opacity: p,
			transform: [
				{ translateX: (28 + index * 22) * (1 - p) },
				{ scale: 0.94 + 0.06 * p },
			],
		}
	})
	return (
		<Animated.View style={[styles.tileSlot, style]}>
			<QPPressable onPress={onPress} style={[styles.pill, { backgroundColor: theme.colors.successFill }]}>
				<QPIcon name={icon} size={18} color={theme.colors.successFillText} />
				<Text style={[styles.pillLabel, { color: theme.colors.successFillText, fontSize: theme.typography.fontSize.md, fontFamily: theme.typography.fontFamily.semiBold }]}>
					{label}
				</Text>
			</QPPressable>
		</Animated.View>
	)
}

type ActionButtonsProps = {
	navigation: NavigationProp<RootStackParamList & MainTabParamList>
	pageProgress?: SharedValue<number>
}

/**
 * Botonera del Home sincronizada con el pager del BalanceCard: en la página de
 * la cuenta muestra los 4 tiles (Depositar / Extraer / Enviar / Comerciar) y al
 * hacer swipe a Ahorros se transforman en la pill menta del servicio de ahorro
 * (Retirar o, con deuda, Pagar deuda → abren la pantalla Savings con el modal
 * listo). Sin saldo ni deuda en ahorros esa fila no se monta.
 * La transición sigue el dedo frame a frame en el UI thread (`pageProgress` es
 * el shared value que escribe el scroll del BalanceCard): parallax escalonado
 * de salida a la izquierda mientras las pills entran desde la derecha.
 *
 * @param props
 * @param props.navigation - React Navigation object.
 * @param props.pageProgress - SharedValue 0..1 del pager (0 = cuenta, 1 = ahorros).
 */
const ActionButtons = ({ navigation, pageProgress }: ActionButtonsProps) => {

	const { t } = useTranslation()

	// Theme variables, dark and light modes with memoized styles
	const { theme } = useTheme()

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

	// Qué fila recibe los toques (los estilos animados siguen el dedo; el
	// pointerEvents cambia al cruzar la mitad del swipe)
	const [savingsActive, setSavingsActive] = useState(false)
	useAnimatedReaction(
		() => (pageProgress ? pageProgress.value > 0.5 : false),
		(current, previous) => {
			if (current !== previous) scheduleOnRN(setSavingsActive, current)
		}
	)

	const { data: savings } = useSavingsSummaryQuery()
	const showSavings = savingsVisible(savings?.balance)

	const accountActions: ActionItem[] = [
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

	// Mismo icono y etiqueta que la acción de la pantalla Savings (y que su
	// modal): el usuario la reconoce al llegar allí. Ojo además con
	// 'turn-up', que es el icono de "Extraer" de la cuenta principal — usarlo
	// aquí confundía dos operaciones distintas
	const savingsAction: ActionItem = savingsDebt(savings) > 0
		? { icon: 'arrow-down', label: t('crypto.savings.payDebt'), onPress: () => navigation.navigate(ROUTES.SAVINGS_SCREEN, { action: 'deposit' }) }
		: { icon: 'arrow-up', label: t('ui.actionButtons.savings.withdraw'), onPress: () => navigation.navigate(ROUTES.SAVINGS_SCREEN, { action: 'withdraw' }) }

	return (
		<View style={styles.container}>
			<View style={styles.row} pointerEvents={showSavings && savingsActive ? 'none' : 'auto'}>
				{accountActions.map((action, index) => (
					<AccountTile key={action.label} {...action} index={index} pageProgress={pageProgress} theme={theme} />
				))}
			</View>

			{showSavings && (
				<View style={[styles.row, styles.overlayRow]} pointerEvents={savingsActive ? 'auto' : 'none'}>
					<SavingsPill {...savingsAction} index={0} pageProgress={pageProgress} theme={theme} />
				</View>
			)}

			<KycGateModal visible={gateVisible} message={gateMessage as string | undefined} onClose={closeGate} />
		</View>
	)
}

const styles = StyleSheet.create({
	container: {
		height: ROW_HEIGHT,
	},
	row: {
		flexDirection: 'row',
		gap: 10,
		height: ROW_HEIGHT,
	},
	overlayRow: {
		...StyleSheet.absoluteFill,
	},
	tileSlot: {
		flex: 1,
	},
	pill: {
		flex: 1,
		borderRadius: 16,
		borderCurve: 'continuous',
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'center',
		gap: 8,
	},
	pillLabel: {},
})

export default ActionButtons
