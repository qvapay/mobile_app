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

test.each(['', 'v2:'])('Solana: lo guardado por una versión anterior (%s) se conserva y se vuelve a poder paginar', async (version) => {
	mockStore.set(`@qpwallet:history:${version}solana:native:So1`, JSON.stringify(cacheOf(3)))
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

test('pasado el tope, en disco queda la copia anterior entera', async () => {
	await saveHistoryCache('bitcoin:native', 'bc1', cacheOf(HISTORY_CACHE_MAX_ITEMS))
	await saveHistoryCache('bitcoin:native', 'bc1', cacheOf(HISTORY_CACHE_MAX_ITEMS + 1))
	expect((await loadHistoryCache('bitcoin:native', 'bc1')).items).toHaveLength(HISTORY_CACHE_MAX_ITEMS)
})
