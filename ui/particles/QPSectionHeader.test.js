/**
 * Render tests for QPSectionHeader — muted title plus optional "Ver más" action.
 * @jest-environment node
 */
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { createTheme, useTheme: () => ({ theme: createTheme(true) }) }
})

import { Pressable, Text, StyleSheet } from 'react-native'
import { act, create } from 'react-test-renderer'
import QPSectionHeader from './QPSectionHeader'
import { createTheme } from '../../theme/themeTokens'

const theme = createTheme(true)

// Pressable is a React.memo — findByType needs the inner component
const PressableType = Pressable.type || Pressable

const render = async (props) => {
	let tree
	await act(async () => { tree = create(<QPSectionHeader title='Transacciones' {...props} />) })
	return tree
}

describe('QPSectionHeader', () => {

	test('renders the muted title on the left', async () => {
		const tree = await render()
		const title = tree.root.findAllByType(Text)[0]
		expect(title.props.children).toBe('Transacciones')
		expect(StyleSheet.flatten(title.props.style).color).toBe(theme.colors.tertiaryText)
	})

	test('renders the action subtitle and icon in the accent ink', async () => {
		const tree = await render({ subtitle: 'Ver más', onPress: jest.fn() })
		const action = tree.root.findAllByType(Text)[1]
		expect(action.props.children).toBe('Ver más')
		// Texto de marca sobre el fondo = la tinta del acento (el relleno no llega al 4,5:1)
		expect(StyleSheet.flatten(action.props.style).color).toBe(theme.colors.primaryInk)
		const icon = tree.root.findByType('QPIcon')
		expect(icon.props.color).toBe(theme.colors.primaryInk)
	})

	test('defaults the action icon to arrow-right and accepts an override', async () => {
		const def = await render({ subtitle: 'Ver más', onPress: jest.fn() })
		expect(def.root.findByType('QPIcon').props.name).toBe('arrow-right')
		const custom = await render({ subtitle: 'Filtrar', iconName: 'filter', onPress: jest.fn() })
		expect(custom.root.findByType('QPIcon').props.name).toBe('filter')
	})

	test('without onPress there is no action: just the title, no dead arrow', async () => {
		const tree = await render({ subtitle: 'Ver más' })
		expect(tree.root.findAllByType(PressableType)).toHaveLength(0)
		expect(tree.root.findAllByType('QPIcon')).toHaveLength(0)
		expect(tree.root.findAllByType(Text)).toHaveLength(1)
	})

	test('fires onPress from the action pressable', async () => {
		const onPress = jest.fn()
		const tree = await render({ subtitle: 'Ver más', onPress })
		await act(async () => { tree.root.findByType(PressableType).props.onPress() })
		expect(onPress).toHaveBeenCalledTimes(1)
	})
})
