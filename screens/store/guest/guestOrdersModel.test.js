/**
 * Pedidos sin cuenta recordados en el teléfono: lo ilegible no rompe, se poda solo y nunca se
 * duplica un código.
 * @jest-environment node
 */
import {
	EMPTY_GUEST_ORDERS, EXPIRED_KEEP_MS, MAX_GUEST_ORDERS, openGuestOrders, parseGuestOrders, pendingOrderFor, pruneGuestOrders,
	removeGuestOrder, serializeGuestOrders, setGuestOrderStatus, upsertGuestOrder,
} from './guestOrdersModel'

const NOW = Date.parse('2026-12-05T12:00:00Z')
const ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const codeOf = (n) => {
	const s = Array.from({ length: 12 }, (_, i) => ALPHA[(n * 7 + i * 3) % ALPHA.length]).join('')
	return `QPO-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`
}
const entry = (n, extra = {}) => ({
	code: codeOf(n), email: 'ana@example.com', source: 'topup', country: 'MX', brand: 'telcel', offerKey: `topup|MX|X${n}|5512345678`,
	description: `Recarga ${n}`, payTick: 'USDT', totalUsd: 10, createdAt: NOW - n * 1000, expiresAt: NOW + 30 * 60 * 1000, lastStatus: 'pending', ...extra,
})

test('lo vacío o ilegible es una lista vacía', () => {
	expect(parseGuestOrders(null, NOW)).toEqual(EMPTY_GUEST_ORDERS)
	expect(parseGuestOrders('{no es json', NOW)).toEqual(EMPTY_GUEST_ORDERS)
	expect(parseGuestOrders('{"orders": 3}', NOW).orders).toEqual([])
})

test('ida y vuelta por el Keychain, descartando entradas sin código válido', () => {
	const state = { orders: [entry(1), entry(2)], lastEmail: 'ana@example.com' }
	const raw = JSON.parse(serializeGuestOrders(state))
	raw.orders.push({ code: 'QPO-0000-0000-0000', email: 'x@y.co', source: 'topup', createdAt: NOW })
	raw.orders.push({ code: codeOf(9), email: 'x@y.co', source: 'rifa', createdAt: NOW })
	const parsed = parseGuestOrders(JSON.stringify(raw), NOW)
	expect(parsed.orders.map(o => o.code)).toEqual([codeOf(1), codeOf(2)])
	expect(parsed.lastEmail).toBe('ana@example.com')
})

test('guardar un pedido lo pone primero, recuerda el correo y no duplica', () => {
	let state = upsertGuestOrder(EMPTY_GUEST_ORDERS, entry(2), NOW)
	state = upsertGuestOrder(state, entry(1, { email: 'otro@example.com' }), NOW)
	state = upsertGuestOrder(state, entry(2, { lastStatus: 'processing' }), NOW)
	expect(state.orders.map(o => o.code)).toEqual([codeOf(1), codeOf(2)])
	expect(state.orders[1].lastStatus).toBe('processing')
	expect(state.lastEmail).toBe('ana@example.com')
})

test('un estado igual no cambia la referencia (no reescribe el Keychain)', () => {
	const state = upsertGuestOrder(EMPTY_GUEST_ORDERS, entry(1), NOW)
	expect(setGuestOrderStatus(state, codeOf(1), 'pending', { expiresAt: entry(1).expiresAt })).toBe(state)
	const next = setGuestOrderStatus(state, codeOf(1), 'delivered')
	expect(next).not.toBe(state)
	expect(next.orders[0].lastStatus).toBe('delivered')
	expect(removeGuestOrder(next, codeOf(5))).toBe(next)
	expect(removeGuestOrder(next, codeOf(1)).orders).toEqual([])
})

test('se olvidan los vencidos de más de 30 días; el resto se queda', () => {
	const old = entry(1, { createdAt: NOW - EXPIRED_KEEP_MS - 1, lastStatus: 'expired' })
	const delivered = entry(2, { createdAt: NOW - EXPIRED_KEEP_MS - 1, lastStatus: 'delivered' })
	expect(pruneGuestOrders([old, delivered], NOW).map(o => o.code)).toEqual([codeOf(2)])
})

test('con el tope, salen primero los terminados más viejos', () => {
	const list = Array.from({ length: MAX_GUEST_ORDERS + 2 }, (_, i) => entry(i + 1, { lastStatus: i === MAX_GUEST_ORDERS + 1 ? 'pending' : 'delivered' }))
	const kept = pruneGuestOrders(list, NOW)
	expect(kept).toHaveLength(MAX_GUEST_ORDERS)
	// El más viejo seguía sin pagar: se queda, y salen los dos terminados más viejos
	expect(kept.some(o => o.code === codeOf(MAX_GUEST_ORDERS + 2))).toBe(true)
	expect(kept.some(o => o.code === codeOf(MAX_GUEST_ORDERS + 1))).toBe(false)
})

test('pedido del mismo producto aún sin pagar y en plazo', () => {
	const state = { orders: [entry(1), entry(2, { expiresAt: NOW - 1 }), entry(3, { lastStatus: 'delivered' })], lastEmail: null }
	expect(pendingOrderFor(state, entry(1).offerKey, NOW)?.code).toBe(codeOf(1))
	expect(pendingOrderFor(state, entry(2).offerKey, NOW)).toBeNull()
	expect(pendingOrderFor(state, entry(3).offerKey, NOW)).toBeNull()
	expect(openGuestOrders(state).map(o => o.code)).toEqual([codeOf(1), codeOf(2)])
})
