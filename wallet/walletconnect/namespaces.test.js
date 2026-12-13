/**
 * Qué ofrece la wallet a una dApp y cómo se evalúa una propuesta. La segunda mitad contrasta
 * con el `buildApprovedNamespaces` REAL del SDK: lo que aquí se da por aprobable, él lo acepta.
 * @jest-environment node
 */
import { buildApprovedNamespaces } from '@walletconnect/utils'
import bundled from '../registry/bundled.json'
import { SOLANA_CAIP, SOLANA_LEGACY_CAIP } from './caip'
import { ENABLED_FAMILIES, SIGN_METHODS, evaluateProposal, narrowToChains, supportedNamespaces } from './namespaces'
import { OPEN_POLICY } from './policy'

const ADDRESSES = { evm: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', sol: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', tron: 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH' }
const ALL = ['evm', 'solana', 'tron']

test('eth_sign no se anuncia en ninguna familia', () => {
	const everything = supportedNamespaces(bundled, ADDRESSES, OPEN_POLICY, ALL)
	for (const ns of Object.values(everything)) expect(ns.methods).not.toContain('eth_sign')
	expect(Object.values(SIGN_METHODS).flat()).not.toContain('eth_sign')
})

test('hoy solo EVM: cuatro redes y una misma dirección', () => {
	expect(ENABLED_FAMILIES).toEqual(['evm'])
	const supported = supportedNamespaces(bundled, ADDRESSES, OPEN_POLICY)
	expect(Object.keys(supported)).toEqual(['eip155'])
	expect(supported.eip155.chains).toEqual(['eip155:1', 'eip155:56', 'eip155:137', 'eip155:8453'])
	expect(supported.eip155.accounts).toEqual(supported.eip155.chains.map(chain => `${chain}:${ADDRESSES.evm}`))
	expect(supported.eip155.methods).toEqual(expect.arrayContaining(['eth_sendTransaction', 'personal_sign', 'eth_signTypedData_v4', 'wallet_switchEthereumChain']))
})

test('con las tres familias, una cuenta por familia', () => {
	const supported = supportedNamespaces(bundled, ADDRESSES, OPEN_POLICY, ALL)
	expect(supported.solana.accounts).toEqual([`${SOLANA_CAIP}:${ADDRESSES.sol}`])
	expect(supported.tron.accounts).toEqual([`tron:0x2b6653dc:${ADDRESSES.tron}`])
})

test('la política recorta: apagado, red apagada, método apagado, familia sin dirección', () => {
	expect(supportedNamespaces(bundled, ADDRESSES, { ...OPEN_POLICY, enabled: false }, ALL)).toEqual({})
	const cut = supportedNamespaces(bundled, ADDRESSES, { ...OPEN_POLICY, disabledChains: ['bsc', 'solana'], disabledMethods: ['eth_signTypedData_v4'] }, ALL)
	expect(cut.eip155.chains).not.toContain('eip155:56')
	expect(cut.eip155.methods).not.toContain('eth_signTypedData_v4')
	expect(cut.solana).toBeUndefined()
	expect(supportedNamespaces(bundled, { evm: ADDRESSES.evm, sol: '' }, OPEN_POLICY, ALL).solana).toBeUndefined()
})

describe('evaluar una propuesta', () => {
	const supported = supportedNamespaces(bundled, ADDRESSES, OPEN_POLICY)
	const evmMethods = ['eth_sendTransaction', 'personal_sign']

	test('todo opcional (lo que mandan las dApps de hoy): se aprueba lo que coincide', () => {
		const optional = { eip155: { chains: ['eip155:1', 'eip155:10', 'eip155:56'], methods: [...evmMethods, 'eth_sign'], events: ['chainChanged'] }, solana: { chains: [SOLANA_CAIP], methods: [], events: [] } }
		expect(evaluateProposal({}, optional, supported)).toEqual({ ok: true, chains: ['eip155:1', 'eip155:56'], families: ['evm'] })
	})

	test('exige una red que no hay', () => {
		expect(evaluateProposal({ eip155: { chains: ['eip155:1', 'eip155:10'], methods: evmMethods, events: [] } }, {}, supported)).toEqual({ ok: false, problem: 'unsupported-chains', missing: ['eip155:10'] })
		// Solana aún no está activa: exigirla es exigir una red que no hay
		expect(evaluateProposal({ solana: { chains: [SOLANA_CAIP], methods: [], events: [] } }, {}, supported).problem).toBe('unsupported-chains')
	})

	test('exige eth_sign', () => {
		expect(evaluateProposal({ eip155: { chains: ['eip155:1'], methods: ['eth_sign', 'personal_sign'], events: [] } }, {}, supported)).toEqual({ ok: false, problem: 'unsupported-methods', missing: ['eth_sign'] })
	})

	test('la red como clave del espacio (eip155:137)', () => {
		expect(evaluateProposal({ 'eip155:137': { methods: evmMethods, events: [] } }, {}, supported)).toEqual({ ok: true, chains: ['eip155:137'], families: ['evm'] })
	})

	test('nada de lo que pide coincide', () => {
		expect(evaluateProposal(undefined, { cosmos: { chains: ['cosmos:cosmoshub-4'], methods: [], events: [] } }, supported)).toEqual({ ok: false, problem: 'no-overlap', missing: ['cosmos:cosmoshub-4'] })
		expect(evaluateProposal(null, null, supported).problem).toBe('no-overlap')
	})

	test('mal formada', () => {
		expect(evaluateProposal({ eip155: { methods: evmMethods } }, {}, supported).problem).toBe('malformed')
		const many = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`ns${i}`, { chains: [`ns${i}:1`], methods: [], events: [] }]))
		expect(evaluateProposal({}, many, supported).problem).toBe('malformed')
	})

	test('el identificador viejo de Solana vale por el de siempre', () => {
		const all = supportedNamespaces(bundled, ADDRESSES, OPEN_POLICY, ALL)
		expect(evaluateProposal({ solana: { chains: [SOLANA_LEGACY_CAIP], methods: ['solana_signTransaction'], events: [] } }, {}, all)).toEqual({ ok: true, chains: [SOLANA_CAIP], families: ['solana'] })
	})
})

describe('contra el SDK', () => {
	const supported = supportedNamespaces(bundled, ADDRESSES, OPEN_POLICY)
	const proposal = (requiredNamespaces, optionalNamespaces) => ({ id: 1, expiryTimestamp: 0, relays: [], proposer: { publicKey: '', metadata: { name: '', description: '', url: '', icons: [] } }, pairingTopic: '', requiredNamespaces, optionalNamespaces })

	test('una dApp de una red recibe solo esa red y su cuenta', () => {
		const required = { eip155: { chains: ['eip155:56'], methods: ['eth_sendTransaction', 'personal_sign'], events: ['chainChanged', 'accountsChanged'] } }
		const verdict = evaluateProposal(required, {}, supported)
		expect(verdict.ok).toBe(true)
		const approved = buildApprovedNamespaces({ proposal: proposal(required, {}), supportedNamespaces: narrowToChains(supported, verdict.chains) })
		expect(approved.eip155.accounts).toEqual([`eip155:56:${ADDRESSES.evm}`])
		expect(approved.eip155.chains).toEqual(['eip155:56'])
		expect(approved.eip155.methods).not.toContain('eth_sign')
	})

	test('todo opcional, con redes y métodos de más', () => {
		const optional = { eip155: { chains: ['eip155:1', 'eip155:10', 'eip155:8453'], methods: ['eth_sendTransaction', 'eth_sign', 'eth_signTypedData_v4'], events: ['chainChanged'] } }
		const verdict = evaluateProposal({}, optional, supported)
		const approved = buildApprovedNamespaces({ proposal: proposal({}, optional), supportedNamespaces: narrowToChains(supported, verdict.chains) })
		expect(approved.eip155.chains).toEqual(['eip155:1', 'eip155:8453'])
		expect(approved.eip155.methods).not.toContain('eth_sign')
		expect(approved.eip155.methods).toEqual(expect.arrayContaining(['eth_sendTransaction', 'eth_signTypedData_v4']))
	})

	test('lo que aquí se rechaza, el SDK tampoco lo aprobaría', () => {
		const required = { eip155: { chains: ['eip155:10'], methods: ['eth_sendTransaction'], events: [] } }
		expect(evaluateProposal(required, {}, supported).ok).toBe(false)
		expect(() => buildApprovedNamespaces({ proposal: proposal(required, {}), supportedNamespaces: supported })).toThrow()
	})
})
