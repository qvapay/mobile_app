import { useState, useEffect, useRef } from 'react'
import type { ComponentRef } from 'react'
import { Text, View, StyleSheet, useWindowDimensions } from 'react-native'
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import type { SharedValue } from 'react-native-reanimated'
import type { NavigationProp } from '@react-navigation/native'

// Tipos
import type { RootStackParamList } from '../types/navigation'
import type { Decimal } from '../types/domain'

// Theme Context
import { useTheme } from '../theme/ThemeContext'

// Settings Context
import { useSettings } from '../settings/SettingsContext'

// Resumen de ahorros (React Query, query compartida con el dashboard de Invest)
import { useSavingsSummaryQuery } from '../hooks/useSavingsSummaryQuery'
import { savingsVisible } from '../helpers/savings'

// Espejo del resumen hacia los widgets de pantalla de inicio
import { updateWidgetSavings, reloadWidgets } from '../helpers/widgetBridge'

// Héroe de saldo compartido con la wallet self-custody (mismo look y alto)
import BalanceHero from './BalanceHero'
import BalancePagerDots from './BalancePagerDots'

// Tasa anual por defecto mientras el resumen no ha llegado nunca
const DEFAULT_RATE = 3.75

type BalanceCardProps = {
	balance: Decimal
	navigation: NavigationProp<RootStackParamList>
	refreshing?: boolean
	pageProgress?: SharedValue<number>
}

/**
 * Home screen hero: a horizontally paged balance display (page 1 = main QUSD
 * balance, page 2 = savings balance + APY rate) with pagination dots. The savings
 * page only exists for accounts with a savings balance or debt (`savingsVisible`):
 * Savings takes no deposits, so at zero, while loading or after a failed first
 * fetch there is a single page and no dots.
 * Tapping the main balance toggles visibility (persisted via the
 * `privacy.showBalance` setting, hidden balances render as asterisks);
 * tapping the savings page navigates to the Savings screen.
 * Savings summary is fetched from `savingApi.getSummary()` on mount and
 * re-fetched on each pull-to-refresh (via the `refreshing` prop).
 *
 * @param props
 * @param props.balance - Main account balance in QUSD.
 * @param props.navigation - React Navigation object (for the Savings shortcut).
 * @param props.refreshing - Home's pull-to-refresh state; a rising edge triggers a savings re-fetch.
 * @param props.pageProgress - SharedValue que recibe el progreso continuo del pager (0 = cuenta, 1 = ahorros) — lo consume ActionButtons para morphear la botonera al ritmo del dedo.
 */
const BalanceCard = ({ balance, navigation, refreshing = false, pageProgress }: BalanceCardProps) => {

	// Theme variables, dark and light modes
	const { theme } = useTheme()

	// Ancho vivo: en tablets/plegables la rotación o el resize cambian la ventana
	const { width: windowWidth } = useWindowDimensions()
	const cardWidth = windowWidth - 32 // match container padding

	// Settings context
	const { getSetting, updateSetting } = useSettings()

	// State
	const [showBalance, setShowBalance] = useState(true)
	const [activeIndex, setActiveIndex] = useState(0)
	const scrollRef = useRef<ComponentRef<typeof Animated.ScrollView>>(null)

	// Resumen de ahorros: la query hace el fetch al montar y la persistencia en
	// frío; aquí solo se adapta la forma que pinta la página 2 del pager
	const summary = useSavingsSummaryQuery()
	const { refetch: refetchSavings } = summary
	const savings = {
		balance: summary.data ? (summary.data.balance ?? 0) : null,
		rate: summary.data?.currentRate ?? summary.data?.rate ?? DEFAULT_RATE,
	}
	const showSavings = savingsVisible(savings.balance)

	// El widget grande pinta un bloque de ahorro, y su dato NO viaja con el
	// perfil (updateWidgetBalance): se publica aqui, que es la superficie que el
	// widget replica y esta montada siempre que hay sesion. El await antes de
	// recargar evita que reloadAllTimelines() adelante a la escritura.
	useEffect(() => {
		if (savings.balance == null) return
		const publish = async () => {
			await updateWidgetSavings(savings.balance, savings.rate)
			reloadWidgets()
		}
		publish()
	}, [savings.balance, savings.rate])

	// Load balance visibility setting on component mount
	useEffect(() => {
		const balanceVisibility = getSetting('privacy', 'showBalance', true) as boolean
		setShowBalance(balanceVisibility)
	}, [getSetting])

	// El flanco de subida del pull-to-refresh del Home recarga los ahorros (su
	// query no cuelga de ['home'], así que el refetchQueries del feed no la cubre)
	useEffect(() => {
		if (refreshing) refetchSavings()
	}, [refreshing, refetchSavings])

	// Functions
	const toggleShowBalance = async () => {
		const newVisibility = !showBalance
		setShowBalance(newVisibility)
		await updateSetting('privacy', 'showBalance', newVisibility)
	}

	// Scroll en el UI thread: escribe el progreso continuo (0..1) para que
	// ActionButtons siga el dedo frame a frame; los dots solo necesitan el
	// índice discreto (scheduleOnRN únicamente al cruzar de página)
	const lastIndex = useSharedValue(0)
	const onScroll = useAnimatedScrollHandler((event) => {
		// Sin página de ahorros, un evento rezagado del scroll no puede mover la botonera
		const progress = showSavings ? Math.min(Math.max(event.contentOffset.x / cardWidth, 0), 1) : 0
		if (pageProgress) pageProgress.value = progress
		const index = progress > 0.5 ? 1 : 0
		if (index !== lastIndex.value) {
			lastIndex.value = index
			scheduleOnRN(setActiveIndex, index)
		}
	})

	// La página de ahorros puede irse estando en ella (retirar todo, saldar la deuda):
	// el pager, los puntos y la botonera vuelven a la cuenta
	useEffect(() => {
		if (showSavings) return
		scrollRef.current?.scrollTo({ x: 0, animated: false })
		if (pageProgress) pageProgress.value = 0
		lastIndex.value = 0
		setActiveIndex(0)
	}, [showSavings, pageProgress, lastIndex])

	return (
		<View>
			<Animated.ScrollView
				ref={scrollRef}
				horizontal
				scrollEnabled={showSavings}
				pagingEnabled
				showsHorizontalScrollIndicator={false}
				onScroll={onScroll}
				scrollEventThrottle={16}
				decelerationRate="fast"
				snapToInterval={cardWidth}
				contentContainerStyle={{ width: cardWidth * (showSavings ? 2 : 1) }}
			>

				{/* Page 1: Main Balance */}
				<BalanceHero amount={Number(balance || 0)} showBalance={showBalance} onPress={toggleShowBalance} width={cardWidth} />

				{/* Page 2: Savings Balance (solo con saldo o deuda) */}
				{showSavings && (
					<BalanceHero amount={Number(savings.balance)} showBalance={showBalance} onPress={() => navigation?.navigate('Savings')} width={cardWidth}>
						<Text style={[styles.rateLabel, { color: theme.colors.successText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }]}>
							{savings.rate}%
						</Text>
					</BalanceHero>
				)}
			</Animated.ScrollView>

			<BalancePagerDots count={showSavings ? 2 : 1} activeIndex={activeIndex} />
		</View>
	)
}

const styles = StyleSheet.create({
	rateLabel: {
		marginTop: -14,
	},
})

export default BalanceCard
