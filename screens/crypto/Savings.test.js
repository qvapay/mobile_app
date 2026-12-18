/**
 * Pantalla Ahorros tras el cierre de depósitos: qué se puede hacer con saldo, en cero y con deuda.
 * @jest-environment node
 */
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
let mockUser = { kyc: true, balance: '100.00' }
jest.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }))
jest.mock('@react-native-clipboard/clipboard', () => ({ setString: jest.fn() }))
jest.mock('react-native-haptic-feedback', () => ({ trigger: jest.fn() }))
jest.mock('../../api/client', () => ({ apiClient: {} }))
jest.mock('../../api/savingApi', () => ({ savingApi: { getSummary: jest.fn(), getTransactions: jest.fn(), deposit: jest.fn(), withdraw: jest.fn() } }))
jest.mock('../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../ui/particles/QPBalance', () => 'QPBalance')
jest.mock('../../ui/particles/QPLoader', () => 'QPLoader')
jest.mock('../../ui/particles/QPNotice', () => 'QPNotice')
jest.mock('../../ui/KycGateModal', () => 'KycGateModal')
jest.mock('./SavingsOperationModal', () => 'SavingsOperationModal')
jest.mock('sonner-native', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }))

import React from 'react'
import { act, create } from 'react-test-renderer'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner-native'
import { savingApi } from '../../api/savingApi'
import { ROUTES } from '../../routes'
import Savings from './Savings'

let client
let tree
const navigation = { popTo: jest.fn() }
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })

const render = async (summary, params) => {
	savingApi.getSummary.mockResolvedValue(summary ? { success: true, data: summary } : { success: false, error: 'x', status: 404 })
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	await act(async () => {
		tree = create(<QueryClientProvider client={client}><Savings navigation={navigation} route={{ params }} /></QueryClientProvider>)
	})
	await settle()
}

const buttons = () => tree.root.findAllByType('QPButton').map(b => b.props.title)
const press = (title) => act(async () => { tree.root.findAllByType('QPButton').find(b => b.props.title === title).props.onPress() })
const modal = () => tree.root.findByType('SavingsOperationModal').props
const submit = async (amount) => {
	await act(async () => { modal().onChangeAmount(amount) })
	await act(async () => { await modal().onSubmit() })
	await settle()
}
// El mock del modal no emite los eventos nativos: se simulan como los daría iOS
const shown = () => act(async () => { modal().gate.onShow() })
const dismissed = () => act(async () => { modal().gate.onDismiss() })

beforeEach(() => {
	jest.clearAllMocks()
	mockUser = { kyc: true, balance: '100.00' }
	savingApi.getTransactions.mockResolvedValue({ success: true, data: [] })
})
afterEach(async () => {
	await act(async () => { tree.unmount() })
	client.clear()
	client.unmount()
})

test('con saldo: el aviso y una sola acción, Retirar', async () => {
	await render({ balance: 50, debtRepaymentMax: 0 })
	expect(buttons()).toEqual(['Retirar'])
	expect(tree.root.findByType('QPNotice').props).toMatchObject({ title: 'Ahorros ya no acepta depósitos', tone: 'info' })
})

test('retirar no pide KYC', async () => {
	mockUser = { kyc: false, balance: '0.00' }
	await render({ balance: 50 })
	await press('Retirar')
	expect(modal()).toMatchObject({ operation: 'withdraw', available: 50 })
	expect(modal().gate.visible).toBe(true)
	expect(tree.root.findByType('KycGateModal').props.visible).toBe(false)
})

test('retirar todo vuelve al Home cuando el modal ya se ha ido', async () => {
	await render({ balance: 50 }, { action: 'withdraw' })
	await shown()
	savingApi.withdraw.mockResolvedValue({ success: true, data: { data: { account: { balance: 0 } } } })
	savingApi.getSummary.mockResolvedValue({ success: true, data: { balance: 0 } })
	await submit('50.00')
	expect(savingApi.withdraw).toHaveBeenCalledWith(50)
	expect(navigation.popTo).not.toHaveBeenCalled()
	await dismissed()
	expect(navigation.popTo).toHaveBeenCalledWith(ROUTES.MAIN_STACK, { screen: ROUTES.HOME_SCREEN })
})

test('un retiro parcial se queda en la pantalla', async () => {
	await render({ balance: 50 }, { action: 'withdraw' })
	await shown()
	savingApi.withdraw.mockResolvedValue({ success: true, data: { data: { account: { balance: 40 } } } })
	await submit('10')
	await dismissed()
	expect(navigation.popTo).not.toHaveBeenCalled()
})

test('con deuda: Pagar deuda con tope en lo que debe, y Retirar apagado', async () => {
	await render({ balance: -12.5, debtRepaymentMax: 12.5 })
	expect(buttons()).toEqual(['Pagar deuda', 'Retirar'])
	expect(tree.root.findAllByType('QPButton')[1].props.disabled).toBe(true)
	await press('Pagar deuda')
	expect(modal()).toMatchObject({ operation: 'deposit', available: 12.5, minAmount: 1 })
	await shown()
	await submit('12.51')
	expect(savingApi.deposit).not.toHaveBeenCalled()
	savingApi.deposit.mockResolvedValue({ success: true, data: { data: { account: { balance: 0 } } } })
	await submit('12.50')
	expect(savingApi.deposit).toHaveBeenCalledWith(12.5)
	expect(toast.success).toHaveBeenCalledWith('Deuda saldada')
})

test('una deuda menor de $1 se paga entera', async () => {
	await render({ balance: -0.4, debtRepaymentMax: 0.4 }, { action: 'deposit' })
	expect(modal()).toMatchObject({ available: 0.4, minAmount: 0.4 })
	savingApi.deposit.mockResolvedValue({ success: true, data: {} })
	await submit('0.40')
	expect(savingApi.deposit).toHaveBeenCalledWith(0.4)
})

test('pagar la deuda sí pide KYC', async () => {
	mockUser = { kyc: false, balance: '100.00' }
	await render({ balance: -12.5, debtRepaymentMax: 12.5 }, { action: 'deposit' })
	expect(modal().gate.visible).toBe(false)
	expect(tree.root.findByType('KycGateModal').props.visible).toBe(true)
})

test('un rechazo por resumen viejo cierra el modal y lo relee', async () => {
	await render({ balance: -12.5, debtRepaymentMax: 12.5 }, { action: 'deposit' })
	await shown()
	savingApi.deposit.mockResolvedValue({ success: false, error: 'x', status: 400, details: { code: 'SAVINGS_DEBT_CAP', max: 5 } })
	savingApi.getSummary.mockClear()
	await submit('12.50')
	expect(toast.error).toHaveBeenCalledWith('No puedes pagar más de lo que debes')
	expect(modal().gate.visible).toBe(false)
	expect(savingApi.getSummary).toHaveBeenCalled()
})

test('la acción deposit de un enlace viejo se ignora sin deuda', async () => {
	await render({ balance: 50 }, { action: 'deposit' })
	expect(modal().gate.visible).toBe(false)
})

test('en cero: estado vacío con salida al Home', async () => {
	await render({ balance: 0 }, { action: 'withdraw' })
	expect(buttons()).toEqual(['Ir al inicio'])
	expect(modal().gate.visible).toBe(false)
	await press('Ir al inicio')
	expect(navigation.popTo).toHaveBeenCalledWith(ROUTES.MAIN_STACK, { screen: ROUTES.HOME_SCREEN })
})

test('si el resumen falla se ofrece reintentar, no «sin ahorros»', async () => {
	await render(null)
	expect(buttons()).toEqual(['Reintentar'])
})

test('el historial distingue retiros, redondeos y cargos', async () => {
	const tx = (id, type) => ({ id, type, amount: 5, createdAt: '2026-12-01T00:00:00.000Z' })
	savingApi.getTransactions.mockResolvedValue({ success: true, data: [tx('1', 'withdraw'), tx('2', 'roundup'), tx('3', 'admin_debit')] })
	await render({ balance: 50 })
	const out = JSON.stringify(tree.toJSON())
	for (const label of ['Retiro', 'Redondeo', 'Anticipo']) expect(out).toContain(`"${label}"`)
	expect(out.match(/"-","\$"/g)).toHaveLength(2)
})
