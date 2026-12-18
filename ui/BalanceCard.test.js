/**
 * Render tests for the Home balance hero (paged main/savings balance) — node
 * environment with theme, settings and savingApi mocked
 * (see keypadAmount.test.js for why).
 * @jest-environment node
 */
jest.mock('../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../settings/SettingsContext', () => ({ useSettings: jest.fn() }))
jest.mock('../api/savingApi', () => ({ savingApi: { getSummary: jest.fn() } }))
jest.mock('./particles/QPBalance', () => 'QPBalance')

import React from 'react'
import { act, create } from 'react-test-renderer'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useSettings } from '../settings/SettingsContext'
import { savingApi } from '../api/savingApi'
import BalanceCard from './BalanceCard'
import BalanceHero from './BalanceHero'
import BalancePagerDots from './BalancePagerDots'

const getSetting = jest.fn()
const updateSetting = jest.fn()

// Se guardan para desmontarlos: un QueryClient vivo deja temporizadores de
// recolección abiertos y jest no llega a cerrar el proceso
let clients = []

const renderCard = async (props = {}) => {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	})
	clients.push(client)
	let tree
	await act(async () => {
		tree = create(
			<QueryClientProvider client={client}>
				<BalanceCard balance={props.balance ?? '123.45'} navigation={props.navigation} pageProgress={props.pageProgress} />
			</QueryClientProvider>
		)
	})
	// React Query notifica vía notifyManager (setTimeout): dejar correr un
	// temporizador real para que el resumen de ahorros aterrice
	await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
	return tree
}

// Las páginas del pager son héroes compartidos (BalanceHero): se buscan por tipo
const pages = (tree) => tree.root.findAllByType(BalanceHero)

afterEach(() => {
	for (const client of clients) {
		client.clear()
		client.unmount()
	}
	clients = []
})

beforeEach(() => {
	jest.clearAllMocks()
	getSetting.mockReturnValue(true)
	updateSetting.mockResolvedValue({ success: true })
	useSettings.mockReturnValue({ getSetting, updateSetting })
	savingApi.getSummary.mockResolvedValue({ success: true, data: { balance: 50, currentRate: 4.2 } })
})

test('shows the main balance and the fetched savings balance with its APY', async () => {
	const tree = await renderCard()
	const balances = tree.root.findAllByType('QPBalance')
	// El héroe recibe el importe CRUDO: formatea y rueda los dígitos él mismo
	expect(balances[0].props.amount).toBe(123.45)
	expect(balances[1].props.amount).toBe(50)
	expect(JSON.stringify(tree.toJSON())).toContain('"4.2"') // rendered next to the % sign
})

test('keeps the default 3.75% APY when the summary brings no rate', async () => {
	savingApi.getSummary.mockResolvedValue({ success: true, data: { balance: 10 } })
	const tree = await renderCard()
	expect(JSON.stringify(tree.toJSON())).toContain('"3.75"')
})

test('respects the persisted privacy.showBalance=false with length-matched asterisks', async () => {
	getSetting.mockReturnValue(false)
	const tree = await renderCard({ balance: '1234.56' })
	expect(tree.root.findAllByType('QPBalance')).toHaveLength(0)
	expect(JSON.stringify(tree.toJSON())).toContain('*'.repeat(7))
})

test('tapping the main balance toggles visibility and persists it', async () => {
	const tree = await renderCard()
	await act(async () => { pages(tree)[0].props.onPress() })
	expect(tree.root.findAllByType('QPBalance')).toHaveLength(0) // hidden now
	expect(updateSetting).toHaveBeenCalledWith('privacy', 'showBalance', false)
})

test('tapping the savings page navigates to the Savings screen', async () => {
	const navigation = { navigate: jest.fn() }
	const tree = await renderCard({ navigation })
	await act(async () => { pages(tree)[1].props.onPress() })
	expect(navigation.navigate).toHaveBeenCalledWith('Savings')
})

// Ahorros ya no admite depósitos: sin saldo ni deuda, el Home es solo la cuenta
const dots = (tree) => tree.root.findByType(BalancePagerDots).props

test.each([
	['a zero balance', { success: true, data: { balance: 0 } }],
	['a failed fetch', { success: false, error: 'x', status: 404 }],
])('%s leaves a single page without dots', async (_name, response) => {
	savingApi.getSummary.mockResolvedValue(response)
	const tree = await renderCard()
	expect(pages(tree)).toHaveLength(1)
	expect(dots(tree).count).toBe(1)
})

test('while the summary loads there is no savings page', async () => {
	savingApi.getSummary.mockReturnValue(new Promise(() => {}))
	const tree = await renderCard()
	expect(pages(tree)).toHaveLength(1)
})

test('a debt keeps the savings page', async () => {
	savingApi.getSummary.mockResolvedValue({ success: true, data: { balance: -12.5, debtRepaymentMax: 12.5 } })
	const tree = await renderCard()
	expect(pages(tree)[1].props.amount).toBe(-12.5)
	expect(dots(tree).count).toBe(2)
})

test('emptying savings drops the page and takes the pager back to the account', async () => {
	const pageProgress = { value: 1 }
	const tree = await renderCard({ pageProgress })
	expect(pages(tree)).toHaveLength(2)
	savingApi.getSummary.mockResolvedValue({ success: true, data: { balance: 0 } })
	await act(async () => { await clients[0].invalidateQueries({ queryKey: ['savings'] }) })
	await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
	expect(pages(tree)).toHaveLength(1)
	expect(pageProgress.value).toBe(0)
	expect(dots(tree)).toMatchObject({ count: 1, activeIndex: 0 })
})
