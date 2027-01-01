/**
 * La actividad de un activo nunca se queda muda: o hay movimientos, o carga, o error. Con los
 * hooks reales de la pantalla y una wallet de clave privada (solo tiene la dirección de su red).
 * @jest-environment node
 */
jest.mock('@react-native-async-storage/async-storage', () => ({
	getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}), removeItem: jest.fn(async () => {}), getAllKeys: jest.fn(async () => []),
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

beforeEach(() => { global.fetch = jest.fn(never) })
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
