/**
 * Cuándo se puede poner delante la pantalla de una solicitud.
 * @jest-environment node
 */
import { NO_INTERRUPT_ROUTES, canPresent } from './present'
import { ROUTES } from '../../routes'

const ok = { active: true, usable: true, locked: false, covered: false, modal: false, updatePrompt: false, rootRoute: 'MainStack', topRoute: 'MainStack' }

test('con todo en orden, se presenta', () => {
	expect(canPresent(ok)).toBe('present')
	expect(canPresent({ ...ok, rootRoute: 'GuestTabs', topRoute: 'WalletAsset' })).toBe('present')
})

test.each(['active', 'usable'])('sin %s, espera', (key) => {
	expect(canPresent({ ...ok, [key]: false })).toBe('wait')
})

test.each(['locked', 'covered', 'modal', 'updatePrompt'])('con %s, espera', (key) => {
	expect(canPresent({ ...ok, [key]: true })).toBe('wait')
})

test('fuera de la app o del modo wallet, espera', () => {
	expect(canPresent({ ...ok, rootRoute: 'Welcome', topRoute: 'Login' })).toBe('wait')
	expect(canPresent({ ...ok, rootRoute: undefined })).toBe('wait')
})

test('ya está delante', () => {
	expect(canPresent({ ...ok, topRoute: 'WalletConnectPrompt' })).toBe('already')
})

test('en mitad de otra firma, avisa', () => {
	for (const topRoute of NO_INTERRUPT_ROUTES) expect(canPresent({ ...ok, topRoute })).toBe('notify')
})

test('las rutas de la lista existen', () => {
	const names = Object.values(ROUTES)
	for (const route of [...NO_INTERRUPT_ROUTES, 'WalletConnectPrompt', 'MainStack', 'GuestTabs']) expect(names).toContain(route)
})
