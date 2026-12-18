/**
 * Render tests de la botonera del Home (dos filas sincronizadas con el pager
 * del BalanceCard): los 4 tiles de la cuenta (Depositar/Extraer/Enviar/Pagar)
 * y la pill de ahorros que navega a Savings con la acción pre-cargada —
 * node environment con theme, reanimated y particles mockeados.
 * @jest-environment node
 */
jest.mock('../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('react-native-reanimated', () => {
	const { View } = require('react-native')
	return {
		__esModule: true,
		default: { View },
		useAnimatedStyle: () => ({}),
		useAnimatedReaction: () => {},
		useSharedValue: (v) => ({ value: v }),
	}
})
jest.mock('./particles/QPPressable', () => 'QPPressable')
jest.mock('./KycGateModal', () => 'KycGateModal')

// Usuario verificado por defecto; los tests de gate lo vacían
let mockUser = { kyc: true }
jest.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }))

// Resumen de ahorros: con saldo por defecto; cada test pone el suyo
let mockSavings = { balance: 50, debtRepaymentMax: 0 }
jest.mock('../hooks/useSavingsSummaryQuery', () => ({ useSavingsSummaryQuery: () => ({ data: mockSavings }) }))

import React from 'react'
import { act, create } from 'react-test-renderer'
import { ROUTES } from '../routes'
import ActionButtons from './ActionButtons'

const labelsOf = (tree) =>
	tree.root.findAllByType('QPPressable').map((p) =>
		p.findAllByType('Text').map((t) => t.props.children).join('')
	)

const pressByLabel = (tree, label, nth = 0) => {
	const matches = tree.root.findAllByType('QPPressable').filter((p) =>
		p.findAllByType('Text').some((t) => t.props.children === label)
	)
	act(() => { matches[nth].props.onPress() })
}

const renderRow = (navigation = { navigate: jest.fn() }) => {
	let tree
	act(() => { tree = create(<ActionButtons navigation={navigation} />) })
	return tree
}

afterEach(() => {
	mockUser = { kyc: true }
	mockSavings = { balance: 50, debtRepaymentMax: 0 }
})

test('con saldo en ahorros: los 4 tiles de la cuenta y Retirar', () => {
	const tree = renderRow()
	expect(labelsOf(tree)).toEqual(['Depositar', 'Extraer', 'Enviar', 'P2P', 'Retirar'])
})

test('con deuda, Pagar deuda en lugar de Retirar', () => {
	mockSavings = { balance: -12.5, debtRepaymentMax: 12.5 }
	const navigation = { navigate: jest.fn() }
	const tree = renderRow(navigation)
	expect(labelsOf(tree)).toEqual(['Depositar', 'Extraer', 'Enviar', 'P2P', 'Pagar deuda'])
	pressByLabel(tree, 'Pagar deuda')
	expect(navigation.navigate).toHaveBeenLastCalledWith(ROUTES.SAVINGS_SCREEN, { action: 'deposit' })
})

test.each([[{ balance: 0 }], [undefined]])('sin ahorros (%p) no hay segunda fila', (savings) => {
	mockSavings = savings
	expect(labelsOf(renderRow())).toEqual(['Depositar', 'Extraer', 'Enviar', 'P2P'])
})

test('los tiles de la cuenta navegan a Add / Withdraw / Send / P2P', () => {
	const navigation = { navigate: jest.fn() }
	const tree = renderRow(navigation)
	pressByLabel(tree, 'Extraer')
	expect(navigation.navigate).toHaveBeenLastCalledWith(ROUTES.WITHDRAW)
	pressByLabel(tree, 'Enviar')
	expect(navigation.navigate).toHaveBeenLastCalledWith(ROUTES.SEND)
	pressByLabel(tree, 'P2P')
	expect(navigation.navigate).toHaveBeenLastCalledWith(ROUTES.P2P_SCREEN)
	pressByLabel(tree, 'Depositar', 0)
	expect(navigation.navigate).toHaveBeenLastCalledWith(ROUTES.ADD)
})

test('sin KYC, Extraer no navega: se atenúa y abre el KycGateModal', () => {
	mockUser = { kyc: false }
	const navigation = { navigate: jest.fn() }
	const tree = renderRow(navigation)

	// El tile se pinta atenuado (tinta terciaria en vez de primaria)
	const { createTheme } = jest.requireActual('../theme/themeTokens')
	const theme = createTheme(true)
	const extraerTile = tree.root.findAllByType('QPPressable').find((p) =>
		p.findAllByType('Text').some((t) => t.props.children === 'Extraer')
	)
	expect(extraerTile.findByType('QPIcon').props.color).toBe(theme.colors.tertiaryText)

	pressByLabel(tree, 'Extraer')
	expect(navigation.navigate).not.toHaveBeenCalled()

	const modal = tree.root.findByType('KycGateModal')
	expect(modal.props.visible).toBe(true)
	expect(modal.props.message).toMatch(/identidad verificada/)

	// Cerrar el modal lo desmonta del estado del gate
	act(() => { modal.props.onClose() })
	expect(tree.root.findByType('KycGateModal').props.visible).toBe(false)
})

test('la pill de ahorros abre Savings con la acción pre-cargada', () => {
	const navigation = { navigate: jest.fn() }
	const tree = renderRow(navigation)
	pressByLabel(tree, 'Retirar')
	expect(navigation.navigate).toHaveBeenLastCalledWith(ROUTES.SAVINGS_SCREEN, { action: 'withdraw' })
})
