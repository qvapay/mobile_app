/**
 * El interruptor remoto de WalletConnect solo puede RESTRINGIR. Aquí se fija que un
 * registro hostil o roto no enciende nada, no quita restricciones de la app y no lanza.
 * @jest-environment node
 */
import bundled from '../registry/bundled.json'
import { pinRegistry } from '../registry/pins'
import { OPEN_POLICY, cleanPolicy, hostOf, isDomainBlocked, policyOfRegistry, restrictPolicy } from './policy'

test('el registro empaquetado trae WalletConnect abierto', () => {
	expect(policyOfRegistry(bundled)).toEqual(OPEN_POLICY)
})

test('sin bloque, o con algo que no es un bloque, no hay restricción ni excepción', () => {
	for (const raw of [undefined, null, 'off', 0, [], [{ enabled: false }]]) expect(cleanPolicy(raw)).toEqual(OPEN_POLICY)
})

test('solo false literal apaga', () => {
	for (const enabled of [0, '', 'false', null, undefined, {}]) expect(cleanPolicy({ enabled }).enabled).toBe(true)
	expect(cleanPolicy({ enabled: false }).enabled).toBe(false)
})

test('las listas se validan entrada a entrada', () => {
	const policy = cleanPolicy({
		disabledChains: ['bsc', 'BSC', 'eip155:1', 7, 'bsc'],
		disabledMethods: ['eth_signTypedData_v4', 'eth sign', '<script>', null],
		blockedDomains: ['Evil.COM', '*.drainer.xyz', 'xn--80ak6aa92e.com', 'https://con-esquema.com', 'sinpunto', 'a..b.com', '-x.com', 'evil.com.', 3],
	})
	expect(policy.disabledChains).toEqual(['bsc'])
	expect(policy.disabledMethods).toEqual(['eth_signTypedData_v4'])
	expect(policy.blockedDomains).toEqual(['evil.com', 'drainer.xyz', 'xn--80ak6aa92e.com'])
})

test('el remoto suma restricciones y no quita ninguna', () => {
	const app = { enabled: true, disabledChains: ['polygon'], disabledMethods: [], blockedDomains: ['viejo.com'] }
	expect(restrictPolicy(app, { enabled: true, disabledChains: [], blockedDomains: ['nuevo.com'] })).toEqual({
		enabled: true,
		disabledChains: ['polygon'],
		disabledMethods: [],
		blockedDomains: ['viejo.com', 'nuevo.com'],
	})
	// Apagado en la app: el remoto no lo reenciende
	expect(restrictPolicy({ ...app, enabled: false }, { enabled: true }).enabled).toBe(false)
	expect(restrictPolicy(app, { enabled: false }).enabled).toBe(false)
	expect(restrictPolicy(app, 'basura')).toEqual(app)
})

test('pinRegistry lleva el bloque del remoto, ya restringido', () => {
	const remote = JSON.parse(JSON.stringify(bundled))
	remote.version = bundled.version + 1
	remote.walletconnect = { enabled: false, blockedDomains: ['evil.com'], disabledChains: ['fantasia!'], habilitar: ['eth_sign'] }
	const pinned = pinRegistry(remote, bundled)
	expect(policyOfRegistry(pinned)).toEqual({ enabled: false, disabledChains: [], disabledMethods: [], blockedDomains: ['evil.com'] })
	// Un remoto sin bloque deja el de la app
	delete remote.walletconnect
	expect(policyOfRegistry(pinRegistry(remote, bundled))).toEqual(OPEN_POLICY)
})

test('hostOf: solo https, sin usuario ni puerto', () => {
	expect(hostOf('https://App.Uniswap.org/swap?x=1')).toBe('app.uniswap.org')
	expect(hostOf('https://uniswap.org:443')).toBe('uniswap.org')
	// Lo de antes de la @ es usuario: el host es evil.com
	expect(hostOf('https://uniswap.org@evil.com/x')).toBe('evil.com')
	expect(hostOf('https://uniswap.org:pass@evil.com')).toBe('evil.com')
	expect(hostOf('https://evil.com.')).toBe('evil.com')
	for (const bad of ['http://uniswap.org', 'uniswap.org', 'javascript:alert(1)', 'https://', 'https://localhost', 'https://exa mple.com', '', null, 7, 'https://[::1]/']) {
		expect(hostOf(bad)).toBeNull()
	}
})

test('lista negra: el dominio y sus subdominios, nunca un parecido', () => {
	const policy = { ...OPEN_POLICY, blockedDomains: ['evil.com'] }
	expect(isDomainBlocked('evil.com', policy)).toBe(true)
	expect(isDomainBlocked('app.evil.com', policy)).toBe(true)
	expect(isDomainBlocked('APP.EVIL.COM', policy)).toBe(true)
	expect(isDomainBlocked('notevil.com', policy)).toBe(false)
	expect(isDomainBlocked('evil.com.mx', policy)).toBe(false)
	expect(isDomainBlocked(null, policy)).toBe(false)
})
