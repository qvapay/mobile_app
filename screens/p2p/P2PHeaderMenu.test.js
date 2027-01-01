/**
 * Menú ⋯ del mercado P2P: el icono y el texto se separan con el gap de la fila. Un `width` en
 * el SVG centraba el dibujo y los dejaba pegados y desalineados.
 * @jest-environment node
 */
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('react-native/Libraries/Modal/Modal', () => ({ __esModule: true, default: 'Modal' }))

import React from 'react'
import { StyleSheet } from 'react-native'
import { act, create } from 'react-test-renderer'
import P2PHeaderMenu from './P2PHeaderMenu'

const ITEMS = [
	{ key: 'create', label: 'Crear oferta', icon: 'plus' },
	{ key: 'market', label: 'Mercado', icon: 'chart-simple' },
	{ key: 'filters', label: 'Filtros', icon: 'sliders', active: true },
]
const onSelect = jest.fn()
let tree
beforeEach(() => { act(() => { tree = create(<P2PHeaderMenu visible items={ITEMS} onSelect={onSelect} onClose={jest.fn()} />) }) })
afterEach(() => { act(() => { tree.unmount() }) })

test('cada entrada avisa con su clave', () => {
	for (const { key } of ITEMS) {
		act(() => { tree.root.find(n => n.props.testID === `p2p-menu-${key}` && typeof n.props.onPress === 'function' && n.props.accessibilityRole).props.onPress() })
		expect(onSelect).toHaveBeenLastCalledWith(key)
	}
})

test('el hueco lo pone la fila y el icono no lleva ancho propio', () => {
	const row = tree.root.find(n => n.props.testID === 'p2p-menu-create' && typeof n.type === 'string')
	expect(StyleSheet.flatten(row.props.style).gap).toBe(12)
	for (const icon of tree.root.findAllByType('QPIcon')) expect(StyleSheet.flatten(icon.props.style)?.width).toBeUndefined()
})
