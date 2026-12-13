/**
 * Redes del registro ↔ CAIP-2.
 * @jest-environment node
 */
import bundled from '../registry/bundled.json'
import { SOLANA_CAIP, SOLANA_LEGACY_CAIP, accountId, addressOfAccount, caipOfChain, caipOfEvmChainId, chainKeyOfCaip, evmChainIdHex, wcChains } from './caip'

test('las redes conectables del registro empaquetado y sus identificadores', () => {
	const byKey = Object.fromEntries(wcChains(bundled).map(entry => [entry.chainKey, entry.caip]))
	expect(byKey).toEqual({
		ethereum: 'eip155:1',
		bsc: 'eip155:56',
		polygon: 'eip155:137',
		base: 'eip155:8453',
		// Los 4 últimos bytes del bloque génesis de TRON
		tron: 'tron:0x2b6653dc',
		solana: SOLANA_CAIP,
	})
})

test('Bitcoin y Stacks no se conectan a dApps', () => {
	expect(caipOfChain(bundled.chains.bitcoin)).toBeNull()
	expect(caipOfChain(bundled.chains.stacks)).toBeNull()
	expect(chainKeyOfCaip(bundled, 'bip122:000000000019d6689c085ae165831e93')).toBeNull()
})

test('de CAIP-2 a la clave del registro, con el identificador viejo de Solana', () => {
	expect(chainKeyOfCaip(bundled, 'eip155:56')).toBe('bsc')
	expect(chainKeyOfCaip(bundled, SOLANA_LEGACY_CAIP)).toBe('solana')
	expect(chainKeyOfCaip(bundled, 'eip155:10')).toBeNull()
	// Nile, la red de pruebas de TRON que usa la documentación
	expect(chainKeyOfCaip(bundled, 'tron:0xcd8690dc')).toBeNull()
})

test('una red EVM sin chainId válido no se anuncia', () => {
	expect(caipOfChain({ kind: 'evm', native: { symbol: 'X', decimals: 18 }, explorer: '', rpcs: [] })).toBeNull()
	expect(caipOfChain({ kind: 'evm', chainId: 0, native: { symbol: 'X', decimals: 18 }, explorer: '', rpcs: [] })).toBeNull()
})

test('cuentas CAIP-10', () => {
	expect(accountId('eip155:1', '0xAbC')).toBe('eip155:1:0xAbC')
	expect(addressOfAccount('eip155:1:0xAbC')).toBe('0xAbC')
	expect(addressOfAccount(`${SOLANA_CAIP}:So1ana`)).toBe('So1ana')
})

test('chainId de EVM en hex y de vuelta', () => {
	expect(evmChainIdHex('eip155:56')).toBe('0x38')
	expect(evmChainIdHex('solana:x')).toBeNull()
	expect(caipOfEvmChainId('0x38')).toBe('eip155:56')
	expect(caipOfEvmChainId(137)).toBe('eip155:137')
	expect(caipOfEvmChainId('8453')).toBe('eip155:8453')
	for (const bad of ['', '0x', 'bsc', '-1', '0', '1e3', null, {}, '0x38x', '56; drop']) expect(caipOfEvmChainId(bad)).toBeNull()
})
