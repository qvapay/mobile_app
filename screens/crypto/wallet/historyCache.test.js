/**
 * @jest-environment node
 */
const mockStore = new Map()
jest.mock('@react-native-async-storage/async-storage', () => ({
	getItem: jest.fn(async key => mockStore.get(key) ?? null),
	setItem: jest.fn(async (key, value) => { mockStore.set(key, value) }),
	removeItem: jest.fn(async key => { mockStore.delete(key) }),
	getAllKeys: jest.fn(async () => [...mockStore.keys()]),
}))

import { HISTORY_CACHE_MAX_ITEMS } from '../../../wallet/historyMerge'
import { clearHistoryCaches, loadHistoryCache, saveHistoryCache } from './historyCache'

const cacheOf = (count) => ({ items: Array.from({ length: count }, (_, i) => ({ hash: `h${i}`, time: count - i })), olderCursor: null, complete: true, updatedAt: 1 })

beforeEach(() => { mockStore.clear() })

test('Solana: lo guardado por una versión anterior se conserva y se vuelve a poder paginar', async () => {
	mockStore.set('@qpwallet:history:solana:native:So1', JSON.stringify(cacheOf(3)))
	const cache = await loadHistoryCache('solana:native', 'So1')
	expect(cache.items).toHaveLength(3)
	expect(cache).toMatchObject({ olderCursor: 'h0', complete: false })
	// Solo una vez: lo que se guarda después es lo que se lee
	await saveHistoryCache('solana:native', 'So1', { ...cache, olderCursor: null, complete: true })
	expect(await loadHistoryCache('solana:native', 'So1')).toMatchObject({ olderCursor: null, complete: true })
	expect([...mockStore.keys()]).toHaveLength(1)
	await clearHistoryCaches(['So1'])
	expect(mockStore.size).toBe(0)
})

test('pasado el tope, el disco sigue actualizándose con lo más nuevo', async () => {
	await saveHistoryCache('bitcoin:native', 'bc1', cacheOf(HISTORY_CACHE_MAX_ITEMS))
	const grown = cacheOf(HISTORY_CACHE_MAX_ITEMS + 1)
	grown.items[0] = { hash: 'newer', time: HISTORY_CACHE_MAX_ITEMS + 2 }
	grown.olderCursor = grown.items[grown.items.length - 1].hash
	await saveHistoryCache('bitcoin:native', 'bc1', grown)
	const saved = await loadHistoryCache('bitcoin:native', 'bc1')
	expect(saved.items).toHaveLength(HISTORY_CACHE_MAX_ITEMS)
	expect(saved.items[0].hash).toBe('newer')
	expect(saved.olderCursor).toBe(saved.items[saved.items.length - 1].hash)
})
