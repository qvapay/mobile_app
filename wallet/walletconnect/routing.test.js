/**
 * Qué se hace con cada solicitud: contestar sola, rechazar o llevar a revisión.
 * @jest-environment node
 */
import bundled from '../registry/bundled.json'
import { SOLANA_CAIP } from './caip'
import { rejection } from './errors'
import { OPEN_POLICY } from './policy'
import { routeRequest } from './routing'

const EVM = '0x9858EfFD232B4033E47d90003D41EC34EcaEda94'
const SOL = 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk'
const scope = {
	accounts: [`eip155:1:${EVM}`, `eip155:56:${EVM}`, `${SOLANA_CAIP}:${SOL}`],
	methods: ['eth_sendTransaction', 'personal_sign', 'eth_signTypedData_v4', 'eth_sign', 'solana_signTransaction', 'wallet_switchEthereumChain'],
}
const ALL = ['evm', 'solana', 'tron']
const route = (chainId, method, params = [], policy = OPEN_POLICY, families = ALL) => routeRequest(bundled, scope, { chainId, method, params }, policy, families)

test('lo que firma va a revisión', () => {
	expect(route('eip155:56', 'eth_sendTransaction')).toEqual({ kind: 'review', family: 'evm', chainKey: 'bsc' })
	expect(route('eip155:1', 'personal_sign')).toEqual({ kind: 'review', family: 'evm', chainKey: 'ethereum' })
	expect(route(SOLANA_CAIP, 'solana_signTransaction')).toEqual({ kind: 'review', family: 'solana', chainKey: 'solana' })
})

test('eth_sign se rechaza aunque la sesión lo tuviera aprobado', () => {
	expect(route('eip155:1', 'eth_sign')).toEqual({ kind: 'reject', reason: 'unsupported-method' })
	expect(route('eip155:1', 'eth_signTypedData')).toEqual({ kind: 'reject', reason: 'unsupported-method' })
	expect(route('eip155:1', 'eth_signTransaction')).toEqual({ kind: 'reject', reason: 'unsupported-method' })
	expect(route('eip155:1', 'wallet_sendCalls')).toEqual({ kind: 'reject', reason: 'unsupported-method' })
})

test('un método que la wallet firma pero la sesión no aprobó', () => {
	expect(route(SOLANA_CAIP, 'solana_signMessage')).toEqual({ kind: 'reject', reason: 'unsupported-method' })
})

test('una red fuera de la sesión, del registro o de las familias activas', () => {
	// Polygon está en el registro, pero esta sesión no la aprobó
	expect(route('eip155:137', 'eth_sendTransaction')).toEqual({ kind: 'reject', reason: 'unsupported-chain' })
	expect(route('eip155:10', 'eth_sendTransaction')).toEqual({ kind: 'reject', reason: 'unsupported-chain' })
	expect(route(SOLANA_CAIP, 'solana_signTransaction', [], OPEN_POLICY, ['evm'])).toEqual({ kind: 'reject', reason: 'unsupported-chain' })
	expect(route('cosmos:x', 'cosmos_signDirect')).toEqual({ kind: 'reject', reason: 'unsupported-chain' })
})

test('la política corta: apagado, red apagada, método apagado', () => {
	expect(route('eip155:1', 'personal_sign', [], { ...OPEN_POLICY, enabled: false })).toEqual({ kind: 'reject', reason: 'wallet-unavailable' })
	expect(route('eip155:56', 'personal_sign', [], { ...OPEN_POLICY, disabledChains: ['bsc'] })).toEqual({ kind: 'reject', reason: 'unsupported-chain' })
	expect(route('eip155:1', 'personal_sign', [], { ...OPEN_POLICY, disabledMethods: ['personal_sign'] })).toEqual({ kind: 'reject', reason: 'unsupported-method' })
})

test('preguntas que se contestan solas', () => {
	expect(route('eip155:56', 'eth_chainId')).toEqual({ kind: 'auto', result: '0x38' })
	expect(route('eip155:1', 'eth_accounts')).toEqual({ kind: 'auto', result: [EVM] })
	expect(route('eip155:1', 'eth_requestAccounts')).toEqual({ kind: 'auto', result: [EVM] })
	expect(route('eip155:1', 'wallet_getCapabilities', [EVM])).toEqual({ kind: 'auto', result: {} })
	expect(route(SOLANA_CAIP, 'solana_getAccounts')).toEqual({ kind: 'auto', result: [{ pubkey: SOL }] })
})

test('cambiar de red: solo a una que ya está en la sesión', () => {
	expect(route('eip155:1', 'wallet_switchEthereumChain', [{ chainId: '0x38' }])).toEqual({ kind: 'auto', result: null, event: { name: 'chainChanged', data: 56, chainId: 'eip155:56' } })
	// Polygon existe en la wallet, pero no en esta sesión
	expect(route('eip155:1', 'wallet_switchEthereumChain', [{ chainId: '0x89' }])).toEqual({ kind: 'reject', reason: 'chain-not-added' })
	// La wallet no añade redes que le dicte una dApp
	expect(route('eip155:1', 'wallet_addEthereumChain', [{ chainId: '0xa', rpcUrls: ['https://evil.com'] }])).toEqual({ kind: 'reject', reason: 'chain-not-added' })
	expect(route('eip155:1', 'wallet_switchEthereumChain', [{}])).toEqual({ kind: 'reject', reason: 'invalid-params' })
	expect(route('eip155:1', 'wallet_switchEthereumChain', 'x')).toEqual({ kind: 'reject', reason: 'invalid-params' })
})

test('entrada rota', () => {
	expect(routeRequest(bundled, scope, { chainId: 5, method: 'x', params: [] }, OPEN_POLICY)).toEqual({ kind: 'reject', reason: 'invalid-params' })
})

test('los códigos que ve la dApp', () => {
	expect(rejection('user-rejected', 'eip155:1')).toEqual({ code: 4001, message: 'User rejected the request.' })
	expect(rejection('chain-not-added', 'eip155:1').code).toBe(4902)
	expect(rejection('unsupported-method', 'eip155:1').code).toBe(4200)
	expect(rejection('user-rejected', SOLANA_CAIP).code).toBe(5000)
	expect(rejection('unsupported-method', 'tron:0x2b6653dc').code).toBe(5101)
})
