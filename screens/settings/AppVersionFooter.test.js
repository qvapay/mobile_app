/**
 * Pie de los ajustes: versión con su build y, con doble toque, los contribuidores.
 * @jest-environment node
 */
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('react-native-device-info', () => ({ __esModule: true, default: { getVersion: () => '4.2.13', getBuildNumber: () => '40213' } }))
jest.mock('react-native-haptic-feedback', () => ({ __esModule: true, default: { trigger: jest.fn() } }))
jest.mock('./ContributorsSheet', () => 'ContributorsSheet')

import React from 'react'
import { act, create } from 'react-test-renderer'
import AppVersionFooter from './AppVersionFooter'

let tree
let now
const sheet = () => tree.root.findByType('ContributorsSheet')
const tap = (at) => {
	now.mockReturnValue(at)
	act(() => { tree.root.find(node => node.props.testID === 'app-version-footer' && typeof node.props.onPress === 'function').props.onPress() })
}

beforeEach(() => {
	now = jest.spyOn(Date, 'now').mockReturnValue(0)
	act(() => { tree = create(<AppVersionFooter />) })
})
afterEach(() => { act(() => { tree.unmount() }); now.mockRestore() })

test('enseña la versión con su build', () => {
	expect(tree.root.findByType('Text').props.children.join('')).toContain('v 4.2.13 build 40213')
})

test('dos toques lentos no abren nada; dos seguidos, los contribuidores', () => {
	tap(1000)
	tap(2000)
	expect(sheet().props.visible).toBe(false)
	tap(2200)
	expect(sheet().props.visible).toBe(true)
})

test('al cerrarla, un tercer toque suelto no la reabre', () => {
	tap(1000)
	tap(1200)
	act(() => { sheet().props.onClose() })
	tap(1300)
	expect(sheet().props.visible).toBe(false)
})
