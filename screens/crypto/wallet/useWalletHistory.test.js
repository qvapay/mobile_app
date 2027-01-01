/**
 * La actividad de un activo nunca se queda muda: o hay movimientos, o carga, o error. Con los
 * hooks reales de la pantalla y una wallet de clave privada (solo tiene la dirección de su red).
 * @jest-environment node
 */
const mockStore = new Map()
jest.mock('@react-native-async-storage/async-storage', () => ({
	getItem: jest.fn(async key => mockStore.get(key) ?? null),
	setItem: jest.fn(async (key, value) => { mockStore.set(key, value) }),
	removeItem: jest.fn(async key => { mockStore.delete(key) }),
	getAllKeys: jest.fn(async () => [...mockStore.keys()]),
}))
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }))
const mockAddresses = { evm: '', tron: '', btc: '', stx: '', sol: '11111111111111111111111111111111' }
jest.mock('../../../wallet/WalletContext', () => ({ useWallet: () => ({ addresses: mockAddresses }) }))
jest.mock('../../../settings/SettingsContext', () => ({ useSettings: () => ({ getSetting: (_c, _k, d) => d, updateSetting: jest.fn() }) }))
jest.mock('../../../api/client', () => ({ apiClient: {} }))
jest.mock('../../../api/walletApi', () => ({ walletApi: { getHistory: jest.fn() } }))
jest.mock('../../../api/coinsApi', () => ({ __esModule: true, default: { index: jest.fn() } }))

import React, { useMemo } from 'react'
import { act, create } from 'react-test-renderer'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { walletApi } from '../../../api/walletApi'
import coinsApi from '../../../api/coinsApi'
import { useWalletAssets, useWalletHistory } from './walletQueries'

const TX = { hash: 'h1', time: 1, direction: 'in', from: 'a', to: 'So1', amount: '1', symbol: 'SOL', contract: null, fee: null, status: 'confirmed' }
const HISTORY = { success: true, data: { items: [TX], next_cursor: null } }
const COINS = { success: true, data: [{ tick: 'SOL', price: '58' }] }
const FAILED = { success: false, status: 400, error: 'x' }
const never = () => new Promise(() => {})

let client, tree, last, renders
const Probe = () => {
	// Un bucle de renders no lo corta el tope de React (pasa por promesas): sin esto colgaría jest
	if (++renders > 100) throw new Error('bucle de renders')
	const { all } = useWalletAssets()
	const asset = useMemo(() => all.find(a => a.id === 'solana:native'), [all])
	last = useWalletHistory(asset)
	return null
}
const render = async () => {
	renders = 0
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	await act(async () => { tree = create(<QueryClientProvider client={client}><Probe /></QueryClientProvider>) })
	await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })
}

beforeEach(() => { mockStore.clear(); global.fetch = jest.fn(never) })
afterEach(() => {
	onlineManager.setOnline(true)
	act(() => { tree.unmount() })
	client.clear()
	client.unmount()
})

test.each([['falla', async () => FAILED], ['no contesta', never]])('si el catálogo de monedas %s, el historial se pinta igual', async (_name, coins) => {
	coinsApi.index.mockImplementation(coins)
	walletApi.getHistory.mockResolvedValue(HISTORY)
	await render()
	expect(last).toMatchObject({ items: [TX], isReady: true, isInitialLoading: false, isError: false })
	expect(walletApi.getHistory).toHaveBeenLastCalledWith(expect.objectContaining({ chain: 'solana', asset: 'native', address: mockAddresses.sol }))
})

test('mientras el historial no llega se ve que está cargando', async () => {
	coinsApi.index.mockImplementation(never)
	walletApi.getHistory.mockImplementation(never)
	await render()
	expect(last).toMatchObject({ items: [], isReady: false, isInitialLoading: true, isError: false })
})

test('con la consulta en pausa también', async () => {
	onlineManager.setOnline(false)
	await render()
	expect(last).toMatchObject({ items: [], isReady: false, isSyncing: false, isInitialLoading: true })
})

test('si falla, error y no carga eterna', async () => {
	coinsApi.index.mockResolvedValue(COINS)
	walletApi.getHistory.mockResolvedValue(FAILED)
	await render()
	expect(last).toMatchObject({ items: [], isInitialLoading: false, isError: true })
})

test('al cargar más se saltan las páginas sin nada nuevo, y un fallo no cierra la lista', async () => {
	const older = n => ({ ...TX, hash: `o${n}`, time: -n })
	const page = (items, next_cursor) => ({ success: true, data: { items, next_cursor } })
	coinsApi.index.mockResolvedValue(COINS)
	walletApi.getHistory.mockImplementation(async ({ cursor }) => ({
		null: page(Array.from({ length: 10 }, (_, i) => ({ ...TX, hash: `n${i}`, time: 100 - i })), 'p2'),
		p2: page([], 'p3'),
		p3: page(Array.from({ length: 10 }, (_, i) => older(i)), 'p4'),
	})[cursor] ?? FAILED)
	await render()
	expect(last).toMatchObject({ hasMore: true })
	expect(last.items).toHaveLength(10)

	let ok
	await act(async () => { ok = await last.loadMore() })
	expect(ok).toBe(true)
	expect(last.items).toHaveLength(20)

	await act(async () => { ok = await last.loadMore() })
	expect(ok).toBe(false)
	expect(last.items).toHaveLength(20)
	expect(last).toMatchObject({ hasMore: true, isLoadingMore: false })
})

test('si lo nuevo no alcanza lo guardado, las páginas vacías no borran el disco', async () => {
	const saved = [{ ...TX, hash: 'old1', time: 1 }, { ...TX, hash: 'old2', time: 0 }]
	mockStore.set(`@qpwallet:history:v2:solana:native:${mockAddresses.sol}`, JSON.stringify({ items: saved, olderCursor: 'old1', complete: false, updatedAt: 1 }))
	coinsApi.index.mockResolvedValue(COINS)
	walletApi.getHistory.mockResolvedValue({ success: true, data: { items: [], next_cursor: 'gap' } })
	await render()
	expect(last.items.map(tx => tx.hash)).toEqual(['old1', 'old2'])
	expect(last).toMatchObject({ hasMore: true, isError: false })
})

test('cargar más durante la primera sincronización no se pierde al terminar', async () => {
	const saved = [{ ...TX, hash: 'n0', time: 10 }, { ...TX, hash: 'n1', time: 9 }]
	mockStore.set(`@qpwallet:history:solana:native:${mockAddresses.sol}`, JSON.stringify({ items: saved, olderCursor: null, complete: true, updatedAt: 1 }))
	coinsApi.index.mockResolvedValue(COINS)
	let release
	const first = new Promise(resolve => { release = resolve })
	walletApi.getHistory.mockImplementation(async ({ cursor }) => {
		if (!cursor) {
			await first
			return { success: true, data: { items: saved, next_cursor: 'n1' } }
		}
		return { success: true, data: { items: [{ ...TX, hash: 'o0', time: 1 }], next_cursor: null } }
	})
	await render()
	expect(last.items.map(tx => tx.hash)).toEqual(['n0', 'n1'])
	expect(last.hasMore).toBe(true)
	await act(async () => { await last.loadMore() })
	expect(last.items.map(tx => tx.hash)).toEqual(['n0', 'n1', 'o0'])
	await act(async () => { release(); await new Promise(resolve => setTimeout(resolve, 50)) })
	expect(last.items.map(tx => tx.hash)).toEqual(['n0', 'n1', 'o0'])
})
