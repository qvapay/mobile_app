/**
 * Pure-logic unit test (see keypadAmount.test.js for why node env).
 * @jest-environment node
 */
import { isSettledGuestRoot, resolveRootRoute } from './rootRoute'

describe('resolveRootRoute', () => {

	test('first launch always goes through the onboarding', () => {
		expect(resolveRootRoute({ firstTime: true, isAuthenticated: true, hasWallet: true })).toBe('Onboard')
		expect(resolveRootRoute({ firstTime: true, isAuthenticated: false, hasWallet: false })).toBe('Onboard')
	})

	test('a session wins over the wallet-only mode', () => {
		expect(resolveRootRoute({ firstTime: false, isAuthenticated: true, hasWallet: true })).toBe('MainStack')
		expect(resolveRootRoute({ firstTime: false, isAuthenticated: true, hasWallet: false })).toBe('MainStack')
	})

	test('no session with a wallet on the phone opens the guest tabs (Wallet + Store)', () => {
		expect(resolveRootRoute({ firstTime: false, isAuthenticated: false, hasWallet: true })).toBe('GuestTabs')
	})

	test('no session and no wallet lands on Welcome', () => {
		expect(resolveRootRoute({ firstTime: false, isAuthenticated: false, hasWallet: false })).toBe('Welcome')
	})
})

describe('isSettledGuestRoot', () => {

	test('the guest tabs are a valid no-session root even without a wallet', () => {
		expect(isSettledGuestRoot('GuestTabs', 'Welcome')).toBe(true)
		expect(isSettledGuestRoot('GuestTabs', 'GuestTabs')).toBe(true)
	})

	test('Welcome only stays while there is no wallet', () => {
		expect(isSettledGuestRoot('Welcome', 'Welcome')).toBe(true)
		expect(isSettledGuestRoot('Welcome', 'GuestTabs')).toBe(false)
	})

	test('anything else (MainStack after a logout, a cold deep link) is reset', () => {
		expect(isSettledGuestRoot('MainStack', 'Welcome')).toBe(false)
		expect(isSettledGuestRoot('Pay', 'GuestTabs')).toBe(false)
		expect(isSettledGuestRoot(undefined, 'Welcome')).toBe(false)
	})
})
