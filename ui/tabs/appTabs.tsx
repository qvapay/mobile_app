import { Image, Platform, type ImageSourcePropType } from 'react-native'
import ReactNativeHapticFeedback from 'react-native-haptic-feedback'

import { supportsLiquidGlass } from '../../helpers/liquidGlass'

// Tab Navigators: native for iOS 26+ (liquid glass), JS-based for Android and older iOS
// (ahí la barra es `GlassTabBar`, la emulación flotante de la nativa)
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable'
import type { BottomTabBarProps, BottomTabTypeBag } from '@react-navigation/bottom-tabs'
import type { ParamListBase, TypedNavigator } from '@react-navigation/native'

import GlassTabBar from '../GlassTabBar'
import QPIcon from '../particles/QPIcon'
import type { IconName } from '../icons/map'

/**
 * Navigator de pestañas de la app: el NATIVO en iOS 26+ (liquid glass) y el JS en Android
 * e iOS < 26, con `GlassTabBar` como barra. Lo comparten MainStack (con sesión) y
 * GuestTabs (sin sesión).
 *
 * Los dos navigators tienen tipos distintos, así que se tipa por el JS-based: es el que fija
 * el contrato de `Tab.Navigator`/`Tab.Screen`. `Config = undefined` selecciona la variante
 * dinámica de TypedNavigator (la de `<Tab.Screen>`), no la estática de
 * `createBottomTabNavigator({ screens })`.
 *
 * @returns Navigator de pestañas.
 */
export function createAppTabNavigator<ParamList extends ParamListBase>() {
	return (supportsLiquidGlass
		? createNativeBottomTabNavigator()
		: createBottomTabNavigator<ParamList>()
	) as unknown as TypedNavigator<BottomTabTypeBag<ParamList>, undefined>
}

/**
 * Icono de un tab por plataforma: SF Symbol en iOS 26+, QPIcon (Lineicons) en el resto.
 * Con `image` (PNG monocromo blanco sobre transparente, 30pt @1x/@2x/@3x) el
 * icono custom gana en las DOS plataformas: el tab bar nativo lo tiñe como
 * template y en el JS se tiñe con `tintColor`.
 */
export type TabIconConfig = { ios: string, android: IconName, image?: ImageSourcePropType }

/**
 * `tabBarIcon` de una pestaña según su configuración.
 *
 * @param config - Iconos de la pestaña.
 * @returns Lo que espera el navigator de esta plataforma.
 */
export const tabIcon = (config: TabIconConfig) => {
	if (supportsLiquidGlass) {
		return config.image
			? { type: 'image', source: config.image, tinted: true }
			: { type: 'sfSymbol', name: config.ios }
	}
	if (config.image) {
		const source = config.image
		return ({ color, size }: { color: string, size?: number }) => {
			const side = (size || 22) + 6
			return <Image source={source} style={{ width: side, height: side, tintColor: color }} resizeMode="contain" />
		}
	}
	return ({ color, size }: { color: string, size?: number }) => (
		<QPIcon name={config.android} size={size || 22} color={color} />
	)
}

/** `tabBar` del navigator JS (iOS < 26 y Android). Identidad estable: no se recrea por render. */
export const renderGlassTabBar = (props: BottomTabBarProps) => <GlassTabBar {...props} />

/** Props que el navigator JS necesita para pintar la barra emulada (vacío en iOS 26+). */
export const glassTabBarProps = supportsLiquidGlass ? {} : { tabBar: renderGlassTabBar }

/**
 * Opciones de pantalla comunes a las pestañas. En Android no se congelan al salir de ellas:
 * descongelar rehace la pantalla entera de golpe (~1.200 actualizaciones de vistas al volver a
 * la wallet) y eso se nota en CADA cambio. Los sondeos ya se paran solos con `useIsFocused`.
 */
export const tabScreenDefaults = Platform.OS === 'android' ? { freezeOnBlur: false } : {}

/** Vibración ligera al tocar una pestaña. Identidad estable. */
export const hapticTabListeners = {
	tabPress: () => ReactNativeHapticFeedback.trigger('impactLight', { enableVibrateFallback: true, ignoreAndroidSystemSettings: false }),
}
