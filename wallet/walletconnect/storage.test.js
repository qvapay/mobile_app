/**
 * El almacén del SDK sobre AsyncStorage 3. El mock de jest.setup.js conserva la API vieja
 * (multiGet), así que aquí va un disco falso con la de verdad: sin él, este fichero no
 * probaría lo que falla en el teléfono.
 * @jest-environment node
 */
import { OWNER_KEY, SESSIONS_KEY, createWcStorage, needsWipe, readMarkers } from './storage'

const fakeDisk = (initial = {}) => {
	const data = new Map(Object.entries(initial))
	return {
		data,
		getAllKeys: async () => [...data.keys()],
		getItem: async key => (data.has(key) ? data.get(key) : null),
		getMany: async keys => Object.fromEntries(keys.map(key => [key, data.has(key) ? data.get(key) : null])),
		setItem: async (key, value) => { data.set(key, value) },
		removeItem: async key => { data.delete(key) },
		clear: async () => data.clear(),
	}
}

test('guarda y lee como el almacén original (JSON, con enteros grandes)', async () => {
	const disk = fakeDisk()
	const storage = createWcStorage(disk)
	await storage.setItem('wc@2:client:0.3//session', [{ topic: 't', expiry: 1800000000, big: 2n ** 70n }])
	await storage.setItem('wc@2:core:0.3//keychain', 'ya-es-texto')
	expect(disk.data.get('wc@2:core:0.3//keychain')).toBe('ya-es-texto')
	expect(await storage.getItem('wc@2:client:0.3//session')).toEqual([{ topic: 't', expiry: 1800000000, big: 2n ** 70n }])
	expect(await storage.getItem('no-existe')).toBeUndefined()
	expect(await storage.getKeys()).toEqual(['wc@2:client:0.3//session', 'wc@2:core:0.3//keychain'])
	expect(await storage.getEntries()).toEqual([['wc@2:client:0.3//session', [{ topic: 't', expiry: 1800000000, big: 2n ** 70n }]], ['wc@2:core:0.3//keychain', 'ya-es-texto']])
	await storage.removeItem('wc@2:core:0.3//keychain')
	expect(await storage.getKeys()).toEqual(['wc@2:client:0.3//session'])
})

test('las marcas de la app no las ve ni las pisa el SDK', async () => {
	const disk = fakeDisk({ [OWNER_KEY]: '0xabc', [SESSIONS_KEY]: '1', 'wc@2:x': '{"a":1}' })
	const storage = createWcStorage(disk)
	expect(await storage.getKeys()).toEqual(['wc@2:x'])
	expect(await storage.getEntries()).toEqual([['wc@2:x', { a: 1 }]])
	expect(await storage.getItem(OWNER_KEY)).toBeUndefined()
	await expect(storage.setItem(OWNER_KEY, '0xotro')).rejects.toThrow('reserved')
	await storage.removeItem(OWNER_KEY)
	expect(disk.data.get(OWNER_KEY)).toBe('0xabc')
})

test('sin claves no se pide nada al disco', async () => {
	const disk = fakeDisk({ [OWNER_KEY]: '0xabc' })
	disk.getMany = jest.fn()
	expect(await createWcStorage(disk).getEntries()).toEqual([])
	expect(disk.getMany).not.toHaveBeenCalled()
})

test('las marcas', async () => {
	expect(await readMarkers(fakeDisk({ [OWNER_KEY]: '0xabc', [SESSIONS_KEY]: '1', 'wc@2:x': '1' }))).toEqual({ owner: '0xabc', hasSessions: true, hasSdkKeys: true })
	expect(await readMarkers(fakeDisk())).toEqual({ owner: null, hasSessions: false, hasSdkKeys: false })
	const broken = fakeDisk()
	broken.getAllKeys = async () => { throw new Error('disco') }
	expect(await readMarkers(broken)).toEqual({ owner: null, hasSessions: false, hasSdkKeys: false })
})

test('cuándo se vacía antes de arrancar', () => {
	// La misma wallet (la dirección puede venir con otro uso de mayúsculas)
	expect(needsWipe('0xAbC', '0xabc', true)).toBe(false)
	// Otra frase importada: las sesiones eran de otra wallet
	expect(needsWipe('0xabc', '0xdef', true)).toBe(true)
	// Claves del SDK sin dueño anotado: un arranque a medias
	expect(needsWipe(null, '0xabc', true)).toBe(true)
	expect(needsWipe(null, '0xabc', false)).toBe(false)
})

describe('varias wallets', () => {
	const { isSessionOf } = require('./sessions')

	test('el almacén vale si lo abrió cualquiera de las del teléfono', () => {
		expect(needsWipe('0xAbC', ['0xdef', '0xabc'], true)).toBe(false)
		expect(needsWipe('0xabc', ['0xdef'], true)).toBe(true)
		expect(needsWipe('0xabc', [], true)).toBe(true)
	})

	test('una sesión es de la cuenta que la aprobó, sin mirar mayúsculas', () => {
		const view = { accounts: ['eip155:1:0xAbC', 'eip155:56:0xAbC'] }
		expect(isSessionOf(view, '0xabc')).toBe(true)
		expect(isSessionOf(view, '0xdef')).toBe(false)
		expect(isSessionOf(view, '')).toBe(false)
		expect(isSessionOf(view, null)).toBe(false)
	})
})
