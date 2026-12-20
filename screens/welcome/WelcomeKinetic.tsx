import { useEffect, useState } from 'react'
import { Text, View, StyleSheet, Pressable, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'
import { SafeAreaView } from 'react-native-safe-area-context'
import LinearGradient from 'react-native-linear-gradient'
import Animated, {
	Easing,
	FadeInDown,
	FadeOutUp,
	cancelAnimation,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withTiming,
} from 'react-native-reanimated'
import type { ComponentType, ReactNode } from 'react'
import type { SvgProps } from 'react-native-svg'
import type { TFunction } from 'i18next'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'

// Theme
import { WALLET_ONLY } from '../../edition'
import { useTheme } from '../../theme/ThemeContext'
import type { Theme } from '../../theme/ThemeContext'
import { hexToRgba, scaleType } from '../../theme/themeUtils'
import type { RootStackParamList } from '../../types/navigation'

// Marca: isotipo + nombre plano con halo respirando detrás
import BrandMark from './BrandMark'

// SVG Coins
import BtcIcon from '../../assets/images/coins/btc.svg'
import EthIcon from '../../assets/images/coins/eth.svg'
import UsdtIcon from '../../assets/images/coins/usdt.svg'
import SolIcon from '../../assets/images/coins/sol.svg'
import BnbIcon from '../../assets/images/coins/bnb.svg'
import TonIcon from '../../assets/images/coins/ton.svg'

/** Pill de la marquesina: icono SVG opcional + etiqueta. */
type MarqueeItem = { Icon?: ComponentType<SvgProps>, label: string }

/** Config de una columna de marquesina (duración, sentido y pills). */
type MarqueeColumnConfig = { duration: number, reverse: boolean, items: MarqueeItem[] }

// El verbo rotatorio del headline — cada uno con su acento del theme. Builder
// resuelto en render (nunca t() a nivel de módulo, quedaría congelado al idioma
// del arranque).
const WORD_INTERVAL_MS = 2400
const kineticWords = (theme: Theme, t: TFunction) => [
	{ text: t('welcome.kinetic.verb1'), color: theme.colors.primaryInk },
	{ text: t('welcome.kinetic.verb2'), color: theme.colors.successText },
	{ text: t('welcome.kinetic.verb3'), color: theme.colors.gold },
	{ text: t('welcome.kinetic.verb4'), color: theme.colors.warningText },
]

// Contenido de las tres columnas de marquesina: pills de monedas y features.
// Cada columna lleva mezcla distinta para que el patrón no se note repetido.
// Builder con t para el copy localizable; ticks y marcas (BTC, P2P, Gift Cards,
// Invest, SQP, Crypto…) quedan literales a propósito. La edición sin cuenta cambia
// lo que no lleva (P2P, remesas, gift cards, pagos, SQP) por lo que sí.
const marqueeColumns = (t: TFunction): MarqueeColumnConfig[] => [
	{
		duration: 26000, reverse: false, items: [
			{ Icon: BtcIcon, label: 'BTC' }, { label: WALLET_ONLY ? 'dApps' : 'P2P' }, { Icon: UsdtIcon, label: 'USDT' },
			{ label: WALLET_ONLY ? 'Staking' : t('welcome.kinetic.marquee.remittances') }, { Icon: SolIcon, label: 'SOL' }, { Icon: EthIcon, label: 'ETH' },
		]
	},
	{
		duration: 34000, reverse: true, items: [
			{ label: t('welcome.kinetic.marquee.topups') }, { Icon: EthIcon, label: 'ETH' }, { label: WALLET_ONLY ? 'eSIM' : 'Gift Cards' },
			{ Icon: TonIcon, label: 'TON' }, { label: WALLET_ONLY ? 'Swap' : t('welcome.kinetic.marquee.payments') }, { label: 'USD' },
		]
	},
	{
		duration: 30000, reverse: false, items: [
			{ Icon: BnbIcon, label: 'BNB' }, { label: t('welcome.kinetic.marquee.store') }, { label: 'Crypto' },
			{ Icon: UsdtIcon, label: 'USDT' }, { label: WALLET_ONLY ? 'QUSD' : 'SQP' }, { label: 'Crypto' },
		]
	},
]

const Pill = ({ Icon, label, theme }: MarqueeItem & { theme: Theme }) => (
	<View style={[
		styles.pill,
		{ backgroundColor: theme.colors.surface },
		!theme.isDark && { borderWidth: 1, borderColor: theme.colors.line },
	]}>
		{Icon && <Icon width={18} height={18} />}
		<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>
			{label}
		</Text>
	</View>
)

type MarqueeColumnProps = MarqueeColumnConfig & { theme: Theme, frozen: boolean }

// Columna de marquesina infinita: el contenido se renderiza DOS veces apilado y
// se desplaza exactamente la altura de una copia — el wrap es invisible. La
// altura se mide con onLayout (no se asume).
const MarqueeColumn = ({ items, duration, reverse, theme, frozen }: MarqueeColumnProps) => {
	const shift = useSharedValue(0)
	const [copyHeight, setCopyHeight] = useState(0)

	useEffect(() => {
		if (!copyHeight || frozen) {
			return
		}
		shift.value = 0
		shift.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)
		return () => cancelAnimation(shift)
	}, [copyHeight, duration, frozen, shift])

	const style = useAnimatedStyle(() => ({
		transform: [{ translateY: (reverse ? 1 : -1) * shift.value * copyHeight }],
	}))

	// Cada copia repite los items 4 veces: una sola pasada (~330px) no cubre una
	// pantalla alta y el hueco del wrap entraría en cámara
	const copy = (key: 'a' | 'b') => (
		<View key={key} onLayout={key === 'a' ? (e) => setCopyHeight(e.nativeEvent.layout.height) : undefined}>
			{[0, 1, 2, 3].flatMap((rep) =>
				items.map((item, i) => (
					<Pill key={`${rep}-${i}`} {...item} theme={theme} />
				))
			)}
		</View>
	)

	// En reversa el contenido arranca desplazado una copia hacia arriba para que
	// el hueco nunca entre en pantalla
	return (
		<Animated.View style={[reverse && copyHeight ? { marginTop: -copyHeight } : null, style]}>
			{copy('a')}
			{copy('b')}
		</Animated.View>
	)
}

type WelcomeKineticProps = {
	/** Navigation del Welcome — se recibe pero hoy no se usa aquí (los CTAs navegan desde WelcomeActions). */
	navigation: NativeStackNavigationProp<RootStackParamList, 'Welcome'>
	onSecretLongPress: () => void
	actions: ReactNode
}

/**
 * Hero del WelcomeScreen ("Kinetic"): la marca arriba (isotipo con halo
 * respirando detrás + nombre plano — BrandMark), tipografía editorial
 * gigante con un verbo rotatorio a color
 * (Envíalo / Ahórralo / Inviértelo / Recíbelo) al estilo Revolut, sobre tres
 * columnas diagonales de marquesina infinita con pills de monedas y features
 * de la app. Un scrim de degradado mantiene legible el texto. Reduced-motion
 * congela las marquesinas y fija el primer verbo.
 */
const WelcomeKinetic = ({ onSecretLongPress, actions }: WelcomeKineticProps) => {

	// Theme
	const { theme } = useTheme()
	const { width } = useWindowDimensions()
	// Con las animaciones del sistema quitadas no se pide `entering`: Android puede
	// perder su único fotograma y dejar la vista invisible para siempre
	// (reanimated#11174; la 4.7.2 lo reduce, pero en un teléfono lento sigue pasando)
	const reducedMotion = useReducedMotion()

	// Idioma activo
	const { t } = useTranslation()

	const words = kineticWords(theme, t)
	const columns = marqueeColumns(t)
	const [wordIndex, setWordIndex] = useState(0)

	useEffect(() => {
		if (reducedMotion) {
			return
		}
		const cycle = setInterval(() => setWordIndex((prev) => (prev + 1) % words.length), WORD_INTERVAL_MS)
		return () => clearInterval(cycle)
	}, [reducedMotion, words.length])

	const bg = theme.colors.background
	const headlineType = { fontSize: theme.typography.fontSize.displayMd, lineHeight: scaleType(theme, 54) }

	return (
		<View style={[styles.container, { backgroundColor: bg }]}>

			{/* Marquesinas diagonales de fondo */}
			<View style={[styles.marqueeField, { width: width * 1.6, left: -width * 0.3 }]} pointerEvents="none">
				{columns.map((column) => (
					<View key={column.duration} style={styles.marqueeColumn}>
						<MarqueeColumn {...column} theme={theme} frozen={reducedMotion} />
					</View>
				))}
			</View>

			{/* Scrim: hunde las marquesinas para que el headline mande */}
			<LinearGradient
				colors={[hexToRgba(bg, 0.95), hexToRgba(bg, 0.33), hexToRgba(bg, 0.19), hexToRgba(bg, 0.97)]}
				locations={[0, 0.35, 0.55, 0.85]}
				style={StyleSheet.absoluteFill}
				pointerEvents="none"
			/>

			<SafeAreaView style={styles.safeArea}>

				{/* Marca — isotipo con halo/ping en el trasfondo + nombre plano */}
				<Animated.View entering={reducedMotion ? undefined : FadeInDown.delay(100).duration(700)} style={styles.brandRow}>
					<BrandMark />
				</Animated.View>

				<View style={styles.fill} />

				{/* Headline cinético */}
				<Pressable onLongPress={onSecretLongPress} delayLongPress={3000} style={styles.headlineBlock}>
					<Animated.Text
						entering={reducedMotion ? undefined : FadeInDown.delay(150).duration(700)}
						style={[styles.headline, headlineType, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
						{t('welcome.kinetic.headline')}
					</Animated.Text>
					<View style={[styles.wordSlot, { height: scaleType(theme, 58) }]}>
						<Animated.Text
							key={wordIndex}
							entering={reducedMotion ? undefined : FadeInDown.duration(450).easing(Easing.out(Easing.cubic))}
							exiting={FadeOutUp.duration(320)}
							style={[styles.headline, headlineType, styles.kineticWord, { color: words[wordIndex].color, fontFamily: theme.typography.fontFamily.bold }]}>
							{words[wordIndex].text}
						</Animated.Text>
					</View>
				</Pressable>

				<Animated.Text
					entering={reducedMotion ? undefined : FadeInDown.delay(400).duration(700)}
					style={[styles.subtitle, { color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.md, lineHeight: scaleType(theme, 23) }]}>
					{t(WALLET_ONLY ? 'crypto.wallet.walletOnly.welcomeSubtitle' : 'welcome.kinetic.subtitle')}
				</Animated.Text>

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
	fill: {
		flex: 1,
	},
	marqueeField: {
		position: 'absolute',
		top: -80,
		bottom: -80,
		flexDirection: 'row',
		justifyContent: 'space-evenly',
		transform: [{ rotate: '-14deg' }],
		opacity: 0.6,
	},
	marqueeColumn: {
		overflow: 'hidden',
	},
	pill: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		paddingHorizontal: 16,
		paddingVertical: 12,
		borderRadius: 999,
		marginVertical: 8,
	},
	brandRow: {
		paddingHorizontal: 24,
		paddingTop: 16,
	},
	headlineBlock: {
		paddingHorizontal: 24,
	},
	headline: {
		letterSpacing: -1.2,
	},
	wordSlot: {
		justifyContent: 'center',
	},
	kineticWord: {
		position: 'absolute',
	},
	subtitle: {
		paddingHorizontal: 24,
		marginTop: 14,
		marginBottom: 28,
	},
})

export default WelcomeKinetic
