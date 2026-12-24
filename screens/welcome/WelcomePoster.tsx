import { useEffect, useState } from 'react'
import { Text, View, StyleSheet, Platform, Pressable, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Text as SvgText } from 'react-native-svg'
import Animated, {
	Easing,
	FadeInDown,
	cancelAnimation,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withTiming,
} from 'react-native-reanimated'
import type { ReactNode } from 'react'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { scaleType } from '../../theme/themeUtils'

// Marca
import BrandMark from './BrandMark'

// Medidas del cartel a 390 pt de ancho; el titular se encoge para que quepa su línea más larga
const HEADLINE_MAX = 72
const GLYPH_WIDTH = 0.7 // ancho medio de una mayúscula de Rubik Black, en em
const BASELINE = 0.8 // línea base dentro de una caja de 0,92 em de alto
const OUTLINE_LIFT = 0.125
const SIDE = 24
const STROKE = 2
const RIBBON_INK = '#0E0E1C'

// Redes: nombres propios, no se traducen
const NETWORKS = ['Bitcoin', 'Ethereum', 'Solana', 'TRON', 'BNB Chain', 'Base', 'Polygon', 'Stacks']

type RibbonProps = { items: string[], duration: number, reverse: boolean, frozen: boolean, background: string, color: string, fontFamily: string, fontSize: number, rotate: string, width: number }

/**
 * Cinta diagonal sin fin: el texto va DOS veces en fila y se desplaza justo el ancho de una
 * copia, medido con onLayout. Con las animaciones del sistema quitadas se queda quieta.
 */
const Ribbon = ({ items, duration, reverse, frozen, background, color, fontFamily, fontSize, rotate, width }: RibbonProps) => {
	const shift = useSharedValue(0)
	const [copyWidth, setCopyWidth] = useState(0)

	useEffect(() => {
		if (!copyWidth || frozen) return
		shift.value = 0
		shift.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)
		return () => cancelAnimation(shift)
	}, [copyWidth, duration, frozen, shift])

	const style = useAnimatedStyle(() => ({
		transform: [{ translateX: (reverse ? shift.value - 1 : -shift.value) * copyWidth }],
	}))

	const copy = (key: 'a' | 'b') => (
		<View key={key} style={styles.ribbonCopy} onLayout={key === 'a' ? (e) => setCopyWidth(e.nativeEvent.layout.width) : undefined}>
			{items.map((item) => (
				<View key={item} style={styles.ribbonItem}>
					<Text allowFontScaling={false} style={[styles.ribbonText, { color, fontFamily, fontSize }]}>{item}</Text>
					<View style={[styles.ribbonMark, { backgroundColor: color }]} />
				</View>
			))}
		</View>
	)

	return (
		<View style={[styles.ribbon, { backgroundColor: background, width: width * 1.4, left: -width * 0.2, transform: [{ rotate }] }]}>
			<Animated.View style={[styles.ribbonTrack, style]}>
				{copy('a')}
				{copy('b')}
			</Animated.View>
		</View>
	)
}

type WelcomePosterProps = { actions: ReactNode, onSecretLongPress?: () => void }

/**
 * Hero «Cartel» de la bienvenida, en todas las plataformas: titular en mayúsculas a todo el
 * ancho, con la segunda línea solo en contorno y la última en verde, y dos cintas diagonales
 * que corren en sentidos opuestos (redes y servicios). Los CTAs llegan en `actions`.
 * `onSecretLongPress` es el gesto oculto de la app con cuenta: mantener 3 s el titular.
 */
const WelcomePoster = ({ actions, onSecretLongPress }: WelcomePosterProps) => {

	const { theme } = useTheme()
	const { t } = useTranslation()
	const { width, height } = useWindowDimensions()
	const reducedMotion = useReducedMotion()

	const lines = [t('welcome.poster.line1'), t('welcome.poster.line2'), t('welcome.poster.line3'), t('welcome.poster.line4')].map(line => line.toLocaleUpperCase())
	const services = [t('welcome.poster.send'), t('welcome.poster.receive'), t('welcome.poster.swap'), t('welcome.poster.topups'), 'eSIM', 'dApps']

	// El titular no sigue al ajuste de Fuente: se calcula para llenar el ancho (y caber en un teléfono bajo)
	const longest = Math.max(...lines.map(line => line.length))
	const size = Math.floor(Math.min(HEADLINE_MAX, (width - SIDE * 2) / (longest * GLYPH_WIDTH), height * 0.085))
	const lineHeight = Math.round(size * 0.92)
	const ios = Platform.OS === 'ios'
	// En iOS el texto de SVG cae más bajo en su caja que el de React Native: se sube para igualar el
	// interlineado. En Android cae donde el de React Native (medido: subido quedaba ~9 dp alto)
	const lift = ios ? Math.round(size * OUTLINE_LIFT) : 0
	const headline = { fontSize: size, lineHeight, letterSpacing: -size * 0.02, fontFamily: theme.typography.fontFamily.black }

	return (
		<View style={[styles.container, { backgroundColor: theme.colors.background }]}>
			<SafeAreaView style={styles.safeArea}>

				<Animated.View entering={reducedMotion ? undefined : FadeInDown.delay(100).duration(700)} style={styles.brandRow}>
					<BrandMark />
				</Animated.View>

				<Pressable onLongPress={onSecretLongPress} delayLongPress={3000} disabled={!onSecretLongPress}>
					<Animated.View entering={reducedMotion ? undefined : FadeInDown.delay(150).duration(700)} style={styles.headlineBlock} accessible accessibilityRole="header" accessibilityLabel={lines.join(' ')}>
						<Text numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false} style={[headline, { color: theme.colors.primaryText }]}>{lines[0]}</Text>
						{/* Contorno: React Native no tiene trazo de texto, así que esta línea es SVG. iOS encuentra la
						    fuente por familia y peso (react-native-svg siempre pide un peso: con el nombre del fichero
						    salía la Rubik de 400); Android solo por el nombre del fichero, y con «Rubik» + 900 caía en la
						    del sistema con las letras montadas */}
						<Svg width={width - SIDE * 2} height={lineHeight} style={{ marginTop: -lift, marginBottom: lift }}>
							<SvgText x={STROKE} y={size * BASELINE} fontFamily={ios ? 'Rubik' : theme.typography.fontFamily.black} fontWeight={ios ? '900' : undefined} fontSize={size} letterSpacing={-size * 0.02} fill="none" stroke={theme.colors.primaryText} strokeWidth={STROKE}>
								{lines[1]}
							</SvgText>
						</Svg>
						<Text numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false} style={[headline, { color: theme.colors.primaryText }]}>{lines[2]}</Text>
						<Text numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false} style={[headline, { color: theme.colors.successText }]}>{lines[3]}</Text>
					</Animated.View>
				</Pressable>

				<Animated.Text
					entering={reducedMotion ? undefined : FadeInDown.delay(400).duration(700)}
					maxFontSizeMultiplier={1.3}
					style={[styles.subtitle, { color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.md, lineHeight: scaleType(theme, 23) }]}>
					{t('welcome.poster.subtitle')}
				</Animated.Text>

				{/* Las cintas ocupan el hueco que quede entre el texto y los botones */}
				<View style={styles.ribbons} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
					<Ribbon items={services} duration={20000} reverse frozen={reducedMotion} background={theme.colors.primary} color={theme.colors.buttonText} fontFamily={theme.typography.fontFamily.bold} fontSize={theme.typography.fontSize.sm} rotate="6deg" width={width} />
					<Ribbon items={NETWORKS} duration={16000} reverse={false} frozen={reducedMotion} background={theme.colors.success} color={RIBBON_INK} fontFamily={theme.typography.fontFamily.black} fontSize={theme.typography.fontSize.md} rotate="-7deg" width={width} />
				</View>

				{actions}
			</SafeAreaView>
		</View>
	)
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
		overflow: 'hidden',
	},
	safeArea: {
		flex: 1,
	},
	brandRow: {
		paddingHorizontal: SIDE,
		paddingTop: 16,
	},
	headlineBlock: {
		paddingHorizontal: SIDE,
		marginTop: 24,
	},
	subtitle: {
		paddingHorizontal: SIDE,
		marginTop: 16,
	},
	ribbons: {
		flex: 1,
		minHeight: 96,
		justifyContent: 'center',
	},
	ribbon: {
		position: 'absolute',
		overflow: 'hidden',
		paddingVertical: 10,
	},
	ribbonTrack: {
		flexDirection: 'row',
		alignSelf: 'flex-start',
	},
	ribbonCopy: {
		flexDirection: 'row',
	},
	ribbonItem: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
		marginRight: 12,
	},
	ribbonText: {
		textTransform: 'uppercase',
		letterSpacing: 1.2,
	},
	// Rombo separador
	ribbonMark: {
		width: 6,
		height: 6,
		transform: [{ rotate: '45deg' }],
	},
})

export default WelcomePoster
