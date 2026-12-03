import { useState } from 'react'
import { View, Text, Dimensions } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import { useTranslation } from 'react-i18next'
import Animated, {
	useSharedValue,
	useAnimatedStyle,
	withSpring,
	interpolate,
	interpolateColor,
	Extrapolation,
} from 'react-native-reanimated'

// Theme
import { useTheme } from '../theme/ThemeContext'
import { scaleType, tint } from '../theme/themeUtils'

// Press feedback
import QPPressable from './particles/QPPressable'

// Icons
import QPIcon from './particles/QPIcon'
import type { IconName } from './particles/QPIcon'


// Collapsed state mirrors QPButton's pill metrics so the drawer is a drop-in
// replacement for a destructive button.
const COLLAPSED_HEIGHT = 56
const ACTION_HEIGHT = 52
// Squircle: mismo radio que QPButton, en todos los estados del drawer
const BUTTON_RADIUS = 16
const CARD_PADDING = 20 // theme.spacing.mdl
const ACTION_GAP = 12
// Duration-based spring, same feel as the original demo (dampingRatio 1 = no bounce overshoot)
const SPRING = { dampingRatio: 1, duration: 400 }

type AlertDrawerProps = {
	buttonLabel: string
	title: string
	description: string
	onConfirm?: () => void
	confirmLabel?: string
	cancelLabel?: string
	onCancel?: () => void
	icon?: IconName
	onBeforeExpand?: () => void | Promise<void>
	style?: StyleProp<ViewStyle>
}

/**
 * Morphing confirmation alert, a faithful port of the Family-app pattern
 * (reactiive.io/demos/alert-drawer). The destructive pill button never
 * unmounts: on press it shrinks and slides into the bottom-right corner of a
 * card that expands behind it (background transparent → surface), becoming
 * the confirm button — pressing it again confirms. A neutral pill fades in at
 * the bottom-left and a close (X) at the top-right; the card content fades with
 * progress² like the original. Replaces `Alert.alert` confirmations where the
 * trigger is a full-width button (e.g. logout in Settings).
 *
 * The card content lives on an always-mounted absolute layer whose onLayout
 * drives the expanded height, so the container springs between pill and card
 * without a jump; content below it in the parent ScrollView is pushed down.
 *
 * @param props
 * @param props.buttonLabel - Label of the collapsed pill button.
 * @param props.title - Heading of the expanded card.
 * @param props.description - Confirmation copy of the expanded card.
 * @param props.onConfirm - Fired when the (morphed) danger button is pressed while expanded.
 * @param [props.confirmLabel=buttonLabel] - Danger button label while expanded;
 *        crossfades from `buttonLabel` when they differ.
 * @param [props.cancelLabel] - Neutral pill label (defaults to the localized "Cancelar").
 * @param [props.onCancel] - Optional action for the neutral pill (fired after
 *        collapsing). Without it the pill is a plain cancel. The close (X) always just dismisses.
 * @param [props.icon='exclamation'] - QPIcon (línea) inside the danger circle.
 * @param [props.onBeforeExpand] - Awaited before expanding; use it to
 *        resolve content that is only known at press time (e.g. biometrics state).
 */
const AlertDrawer = ({ buttonLabel, title, description, onConfirm, confirmLabel, cancelLabel, onCancel, icon = 'exclamation', onBeforeExpand, style }: AlertDrawerProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const [expanded, setExpanded] = useState(false)

	// 0 = pill button, 1 = expanded card
	const progress = useSharedValue(0)
	const contentHeight = useSharedValue(0)
	// Real widths arrive via onLayout before first paint; window width is just a sane first guess
	const containerWidth = useSharedValue(Dimensions.get('window').width)
	// Measured from the layout slot the morphing button lands on, so it always
	// matches the cancel pill exactly instead of re-deriving the flex math.
	const slotWidth = useSharedValue(0)

	const isLight = !theme.isDark
	const surfaceColor = theme.colors.surface
	const borderColor = theme.colors.line

	const morphedConfirmLabel = confirmLabel || buttonLabel
	const labelsDiffer = morphedConfirmLabel !== buttonLabel

	const containerAnimatedStyle = useAnimatedStyle(() => ({
		height: interpolate(progress.value, [0, 1], [COLLAPSED_HEIGHT, Math.max(contentHeight.value, COLLAPSED_HEIGHT)], Extrapolation.CLAMP),
		backgroundColor: interpolateColor(progress.value, [0, 1], ['transparent', surfaceColor]),
		...(isLight && { borderColor: interpolateColor(progress.value, [0, 1], ['transparent', borderColor]) }),
	}))

	// The trigger button morphs in place into the confirm pill: full-width pill
	// anchored bottom-right → the measured bottom-right slot of the actions row.
	const confirmAnimatedStyle = useAnimatedStyle(() => {
		const expandedWidth = slotWidth.value || (containerWidth.value - CARD_PADDING * 2 - ACTION_GAP) / 2
		return {
			right: interpolate(progress.value, [0, 1], [0, CARD_PADDING], Extrapolation.CLAMP),
			bottom: interpolate(progress.value, [0, 1], [0, CARD_PADDING], Extrapolation.CLAMP),
			width: interpolate(progress.value, [0, 1], [containerWidth.value, expandedWidth], Extrapolation.CLAMP),
			height: interpolate(progress.value, [0, 1], [COLLAPSED_HEIGHT, ACTION_HEIGHT], Extrapolation.CLAMP),
			// Squircle constante: la forma ya no cambia entre el botón colapsado
			// y la acción expandida, así que el radio no necesita interpolarse
			borderRadius: BUTTON_RADIUS,
		}
	})

	// Card content fades with progress² (the demo's delayedProgress) so it
	// appears only once the card has mostly grown behind the button.
	const cardAnimatedStyle = useAnimatedStyle(() => ({
		opacity: progress.value * progress.value,
	}))

	const collapsedLabelStyle = useAnimatedStyle(() => ({
		opacity: labelsDiffer ? interpolate(progress.value, [0, 0.5], [1, 0], Extrapolation.CLAMP) : 1,
	}))

	const confirmLabelStyle = useAnimatedStyle(() => ({
		opacity: interpolate(progress.value, [0.5, 1], [0, 1], Extrapolation.CLAMP),
	}))

	const collapse = () => {
		setExpanded(false)
		progress.value = withSpring(0, SPRING)
	}

	const handleConfirmPress = async () => {
		if (expanded) {
			collapse()
			onConfirm?.()
			return
		}
		await onBeforeExpand?.()
		setExpanded(true)
		progress.value = withSpring(1, SPRING)
	}

	const handleCancelPress = () => {
		collapse()
		onCancel?.()
	}

	const labelStyle = { fontSize: theme.typography.fontSize.md, fontFamily: theme.typography.fontFamily.semiBold, color: theme.colors.buttonText }

	return (
		<Animated.View
			onLayout={(e) => { containerWidth.value = e.nativeEvent.layout.width }}
			style={[styles.container, isLight && { borderWidth: 1 }, containerAnimatedStyle, style]}>

			{/* Expanded card content — always mounted (absolute) so onLayout drives the target height */}
			<Animated.View
				pointerEvents={expanded ? 'auto' : 'none'}
				accessibilityElementsHidden={!expanded}
				importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
				onLayout={(e) => { contentHeight.value = e.nativeEvent.layout.height }}
				style={[styles.card, cardAnimatedStyle]}>

				<View style={styles.cardHeader}>
					<View style={[styles.iconCircle, { backgroundColor: tint(theme, 'danger') }]}>
						<QPIcon name={icon} size={20} color={theme.colors.dangerText} />
					</View>
					<QPPressable variant="opacity" onPress={collapse} hitSlop={10} style={[styles.closeButton, { backgroundColor: theme.colors.background }]}>
						<QPIcon name="xmark" size={14} color={theme.colors.secondaryText} />
					</QPPressable>
				</View>

				<Text style={{ fontSize: theme.typography.fontSize.lg, fontFamily: theme.typography.fontFamily.semiBold, color: theme.colors.primaryText, marginTop: theme.spacing.md }}>
					{title}
				</Text>
				<Text style={{ fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.regular, color: theme.colors.secondaryText, lineHeight: scaleType(theme, 21), marginTop: theme.spacing.sm }}>
					{description}
				</Text>

				{/* Left: neutral pill. Right: empty slot the morphing danger button lands on. */}
				<View style={styles.actionsRow}>
					<QPPressable onPress={handleCancelPress} style={[styles.cancelButton, { backgroundColor: theme.colors.background }]}>
						<Text numberOfLines={1} style={{ fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.semiBold, color: theme.colors.primaryText }}>
							{cancelLabel ?? t('common.actions.cancel')}
						</Text>
					</QPPressable>
					<View style={styles.confirmSlot} onLayout={(e) => { slotWidth.value = e.nativeEvent.layout.width }} />
				</View>

			</Animated.View>

			{/* The morphing trigger/confirm button — a single persistent element, like the demo.
			    El cast del estilo animado es solo de tipos: QPPressable ES un Animated.View
			    y consume estilos de Reanimated en runtime, pero su prop se declara como
			    StyleProp<ViewStyle> plano. */}
			<QPPressable onPress={handleConfirmPress} style={[styles.confirmButton, { backgroundColor: theme.colors.danger }, confirmAnimatedStyle as StyleProp<ViewStyle>]}>
				<Animated.Text numberOfLines={1} style={[labelStyle, collapsedLabelStyle]}>
					{buttonLabel}
				</Animated.Text>
				{labelsDiffer && (
					<Animated.View pointerEvents="none" style={[styles.confirmLabelOverlay, confirmLabelStyle]}>
						<Text numberOfLines={1} style={labelStyle}>{morphedConfirmLabel}</Text>
					</Animated.View>
				)}
			</QPPressable>

		</Animated.View>
	)
}

// Anotado (no StyleSheet.create) para que los literales no se ensanchen a string
const styles: Record<
	'container' | 'card' | 'cardHeader' | 'iconCircle' | 'closeButton' | 'actionsRow'
	| 'cancelButton' | 'confirmSlot' | 'confirmButton' | 'confirmLabelOverlay',
	ViewStyle
> = {
	container: {
		width: '100%',
		marginVertical: 4,
		borderRadius: BUTTON_RADIUS,
		borderCurve: 'continuous',
		overflow: 'hidden',
	},
	card: {
		position: 'absolute',
		top: 0,
		left: 0,
		right: 0,
		padding: CARD_PADDING,
	},
	cardHeader: {
		flexDirection: 'row',
		justifyContent: 'space-between',
		alignItems: 'flex-start',
	},
	iconCircle: {
		width: 44,
		height: 44,
		borderRadius: 22,
		alignItems: 'center',
		justifyContent: 'center',
	},
	closeButton: {
		width: 30,
		height: 30,
		borderRadius: 15,
		alignItems: 'center',
		justifyContent: 'center',
	},
	actionsRow: {
		flexDirection: 'row',
		marginTop: CARD_PADDING,
	},
	cancelButton: {
		flex: 1,
		height: ACTION_HEIGHT,
		borderRadius: BUTTON_RADIUS,
		borderCurve: 'continuous',
		alignItems: 'center',
		justifyContent: 'center',
		paddingHorizontal: 12,
	},
	confirmSlot: {
		flex: 1,
		height: ACTION_HEIGHT,
		marginLeft: ACTION_GAP,
	},
	confirmButton: {
		position: 'absolute',
		alignItems: 'center',
		justifyContent: 'center',
		paddingHorizontal: 12,
		borderCurve: 'continuous',
	},
	confirmLabelOverlay: {
		position: 'absolute',
		top: 0,
		bottom: 0,
		left: 0,
		right: 0,
		alignItems: 'center',
		justifyContent: 'center',
	},
}

export default AlertDrawer
