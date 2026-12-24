/**
 * Smoke tests del WelcomeScreen (hero «Cartel», el mismo en todas las plataformas): monta sin
 * crashear con su titular, los CTAs navegan y el long-press del titular re-arma el onboarding
 * (solo en la app con cuenta) — node environment con los colaboradores nativos mockeados (ver
 * Register.test.js para el patrón).
 * @jest-environment node
 */
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../../settings/SettingsContext', () => ({ useSettings: jest.fn() }))
// Mock artesanal de reanimated (patrón de GlobalLoadingBar.test.js), con la
// superficie extra que usa el hero: Animated.Text y builders de
// entering/exiting encadenables
let mockReducedMotion = false
jest.mock('react-native-reanimated', () => {
	const React = require('react')
	const { View, Text } = require('react-native')
	const builder = () => {
		const b = {}
		for (const k of ['delay', 'duration', 'springify', 'easing', 'damping', 'mass']) { b[k] = () => b }
		return b
	}
	const pass = (e) => e
	return {
		__esModule: true,
		default: { View, Text },
		useSharedValue: (v) => React.useRef({ value: v }).current,
		useAnimatedStyle: () => ({}),
		useDerivedValue: (fn) => ({ value: fn() }),
		useReducedMotion: () => mockReducedMotion,
		withTiming: (v) => v,
		withRepeat: (v) => v,
		withDelay: (_d, v) => v,
		withSequence: (...vals) => vals[vals.length - 1],
		withSpring: (v) => v,
		cancelAnimation: () => {},
		Easing: { linear: 'linear', ease: 'ease', sin: 'sin', cubic: 'cubic', inOut: pass, out: pass, in: pass },
		FadeIn: builder(),
		FadeInDown: builder(),
		FadeInUp: builder(),
		FadeOut: builder(),
		FadeOutUp: builder(),
	}
})
// react-native-svg (la línea en contorno del titular)
jest.mock('react-native-svg', () => ({
	__esModule: true,
	default: 'Svg',
	Text: 'SvgText',
}))
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }))
jest.mock('react-native-device-info', () => ({ getVersion: () => '0.0.0' }))
jest.mock('../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../ui/particles/QPPressable', () => 'QPPressable')
jest.mock('../../wallet/WalletContext', () => ({ useWallet: jest.fn() }))
jest.mock('../store/guest/guestQueries', () => ({ useGuestConfigQuery: jest.fn() }))

import React from 'react'
import { act, create } from 'react-test-renderer'
import { useSettings } from '../../settings/SettingsContext'
import { useWallet } from '../../wallet/WalletContext'
import { useGuestConfigQuery } from '../store/guest/guestQueries'
import { ROUTES } from '../../routes'
import WelcomeScreen from './Welcome'
import WelcomePoster from './WelcomePoster'

const updateSetting = jest.fn()
const navigation = { navigate: jest.fn(), reset: jest.fn() }

const renderWelcome = () => {
	let tree
	act(() => { tree = create(<WelcomeScreen navigation={navigation} />) })
	return tree
}

const button = (tree, title) =>
	tree.root.findAllByType('QPButton').find((b) => b.props.title === title)

beforeEach(() => {
	jest.clearAllMocks()
	mockReducedMotion = false
	jest.useFakeTimers()
	useSettings.mockReturnValue({ updateSetting })
	useWallet.mockReturnValue({ hasWallet: false })
	useGuestConfigQuery.mockReturnValue({ data: undefined })
	updateSetting.mockResolvedValue()
})

afterEach(() => {
	jest.useRealTimers()
})

describe('hero Cartel', () => {
	const texts = (tree) => tree.root.findAllByType('Text').map((t) => t.props.children).flat()

	test('monta el cartel con la marca, el titular y el subtítulo', () => {
		const tree = renderWelcome()
		expect(tree.root.findByType(WelcomePoster)).toBeDefined()
		expect(texts(tree)).toEqual(expect.arrayContaining(['QvaPay', 'TU', 'TUS', 'LLAVES.', 'Dólares digitales y cripto, en tu teléfono.']))
		// La segunda línea va en contorno, con SVG
		expect(tree.root.findByType('SvgText').props.children).toBe('DINERO.')
	})

	test('el contorno va en Rubik Black: por familia y peso en iOS, por el nombre del fichero en Android', () => {
		const { Platform } = require('react-native')
		const os = Platform.OS
		const svgText = () => renderWelcome().root.findByType('SvgText').props
		try {
			Platform.OS = 'ios'
			expect(svgText()).toMatchObject({ fontFamily: 'Rubik', fontWeight: '900' })
			Platform.OS = 'android'
			expect(svgText().fontFamily).toBe('Rubik-Black')
			expect(svgText().fontWeight).toBeUndefined()
		} finally { Platform.OS = os }
	})

	test('solo en iOS el contorno se sube para igualar el interlineado', () => {
		const { Platform } = require('react-native')
		const os = Platform.OS
		const marginTop = () => renderWelcome().root.findByType('Svg').props.style.marginTop
		try {
			Platform.OS = 'ios'
			expect(marginTop()).toBeLessThan(0)
			Platform.OS = 'android'
			expect(Math.abs(marginTop())).toBe(0)
		} finally { Platform.OS = os }
	})

	const entering = (tree) => tree.root.findAll((n) => typeof n.type === 'string' && n.props.entering !== undefined)

	test('con animaciones, la marca, el titular, el subtítulo y los botones entran animados', () => {
		expect(entering(renderWelcome())).toHaveLength(4)
	})

	test('con las animaciones del sistema quitadas ninguna vista depende de `entering` para verse', () => {
		mockReducedMotion = true
		expect(entering(renderWelcome())).toHaveLength(0)
	})
})

describe('acciones', () => {
	const link = (tree, testID) => tree.root.findAllByType('QPPressable').find((p) => p.props.testID === testID)
	const OPEN_CONFIG = { enabled: true, coins: [{ tick: 'USDT' }], captcha: { site_key: 'k' }, sources: ['topup'] }

	test('Crear mi wallet es lo primero y abre el alta sin cuenta', () => {
		const tree = renderWelcome()
		const primary = tree.root.findAllByType('QPButton')[0]
		expect(primary.props.title).toBe('Crear mi wallet')
		expect(primary.props.testID).toBe('welcome-wallet-link')
		act(() => { primary.props.onPress() })
		expect(navigation.navigate).toHaveBeenCalledWith(ROUTES.WALLET_ONBOARDING, { guest: true })
	})

	test('con la wallet ya en el teléfono, el primario entra directo a la pestaña Wallet', () => {
		useWallet.mockReturnValue({ hasWallet: true })
		const tree = renderWelcome()
		act(() => { button(tree, 'Abrir mi wallet').props.onPress() })
		expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: ROUTES.GUEST_TABS, params: { screen: ROUTES.WALLET_ONLY } }] })
	})

	test('Comprar sin cuenta entra a la pestaña Tienda', () => {
		useGuestConfigQuery.mockReturnValue({ data: OPEN_CONFIG })
		const tree = renderWelcome()
		act(() => { button(tree, 'Comprar sin cuenta').props.onPress() })
		expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: ROUTES.GUEST_TABS, params: { screen: ROUTES.GUEST_STORE } }] })
	})

	test('con la compra sin cuenta apagada no se ofrece', () => {
		useGuestConfigQuery.mockReturnValue({ data: { ...OPEN_CONFIG, enabled: false } })
		const tree = renderWelcome()
		expect(button(tree, 'Comprar sin cuenta')).toBeUndefined()
	})

	test('iniciar sesión y crear cuenta quedan como enlaces', () => {
		const tree = renderWelcome()
		act(() => { link(tree, 'welcome-login').props.onPress() })
		expect(navigation.navigate).toHaveBeenCalledWith(ROUTES.LOGIN_SCREEN)
		act(() => { link(tree, 'welcome-register').props.onPress() })
		expect(navigation.navigate).toHaveBeenCalledWith(ROUTES.REGISTER_SCREEN)
	})

	test('el long-press del headline re-arma el onboarding y resetea a Onboard', async () => {
		const tree = renderWelcome()
		const headline = tree.root.findAllByProps({ delayLongPress: 3000 })[0]
		expect(headline.props.disabled).toBe(false)
		await act(async () => { headline.props.onLongPress() })
		expect(updateSetting).toHaveBeenCalledWith('appearance', 'firstTime', true)
		expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: ROUTES.ONBOARD_SCREEN }] })
	})

	test('sin el gesto (edición sin cuenta) el titular no responde a mantenerlo', () => {
		let tree
		act(() => { tree = create(<WelcomePoster actions={null} />) })
		expect(tree.root.findAllByProps({ delayLongPress: 3000 })[0].props.disabled).toBe(true)
	})
})
