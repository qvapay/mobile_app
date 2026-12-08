/**
 * Pago y seguimiento de un pedido sin cuenta: lo que se enseña mientras espera el pago (memo
 * primero, QR, monto, cuenta atrás), «Pagar con mi wallet» solo cuando se puede, y la entrega o
 * el reembolso después.
 * @jest-environment node
 */
jest.mock('../../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../../ui/particles/QPPressable', () => 'QPPressable')
jest.mock('../../../ui/particles/QPFitText', () => 'QPFitText')
jest.mock('../../../ui/particles/QPLoader', () => 'QPLoader')
jest.mock('react-native-qrcode-styled', () => 'QRCodeStyled')
jest.mock('./GuestDeliveryView', () => 'GuestDeliveryView')
jest.mock('./GuestRefundForm', () => 'GuestRefundForm')
jest.mock('@react-navigation/native', () => ({
	useIsFocused: () => true,
	useFocusEffect: (cb) => require('react').useEffect(() => cb(), [cb]),
}))
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }))
jest.mock('react-native-haptic-feedback', () => ({ __esModule: true, default: { trigger: jest.fn() } }))
jest.mock('sonner-native', () => ({ toast: Object.assign(jest.fn(), { error: jest.fn(), success: jest.fn() }) }))
jest.mock('../../../api/guestApi', () => ({ guestApi: { getOrder: jest.fn(), getConfig: jest.fn() } }))
jest.mock('../../../hooks/useMaxBrightness', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('../../../hooks/useContentPadding', () => ({ __esModule: true, default: () => ({ paddingBottom: 0 }) }))
jest.mock('../../../wallet/WalletContext', () => ({ useWallet: jest.fn() }))
jest.mock('../../crypto/wallet/useAssetCatalog', () => ({ useAssetCatalog: () => [] }))
jest.mock('../../../wallet/assets', () => ({ findAssetForCoin: jest.fn() }))
jest.mock('../../crypto/wallet/exchangeDeposit', () => ({ readDepositSent: jest.fn() }))
jest.mock('./useGuestOrders', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('./guestQueries', () => ({ ...jest.requireActual('./guestQueries'), useGuestConfigQuery: jest.fn() }))
jest.mock('../../../theme/ThemeContext', () => {
	const { createTheme } = require('../../../theme/themeTokens')
	const theme = createTheme(true)
	return { useTheme: () => ({ theme }) }
})

import React from 'react'
import { act, create } from 'react-test-renderer'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { guestApi } from '../../../api/guestApi'
import { useWallet } from '../../../wallet/WalletContext'
import { findAssetForCoin } from '../../../wallet/assets'
import { readDepositSent } from '../../crypto/wallet/exchangeDeposit'
import useMaxBrightness from '../../../hooks/useMaxBrightness'
import useGuestOrders from './useGuestOrders'
import { useGuestConfigQuery } from './guestQueries'
import { ROUTES } from '../../../routes'
import GuestCheckout from './GuestCheckout'

const NOW = Date.parse('2026-12-05T15:00:00.000Z')
const CODE = 'QPO-ABCD-EFGH-JKMN'
const ADDRESS = 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8'
const COINS = [
	{ id: '1', tick: 'USDT', name: 'Tether', logo: 'usdt', network: 'TRON', stable: true, price: 1, coins_categories_id: null },
	{ id: '2', tick: 'USDCXLM', name: 'USDC', logo: 'usdc', network: 'XLM', stable: true, price: 1, coins_categories_id: null },
	{ id: '3', tick: 'BTCLN', name: 'Lightning', logo: 'btcln', network: 'BTC', stable: false, price: 90000, coins_categories_id: null },
]
const CREATED = {
	code: CODE,
	url: 'https://www.qvapay.com/order/x',
	description: 'Recarga Cubacel 500 CUP',
	total_usd: 5,
	pay: { tick: 'USDT', network: 'tron', address: ADDRESS, memo: null, amount: '5.000000', expires_at: '2026-12-05T15:30:00.000Z' },
}
const ORDER = {
	status: 'pending', source: 'topup', description: 'Recarga Cubacel 500 CUP', brand: 'Cubacel', country: 'CU', phone_last4: '1234',
	total_usd: 5, pay: { tick: 'USDT', amount: '5.000000', address: ADDRESS, memo: null, expires_at: '2026-12-05T15:30:00.000Z', seen: false },
	received_usd: null, refund: null, refund_reason: null, has_delivery: false, created_at: '2026-12-05T15:00:00.000Z', delivered_at: null,
}
const ENTRY = { code: CODE, email: 'ana@example.com', source: 'topup', description: 'Recarga Cubacel 500 CUP', payTick: 'USDT', totalUsd: 5 }
const WALLET_ASSET = { id: 'tron:TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', decimals: 6, kind: 'tron' }

describe('GuestCheckout', () => {
	let client
	let tree
	let navigation
	let noteStatus

	const render = async (params = {}) => {
		client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		navigation = { navigate: jest.fn(), popTo: jest.fn(), goBack: jest.fn() }
		await act(async () => {
			tree = create(<QueryClientProvider client={client}><GuestCheckout navigation={navigation} route={{ params: { code: CODE, created: CREATED, ...params } }} /></QueryClientProvider>)
		})
		await act(async () => { await jest.advanceTimersByTimeAsync(10) })
	}
	const byTestId = (id) => tree.root.findAll(node => node.props.testID === id)
	const text = () => JSON.stringify(tree.toJSON())
	const withOrder = (over = {}) => guestApi.getOrder.mockResolvedValue({ success: true, data: { ...ORDER, ...over, pay: { ...ORDER.pay, ...over.pay } } })

	beforeEach(() => {
		jest.clearAllMocks()
		jest.useFakeTimers({ now: NOW })
		noteStatus = jest.fn()
		useGuestOrders.mockReturnValue({ orders: [ENTRY], lastEmail: ENTRY.email, hydrated: true, noteStatus, save: jest.fn(), forget: jest.fn() })
		useGuestConfigQuery.mockReturnValue({ data: { coins: COINS } })
		useWallet.mockReturnValue({ hasWallet: true, isBackedUp: true, addresses: null })
		findAssetForCoin.mockReturnValue(WALLET_ASSET)
		readDepositSent.mockResolvedValue(null)
		withOrder()
	})

	afterEach(async () => {
		await act(async () => { tree.unmount() })
		client.clear()
		jest.useRealTimers()
	})

	test('esperando el pago: QR con la dirección, monto exacto, cuenta atrás y brillo al máximo', async () => {
		await render()
		expect(tree.root.findByType('QRCodeStyled').props.data).toBe(ADDRESS)
		expect(tree.root.findByType('QPFitText').props.children).toBe('5.000000 USDT')
		expect(text()).toContain('Vence en 30:00')
		expect(useMaxBrightness).toHaveBeenLastCalledWith(true)
		expect(noteStatus).toHaveBeenCalledWith(CODE, 'pending', { expiresAt: Date.parse('2026-12-05T15:30:00.000Z') })
	})

	test('pagar con la wallet: misma red y token, importe exacto y con el pedido para volver', async () => {
		await render()
		expect(findAssetForCoin).toHaveBeenCalledWith([], { tick: 'USDT', network: 'TRON' })
		act(() => { byTestId('guest-pay-wallet')[0].props.onPress() })
		expect(navigation.navigate).toHaveBeenCalledWith(ROUTES.WALLET_SEND_CONFIRM, { assetId: WALLET_ASSET.id, to: ADDRESS, amount: '5', guestOrderCode: CODE })
	})

	test('con un pago ya enviado desde la wallet no se ofrece otro', async () => {
		readDepositSent.mockResolvedValue({ uuid: `guest:${CODE}`, txid: '0xabc', at: 1, pending: false, ref: null })
		await render()
		expect(byTestId('guest-pay-wallet')).toHaveLength(0)
		expect(byTestId('guest-wallet-sent').length).toBeGreaterThan(0)
	})

	test('con memo: va primero y no se ofrece la wallet (no sabe mandarlo)', async () => {
		withOrder({ pay: { tick: 'USDCXLM', memo: '998877', address: 'GABC' } })
		await render({ created: undefined })
		expect(byTestId('guest-memo').length).toBeGreaterThan(0)
		expect(text()).toContain('998877')
		expect(byTestId('guest-pay-wallet')).toHaveLength(0)
	})

	test('Lightning: QR con lightning:, abrir en otra wallet y nunca la wallet del teléfono', async () => {
		withOrder({ pay: { tick: 'BTCLN', address: 'lnbc1invoice', amount: '0.00005000' } })
		await render({ created: undefined })
		expect(tree.root.findByType('QRCodeStyled').props.data).toBe('lightning:lnbc1invoice')
		expect(byTestId('guest-open-lightning').length).toBeGreaterThan(0)
		expect(byTestId('guest-pay-wallet')).toHaveLength(0)
	})

	test('pasado el plazo sigue enseñando la dirección: el pago aún puede entrar', async () => {
		withOrder({ pay: { expires_at: '2026-12-05T14:59:00.000Z' } })
		await render({ created: { ...CREATED, pay: { ...CREATED.pay, expires_at: '2026-12-05T14:59:00.000Z' } } })
		expect(text()).toContain('El plazo terminó. Si ya enviaste el pago, aún puede entrar.')
		expect(tree.root.findByType('QRCodeStyled').props.data).toBe(ADDRESS)
	})

	test('el pago ya se ve en la red: sin QR ni botón', async () => {
		withOrder({ pay: { seen: true } })
		await render()
		expect(tree.root.findAllByType('QRCodeStyled')).toHaveLength(0)
		expect(byTestId('guest-pay-seen').length).toBeGreaterThan(0)
		expect(byTestId('guest-pay-wallet')).toHaveLength(0)
		expect(useMaxBrightness).toHaveBeenLastCalledWith(false)
	})

	test('entregado: la entrega se pide con el correo del pedido', async () => {
		withOrder({ status: 'delivered', pay: { address: null } })
		await render({ created: undefined })
		const view = tree.root.findByType('GuestDeliveryView')
		expect(view.props).toEqual(expect.objectContaining({ code: CODE, email: ENTRY.email, source: 'topup', phoneLast4: '1234' }))
		expect(noteStatus).toHaveBeenCalledWith(CODE, 'delivered', expect.anything())
	})

	test('reembolso pendiente: el motivo y el formulario en la red con que se pagó', async () => {
		withOrder({ status: 'refund_due', refund_reason: 'underpaid', refund: { address_set: false, txid: null, usd: null }, pay: { address: null } })
		await render({ created: undefined })
		expect(text()).toContain('Llegó menos de lo pedido.')
		const form = tree.root.findByType('GuestRefundForm')
		expect(form.props).toEqual(expect.objectContaining({ code: CODE, email: ENTRY.email, network: 'tron', networkLabel: 'Tron (TRC20)', addressSet: false }))
	})
})
