/**
 * «Pagar con mi wallet» un pedido sin cuenta: solo se firma si no salió ningún pago desde este
 * teléfono y el pedido sigue esperándolo, a esa dirección y sin memo. Lo que no se pueda
 * comprobar es «no».
 * @jest-environment node
 */
jest.mock('../../../api/guestApi', () => ({ guestApi: { getOrder: jest.fn() } }))
jest.mock('../../crypto/wallet/exchangeDeposit', () => ({ readDepositSent: jest.fn() }))
jest.mock('../../crypto/wallet/depositGuard', () => ({ settleDepositNote: jest.fn() }))

import { checkGuestDeposit, guestDepositKey } from './guestDepositGuard'

const ADDRESS = 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8'
const order = (over = {}) => ({ status: 'pending', pay: { tick: 'USDT', amount: '5.000000', address: ADDRESS, memo: null, expires_at: null, seen: false }, ...over })
const deps = (over = {}) => ({
	readNote: jest.fn(async () => null),
	settle: jest.fn(async note => note),
	fetchOrder: jest.fn(async () => order()),
	...over,
})
const expected = { to: ADDRESS, kind: 'tron' }

test('la nota va por pedido', () => {
	expect(guestDepositKey('QPO-ABCD-EFGH-JKMN')).toBe('guest:QPO-ABCD-EFGH-JKMN')
})

test('sin pago previo y con el pedido esperando a esa dirección: adelante', async () => {
	const d = deps()
	expect(await checkGuestDeposit('QPO-1', expected, d)).toEqual({ allowed: true })
	expect(d.readNote).toHaveBeenCalledWith('guest:QPO-1')
})

test('ya salió un pago desde esta wallet (o pudo salir y la cadena aún no lo sabe): no', async () => {
	const note = { uuid: 'guest:QPO-1', txid: '0xabc', at: 1, pending: false, ref: null }
	expect(await checkGuestDeposit('QPO-1', expected, deps({ readNote: jest.fn(async () => note) }))).toEqual({ allowed: false, reason: 'sent', txid: '0xabc' })
	const maybe = { ...note, pending: true, ref: { kind: 'tron' } }
	expect(await checkGuestDeposit('QPO-1', expected, deps({ readNote: jest.fn(async () => maybe) }))).toEqual({ allowed: false, reason: 'sent', txid: '0xabc' })
})

test('un «quizá» que la cadena descarta deja pagar', async () => {
	const maybe = { uuid: 'guest:QPO-1', txid: '0xabc', at: 1, pending: true, ref: { kind: 'tron' } }
	expect(await checkGuestDeposit('QPO-1', expected, deps({ readNote: jest.fn(async () => maybe), settle: jest.fn(async () => null) }))).toEqual({ allowed: true })
})

test('el pedido ya no espera el pago, o el pago ya se ve en la red: no', async () => {
	expect(await checkGuestDeposit('QPO-1', expected, deps({ fetchOrder: jest.fn(async () => order({ status: 'processing' })) }))).toEqual({ allowed: false, reason: 'closed' })
	expect(await checkGuestDeposit('QPO-1', expected, deps({ fetchOrder: jest.fn(async () => order({ pay: { ...order().pay, seen: true } })) }))).toEqual({ allowed: false, reason: 'closed' })
})

test('otra dirección, o un memo que la wallet no sabe mandar: no', async () => {
	expect(await checkGuestDeposit('QPO-1', { to: 'TXYZ', kind: 'tron' }, deps())).toEqual({ allowed: false, reason: 'foreign' })
	expect(await checkGuestDeposit('QPO-1', expected, deps({ fetchOrder: jest.fn(async () => order({ pay: { ...order().pay, memo: '123' } })) }))).toEqual({ allowed: false, reason: 'foreign' })
})

test('lo que no se puede comprobar es «no»', async () => {
	expect(await checkGuestDeposit('QPO-1', expected, deps({ readNote: jest.fn(async () => { throw new Error('disco') }) }))).toEqual({ allowed: false, reason: 'unknown' })
	expect(await checkGuestDeposit('QPO-1', expected, deps({ fetchOrder: jest.fn(async () => null) }))).toEqual({ allowed: false, reason: 'unknown' })
	expect(await checkGuestDeposit('QPO-1', expected, deps({ fetchOrder: jest.fn(async () => { throw new Error('red') }) }))).toEqual({ allowed: false, reason: 'unknown' })
})
