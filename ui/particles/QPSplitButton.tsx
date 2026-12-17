import { useState, useEffect } from 'react'
import { Text, View, ActivityIndicator } from 'react-native'
import { useTranslation } from 'react-i18next'
import Animated, {
	FadeIn,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
} from 'react-native-reanimated'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'

// Press animation wrapper (Reanimated)
import QPPressable from './QPPressable'

// Icons
import QPIcon from './QPIcon'

/**
 * QPSplitButton — botonera de wizard estilo split-button (patrón de
 * reactiive.io/demos/steps), usada por Onboard y el wizard de Register.
 * El botón primario ocupa toda la fila (`flex: 1`) y le cede el 25% al botón
 * Atrás animando el width del slot con overflow hidden; el botón interno
 * mantiene ancho fijo para que su texto no refluya durante la transición.
 * Con `check` un ícono se desliza dentro del botón primario (último paso).
 * Springs sobreamortiguados (dampingRatio 1.5): sin rebote.
 *
 * IMPORTANTE: para que la apertura/cierre del Atrás se vea, el componente debe
 * PERSISTIR entre pasos del wizard — renderízalo una sola vez y cambia sus
 * props, no lo montes/desmontes dentro de un switch por paso.
 *
 * @param props
 * @param props.title - Label del botón primario.
 * @param props.onPress - Handler del botón primario.
 * @param props.showBack - Abre el slot del botón Atrás.
 * @param props.onBack - Handler del botón Atrás.
 * @param props.backLabel - Label del botón Atrás (default: el "Atrás" localizado).
 * @param props.check - Desliza el check dentro del primario.
 * @param props.disabled - Deshabilita y atenúa el primario.
 * @param props.loading - Spinner en el primario, bloquea ambos.
 * @param props.backRatio - Fracción de la fila que ocupa el secundario (los modales de filtros usan 0.5 para repartir a partes iguales).
 * @param props.backColor - Fondo del secundario (default `theme.colors.secondary`).
 * @param props.backTextColor - Tinta del secundario (default `theme.colors.buttonText`).
 */

type Props = {
	title: string
	onPress: () => void
	showBack?: boolean
	onBack?: () => void
	backLabel?: string
	check?: boolean
	disabled?: boolean
	loading?: boolean
	backRatio?: number
	backColor?: string
	backTextColor?: string
}

const DEFAULT_BACK_RATIO = 0.25
const GAP = 10
const BUTTON_HEIGHT = 56
const CHECK_WIDTH = 20
const SPLIT_SPRING = { duration: 300, dampingRatio: 1.5 }

const QPSplitButton = ({ title, onPress, showBack = false, onBack, backLabel, check = false, disabled = false, loading = false, backRatio = DEFAULT_BACK_RATIO, backColor, backTextColor }: Props) => {

	// Contexts
	const { t } = useTranslation()
	const { theme } = useTheme()
	const reducedMotion = useReducedMotion()

	// Ancho real de la fila (medido, no derivado de la ventana) → ancho del Atrás
	const [rowWidth, setRowWidth] = useState(0)
	const backWidth = rowWidth > 0 ? (rowWidth - GAP) * backRatio : 0

	const backProgress = useSharedValue(showBack ? 1 : 0)
	const checkProgress = useSharedValue(check ? 1 : 0)

	useEffect(() => {
		backProgress.value = withSpring(showBack ? 1 : 0, SPLIT_SPRING)
	}, [showBack, backProgress])

	useEffect(() => {
		checkProgress.value = withSpring(check ? 1 : 0, SPLIT_SPRING)
	}, [check, checkProgress])

	const backSlotStyle = useAnimatedStyle(() => ({
		width: backProgress.value * backWidth,
		marginRight: backProgress.value * GAP,
		opacity: backProgress.value,
	}), [backWidth])

	const checkStyle = useAnimatedStyle(() => ({
		width: checkProgress.value * CHECK_WIDTH,
		marginRight: checkProgress.value * 8,
		opacity: checkProgress.value,
	}))

	const labelStyle = {
		fontSize: theme.typography.fontSize.md,
		fontFamily: theme.typography.fontFamily.semiBold,
		color: theme.colors.buttonText,
	}

	const resolvedBackLabel = backLabel ?? t('ui.splitButton.back')

	return (
		<View style={styles.row} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>

			{/* Atrás — slot que se abre/cierra */}
			<Animated.View style={[styles.backSlot, backSlotStyle]}>
				<QPPressable
					onPress={onBack}
					disabled={!showBack || loading}
					accessibilityLabel={resolvedBackLabel}
					style={[styles.button, { width: backWidth, backgroundColor: backColor || theme.colors.secondary }]}>
					<Text style={[labelStyle, backTextColor && { color: backTextColor }]}>{resolvedBackLabel}</Text>
				</QPPressable>
			</Animated.View>

			{/* Primario — flex 1, se achica solo cuando el slot se abre */}
			<QPPressable
				onPress={onPress}
				disabled={disabled || loading}
				style={[
					styles.button,
					styles.primary,
					{ backgroundColor: disabled ? theme.colors.secondaryText : theme.colors.primary },
					{ opacity: disabled ? 0.5 : 1 },
				]}>
				{loading ? (<ActivityIndicator size="small" color={theme.colors.almostWhite} />) : (
					<>
						<Animated.View style={[styles.checkSlot, checkStyle]}>
							<QPIcon name="circle-check" size={16} color={theme.colors.buttonText} />
						</Animated.View>
						<Animated.Text key={title} entering={reducedMotion ? undefined : FadeIn.duration(200)} style={labelStyle}>
							{title}
						</Animated.Text>
					</>
				)}
			</QPPressable>
		</View>
	)
}

const styles = {
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		width: '100%',
		marginVertical: 5,
	},
	backSlot: {
		overflow: 'hidden',
	},
	button: {
		height: BUTTON_HEIGHT,
		// Squircle, igual que QPButton
		borderRadius: 16,
		borderCurve: 'continuous',
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'center',
	},
	primary: {
		flex: 1,
	},
	checkSlot: {
		alignItems: 'center',
		justifyContent: 'center',
		overflow: 'hidden',
	},
} as const

export default QPSplitButton
