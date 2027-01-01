/**
 * La barra responde al toque y navega después: pintar la pestaña nueva ocupa el hilo de JS.
 * @jest-environment node
 */
jest.mock('react-native-reanimated')
jest.mock('react-native-linear-gradient', () => 'LinearGradient')
jest.mock('@react-navigation/native', () => ({
	CommonActions: { navigate: (route) => ({ type: 'NAVIGATE', payload: { name: route.name } }) },
}))
jest.mock('./GlassSurface', () => {
	const { View } = require('react-native')
	return { __esModule: true, default: ({ children, style }) => <View testID="glass" style={style}>{children}</View> }
})
jest.mock('./BottomBarContext', () => ({
	useBottomBar: () => ({ bottomBarVisible: { value: 1 } }),
}))
jest.mock('../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})

import { act, create } from 'react-test-renderer'
import GlassTabBar from './GlassTabBar'

const routes = ['a', 'b', 'c'].map(key => ({ key, name: key }))
const descriptors = Object.fromEntries(routes.map(({ key }) => [key, { options: { tabBarButtonTestID: key, tabBarLabel: '' } }]))
const navigation = { emit: jest.fn(() => ({ defaultPrevented: false })), dispatch: jest.fn() }
const bar = index => <GlassTabBar state={{ key: 'tabs', index, routes }} descriptors={descriptors} navigation={navigation} insets={{ top: 0, bottom: 0, left: 0, right: 0 }} />

let tree
let frames
const tab = key => tree.root.find(node => node.props.testID === key && typeof node.props.onPress === 'function' && node.props.accessibilityRole === 'tab')
const press = key => act(() => { tab(key).props.onPress() })
const runFrames = () => act(() => { const due = [...frames.values()]; frames.clear(); due.forEach(fn => fn()) })
const selected = () => routes.map(({ key }) => key).filter(key => tab(key).props.accessibilityState.selected)

beforeEach(() => {
	jest.clearAllMocks()
	frames = new Map()
	let id = 0
	global.requestAnimationFrame = fn => { frames.set(++id, fn); return id }
	global.cancelAnimationFrame = handle => { frames.delete(handle) }
	act(() => { tree = create(bar(0)) })
})
afterEach(() => { act(() => { tree.unmount() }) })

test('marca la pestaña tocada antes de navegar', () => {
	press('b')
	expect(selected()).toEqual(['b'])
	expect(navigation.dispatch).not.toHaveBeenCalled()
	runFrames()
	expect(navigation.dispatch).toHaveBeenCalledTimes(1)
	act(() => { tree.update(bar(1)) })
	expect(selected()).toEqual(['b'])
})

test('dos toques seguidos: solo navega al último', () => {
	press('b')
	press('c')
	runFrames()
	expect(navigation.dispatch).toHaveBeenCalledTimes(1)
	expect(navigation.dispatch.mock.calls[0][0].payload.name).toBe('c')
})

test('volver a tocar la activa anula el cambio pendiente', () => {
	press('b')
	press('a')
	runFrames()
	expect(selected()).toEqual(['a'])
	expect(navigation.dispatch).not.toHaveBeenCalled()
})

test('un cambio que no viene de un toque también mueve la selección', () => {
	act(() => { tree.update(bar(2)) })
	expect(selected()).toEqual(['c'])
})

test('si alguien cancela el tabPress, no se marca ni se navega', () => {
	navigation.emit.mockReturnValueOnce({ defaultPrevented: true })
	press('b')
	runFrames()
	expect(selected()).toEqual(['a'])
	expect(navigation.dispatch).not.toHaveBeenCalled()
})
