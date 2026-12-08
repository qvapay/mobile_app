/**
 * QPButton `hold`: mover dinero exige mantener el dedo hasta que el botón se llena.
 * @jest-environment node
 */
import { Text } from 'react-native'
import { act, create } from 'react-test-renderer'

// El relleno lo anima Reanimated y `onPress` salta cuando esa animación TERMINA: se capturan las
// animaciones para terminarlas (o cortarlas) a mano, como haría el hilo de UI
const mockTimings = []
jest.mock('react-native-reanimated', () => {
	const actual = jest.requireActual('../../__mocks__/react-native-reanimated')
	return { ...actual, withTiming: (to, config, callback) => { mockTimings.push({ to, callback }); return to } }
})
jest.mock('react-native-haptic-feedback', () => ({ __esModule: true, default: { trigger: jest.fn() } }))
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { createTheme, useTheme: () => ({ theme: createTheme(true) }) }
})

import ReactNativeHapticFeedback from 'react-native-haptic-feedback'
import QPButton from './QPButton'
import { HINT_MS, HOLD_MS } from '../holdToConfirm'

const HINT = 'Mantén pulsado'

let tree
const render = async (props) => {
	await act(async () => { tree = create(<QPButton title='Enviar' hold {...props} />) })
}
const update = async (props) => {
	await act(async () => { tree.update(<QPButton title='Enviar' hold {...props} />) })
}
const pressable = () => tree.root.findAll(node => typeof node.props.onResponderGrant === 'function')[0]
const title = () => tree.root.findByType(Text).props.children
const fillAnimation = () => [...mockTimings].reverse().find(timing => timing.to === 1)
const hapticsOf = () => ReactNativeHapticFeedback.trigger.mock.calls.map(([type]) => type)

const pressIn = () => act(async () => { pressable().props.onResponderGrant() })
const release = () => act(async () => { pressable().props.onResponderRelease() })
const wait = (ms) => act(async () => { jest.advanceTimersByTime(ms) })
/** El hilo de UI termina el relleno (`true`) o lo corta porque otra animación lo sustituyó (`false`). */
const fillEnds = (finished) => act(async () => { fillAnimation().callback?.(finished) })

beforeEach(() => {
	jest.useFakeTimers()
	mockTimings.length = 0
	ReactNativeHapticFeedback.trigger.mockClear()
})

afterEach(async () => {
	await act(async () => tree?.unmount())
	jest.useRealTimers()
})

test('un toque no confirma: enseña la pista y luego vuelve el título', async () => {
	const onPress = jest.fn()
	await render({ onPress })
	await pressIn()
	await release()
	await fillEnds(false)
	expect(onPress).not.toHaveBeenCalled()
	expect(title()).toBe(HINT)
	await wait(HINT_MS)
	expect(title()).toBe('Enviar')
})

test('mantener hasta llenarlo confirma una vez, con la vibración de éxito', async () => {
	const onPress = jest.fn()
	await render({ onPress })
	await pressIn()
	await wait(HOLD_MS)
	await fillEnds(true)
	expect(onPress).toHaveBeenCalledTimes(1)
	expect(hapticsOf()).toContain('notificationSuccess')
	// Soltar después no repite ni enseña la pista
	await release()
	expect(onPress).toHaveBeenCalledTimes(1)
	expect(title()).toBe('Enviar')
})

test('soltar a medias no confirma ni enseña la pista', async () => {
	const onPress = jest.fn()
	await render({ onPress })
	await pressIn()
	await wait(HOLD_MS / 2)
	await release()
	await fillEnds(false)
	expect(onPress).not.toHaveBeenCalled()
	expect(title()).toBe('Enviar')
})

test('vibra mientras se mantiene, de menos a más, y deja de vibrar al soltar', async () => {
	await render({ onPress: jest.fn() })
	await pressIn()
	await wait(HOLD_MS - 50)
	const types = hapticsOf()
	expect(types[0]).toBe('impactLight')
	expect(types).toContain('impactMedium')
	expect(types[types.length - 1]).toBe('impactHeavy')
	await release()
	const count = ReactNativeHapticFeedback.trigger.mock.calls.length
	await wait(1000)
	expect(ReactNativeHapticFeedback.trigger.mock.calls.length).toBe(count)
})

test('apagado o cargando no empieza el gesto', async () => {
	const onPress = jest.fn()
	await render({ onPress, disabled: true })
	expect(pressable().props.onStartShouldSetResponder()).toBe(false)
	await update({ onPress, loading: true })
	expect(pressable().props.onStartShouldSetResponder()).toBe(false)
})

test('si se apaga con el dedo puesto, el relleno que termine ya no confirma', async () => {
	const onPress = jest.fn()
	await render({ onPress })
	await pressIn()
	await update({ onPress, disabled: true })
	await fillEnds(true)
	expect(onPress).not.toHaveBeenCalled()
})

test('desmontar con el dedo puesto no confirma después', async () => {
	const onPress = jest.fn()
	await render({ onPress })
	await pressIn()
	const fill = fillAnimation()
	await act(async () => tree.unmount())
	tree = null
	await act(async () => { fill.callback?.(true) })
	expect(onPress).not.toHaveBeenCalled()
})

test('con VoiceOver o TalkBack, su doble toque confirma (no se puede mantener)', async () => {
	const onPress = jest.fn()
	await render({ onPress })
	const node = pressable()
	expect(node.props.accessibilityActions).toEqual([{ name: 'activate' }])
	expect(node.props.accessibilityHint).toBeTruthy()
	await act(async () => { node.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }) })
	expect(onPress).toHaveBeenCalledTimes(1)
})

test('sin `hold`, el toque de siempre', async () => {
	const onPress = jest.fn()
	await render({ onPress, hold: false })
	await pressIn()
	await release()
	expect(onPress).toHaveBeenCalledTimes(1)
})
