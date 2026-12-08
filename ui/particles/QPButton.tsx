import { useCallback, useEffect, useRef, useState } from 'react'
import { Text, ActivityIndicator } from 'react-native'
import type { AccessibilityActionEvent, StyleProp, TextStyle, ViewStyle } from 'react-native'
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import ReactNativeHapticFeedback from 'react-native-haptic-feedback'
import { useTranslation } from 'react-i18next'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import type { Theme } from '../../theme/ThemeContext'
import { tint } from '../../theme/themeUtils'

// Press animation wrapper (Reanimated)
import QPPressable from './QPPressable'

// Icons
import QPIcon from './QPIcon'
import type { IconName } from './QPIcon'

// «Mantén pulsado para confirmar»
import { HINT_MS, HOLD_MS, QUICK_TAP_MS, RELEASE_MS, holdTick, remainingHoldMs } from '../holdToConfirm'
import type { HoldHaptic } from '../holdToConfirm'

/**
 * Variantes de la web (`components/ui/Button`): una sola `primary` por pantalla; el resto
 * `secondary` (contorno), `soft` (tinte de marca), `ghost` (solo texto), `danger`,
 * `dangerOutline` y `success` (confirmar dinero recibido).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'dangerOutline' | 'success'

/** Alturas de control (`theme.controlHeight`): `xl` 56 = botón de pie de pantalla. */
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl'

type QPButtonProps = {
	title?: string
	onPress?: () => void
	style?: StyleProp<ViewStyle>
	textStyle?: StyleProp<TextStyle>
	icon?: IconName
	iconColor?: string
	disabled?: boolean
	loading?: boolean
	loadingColor?: string
	variant?: ButtonVariant
	size?: ButtonSize
	/** Título en UNA línea, encogiéndose si no cabe (botones en un hueco estrecho). */
	fitTitle?: boolean
	/**
	 * Mover dinero: `onPress` solo salta tras MANTENER el dedo (ver `ui/holdToConfirm.ts`),
	 * con el botón rellenándose y vibrando. Para el botón final de cada operación de dinero.
	 */
	hold?: boolean
	/** Identificador para E2E (Maestro): accessibilityIdentifier en iOS, resource-id en Android. */
	testID?: string
	accessibilityLabel?: string
}

// Squircle proporcional a la altura (la regla de la web: el squircle es SOLO de botones)
const RADIUS: Record<ButtonSize, number> = { sm: 10, md: 12, lg: 14, xl: 16 }
const ICON: Record<ButtonSize, number> = { sm: 14, md: 16, lg: 18, xl: 18 }

// Relleno del gesto sobre un botón sólido: el mismo color, más denso
const HOLD_FILL_ON_SOLID = 'rgba(0, 0, 0, 0.26)'

type Paint = { bg: string, ink: string, border: string }

const paintFor = (variant: ButtonVariant, theme: Theme): Paint => {
	const c = theme.colors
	switch (variant) {
		// En claro, tinte y anillo de marca con tinta de marca: el contorno gris sobre la página
		// casi blanca no se veía (QA 2026-12-03). Sigue por debajo del primario sólido
		case 'secondary': return theme.isDark
			? { bg: 'transparent', ink: c.primaryText, border: c.lineStrong }
			: { bg: tint(theme, 'primary'), ink: c.primaryInk, border: tint(theme, 'primary', 'ring') }
		case 'soft': return { bg: tint(theme, 'primary'), ink: c.primaryInk, border: 'transparent' }
		case 'ghost': return { bg: 'transparent', ink: c.primaryInk, border: 'transparent' }
		case 'danger': return { bg: c.danger, ink: c.buttonText, border: 'transparent' }
		case 'dangerOutline': return { bg: 'transparent', ink: c.dangerText, border: c.danger }
		case 'success': return { bg: c.successFill, ink: c.successFillText, border: 'transparent' }
		default: return { bg: c.primary, ink: c.buttonText, border: 'transparent' }
	}
}

const haptic = (type: HoldHaptic | 'notificationSuccess') =>
	ReactNativeHapticFeedback.trigger(type, { enableVibrateFallback: true, ignoreAndroidSystemSettings: false })

/** Lo que el gesto de mantener añade al marco del botón. */
type HoldExtras = {
	onPressIn?: () => void
	onPressOut?: () => void
	/** Capa del relleno, debajo del contenido. */
	fill?: React.ReactNode
	/** Sustituye al título (la pista tras un toque corto). */
	titleOverride?: string | null
	accessibilityHint?: string
	accessibilityActions?: { name: 'activate' }[]
	onAccessibilityAction?: (event: AccessibilityActionEvent) => void
}

/** El botón en sí: forma, colores y contenido. Lo comparten el botón normal y el de mantener. */
const ButtonFrame = ({ title, onPress, style, textStyle, icon, iconColor, disabled = false, loading = false, loadingColor, variant, size = 'xl', fitTitle = false, testID, accessibilityLabel, hold }: Omit<QPButtonProps, 'hold'> & { hold?: HoldExtras }) => {

	const { theme } = useTheme()

	const kind: ButtonVariant = variant ?? 'primary'
	const paint = paintFor(kind, theme)
	const filled = paint.bg !== 'transparent' && kind !== 'soft'
	const fontSize = size === 'sm' ? theme.typography.fontSize.sm : theme.typography.fontSize.md
	const shownTitle = hold?.titleOverride ?? title

	return (
		<QPPressable
			onPress={onPress}
			onPressIn={hold?.onPressIn}
			onPressOut={hold?.onPressOut}
			testID={testID}
			disabled={disabled || loading}
			accessibilityRole="button"
			accessibilityLabel={accessibilityLabel ?? (hold ? title : undefined)}
			accessibilityHint={hold?.accessibilityHint}
			accessibilityState={{ disabled: disabled || loading, busy: loading }}
			{...(hold?.accessibilityActions ? { accessibilityActions: hold.accessibilityActions, onAccessibilityAction: hold.onAccessibilityAction } : null)}
			style={[
				styles.container,
				{
					height: theme.controlHeight[size],
					borderRadius: RADIUS[size],
					paddingHorizontal: size === 'sm' ? theme.spacing.smd : theme.spacing.md,
					backgroundColor: disabled && filled ? theme.colors.secondaryText : paint.bg,
					borderWidth: paint.border === 'transparent' ? 0 : 1,
					borderColor: paint.border,
					opacity: disabled ? 0.5 : 1,
				},
				hold && styles.clip,
				style,
			]}>
			{hold?.fill}
			{loading ? (<ActivityIndicator size="small" color={loadingColor || paint.ink} />) : (
				<>
					{icon && !hold?.titleOverride && <QPIcon name={icon} size={ICON[size]} color={iconColor || paint.ink} />}
					{shownTitle && <Text {...(fitTitle || hold ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } : null)} style={[{ fontSize, fontFamily: theme.typography.fontFamily.semiBold, color: paint.ink }, textStyle, { marginLeft: icon && !hold?.titleOverride ? 8 : 0 }, (fitTitle || hold) && { flexShrink: 1 }]}>{shownTitle}</Text>}
				</>
			)}
		</QPPressable>
	)
}

/**
 * El botón de mantener. El relleno corre en el hilo de UI (Reanimated) y es la única fuente de
 * verdad: `onPress` salta cuando la animación TERMINA, y soltar la sustituye por la de vaciado (la
 * de llenado acaba sin terminar y no confirma). La vibración va aparte, en JS, a ritmo creciente.
 */
const HoldButton = (props: Omit<QPButtonProps, 'hold'>) => {
	const { onPress, disabled = false, loading = false, variant } = props
	const { t } = useTranslation()
	const { theme } = useTheme()

	const progress = useSharedValue(0)
	const [hinting, setHinting] = useState(false)

	// Lo que leen los temporizadores y la animación: siempre lo último, sin reprogramar nada
	const onPressRef = useRef(onPress)
	const blockedRef = useRef(disabled || loading)
	useEffect(() => { onPressRef.current = onPress; blockedRef.current = disabled || loading })

	const holding = useRef(false)
	const confirmed = useRef(false)
	const pressedAt = useRef(0)
	const tickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
	const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

	const stopTicks = () => {
		if (tickTimer.current) clearTimeout(tickTimer.current)
		tickTimer.current = null
	}

	const confirm = useCallback(() => {
		if (confirmed.current || blockedRef.current) return
		confirmed.current = true
		stopTicks()
		haptic('notificationSuccess')
		onPressRef.current?.()
	}, [])

	const startHold = () => {
		if (blockedRef.current) return
		holding.current = true
		confirmed.current = false
		pressedAt.current = Date.now()
		if (hintTimer.current) clearTimeout(hintTimer.current)
		setHinting(false)

		const from = progress.value
		const duration = remainingHoldMs(from)
		// Lo que falta dura HOLD_MS × (1 − from), así que lleno = from + transcurrido / HOLD_MS
		const tick = () => {
			const step = holdTick(from + (Date.now() - pressedAt.current) / HOLD_MS)
			if (!holding.current || !step) return
			haptic(step.haptic)
			tickTimer.current = setTimeout(tick, step.delay)
		}
		tick()
		progress.value = withTiming(1, { duration, easing: Easing.linear }, (finished) => {
			if (finished) scheduleOnRN(confirm)
		})
	}

	const endHold = () => {
		if (!holding.current) return
		holding.current = false
		stopTicks()
		// Ya confirmado: el relleno se va despacio, sin pista
		if (confirmed.current) {
			progress.value = withTiming(0, { duration: RELEASE_MS * 2 })
			return
		}
		progress.value = withTiming(0, { duration: RELEASE_MS })
		if (Date.now() - pressedAt.current < QUICK_TAP_MS) {
			setHinting(true)
			hintTimer.current = setTimeout(() => setHinting(false), HINT_MS)
		}
	}

	// Si el botón se apaga con el dedo puesto (la cotización caducó, otra cosa está cargando), se
	// suelta: confirmar algo que ya no está disponible no puede depender de seguir apretando
	useEffect(() => {
		if ((disabled || loading) && holding.current) {
			holding.current = false
			stopTicks()
			if (!confirmed.current) progress.value = withTiming(0, { duration: RELEASE_MS })
		}
	}, [disabled, loading, progress])

	// Desmontar con el dedo puesto no puede confirmar después. Solo al desmontar: el valor
	// compartido es estable, pero atar el efecto a él lo correría en cada render si no lo fuera
	const progressAtMount = useRef(progress)
	useEffect(() => {
		const fill = progressAtMount.current
		return () => {
			holding.current = false
			confirmed.current = true
			stopTicks()
			if (hintTimer.current) clearTimeout(hintTimer.current)
			cancelAnimation(fill)
		}
	}, [])

	const kind: ButtonVariant = variant ?? 'primary'
	const solid = kind === 'primary' || kind === 'danger' || kind === 'success'
	const fillColor = solid ? HOLD_FILL_ON_SOLID : tint(theme, kind === 'dangerOutline' ? 'danger' : 'primary', 'ring')
	const fillStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }))

	return (
		<ButtonFrame
			{...props}
			onPress={undefined}
			hold={{
				onPressIn: startHold,
				onPressOut: endHold,
				fill: <Animated.View pointerEvents="none" style={[styles.fill, { backgroundColor: fillColor }, fillStyle]} />,
				titleOverride: hinting ? t('ui.holdButton.hint') : null,
				accessibilityHint: t('ui.holdButton.a11yHint'),
				// Con VoiceOver o TalkBack no se puede mantener: su doble toque confirma
				accessibilityActions: ACTIVATE,
				onAccessibilityAction: (event) => {
					if (event.nativeEvent.actionName === 'activate' && !blockedRef.current) onPressRef.current?.()
				},
			}}
		/>
	)
}

const ACTIVATE: { name: 'activate' }[] = [{ name: 'activate' }]

/**
 * EL botón de la app. Squircle (`borderCurve: continuous`) con radio proporcional a la altura,
 * semiBold, icono opcional del mismo color que el texto. `loading` cambia el contenido por un
 * spinner y bloquea; `disabled` atenúa al 50 %. Con `hold`, hay que mantenerlo para confirmar.
 *
 * @param props.variant - Ver `ButtonVariant`. Por defecto `primary`.
 * @param props.size - `xl` (56, por defecto: pie de pantalla) · `lg` 48 · `md` 40 · `sm` 32.
 * @param props.hold - Botón final de una operación de dinero: mantener en vez de tocar.
 */
const QPButton = ({ hold = false, ...props }: QPButtonProps) => (hold ? <HoldButton {...props} /> : <ButtonFrame {...props} />)

// Anotado (no StyleSheet.create) para que los literales no se ensanchen a string
const styles: { container: ViewStyle, clip: ViewStyle, fill: ViewStyle } = {
	container: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'center',
		borderCurve: 'continuous',
		width: '100%',
		marginVertical: 5,
	},
	// El relleno no puede salirse de la forma del botón
	clip: { overflow: 'hidden' },
	fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
}

export default QPButton
