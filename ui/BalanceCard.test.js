/**
 * Render tests for the Home balance hero — node environment with theme and
 * settings mocked (see keypadAmount.test.js for why).
 * @jest-environment node
 */
jest.mock('../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../settings/SettingsContext', () => ({ useSettings: jest.fn() }))
jest.mock('./particles/QPBalance', () => 'QPBalance')

import React from 'react'
import { act, create } from 'react-test-renderer'
import { useSettings } from '../settings/SettingsContext'
import BalanceCard from './BalanceCard'
import BalanceHero from './BalanceHero'
import BalancePagerDots from './BalancePagerDots'

const getSetting = jest.fn()
const updateSetting = jest.fn()

const renderCard = async (props = {}) => {
	let tree
	await act(async () => { tree = create(<BalanceCard balance={'balance' in props ? props.balance : '123.45'} />) })
	return tree
}

beforeEach(() => {
	jest.clearAllMocks()
	getSetting.mockReturnValue(true)
	updateSetting.mockResolvedValue({ success: true })
	useSettings.mockReturnValue({ getSetting, updateSetting })
})

test('shows the main balance, and nothing else', async () => {
	const tree = await renderCard()
	const balances = tree.root.findAllByType('QPBalance')
	// El héroe recibe el importe CRUDO: formatea y rueda los dígitos él mismo
	expect(balances).toHaveLength(1)
	expect(balances[0].props.amount).toBe(123.45)
	// Una sola página: la fila de puntos queda reservada, sin puntos
	expect(tree.root.findAllByType(BalanceHero)).toHaveLength(1)
	expect(tree.root.findByType(BalancePagerDots).props.count).toBe(1)
})

test('a missing balance paints zero', async () => {
	const tree = await renderCard({ balance: null })
	expect(tree.root.findByType(BalanceHero).props.amount).toBe(0)
})

test('respects the persisted privacy.showBalance=false with length-matched asterisks', async () => {
	getSetting.mockReturnValue(false)
	const tree = await renderCard({ balance: '1234.56' })
	expect(tree.root.findAllByType('QPBalance')).toHaveLength(0)
	expect(JSON.stringify(tree.toJSON())).toContain('*'.repeat(7))
})

test('tapping the balance toggles visibility and persists it', async () => {
	const tree = await renderCard()
	await act(async () => { tree.root.findByType(BalanceHero).props.onPress() })
	expect(tree.root.findAllByType('QPBalance')).toHaveLength(0) // hidden now
	expect(updateSetting).toHaveBeenCalledWith('privacy', 'showBalance', false)
})
