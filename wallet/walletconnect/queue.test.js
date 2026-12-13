/**
 * La cola de solicitudes: una a la vez, y la que el usuario mira no cambia bajo su dedo.
 * @jest-environment node
 */
import { EMPTY_QUEUE, itemKey, nextExpiry, queueHead, queueReducer } from './queue'

const item = (id, over = {}) => ({ key: itemKey('request', id), kind: 'request', topic: 't1', expiresAt: null, payload: { id }, ...over })
const run = (...actions) => actions.reduce(queueReducer, EMPTY_QUEUE)
const keys = (state) => state.items.map(entry => `${entry.key}:${entry.status}`)

test('entra por orden y sin repetir', () => {
	const state = run({ type: 'enqueue', item: item(1) }, { type: 'enqueue', item: item(2) }, { type: 'enqueue', item: item(1) })
	expect(keys(state)).toEqual(['request:1:pending', 'request:2:pending'])
	expect(queueHead(state).payload).toEqual({ id: 1 })
})

test('una propuesta y una solicitud con el mismo número no chocan', () => {
	const state = run({ type: 'enqueue', item: item(7) }, { type: 'enqueue', item: item(7, { key: itemKey('proposal', 7), kind: 'proposal' }) })
	expect(state.items).toHaveLength(2)
})

test('la cabeza caducada se queda hasta que el usuario la cierra', () => {
	let state = run({ type: 'enqueue', item: item(1, { expiresAt: 1000 }) }, { type: 'enqueue', item: item(2) }, { type: 'tick', now: 1000 })
	expect(keys(state)).toEqual(['request:1:expired', 'request:2:pending'])
	// La siguiente no pasa a la cabeza sola
	expect(queueHead(state).key).toBe('request:1')
	state = queueReducer(state, { type: 'settle', key: 'request:1' })
	expect(keys(state)).toEqual(['request:2:pending'])
})

test('lo que caduca sin llegar a la cabeza se va en silencio', () => {
	const state = run({ type: 'enqueue', item: item(1) }, { type: 'enqueue', item: item(2, { expiresAt: 500 }) }, { type: 'enqueue', item: item(3) }, { type: 'tick', now: 600 })
	expect(keys(state)).toEqual(['request:1:pending', 'request:3:pending'])
})

test('la dApp se desconecta: lo suyo queda sin dueño', () => {
	const state = run({ type: 'enqueue', item: item(1) }, { type: 'enqueue', item: item(2, { topic: 't2' }) }, { type: 'enqueue', item: item(3) }, { type: 'topic-gone', topic: 't1' })
	expect(keys(state)).toEqual(['request:1:gone', 'request:2:pending'])
})

test('al cerrar la cabeza no aparece una terminada que venía detrás', () => {
	let state = run({ type: 'enqueue', item: item(1) }, { type: 'enqueue', item: item(2, { topic: 't2' }) })
	state = queueReducer(state, { type: 'topic-gone', topic: 't1' })
	state = queueReducer(state, { type: 'expire', key: 'request:2' })
	// La 2 caducó detrás de una cabeza ya terminada: se fue
	expect(keys(state)).toEqual(['request:1:gone'])
	expect(queueReducer(state, { type: 'settle', key: 'request:1' }).items).toEqual([])
})

test('lo terminado no vuelve a pendiente ni cambia de estado', () => {
	const state = run({ type: 'enqueue', item: item(1, { expiresAt: 10 }) }, { type: 'tick', now: 10 }, { type: 'topic-gone', topic: 't1' })
	expect(keys(state)).toEqual(['request:1:expired'])
})

test('sin cambios devuelve el mismo estado (no repinta)', () => {
	const state = run({ type: 'enqueue', item: item(1) })
	expect(queueReducer(state, { type: 'tick', now: 5 })).toBe(state)
	expect(queueReducer(state, { type: 'settle', key: 'request:9' })).toBe(state)
	expect(queueReducer(state, { type: 'enqueue', item: item(1) })).toBe(state)
	expect(queueReducer(EMPTY_QUEUE, { type: 'clear' })).toBe(EMPTY_QUEUE)
})

test('el próximo vencimiento, solo de lo pendiente', () => {
	const state = run({ type: 'enqueue', item: item(1, { expiresAt: 900 }) }, { type: 'enqueue', item: item(2, { expiresAt: 300 }) }, { type: 'enqueue', item: item(3) })
	expect(nextExpiry(state)).toBe(300)
	expect(nextExpiry(queueReducer(state, { type: 'tick', now: 950 }))).toBeNull()
	expect(nextExpiry(EMPTY_QUEUE)).toBeNull()
})
