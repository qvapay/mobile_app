/**
 * ¿Hay Lightning en la wallet? Solo un 404 o `enabled: false` dicen que no: una caída del
 * servidor no puede esconder el saldo a quien ya tiene sats.
 * @jest-environment node
 */
let mockEvm = '0xabc'
jest.mock('../../../../wallet/WalletContext', () => ({ useWallet: () => ({ hasWallet: true, addresses: { evm: mockEvm } }) }))
jest.mock('@react-native-async-storage/async-storage', () => {
	const disk = new Map()
	return { __esModule: true, default: { getItem: jest.fn(async k => disk.get(k) ?? null), setItem: jest.fn(async (k, v) => { disk.set(k, v) }), removeItem: jest.fn(async k => { disk.delete(k) }), getAllKeys: jest.fn(async () => [...disk.keys()]) } }
})
jest.mock('./lightningSession', () => ({ getLightningKeyFor: jest.fn(), getStoredLightningKey: jest.fn(async () => null), withLightningSession: jest.fn() }))
jest.mock('../../../../api/walletLightningApi', () => ({ walletLightningApi: { config: jest.fn() } }))

import React from 'react'
import { act, create } from 'react-test-renderer'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { walletLightningApi } from '../../../../api/walletLightningApi'
import { clearLightningQueries, lnConfigKey, useLightningConfig, useLightningOverview } from './lightningQueries'
import { getLightningKeyFor, getStoredLightningKey, withLightningSession } from './lightningSession'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { encodeDiskJson } from '../../../../wallet/diskJson'
import { clearWalletSnapshots, primeWalletQueries } from '../walletDiskCache'

const CONFIG = { enabled: true, domain: 'qvpay.me', fee_bps: 40, min_threshold_usd: 5, default_threshold_usd: 10, targets: [], limits: { min_sendable_sat: 1, max_sendable_sat: 1000000, daily_usd: 1000 } }
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })

let client
let tree
let query
const Probe = () => { query = useLightningConfig(); return null }

const open = async cached => {
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	if (cached !== undefined) client.setQueryData(lnConfigKey('0xabc'), cached, { updatedAt: Date.now() - 24 * 60 * 60_000 })
	act(() => { tree = create(<QueryClientProvider client={client}><Probe /></QueryClientProvider>) })
	// Uno para leer la foto de disco y otro para la respuesta
	await settle(); await settle()
}

afterEach(() => {
	act(() => tree.unmount())
	client.clear()
	client.unmount()
})

test.each([
	['404', { success: false, error: 'x', status: 404 }],
	['enabled: false', { success: true, status: 200, data: { ...CONFIG, enabled: false } }],
])('%s: no hay Lightning, aunque antes la hubiera', async (_name, answer) => {
	walletLightningApi.config.mockResolvedValue(answer)
	await open(CONFIG)
	expect(query.data).toBeNull()
})

test.each([
	['503', { success: false, error: 'x', status: 503 }],
	['sin red', { success: false, error: 'x' }],
])('%s: se conserva lo que se sabía', async (_name, answer) => {
	walletLightningApi.config.mockResolvedValue(answer)
	await open(CONFIG)
	expect(query.data).toEqual(CONFIG)
	expect(walletLightningApi.config).toHaveBeenCalled()
})

test('un «no hay» guardado se vuelve a preguntar al minuto, la configuración a los 10', async () => {
	walletLightningApi.config.mockClear()
	walletLightningApi.config.mockResolvedValue({ success: true, status: 200, data: CONFIG })
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	client.setQueryData(lnConfigKey('0xabc'), null, { updatedAt: Date.now() - 2 * 60_000 })
	act(() => { tree = create(<QueryClientProvider client={client}><Probe /></QueryClientProvider>) })
	await settle()
	expect(query.data?.domain).toBe('qvpay.me')
	act(() => tree.unmount())
	client.setQueryData(lnConfigKey('0xabc'), CONFIG, { updatedAt: Date.now() - 2 * 60_000 })
	act(() => { tree = create(<QueryClientProvider client={client}><Probe /></QueryClientProvider>) })
	await settle()
	expect(walletLightningApi.config).toHaveBeenCalledTimes(1)
})

describe('la clave en la consulta de config', () => {
	const Overview = () => { query = useLightningOverview(); return null }
	const NOT_FOUND = { success: false, error: 'x', status: 404 }
	const start = async () => {
		client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		act(() => { tree = create(<QueryClientProvider client={client}><Overview /></QueryClientProvider>) })
		for (let i = 0; i < 5; i++) await settle()
	}

	beforeEach(async () => {
		await clearWalletSnapshots()
		jest.clearAllMocks()
		// Como la beta de qpweb: 404 a quien no esté en la lista
		walletLightningApi.config.mockImplementation(async key => (key === '03aa' ? { success: true, status: 200, data: { ...CONFIG, registered: false } } : NOT_FOUND))
	})
	afterEach(() => { getStoredLightningKey.mockResolvedValue(null); mockEvm = '0xabc' })

	test('la guardada va en la PRIMERA consulta: en beta, sin ella no aparecería nunca', async () => {
		getStoredLightningKey.mockResolvedValue('03aa')
		getLightningKeyFor.mockResolvedValue('03aa')
		await start()
		expect(getStoredLightningKey).toHaveBeenCalledWith('0xabc')
		expect(walletLightningApi.config.mock.calls[0][0]).toBe('03aa')
		expect(query.available).toBe(true)
		expect(query.registered).toBe(false)
		// `registered` ya venía en la respuesta: no se pregunta dos veces lo mismo
		expect(walletLightningApi.config).toHaveBeenCalledTimes(1)
	})

	test('sin clave guardada se pregunta sin ella y no se abre la seed', async () => {
		await start()
		expect(walletLightningApi.config.mock.calls).toEqual([[null]])
		expect(getLightningKeyFor).not.toHaveBeenCalled()
		expect(query.available).toBe(false)
	})

	test('la respuesta es de una wallet: otra pregunta por su cuenta', async () => {
		getStoredLightningKey.mockImplementation(async evm => (evm === '0xabc' ? '03aa' : '03bb'))
		getLightningKeyFor.mockResolvedValue('03aa')
		await start()
		expect(query.available).toBe(true)
		mockEvm = '0xdef'
		act(() => { tree.update(<QueryClientProvider client={client}><Overview key="otra" /></QueryClientProvider>) })
		for (let i = 0; i < 5; i++) await settle()
		expect(walletLightningApi.config).toHaveBeenLastCalledWith('03bb')
		expect(query.available).toBe(false)
	})

	test('«Eliminar wallet» no deja nada, tampoco la configuración', () => {
		client = new QueryClient()
		client.setQueryData(lnConfigKey('0xabc'), CONFIG)
		client.setQueryData(['wallet', 'balances', '0xabc'], {})
		clearLightningQueries(client)
		expect(client.getQueryData(lnConfigKey('0xabc'))).toBeUndefined()
		expect(client.getQueryData(['wallet', 'balances', '0xabc'])).toEqual({})
		tree = create(null)
	})
})

describe('arranque en frío', () => {
	const STATE = { address: { name: 'pepe', address: 'pepe@qvpay.me' }, balance_sat: 4321, mode: 'sats', pending: { sat: 0, usd: null } }
	const DOWN = { success: false, error: 'x', status: 503 }
	const Overview = () => { query = useLightningOverview(); return null }
	// Otro proceso: React Query vacío (sin sesión, `clearAuthData` también vacía su copia en disco)
	// y solo queda la foto de la wallet
	const coldStart = async () => {
		client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		await primeWalletQueries(client, '0xabc')
		act(() => { tree = create(<QueryClientProvider client={client}><Overview /></QueryClientProvider>) })
		for (let i = 0; i < 5; i++) await settle()
	}
	// Lo recién guardado aún es fresco: se relee como al tirar o al pasar el tiempo
	const reread = async () => { await act(async () => { query.refetch() }); await settle(); await settle() }
	const close = () => { act(() => tree.unmount()); client.clear(); client.unmount() }

	beforeEach(async () => {
		await clearWalletSnapshots()
		getLightningKeyFor.mockResolvedValue('03aa')
		walletLightningApi.config.mockImplementation(async key => ({ success: true, status: 200, data: key ? { ...CONFIG, registered: true } : CONFIG }))
		withLightningSession.mockResolvedValue({ success: true, status: 200, data: STATE })
		await coldStart()
		expect(query.state.balance_sat).toBe(4321)
		expect(query.isStale).toBe(false)
		close()
	})

	test('con el servidor caído se conserva el último saldo, marcado como no actualizado', async () => {
		walletLightningApi.config.mockResolvedValue(DOWN)
		withLightningSession.mockResolvedValue(DOWN)
		await coldStart()
		await reread()
		expect(query.available).toBe(true)
		expect(query.registered).toBe(true)
		expect(query.state.balance_sat).toBe(4321)
		expect(query.isStale).toBe(true)
	})

	test('la respuesta rápida del servidor no pisa la copia de los saldos: se espera a leerla', async () => {
		// Una wallet cuya foto este proceso aún no ha leído, y un disco más lento que el servidor
		mockEvm = '0xdef'
		const balances = ['wallet', 'balances', '0xdef']
		const photo = '@qpwallet:snapshot:v1:0xdef'
		await AsyncStorage.setItem(photo, encodeDiskJson({ [JSON.stringify(balances)]: { key: balances, data: { tron: '5' }, updatedAt: 1 } }))
		const stored = await AsyncStorage.getItem(photo)
		AsyncStorage.getItem.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(stored), 60)))
		client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		act(() => { tree = create(<QueryClientProvider client={client}><Overview /></QueryClientProvider>) })
		for (let n = 0; n < 8; n++) await settle()
		mockEvm = '0xabc'
		expect(query.state.balance_sat).toBe(4321)
		expect(client.getQueryData(balances)).toEqual({ tron: '5' })
		const disk = await AsyncStorage.getItem(photo)
		expect(disk).toContain('"tron"')
		expect(disk).toContain('4321')
	})

	test('apagada (404) se olvida, y en el siguiente arranque ni asoma', async () => {
		walletLightningApi.config.mockResolvedValue({ success: false, error: 'x', status: 404 })
		await coldStart()
		await reread()
		expect(query.available).toBe(false)
		close()
		walletLightningApi.config.mockResolvedValue(DOWN)
		await coldStart()
		expect(query.available).toBe(false)
	})
})
