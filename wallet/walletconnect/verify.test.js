/**
 * De quién viene una solicitud: el dominio comprobado manda sobre lo que la dApp dice.
 * @jest-environment node
 */
import { OPEN_POLICY } from './policy'
import { classifyOrigin } from './verify'

const ctx = (verified) => ({ verified })

test('dominio comprobado', () => {
	expect(classifyOrigin(ctx({ origin: 'https://app.uniswap.org', validation: 'VALID' }), 'https://app.uniswap.org', OPEN_POLICY)).toEqual({ state: 'verified', host: 'app.uniswap.org' })
})

test('sin comprobar: se enseña el host que haya, sin distintivo', () => {
	expect(classifyOrigin(ctx({ origin: 'https://dapp.xyz', validation: 'UNKNOWN' }), 'https://otra.xyz', OPEN_POLICY)).toEqual({ state: 'unverified', host: 'dapp.xyz' })
	expect(classifyOrigin(undefined, 'https://dapp.xyz', OPEN_POLICY)).toEqual({ state: 'unverified', host: 'dapp.xyz' })
	expect(classifyOrigin(null, 'no-es-url', OPEN_POLICY)).toEqual({ state: 'unverified', host: null })
	// «Válida» sin origen no se enseña como comprobada
	expect(classifyOrigin(ctx({ validation: 'VALID' }), 'https://dapp.xyz', OPEN_POLICY).state).toBe('unverified')
})

test('el dominio real no es el que dice ser', () => {
	expect(classifyOrigin(ctx({ origin: 'https://uniswap-app.xyz', validation: 'INVALID' }), 'https://app.uniswap.org', OPEN_POLICY)).toEqual({ state: 'mismatch', host: 'uniswap-app.xyz' })
})

test('marcada como estafa: bloqueada aunque venga como válida', () => {
	expect(classifyOrigin(ctx({ origin: 'https://drainer.xyz', validation: 'VALID', isScam: true }), 'https://drainer.xyz', OPEN_POLICY)).toEqual({ state: 'blocked', host: 'drainer.xyz', blockedBy: 'scam' })
	// Solo true literal
	expect(classifyOrigin(ctx({ origin: 'https://ok.xyz', validation: 'VALID', isScam: 'false' }), 'https://ok.xyz', OPEN_POLICY).state).toBe('verified')
})

test('lista negra: por el dominio real o por el declarado', () => {
	const policy = { ...OPEN_POLICY, blockedDomains: ['evil.com'] }
	expect(classifyOrigin(ctx({ origin: 'https://app.evil.com', validation: 'VALID' }), 'https://bueno.org', policy)).toEqual({ state: 'blocked', host: 'app.evil.com', blockedBy: 'blocklist' })
	expect(classifyOrigin(ctx({ validation: 'UNKNOWN' }), 'https://evil.com', policy)).toEqual({ state: 'blocked', host: 'evil.com', blockedBy: 'blocklist' })
})
