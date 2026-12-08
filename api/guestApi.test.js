/**
 * Contrato de guestApi: rutas, sobre `data`, y que NINGUNA lleve el token de la sesión
 * (`anonymous`) ni encienda el velo de carga (`silent`).
 * @jest-environment node
 */
jest.mock('./client', () => ({
	apiClient: { get: jest.fn(), post: jest.fn() },
}))

import { apiClient } from './client'
import { guestApi } from './guestApi'

const ok = (data, status = 200) => ({ data, status })
const apiError = (data, status) => ({ response: { data, status } })
const GUEST = { anonymous: true, silent: true }
const CODE = 'QPO-7K2M-9XQ4-HB6T'

beforeEach(() => jest.clearAllMocks())

test('getConfig desenvuelve data', async () => {
	apiClient.get.mockResolvedValueOnce(ok({ data: { enabled: true } }))
	expect(await guestApi.getConfig()).toEqual({ success: true, data: { enabled: true }, status: 200 })
	expect(apiClient.get).toHaveBeenCalledWith('/guest/config', GUEST)
})

test('createOrder manda el pedido con la clave y el token, y devuelve el cuerpo entero', async () => {
	const created = { code: CODE, pay: { tick: 'USDT', address: 'T…', amount: '10.000000' }, duplicate: true }
	apiClient.post.mockResolvedValueOnce(ok(created, 200))
	const body = { source: 'topup', offer_id: 'X1', country: 'MX', phone_number: '+525512345678', email: 'ana@example.com', pay_tick: 'USDT' }
	const result = await guestApi.createOrder(body, { idempotency_key: 'abcdefgh12', turnstile_token: 'tok' })
	expect(result).toEqual({ success: true, data: created, status: 200 })
	expect(apiClient.post).toHaveBeenCalledWith('/guest/orders', { ...body, idempotency_key: 'abcdefgh12', turnstile_token: 'tok' }, GUEST)
})

test('un error conserva el código y sus datos', async () => {
	apiClient.post.mockRejectedValueOnce(apiError({ error: 'Tope', code: 'GUEST_DAILY_LIMIT', limit: 500, remaining: 0 }, 429))
	const result = await guestApi.createOrder({ source: 'topup' }, { idempotency_key: 'abcdefgh12', turnstile_token: 't' })
	expect(result).toEqual({ success: false, error: 'Tope', details: { error: 'Tope', code: 'GUEST_DAILY_LIMIT', limit: 500, remaining: 0 }, status: 429 })
})

test('sin respuesta no hay status', async () => {
	apiClient.post.mockRejectedValueOnce({ message: 'No se ha podido conectar con el servidor' })
	const result = await guestApi.createOrder({ source: 'topup' }, { idempotency_key: 'abcdefgh12', turnstile_token: 't' })
	expect(result).toEqual({ success: false, error: 'No se ha podido conectar con el servidor', status: undefined })
})

test('estado, entrega y reembolso por código', async () => {
	apiClient.get.mockResolvedValueOnce(ok({ data: { status: 'pending' } }))
	expect((await guestApi.getOrder(CODE)).data).toEqual({ status: 'pending' })
	expect(apiClient.get).toHaveBeenCalledWith(`/guest/orders/${CODE}`, GUEST)

	apiClient.post.mockResolvedValueOnce(ok({ data: { voucher: 'AAA' } }))
	expect((await guestApi.getDelivery(CODE, 'ana@example.com')).data).toEqual({ voucher: 'AAA' })
	expect(apiClient.post).toHaveBeenLastCalledWith(`/guest/orders/${CODE}/delivery`, { email: 'ana@example.com' }, GUEST)

	apiClient.post.mockResolvedValueOnce(ok({ data: { ok: true } }))
	expect((await guestApi.setRefundAddress(CODE, 'ana@example.com', 'TJRab')).success).toBe(true)
	expect(apiClient.post).toHaveBeenLastCalledWith(`/guest/orders/${CODE}/refund-address`, { email: 'ana@example.com', address: 'TJRab' }, GUEST)
})
