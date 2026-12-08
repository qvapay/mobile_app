/**
 * Creación del pedido sin cuenta: clave estable, reintento silencioso sin respuesta, un solo
 * captcha nuevo y nada de clave nueva hasta un 2xx.
 * @jest-environment node
 */
import { runGuestOrder, GUEST_ORDER_SCOPE } from './guestOrderFlow'
import { idempotencyKeyFor, resetIdempotencyKeys } from '../../../helpers/idempotency'

const BODY = { source: 'topup', offer_id: 'o1', country: 'MX', phone_number: '+5215512345678', email: 'a@b.com', pay_tick: 'USDT', lang: 'es' }
const CREATED = { code: 'QPO-7K2M-9XQ4-HB6T', url: 'u', description: 'Telcel', total_usd: 10, pay: { tick: 'USDT', network: 'tron', address: 'T1', memo: null, amount: '10.000000', expires_at: '2026-12-05T12:30:00Z' } }
const ok = (data = CREATED, status = 201) => ({ success: true, data, status })
const fail = (code, status = 400) => ({ success: false, error: 'x', details: { code }, status })
const noAnswer = { success: false, error: 'red' }

const tokens = (...list) => {
	const queue = [...list]
	return jest.fn(async () => (queue.length ? queue.shift() : null))
}

beforeEach(() => resetIdempotencyKeys())

test('crea el pedido con la clave de sus datos y el token del captcha', async () => {
	const createOrder = jest.fn(async () => ok())
	const out = await runGuestOrder(BODY, { createOrder, requestToken: tokens('t1'), delaysMs: [] })
	expect(out).toEqual({ kind: 'created', order: CREATED, duplicate: false })
	const [body, auth] = createOrder.mock.calls[0]
	expect(body).toBe(BODY)
	expect(auth.turnstile_token).toBe('t1')
	expect(auth.idempotency_key).toMatch(/^[A-Za-z0-9_-]{8,64}$/)
	// Tras el 2xx la clave se suelta: el mismo pedido otra vez es otro pedido
	expect(idempotencyKeyFor(GUEST_ORDER_SCOPE, BODY)).not.toBe(auth.idempotency_key)
})

test('cerrar el captcha no manda nada', async () => {
	const createOrder = jest.fn()
	const out = await runGuestOrder(BODY, { createOrder, requestToken: tokens(), delaysMs: [] })
	expect(out).toEqual({ kind: 'cancelled' })
	expect(createOrder).not.toHaveBeenCalled()
})

test('sin respuesta repite con la MISMA clave y el MISMO token, y acepta el duplicate', async () => {
	const createOrder = jest.fn()
		.mockResolvedValueOnce(noAnswer)
		.mockResolvedValueOnce(ok({ ...CREATED, duplicate: true }, 200))
	const onRetry = jest.fn()
	const out = await runGuestOrder(BODY, { createOrder, requestToken: tokens('t1'), delaysMs: [0], onRetry })
	expect(out.kind).toBe('created')
	expect(out.duplicate).toBe(true)
	expect(onRetry).toHaveBeenCalledWith(1)
	const [first, second] = createOrder.mock.calls.map(c => c[1])
	expect(second).toEqual(first)
})

test('sin respuesta tras los reintentos: «no sabemos» y la clave se conserva', async () => {
	const createOrder = jest.fn(async () => noAnswer)
	const out = await runGuestOrder(BODY, { createOrder, requestToken: tokens('t1'), delaysMs: [0, 0] })
	expect(out.kind).toBe('failed')
	expect(out.error.action).toBe('unknown')
	expect(out.error.messageKey).toBe('store.guest.errors.noAnswer')
	expect(createOrder).toHaveBeenCalledTimes(3)
	// El siguiente toque repite el mismo pedido con la misma clave
	expect(idempotencyKeyFor(GUEST_ORDER_SCOPE, BODY)).toBe(createOrder.mock.calls[0][1].idempotency_key)
})

test('CAPTCHA_FAILED pide un token nuevo una sola vez, con la misma clave', async () => {
	const createOrder = jest.fn()
		.mockResolvedValueOnce(fail('CAPTCHA_FAILED'))
		.mockResolvedValueOnce(ok())
	const requestToken = tokens('t1', 't2')
	const out = await runGuestOrder(BODY, { createOrder, requestToken, delaysMs: [] })
	expect(out.kind).toBe('created')
	expect(requestToken).toHaveBeenCalledTimes(2)
	const [a, b] = createOrder.mock.calls.map(c => c[1])
	expect(b.turnstile_token).toBe('t2')
	expect(b.idempotency_key).toBe(a.idempotency_key)
})

test('un segundo CAPTCHA_FAILED se devuelve como error', async () => {
	const createOrder = jest.fn(async () => fail('CAPTCHA_FAILED'))
	const out = await runGuestOrder(BODY, { createOrder, requestToken: tokens('t1', 't2', 't3'), delaysMs: [] })
	expect(out.kind).toBe('failed')
	expect(out.error.code).toBe('CAPTCHA_FAILED')
	expect(createOrder).toHaveBeenCalledTimes(2)
})

test('cerrar el segundo captcha cancela', async () => {
	const createOrder = jest.fn(async () => fail('CAPTCHA_FAILED'))
	const out = await runGuestOrder(BODY, { createOrder, requestToken: tokens('t1'), delaysMs: [] })
	expect(out).toEqual({ kind: 'cancelled' })
})

test('un error del servidor llega clasificado y sin reintentos', async () => {
	const createOrder = jest.fn(async () => ({ success: false, error: 'tope', details: { code: 'GUEST_ORDER_LIMIT', limit: 200 }, status: 400 }))
	const out = await runGuestOrder(BODY, { createOrder, requestToken: tokens('t1'), delaysMs: [0] })
	expect(out.kind).toBe('failed')
	expect(out.error).toMatchObject({ code: 'GUEST_ORDER_LIMIT', action: 'notice', limit: 200 })
	expect(createOrder).toHaveBeenCalledTimes(1)
})

test('un 2xx sin pedido no se celebra', async () => {
	const createOrder = jest.fn(async () => ok({}, 200))
	const out = await runGuestOrder(BODY, { createOrder, requestToken: tokens('t1'), delaysMs: [] })
	expect(out.kind).toBe('failed')
	expect(out.error.action).toBe('unknown')
})
