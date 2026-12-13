/**
 * Qué token es un contrato que nombra una dApp.
 * @jest-environment node
 */
import { encodeAbiParameters, stringToHex } from 'viem'

import { cleanSymbol, decodeDecimals, decodeSymbol, formatDappAmount, readDappToken, registryToken } from './tokens'

const USDT = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
const FAKE = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const CHAIN = { kind: 'evm', chainId: 1, native: { symbol: 'ETH', decimals: 18 }, explorer: '', rpcs: [], tokens: [{ symbol: 'USDT', address: USDT, decimals: 6 }] }
const RPC = { url: 'https://nodo.test', priority: 0 }
const abiString = (text) => encodeAbiParameters([{ type: 'string' }], [text])

describe('símbolo y decimales que dice un contrato', () => {
	test('string dinámico y bytes32', () => {
		expect(decodeSymbol(abiString('PEPE'))).toBe('PEPE')
		expect(decodeSymbol(stringToHex('MKR', { size: 32 }))).toBe('MKR')
	})

	test('texto que no cabe en una fila o que podría pasar por otra cosa', () => {
		expect(decodeSymbol(abiString('USDT (oficial) visita evil.com'))).toBeNull()
		expect(decodeSymbol(abiString('US​DT'))).toBeNull()
		expect(decodeSymbol(abiString('ＵＳＤＴ'))).toBeNull()
		expect(decodeSymbol(abiString(''))).toBeNull()
		expect(decodeSymbol('0x')).toBeNull()
		expect(decodeSymbol('0x1234')).toBeNull()
		expect(cleanSymbol('  WETH  ')).toBe('WETH')
	})

	test('decimales', () => {
		expect(decodeDecimals(`0x${'0'.repeat(62)}12`)).toBe(18)
		expect(decodeDecimals(`0x${'f'.repeat(64)}`)).toBeNull()
		expect(decodeDecimals('0x')).toBeNull()
	})
})

describe('leer el token', () => {
	const realFetch = global.fetch
	afterEach(() => { global.fetch = realFetch })
	const node = (symbol, decimals) => {
		global.fetch = jest.fn(async (url, init) => {
			const { params, id } = JSON.parse(init.body)
			const answer = params[0].data === '0x95d89b41' ? symbol : decimals
			return { ok: true, status: 200, json: async () => (answer === null ? { jsonrpc: '2.0', id, error: { code: 3, message: 'execution reverted' } } : { jsonrpc: '2.0', id, result: answer }) }
		})
	}

	test('uno del registro no se pregunta a la cadena', async () => {
		global.fetch = jest.fn()
		expect(await readDappToken(RPC, CHAIN, USDT.toLowerCase())).toEqual({ symbol: 'USDT', decimals: 6, verified: true, lookalike: false })
		expect(global.fetch).not.toHaveBeenCalled()
		expect(registryToken(CHAIN, FAKE)).toBeNull()
	})

	test('uno de fuera: lo que diga el contrato, sin verificar', async () => {
		node(abiString('PEPE'), `0x${'0'.repeat(62)}12`)
		expect(await readDappToken(RPC, CHAIN, FAKE)).toEqual({ symbol: 'PEPE', decimals: 18, verified: false, lookalike: false })
	})

	test('dice llamarse como uno del registro, o como el nativo: imitación', async () => {
		node(abiString('usdt'), `0x${'0'.repeat(62)}06`)
		expect((await readDappToken(RPC, CHAIN, FAKE)).lookalike).toBe(true)
		node(abiString('ETH'), `0x${'0'.repeat(62)}12`)
		expect((await readDappToken(RPC, CHAIN, FAKE)).lookalike).toBe(true)
	})

	test('un contrato que no contesta (un NFT)', async () => {
		node(null, null)
		expect(await readDappToken(RPC, CHAIN, FAKE)).toEqual({ symbol: null, decimals: null, verified: false, lookalike: false })
	})
})

test('importe legible solo con decimales conocidos', () => {
	expect(formatDappAmount(1500000n, { symbol: 'USDT', decimals: 6, verified: true, lookalike: false })).toBe('1.5')
	expect(formatDappAmount(5n, { symbol: null, decimals: null, verified: false, lookalike: false })).toBeNull()
})
