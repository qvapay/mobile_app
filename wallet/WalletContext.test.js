/**
 * Estado de la wallet. Lo que se fija aquí, con el Keychain y el disco simulados y la
 * derivación REAL:
 *
 * - Una seed que ya está en el teléfono no se pisa: ni porque el disco falló al arrancar,
 *   ni porque el contexto no la vio, ni porque el Keychain no contestó.
 * - Una wallet cuyas llaves no se dejan leer no se enseña como sana; se restaura solo con
 *   SU frase, o se elimina.
 * - Eliminar solo cuenta si el Keychain confirma que la seed ya no está.
 * @jest-environment node
 */
const mockAppState = { currentState: 'active', handlers: [] }
jest.mock('react-native', () => ({
	AppState: {
		get currentState() { return mockAppState.currentState },
		addEventListener: jest.fn((_event, handler) => {
			mockAppState.handlers.push(handler)
			return { remove: () => { mockAppState.handlers = mockAppState.handlers.filter(h => h !== handler) } }
		}),
	},
}))
jest.mock('@react-native-async-storage/async-storage', () => ({
	__esModule: true,
	default: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() },
}))
jest.mock('./keystore', () => ({
	getLightningIdentity: jest.fn(async () => null),
	getWalletCheck: jest.fn(),
	getWalletMnemonic: jest.fn(),
	removeLightningIdentity: jest.fn(async () => {}),
	removeWalletCheck: jest.fn(),
	removeWalletId: jest.fn(),
	removeWalletMnemonic: jest.fn(),
	setLightningIdentity: jest.fn(async () => {}),
	setWalletCheck: jest.fn(),
	setWalletMnemonic: jest.fn(),
	walletSeedEntry: jest.fn(),
	listExtraWalletIds: jest.fn(),
	readWalletSecret: jest.fn(),
	setWalletPrivateKey: jest.fn(),
}))
const mockRouter = { probe: jest.fn(async () => {}) }
jest.mock('./registry/appRpcRouter', () => ({ useAppRpcRouter: () => mockRouter }))
jest.mock('../api/walletApi', () => ({ walletApi: { registerAddresses: jest.fn(async () => ({ success: true })) } }))
jest.mock('../auth/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, user: null }) }))

import React from 'react'
import { act, create } from 'react-test-renderer'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { getWalletCheck, getWalletMnemonic, listExtraWalletIds, readWalletSecret, setWalletPrivateKey, removeLightningIdentity, removeWalletCheck, removeWalletId, removeWalletMnemonic, setLightningIdentity, setWalletCheck, setWalletMnemonic, walletSeedEntry } from './keystore'
import { deriveLinkingKey, linkingKeyHex } from './lightning/lnurlAuth'
import { deriveAddresses, derivePrivateKey } from './derive'
import { getActiveWallet } from './activeWallet'
import { exportPrivateKey, keyToHex } from './privateKey'
import { mnemonicToSeed } from './seed'
import { WalletProvider, useWallet } from './WalletContext'

const PHRASE = 'legal winner thank year wave sausage worth useful legal winner thank yellow'
const OTHER_PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const ADDRESSES = deriveAddresses(mnemonicToSeed(PHRASE))
const META_KEY = '@qpwallet:meta'

// ── El teléfono ──
let disk          // AsyncStorage
let diskBroken    // getItem lanza
let seed          // la frase que hay en el Keychain (null = ninguna)
let readable      // ¿se dejan leer las entradas del Keychain? (false = teléfono migrado, o bloqueado)
let keychainDown  // el Keychain ni contesta a «¿hay seed?»
let check         // el testigo
let deleteFails   // el borrado de la seed no surte efecto
let vault         // las demás wallets: id → { source, secret, check, readable }

const storedMeta = () => (disk[META_KEY] ? JSON.parse(disk[META_KEY]) : null)
/** Deja el teléfono con la wallet de PHRASE ya creada y respaldada. */
const withWallet = ({ witness = true, backedUp = true } = {}) => {
	seed = PHRASE
	disk[META_KEY] = JSON.stringify({ addresses: ADDRESSES, backedUp })
	check = witness ? ADDRESSES.evm.toLowerCase() : null
}

let tree
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
const renderWallet = async () => {
	const result = { current: null }
	const Harness = () => { result.current = useWallet(); return null }
	await act(async () => { tree = create(<WalletProvider><Harness /></WalletProvider>) })
	await settle()
	return result
}
const call = async (fn) => {
	let value
	await act(async () => { value = await fn() })
	await settle()
	return value
}
const appState = async (state) => {
	mockAppState.currentState = state
	await act(async () => { mockAppState.handlers.slice().forEach(handler => handler(state)) })
	await settle()
}

beforeEach(() => {
	jest.clearAllMocks()
	mockAppState.currentState = 'active'
	mockAppState.handlers = []
	disk = {}; diskBroken = false; seed = null; readable = true; keychainDown = false; check = null; deleteFails = false; vault = {}

	AsyncStorage.getItem.mockImplementation(async key => { if (diskBroken) throw new Error('disk'); return disk[key] ?? null })
	AsyncStorage.setItem.mockImplementation(async (key, value) => { disk[key] = value })
	AsyncStorage.removeItem.mockImplementation(async key => { delete disk[key] })

	const isMain = (id = 'main') => id === 'main'
	walletSeedEntry.mockImplementation(async id => (keychainDown ? 'unknown' : (isMain(id) ? seed : vault[id]) ? 'present' : 'absent'))
	listExtraWalletIds.mockImplementation(async () => (keychainDown ? null : Object.keys(vault)))
	getWalletMnemonic.mockImplementation(async id => {
		if (isMain(id)) return readable ? seed : null
		return vault[id]?.source === 'mnemonic' && vault[id].readable ? vault[id].secret : null
	})
	readWalletSecret.mockImplementation(async id => {
		if (isMain(id)) return readable && seed ? { source: 'mnemonic', secret: seed } : null
		return vault[id]?.readable ? { source: vault[id].source, secret: vault[id].secret } : null
	})
	const storeExtra = (source, secret, { overwrite = false, id }) => {
		if (!overwrite && (keychainDown || vault[id])) return false
		vault[id] = { check: null, ...vault[id], source, secret, readable: true }
		return true
	}
	// El real se niega a pisar una seed salvo `overwrite`; aquí igual, para que un fallo del contexto se vea
	setWalletMnemonic.mockImplementation(async (mnemonic, { overwrite = false, id } = {}) => {
		if (!isMain(id)) return storeExtra('mnemonic', mnemonic, { overwrite, id })
		if (!overwrite && (keychainDown || seed)) return false
		seed = mnemonic
		readable = true
		return true
	})
	setWalletPrivateKey.mockImplementation(async (hex, family, options) => storeExtra(family, hex, options))
	removeWalletMnemonic.mockImplementation(async id => {
		if (deleteFails) return false
		if (isMain(id)) seed = null
		else delete vault[id]
		return true
	})
	getWalletCheck.mockImplementation(async id => (isMain(id) ? (readable ? check : null) : vault[id]?.readable ? vault[id].check : null))
	setWalletCheck.mockImplementation(async (address, id) => {
		if (isMain(id)) check = address.toLowerCase()
		else vault[id].check = address.toLowerCase()
		return true
	})
	removeWalletCheck.mockImplementation(async id => { if (isMain(id)) check = null })
	removeWalletId.mockImplementation(async () => {})
})
afterEach(() => { act(() => { tree?.unmount() }) })

describe('arranque', () => {
	test('wallet sana: lista, y la seed ni se lee (responde el testigo)', async () => {
		withWallet()
		const wallet = await renderWallet()
		expect(wallet.current).toMatchObject({ isReady: true, hasWallet: true, isBackedUp: true, recovery: null, addresses: ADDRESSES })
		expect(getWalletMnemonic).not.toHaveBeenCalled()
	})

	test('primera vez tras actualizar (sin testigo): se lee una vez y queda el testigo para la próxima', async () => {
		withWallet({ witness: false, backedUp: false })
		const wallet = await renderWallet()
		expect(wallet.current).toMatchObject({ hasWallet: true, isBackedUp: false, recovery: null })
		expect(getWalletMnemonic).toHaveBeenCalledTimes(1)
		expect(check).toBe(ADDRESSES.evm.toLowerCase())
	})

	test('teléfono limpio: sin wallet y sin recovery', async () => {
		const wallet = await renderWallet()
		expect(wallet.current).toMatchObject({ isReady: true, hasWallet: false, recovery: null, addresses: null })
	})

	// Antes: cualquier fallo de la hidratación dejaba «sin wallet» y la app ofrecía crear o importar
	test('el disco falla al arrancar: la wallet sale de la seed, no «sin wallet»', async () => {
		withWallet()
		diskBroken = true
		const wallet = await renderWallet()
		expect(wallet.current).toMatchObject({ isReady: true, hasWallet: true, recovery: null, addresses: ADDRESSES })
	})

	test('seed sin metadata (reinstalar en iOS): la wallet reaparece, respaldada', async () => {
		seed = PHRASE
		const wallet = await renderWallet()
		expect(wallet.current).toMatchObject({ hasWallet: true, isBackedUp: true, addresses: ADDRESSES })
		expect(storedMeta()).toEqual({ addresses: ADDRESSES, backedUp: true })
	})
})

// Android copia los datos a un teléfono nuevo, pero no las claves del Keystore: la entrada
// de la seed existe y no se puede descifrar. Antes se veía la wallet entera, sin poder firmar
describe('wallet sin llaves (recovery)', () => {
	const migrated = async () => {
		withWallet()
		readable = false
		return renderWallet()
	}

	test('no se enseña como sana: ni direcciones ni saldos, y se dice qué pasa', async () => {
		const wallet = await migrated()
		expect(wallet.current).toMatchObject({ isReady: true, hasWallet: false, addresses: null, isBackedUp: false })
		expect(wallet.current.recovery).toEqual({ addresses: ADDRESSES, reason: 'unreadable' })
		// La metadata sigue en disco: es con lo que se comprueba la frase al restaurar
		expect(storedMeta().addresses).toEqual(ADDRESSES)
	})

	test('no se puede crear ni importar otra encima', async () => {
		const wallet = await migrated()
		expect(await call(() => wallet.current.createWallet())).toBeNull()
		expect(await call(() => wallet.current.importWallet(OTHER_PHRASE))).toBe(false)
		expect(setWalletMnemonic).not.toHaveBeenCalled()
		expect(seed).toBe(PHRASE)
	})

	test('restaurar solo acepta la frase de ESA wallet', async () => {
		const wallet = await migrated()
		expect(await call(() => wallet.current.restoreWallet('no es una frase'))).toBe('invalid')
		expect(await call(() => wallet.current.restoreWallet(OTHER_PHRASE))).toBe('mismatch')
		expect(setWalletMnemonic).not.toHaveBeenCalled()
		expect(wallet.current.hasWallet).toBe(false)

		expect(await call(() => wallet.current.restoreWallet(`  ${PHRASE.toUpperCase()}  `))).toBe('ok')
		expect(setWalletMnemonic).toHaveBeenCalledWith(PHRASE, { overwrite: true, id: 'main' })
		expect(wallet.current).toMatchObject({ hasWallet: true, isBackedUp: true, recovery: null, addresses: ADDRESSES })
		expect(check).toBe(ADDRESSES.evm.toLowerCase())
	})

	test('sin saber qué wallet es, no se restaura a ciegas (podría pisarse otra)', async () => {
		seed = PHRASE
		readable = false
		const wallet = await renderWallet()
		expect(wallet.current.recovery).toEqual({ addresses: null, reason: 'unreadable' })
		expect(await call(() => wallet.current.restoreWallet(PHRASE))).toBe('unverifiable')
		expect(setWalletMnemonic).not.toHaveBeenCalled()
	})

	test('si el fallo era pasajero, al volver la app al frente la wallet vuelve sola', async () => {
		const wallet = await migrated()
		readable = true
		await appState('background')
		await appState('active')
		expect(wallet.current).toMatchObject({ hasWallet: true, recovery: null, addresses: ADDRESSES })
	})

	test('recheckKeys dice si ya es usable', async () => {
		const wallet = await migrated()
		expect(await call(() => wallet.current.recheckKeys())).toBe(false)
		readable = true
		expect(await call(() => wallet.current.recheckKeys())).toBe(true)
		expect(wallet.current.hasWallet).toBe(true)
	})

	test('se puede eliminar, y entonces sí se puede crear otra', async () => {
		const wallet = await migrated()
		expect(await call(() => wallet.current.deleteWallet())).toBe(true)
		expect(wallet.current).toMatchObject({ hasWallet: false, recovery: null })
		const created = await call(() => wallet.current.createWallet())
		expect(created.split(' ')).toHaveLength(12)
		expect(wallet.current.hasWallet).toBe(true)
	})

	test('el Keychain ni contesta: tampoco es «sin wallet»', async () => {
		withWallet()
		keychainDown = true
		const wallet = await renderWallet()
		expect(wallet.current.hasWallet).toBe(false)
		expect(wallet.current.recovery).toEqual({ addresses: ADDRESSES, reason: 'unknown' })
	})

	// iOS: un proceso arrancado en segundo plano con el teléfono bloqueado no puede leer el Keychain
	test('arranque en segundo plano con el Keychain cerrado: no decide nada hasta salir al frente', async () => {
		withWallet()
		readable = false
		mockAppState.currentState = 'background'
		const wallet = await renderWallet()
		expect(wallet.current).toMatchObject({ isReady: false, hasWallet: false, recovery: null })

		readable = true
		await appState('active')
		expect(wallet.current).toMatchObject({ isReady: true, hasWallet: true, recovery: null })
	})
})

describe('una seed que ya está no se pisa', () => {
	test('crear con una seed que el contexto no vio: se recoge en vez de pisarla', async () => {
		const wallet = await renderWallet()
		expect(wallet.current.hasWallet).toBe(false)
		// La seed estaba (o apareció) y el contexto sigue creyendo que no hay wallet
		seed = PHRASE
		expect(await call(() => wallet.current.createWallet())).toBeNull()
		expect(setWalletMnemonic).not.toHaveBeenCalled()
		expect(seed).toBe(PHRASE)
		expect(wallet.current).toMatchObject({ hasWallet: true, addresses: ADDRESSES })
	})

	test('importar, igual', async () => {
		const wallet = await renderWallet()
		seed = PHRASE
		expect(await call(() => wallet.current.importWallet(OTHER_PHRASE))).toBe(false)
		expect(setWalletMnemonic).not.toHaveBeenCalled()
		expect(seed).toBe(PHRASE)
	})

	test('si el Keychain no contesta, ni se crea ni se importa', async () => {
		const wallet = await renderWallet()
		keychainDown = true
		expect(await call(() => wallet.current.createWallet())).toBeNull()
		expect(await call(() => wallet.current.importWallet(PHRASE))).toBe(false)
		expect(setWalletMnemonic).not.toHaveBeenCalled()
		expect(wallet.current.recovery).toEqual({ addresses: null, reason: 'unknown' })
	})

	test('con wallet ya creada, crear e importar no hacen nada', async () => {
		withWallet()
		const wallet = await renderWallet()
		expect(await call(() => wallet.current.createWallet())).toBeNull()
		expect(await call(() => wallet.current.importWallet(OTHER_PHRASE))).toBe(false)
		expect(setWalletMnemonic).not.toHaveBeenCalled()
	})
})

describe('crear e importar en limpio', () => {
	test('crear: devuelve la frase una vez, guarda seed, testigo y metadata sin respaldar', async () => {
		const wallet = await renderWallet()
		const created = await call(() => wallet.current.createWallet())
		expect(created.split(' ')).toHaveLength(12)
		expect(seed).toBe(created)
		const addresses = deriveAddresses(mnemonicToSeed(created))
		expect(check).toBe(addresses.evm.toLowerCase())
		expect(storedMeta()).toEqual({ addresses, backedUp: false })
		expect(wallet.current).toMatchObject({ hasWallet: true, isBackedUp: false, addresses })
	})

	test('importar: queda respaldada', async () => {
		const wallet = await renderWallet()
		expect(await call(() => wallet.current.importWallet('no vale'))).toBe(false)
		expect(await call(() => wallet.current.importWallet(PHRASE))).toBe(true)
		expect(seed).toBe(PHRASE)
		expect(wallet.current).toMatchObject({ hasWallet: true, isBackedUp: true, addresses: ADDRESSES })
	})

	test('la identidad Lightning de la frase queda anotada: solo la clave pública, sin sesión', async () => {
		const wallet = await renderWallet()
		expect(await call(() => wallet.current.importWallet(PHRASE))).toBe(true)
		const key = linkingKeyHex(deriveLinkingKey(mnemonicToSeed(PHRASE)).publicKey)
		expect(setLightningIdentity).toHaveBeenCalledWith({ evm: ADDRESSES.evm, key, token: null, expiresAt: null }, 'main')
		expect(key).toMatch(/^0[23][0-9a-f]{64}$/)
	})
})

describe('eliminar', () => {
	test('si el Keychain no confirma que la seed ya no está, la wallet NO se elimina', async () => {
		withWallet()
		deleteFails = true
		const wallet = await renderWallet()
		expect(await call(() => wallet.current.deleteWallet())).toBe(false)
		expect(wallet.current).toMatchObject({ hasWallet: true, addresses: ADDRESSES })
		expect(storedMeta()).not.toBeNull()
		expect(removeWalletId).not.toHaveBeenCalled()
		expect(removeWalletCheck).not.toHaveBeenCalled()
	})

	test('confirmado: se va la seed, el testigo, el ID de wallet y la metadata', async () => {
		withWallet()
		const wallet = await renderWallet()
		expect(await call(() => wallet.current.deleteWallet())).toBe(true)
		expect(wallet.current).toMatchObject({ hasWallet: false, recovery: null, addresses: null })
		expect(seed).toBeNull()
		expect(check).toBeNull()
		expect(storedMeta()).toBeNull()
		expect(removeWalletId).toHaveBeenCalledTimes(1)
		expect(removeLightningIdentity).toHaveBeenCalledTimes(1)
	})
})

describe('varias wallets', () => {
	const LIST_KEY = '@qpwallet:wallets'
	const OTHER = deriveAddresses(mnemonicToSeed(OTHER_PHRASE))
	const SOL_KEY = exportPrivateKey('solana', keyToHex(derivePrivateKey(mnemonicToSeed(OTHER_PHRASE), 'solana')))
	const names = wallet => wallet.current.wallets.map(entry => entry.name)
	const relaunch = async () => { act(() => { tree.unmount() }); return renderWallet() }

	test('con una sola, la de siempre: mismo hueco y sin lista en disco', async () => {
		withWallet()
		const wallet = await renderWallet()
		expect(wallet.current.wallets).toEqual([{ id: 'main', name: 'Wallet 1', keyFamily: null, addresses: ADDRESSES, isBackedUp: true, needsRecovery: false }])
		expect(wallet.current.activeId).toBe('main')
		expect(disk[LIST_KEY]).toBeUndefined()
	})

	test('importar otra frase: la primera no se toca y la nueva queda en uso, también tras reabrir', async () => {
		withWallet()
		let wallet = await renderWallet()
		const added = await call(() => wallet.current.addWallet({ kind: 'mnemonic', phrase: OTHER_PHRASE }))
		expect(added).toMatchObject({ ok: true, mnemonic: null })
		expect(seed).toBe(PHRASE)
		expect(vault[added.id]).toMatchObject({ source: 'mnemonic', secret: OTHER_PHRASE })
		expect(wallet.current).toMatchObject({ activeId: added.id, addresses: OTHER, hasWallet: true })
		expect(getActiveWallet()).toEqual({ id: added.id, source: 'mnemonic' })
		// Ni en la lista ni en la metadata hay nada secreto
		expect(JSON.stringify(disk)).not.toContain('abandon')

		wallet = await relaunch()
		expect(names(wallet)).toEqual(['Wallet 1', 'Wallet 2'])
		expect(wallet.current).toMatchObject({ activeId: added.id, addresses: OTHER })
		await call(() => wallet.current.switchWallet('main'))
		expect(wallet.current).toMatchObject({ activeId: 'main', addresses: ADDRESSES })
		expect(getActiveWallet().id).toBe('main')
		wallet = await relaunch()
		expect(wallet.current.activeId).toBe('main')
	})

	test('crear otra devuelve SU frase y solo ella queda sin respaldar', async () => {
		withWallet()
		const wallet = await renderWallet()
		const added = await call(() => wallet.current.addWallet({ kind: 'create' }))
		expect(added.mnemonic.split(' ')).toHaveLength(12)
		expect(wallet.current.isBackedUp).toBe(false)
		expect(await call(() => wallet.current.revealMnemonic())).toBe(added.mnemonic)
		await call(() => wallet.current.markBackedUp())
		expect(wallet.current.isBackedUp).toBe(true)
		expect(storedMeta().addresses).toEqual(ADDRESSES)
	})

	test('clave privada: solo su red, sin frase ni Lightning', async () => {
		withWallet()
		let wallet = await renderWallet()
		const added = await call(() => wallet.current.addWallet({ kind: 'privateKey', family: 'solana', key: SOL_KEY }))
		expect(added.ok).toBe(true)
		expect(wallet.current).toMatchObject({ keyFamily: 'solana', isBackedUp: true, addresses: { evm: '', tron: '', btc: '', stx: '', sol: OTHER.sol } })
		expect(await call(() => wallet.current.revealMnemonic())).toBeNull()
		expect(setLightningIdentity).not.toHaveBeenCalled()
		expect(JSON.stringify(disk)).not.toContain(vault[added.id].secret)

		readWalletSecret.mockClear()
		wallet = await relaunch()
		// Responde su testigo: al arrancar la clave ni se lee
		expect(readWalletSecret).not.toHaveBeenCalled()
		expect(wallet.current).toMatchObject({ keyFamily: 'solana', addresses: { sol: OTHER.sol } })
	})

	test('una clave privada puede ser la primera wallet', async () => {
		const wallet = await renderWallet()
		expect((await call(() => wallet.current.addWallet({ kind: 'privateKey', family: 'solana', key: SOL_KEY }))).ok).toBe(true)
		expect(wallet.current).toMatchObject({ hasWallet: true, keyFamily: 'solana' })
		expect(seed).toBeNull()
	})

	test('unas llaves que ya están no se añaden otra vez', async () => {
		withWallet()
		const wallet = await renderWallet()
		expect(await call(() => wallet.current.addWallet({ kind: 'mnemonic', phrase: PHRASE }))).toEqual({ ok: false, reason: 'duplicate', name: 'Wallet 1' })
		const evmKey = exportPrivateKey('evm', keyToHex(derivePrivateKey(mnemonicToSeed(PHRASE), 'evm')))
		expect(await call(() => wallet.current.addWallet({ kind: 'privateKey', family: 'evm', key: evmKey }))).toMatchObject({ reason: 'duplicate' })
		expect(await call(() => wallet.current.addWallet({ kind: 'privateKey', family: 'evm', key: 'nada' }))).toEqual({ ok: false, reason: 'invalid' })
		// Tener suelta una clave de la otra frase no impide importar la frase entera
		await call(() => wallet.current.addWallet({ kind: 'privateKey', family: 'solana', key: SOL_KEY }))
		expect((await call(() => wallet.current.addWallet({ kind: 'mnemonic', phrase: OTHER_PHRASE }))).ok).toBe(true)
		expect(wallet.current.wallets).toHaveLength(3)
	})

	test('eliminar quita solo la que está en uso y pasa a otra', async () => {
		withWallet()
		const wallet = await renderWallet()
		const added = await call(() => wallet.current.addWallet({ kind: 'mnemonic', phrase: OTHER_PHRASE }))
		await call(() => wallet.current.switchWallet('main'))
		expect(await call(() => wallet.current.deleteWallet())).toBe(true)
		expect(seed).toBeNull()
		expect(storedMeta()).toBeNull()
		expect(vault[added.id].secret).toBe(OTHER_PHRASE)
		expect(removeWalletId).toHaveBeenCalledWith('main')
		expect(wallet.current).toMatchObject({ hasWallet: true, activeId: added.id, addresses: OTHER })
	})

	test('una con las llaves ilegibles no impide usar las otras, y se restaura solo con lo suyo', async () => {
		withWallet()
		let wallet = await renderWallet()
		const added = await call(() => wallet.current.addWallet({ kind: 'privateKey', family: 'solana', key: SOL_KEY }))
		vault[added.id].readable = false
		wallet = await relaunch()
		expect(wallet.current).toMatchObject({ hasWallet: false, activeId: added.id, keyFamily: 'solana' })
		await call(() => wallet.current.switchWallet('main'))
		expect(wallet.current).toMatchObject({ hasWallet: true, recovery: null, addresses: ADDRESSES })

		await call(() => wallet.current.switchWallet(added.id))
		expect(await call(() => wallet.current.restoreWallet(PHRASE))).toBe('invalid')
		const stranger = exportPrivateKey('solana', keyToHex(derivePrivateKey(mnemonicToSeed(PHRASE), 'solana')))
		expect(await call(() => wallet.current.restoreWallet(stranger))).toBe('mismatch')
		expect(await call(() => wallet.current.restoreWallet(SOL_KEY))).toBe('ok')
		expect(wallet.current).toMatchObject({ hasWallet: true, addresses: { sol: OTHER.sol } })
	})

	test('sin la lista (disco perdido), las llaves del Keychain se reencuentran', async () => {
		withWallet()
		let wallet = await renderWallet()
		const added = await call(() => wallet.current.addWallet({ kind: 'privateKey', family: 'solana', key: SOL_KEY }))
		disk = {}
		wallet = await relaunch()
		expect(wallet.current.wallets.map(entry => [entry.id, entry.name, entry.keyFamily])).toEqual([['main', 'Wallet 1', null], [added.id, 'Wallet 2', 'solana']])
	})

	test('añadir mientras se relee el teléfono no pierde la nueva', async () => {
		withWallet()
		const wallet = await renderWallet()
		await call(() => Promise.all([wallet.current.recheckKeys(), wallet.current.addWallet({ kind: 'mnemonic', phrase: OTHER_PHRASE }), wallet.current.recheckKeys()]))
		expect(wallet.current.wallets).toHaveLength(2)
		expect(wallet.current.addresses).toEqual(OTHER)
	})

	test('renombrar: una línea, con tope, y dura', async () => {
		withWallet()
		let wallet = await renderWallet()
		expect(await call(() => wallet.current.renameWallet('main', '   '))).toBe(false)
		expect(await call(() => wallet.current.renameWallet('main', '  Mis\n ahorros '))).toBe(true)
		wallet = await relaunch()
		expect(names(wallet)).toEqual(['Mis ahorros'])
	})
})
