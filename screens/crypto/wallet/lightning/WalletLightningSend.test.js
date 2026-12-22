/**
 * Pagar con el saldo justo: el servidor aparta el importe y la comisión máxima de la ruta, así
 * que «me llega para el importe» no basta. Antes se podía confirmar y fallaba después del PIN.
 * @jest-environment node
 */
jest.mock('../../../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('sonner-native', () => ({ toast: { error: jest.fn(), success: jest.fn() } }))
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { getString: jest.fn() } }))
jest.mock('../walletQueries', () => ({ usePriceMap: () => ({ BTC: 100_000 }) }))
jest.mock('./lightningQueries', () => ({ useLightningOverview: jest.fn() }))
jest.mock('./useLightningActions', () => ({ useLightningActions: jest.fn() }))
jest.mock('../components/WalletAuthModal', () => 'WalletAuthModal')
jest.mock('../../../../ui/QPKeyboardView', () => {
	const { createElement } = jest.requireActual('react')
	return { __esModule: true, default: ({ children, actions }) => createElement('QPKeyboardView', null, children, actions) }
})
jest.mock('../../../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../../../ui/particles/QPCard', () => 'QPCard')
jest.mock('../../../../ui/particles/QPInput', () => 'QPInput')
jest.mock('../../../../ui/particles/QPKeyValueRow', () => 'QPKeyValueRow')
jest.mock('../../../../ui/particles/QPNotice', () => 'QPNotice')
jest.mock('../../../../ui/particles/QPResultHero', () => 'QPResultHero')

import React from 'react'
import { Keyboard } from 'react-native'
import { act, create } from 'react-test-renderer'
import { useLightningOverview } from './lightningQueries'
import { useLightningActions } from './useLightningActions'
import WalletLightningSend from './WalletLightningSend'

const INVOICE = { kind: 'bolt11', amount_sat: 1500, min_sat: null, max_sat: null, description: 'Café', expires_at: null, internal: false, max_fee_sat: 15 }
const ADDRESS = { kind: 'lnaddress', amount_sat: null, min_sat: 1, max_sat: 1_000_000, description: null, expires_at: null, internal: false, max_fee_sat: 10_000 }
// De un nodo inventado (scripts/ln-test-bolt11.mjs): nadie puede pagarla
const BOLT11 = 'lnbc15u1p45n5sqsp50007t8fntqj8dry9chxvg7qfegk4esahcvxvu6knxs2vh25gslaspp5qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqdqggdskdsafxqrrsscqpj9qrsgqh5rn4t5420s0eqc9d5v9jlte9z7ctlt26fzyvm0hmt869ffqtk4zzjzdg6lu6s0yupvu0whn7sh5y3sf4hl7k26urttfk3e0wv33fmsq94dg0e'
const pay = jest.fn(async () => ({ success: false, error: 'x', status: 400, details: { code: 'LN_ROUTE_FAILED' } }))

let tree
const byId = (id) => tree.root.findAll(node => typeof node.type === 'string' && node.props.testID === id)[0]
const type = (id, text) => act(async () => { byId(id).props.onChangeText(text) })
const row = (label) => tree.root.findAll(node => node.type === 'QPKeyValueRow' && node.props.label === label)[0]?.props.value
const open = async ({ balance, decoded, input }) => {
	useLightningOverview.mockReturnValue({ state: { balance_sat: balance, limits: { min_sendable_sat: 1, max_sendable_sat: 1_000_000 } } })
	useLightningActions.mockReturnValue({ decode: jest.fn(async () => ({ success: true, status: 200, data: decoded })), pay })
	await act(async () => { tree = create(<WalletLightningSend navigation={{}} route={{ params: { input } }} />) })
	await act(async () => { await jest.advanceTimersByTimeAsync(500) })
}

beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks() })
afterEach(async () => { await act(async () => { tree.unmount() }); jest.useRealTimers() })

test('factura: con el importe pero sin margen para la comisión no se confirma, y dice cuánto hace falta', async () => {
	await open({ balance: 1514, decoded: INVOICE, input: BOLT11 })
	expect(byId('ln-pay').props.disabled).toBe(true)
	expect(byId('ln-send-over-balance').props.title).toMatch(/comisión máxima necesitas 1\D?515 sats/)
})

test('factura: con importe + comisión máxima justos se puede pagar, y enseña el tope', async () => {
	await open({ balance: 1515, decoded: INVOICE, input: BOLT11 })
	expect(byId('ln-pay').props.disabled).toBe(false)
	expect(byId('ln-send-over-balance')).toBeUndefined()
	expect(row('Comisión')).toBe('Hasta 15 sats')
})

test('por encima del saldo el mensaje es el de siempre', async () => {
	await open({ balance: 100, decoded: INVOICE, input: BOLT11 })
	expect(byId('ln-send-over-balance').props.title).toBe('No tienes saldo suficiente')
})

test('dirección: el tope del servidor es el de su máximo y no bloquea un pago pequeño', async () => {
	await open({ balance: 1100, decoded: ADDRESS, input: 'ana@example.com' })
	expect(row('Comisión')).toBe('Según el monto')
	await type('ln-send-amount', '1000')
	expect(byId('ln-pay').props.disabled).toBe(false)
	expect(row('Comisión')).toBe('Hasta 10 sats')
	await type('ln-send-amount', '1095')
	expect(byId('ln-pay').props.disabled).toBe(true)
})

test('dentro de QvaPay se puede gastar todo', async () => {
	await open({ balance: 1500, decoded: { ...ADDRESS, internal: true, max_fee_sat: 0 }, input: 'ana@qvpay.me' })
	await type('ln-send-amount', '1500')
	expect(byId('ln-pay').props.disabled).toBe(false)
	expect(row('Destino')).toBe('ana@qvpay.me')
})

test('una LNURL se recorta aunque el servidor la llame `lnaddress`', async () => {
	const lnurl = 'lnurl1dp68gurn8ghj7ampd3kx2ar0veekzar0wd5xjtnrdakj7tnhv4kxctttdehhwm30d3h82unvwqhkxctwd9ek2mr0v4k8qsnzdaskcvek'
	await open({ balance: 5000, decoded: ADDRESS, input: lnurl })
	expect(row('Destino').length).toBeLessThan(30)
})

test('suelta el campo antes de pedir el PIN: si no, el teclado vuelve y tapa el botón de abajo', async () => {
	const dismiss = jest.spyOn(Keyboard, 'dismiss')
	await open({ balance: 1515, decoded: INVOICE, input: BOLT11 })
	const modal = () => tree.root.findByType('WalletAuthModal').props.visible
	expect(modal()).toBe(false)
	dismiss.mockClear()
	await act(async () => { byId('ln-pay').props.onPress() })
	expect(dismiss).toHaveBeenCalledTimes(1)
	expect(modal()).toBe(true)
	dismiss.mockRestore()
})

test('una factura con importe cierra el teclado, que tapaba la comisión; una dirección no: falta el importe', async () => {
	const dismiss = jest.spyOn(Keyboard, 'dismiss')
	await open({ balance: 1100, decoded: ADDRESS, input: 'ana@example.com' })
	expect(dismiss).not.toHaveBeenCalled()
	await act(async () => { tree.unmount() })
	await open({ balance: 1515, decoded: INVOICE, input: BOLT11 })
	expect(dismiss).toHaveBeenCalledTimes(1)
	dismiss.mockRestore()
})
