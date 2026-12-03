/**
 * Render tests for QPButton (and, through it, the QPPressable press contract).
 * @jest-environment node
 */
import { Text, ActivityIndicator, StyleSheet } from 'react-native'
import { act, create } from 'react-test-renderer'

jest.mock('react-native-reanimated') // manual mock in /__mocks__/react-native-reanimated.js
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { createTheme, useTheme: () => ({ theme: createTheme(true) }) }
})

import QPButton from './QPButton'
import { createTheme } from '../../theme/themeTokens'

const theme = createTheme(true)

const render = async (props) => {
	let tree
	await act(async () => { tree = create(<QPButton title='Continuar' {...props} />) })
	return tree
}

// QPPressable handles touches via the Responder system, not a wrapping Pressable
const getPressable = (tree) => tree.root.findAll(node => typeof node.props.onResponderGrant === 'function')[0]
const press = async (tree) => {
	const pressable = getPressable(tree)
	await act(async () => {
		pressable.props.onResponderGrant()
		pressable.props.onResponderRelease()
	})
}

describe('QPButton', () => {

	test('renders the title', async () => {
		const tree = await render()
		expect(tree.root.findByType(Text).props.children).toBe('Continuar')
	})

	test('fires onPress when released', async () => {
		const onPress = jest.fn()
		const tree = await render({ onPress })
		await press(tree)
		expect(onPress).toHaveBeenCalledTimes(1)
	})

	test('does not fire onPress when disabled and dims to 50%', async () => {
		const onPress = jest.fn()
		const tree = await render({ onPress, disabled: true })
		const pressable = getPressable(tree)
		expect(pressable.props.onStartShouldSetResponder()).toBe(false)
		expect(StyleSheet.flatten(pressable.props.style).opacity).toBe(0.5)
		await press(tree)
		expect(onPress).not.toHaveBeenCalled()
	})

	test('loading swaps the content for a spinner and blocks presses', async () => {
		const onPress = jest.fn()
		const tree = await render({ onPress, loading: true })
		expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(1)
		expect(tree.root.findAllByType(Text)).toHaveLength(0)
		await press(tree)
		expect(onPress).not.toHaveBeenCalled()
	})

	test('default variant uses the primary background', async () => {
		const tree = await render()
		const style = StyleSheet.flatten(getPressable(tree).props.style)
		expect(style.backgroundColor).toBe(theme.colors.primary)
	})

	test('dangerOutline variant renders transparent bg with danger border and text', async () => {
		const tree = await render({ variant: 'dangerOutline' })
		const style = StyleSheet.flatten(getPressable(tree).props.style)
		expect(style.backgroundColor).toBe('transparent')
		expect(style.borderWidth).toBe(1)
		expect(style.borderColor).toBe(theme.colors.danger)
		expect(StyleSheet.flatten(tree.root.findByType(Text).props.style).color).toBe(theme.colors.dangerText)
	})

	test('variants and sizes: secondary is an outline, sm is 32 tall with radius 10', async () => {
		const tree = await render({ variant: 'secondary', size: 'sm' })
		const style = StyleSheet.flatten(getPressable(tree).props.style)
		expect(style.backgroundColor).toBe('transparent')
		expect(style.borderColor).toBe(theme.colors.lineStrong)
		expect(style.height).toBe(32)
		expect(style.borderRadius).toBe(10)
		expect(style.borderCurve).toBe('continuous')
	})

	test('danger variant fills with danger', async () => {
		const tree = await render({ variant: 'danger' })
		expect(StyleSheet.flatten(getPressable(tree).props.style).backgroundColor).toBe(theme.colors.danger)
	})

	test('renders an icon before the title when icon is set', async () => {
		const tree = await render({ icon: 'paper-plane' })
		expect(tree.root.findByType('QPIcon').props.name).toBe('paper-plane')
	})
})
