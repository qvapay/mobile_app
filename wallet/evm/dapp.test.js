/**
 * eth_sendTransaction de una dApp: qué se toma de ella, qué hace la llamada y qué se firma.
 * @jest-environment node
 */
import { encodeFunctionData, hexToBytes, parseAbi, parseTransaction, recoverTransactionAddress } from 'viem'

import { MAX_CALLDATA_BYTES, assessDappCall, decodeDappCall, isStaleDappTx, parseDappTransaction, prepareDappTransaction, signDappTransaction, DAPP_TX_TTL_MS } from './dapp'
import { EvmInsufficientFundsError } from './tx'
import { PERMIT2_ADDRESS } from './typedData'

const KEY = hexToBytes('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const OWNER = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'
const OTHER = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const SPENDER = '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD'
const MAX = 2n ** 256n - 1n

const abi = parseAbi([
	'function approve(address spender, uint256 amount)',
	'function increaseAllowance(address spender, uint256 added)',
	'function setApprovalForAll(address operator, bool approved)',
	'function transfer(address to, uint256 amount)',
	'function transferFrom(address from, address to, uint256 amount)',
	'function approve(address token, address spender, uint160 amount, uint48 expiration)',
	'function swap(uint256 a, bytes b)',
])
const call = (functionName, args) => encodeFunctionData({ abi, functionName, args })
const request = (overrides = {}) => ({ from: OWNER, to: USDC, value: 0n, data: '0x', ...overrides })
const read = (tx, chainId = 1) => parseDappTransaction([tx], OWNER, chainId)

describe('qué se toma de la dApp', () => {
	test('quién, a quién, cuánto y la calldata; el resto se ignora', () => {
		const parsed = read({ from: OWNER.toLowerCase(), to: USDC, value: '0x10', data: '0xABCD', gas: '0x1', gasPrice: '0x0', nonce: '0x0', maxFeePerGas: '0x1' })
		expect(parsed).toEqual({ ok: true, request: { from: OWNER.toLowerCase(), to: USDC, value: 16n, data: '0xabcd' } })
	})

	test('`input` vale como `data`, y los dos tienen que coincidir', () => {
		expect(read({ from: OWNER, to: USDC, input: '0x01' }).request.data).toBe('0x01')
		expect(read({ from: OWNER, to: USDC, input: '0x01', data: '0x01' }).ok).toBe(true)
		expect(read({ from: OWNER, to: USDC, input: '0x01', data: '0x02' })).toEqual({ ok: false, problem: 'invalid-params' })
	})

	test('otra cuenta, otra red', () => {
		expect(read({ from: OTHER, to: USDC })).toEqual({ ok: false, problem: 'unauthorized' })
		expect(read({ from: OWNER, to: USDC, chainId: '0x38' })).toEqual({ ok: false, problem: 'wrong-chain' })
		expect(read({ from: OWNER, to: USDC, chainId: '0x1' }).ok).toBe(true)
	})

	test('EIP-7702 y blobs no se firman', () => {
		expect(read({ from: OWNER, to: USDC, authorizationList: [] })).toEqual({ ok: false, problem: 'unsupported-type' })
		expect(read({ from: OWNER, to: USDC, type: '0x4' })).toEqual({ ok: false, problem: 'unsupported-type' })
		expect(read({ from: OWNER, to: USDC, type: '0x3' })).toEqual({ ok: false, problem: 'unsupported-type' })
		expect(read({ from: OWNER, to: USDC, blobs: ['0x00'] })).toEqual({ ok: false, problem: 'unsupported-type' })
		expect(read({ from: OWNER, to: USDC, type: '0x2' }).ok).toBe(true)
	})

	test('parámetros rotos', () => {
		expect(parseDappTransaction([], OWNER, 1).problem).toBe('invalid-params')
		expect(parseDappTransaction([{ from: OWNER, to: USDC }, {}], OWNER, 1).problem).toBe('invalid-params')
		expect(read({ to: USDC }).problem).toBe('invalid-params')
		expect(read({ from: OWNER, to: '0x1234' }).problem).toBe('invalid-params')
		expect(read({ from: OWNER, to: USDC, value: '16' }).problem).toBe('invalid-params')
		expect(read({ from: OWNER, to: USDC, value: 16 }).problem).toBe('invalid-params')
		expect(read({ from: OWNER, to: USDC, data: '0xabc' }).problem).toBe('invalid-params')
		expect(read({ from: OWNER }).problem).toBe('invalid-params')
		expect(read({ from: OWNER, to: USDC, data: `0x${'00'.repeat(MAX_CALLDATA_BYTES + 1)}` }).problem).toBe('too-long')
	})

	test('sin destino y con código: crea un contrato', () => {
		expect(read({ from: OWNER, data: '0x6080' }).request.to).toBeNull()
	})
})

describe('qué hace', () => {
	test('envío de nativo', () => {
		expect(decodeDappCall(request({ to: OTHER, value: 5n }))).toEqual({ kind: 'native', to: OTHER, value: 5n })
	})

	test('approve: con importe, ilimitado y de cero', () => {
		expect(decodeDappCall(request({ data: call('approve', [SPENDER, 1000n]) }))).toEqual({ kind: 'approve', token: USDC, spender: SPENDER, amount: 1000n, unlimited: false, increase: false })
		expect(decodeDappCall(request({ data: call('approve', [SPENDER, MAX]) })).unlimited).toBe(true)
		expect(decodeDappCall(request({ data: call('increaseAllowance', [SPENDER, 7n]) })).increase).toBe(true)
	})

	test('setApprovalForAll, transfer, transferFrom', () => {
		expect(decodeDappCall(request({ data: call('setApprovalForAll', [SPENDER, true]) }))).toEqual({ kind: 'approve-all', token: USDC, operator: SPENDER, approved: true })
		expect(decodeDappCall(request({ data: call('transfer', [OTHER, 9n]) }))).toEqual({ kind: 'transfer', token: USDC, to: OTHER, amount: 9n })
		expect(decodeDappCall(request({ data: call('transferFrom', [OWNER, OTHER, 9n]) }))).toEqual({ kind: 'transfer-from', token: USDC, from: OWNER, to: OTHER, amount: 9n })
	})

	test('Permit2.approve solo en el contrato de Permit2', () => {
		const data = call('approve', [USDC, SPENDER, 2n ** 160n - 1n, 1800000000])
		expect(decodeDappCall(request({ to: PERMIT2_ADDRESS, data }))).toEqual({ kind: 'permit2-approve', token: USDC, spender: SPENDER, amount: 2n ** 160n - 1n, unlimited: true, expiresAt: 1800000000n })
		expect(decodeDappCall(request({ data })).kind).toBe('call')
	})

	test('con bytes de más, una dirección sucia o valor, no se da por leída', () => {
		const approve = call('approve', [SPENDER, 1n])
		expect(decodeDappCall(request({ data: `${approve}00` })).kind).toBe('call')
		expect(decodeDappCall(request({ data: `${approve}${'00'.repeat(32)}` })).kind).toBe('call')
		expect(decodeDappCall(request({ data: `${approve.slice(0, 10)}ff${approve.slice(12)}` })).kind).toBe('call')
		expect(decodeDappCall(request({ data: approve, value: 1n }))).toEqual({ kind: 'call', to: USDC, selector: '0x095ea7b3', value: 1n })
	})

	test('cualquier otra llamada', () => {
		const data = call('swap', [1n, '0x1234'])
		expect(decodeDappCall(request({ data }))).toEqual({ kind: 'call', to: USDC, selector: data.slice(0, 10), value: 0n })
		expect(decodeDappCall(request({ data: '0x12' })).selector).toBeNull()
		expect(decodeDappCall(request({ to: null, data: '0x6080' }))).toEqual({ kind: 'create' })
	})
})

describe('cuánto riesgo', () => {
	const risk = (overrides, toIsContract = true) => assessDappCall(decodeDappCall(request(overrides)), OWNER, toIsContract)

	test('los permisos van en rojo; retirarlos no', () => {
		expect(risk({ data: call('approve', [SPENDER, 5n]) })).toEqual({ danger: true, notes: ['approval'] })
		expect(risk({ data: call('approve', [SPENDER, MAX]) })).toEqual({ danger: true, notes: ['unlimited'] })
		expect(risk({ data: call('approve', [SPENDER, 0n]) })).toEqual({ danger: false, notes: [] })
		expect(risk({ data: call('setApprovalForAll', [SPENDER, true]) })).toEqual({ danger: true, notes: ['approval-all'] })
		expect(risk({ data: call('setApprovalForAll', [SPENDER, false]) })).toEqual({ danger: false, notes: [] })
	})

	test('una llamada que no se lee: aviso; con valor, rojo', () => {
		expect(risk({ data: call('swap', [1n, '0x']) })).toEqual({ danger: false, notes: ['unreadable'] })
		expect(risk({ data: call('swap', [1n, '0x']), value: 1n })).toEqual({ danger: true, notes: ['unreadable-value'] })
	})

	test('transferencias y nativo sin aviso; mover lo de otra cuenta, con aviso', () => {
		expect(risk({ data: call('transfer', [OTHER, 1n]) })).toEqual({ danger: false, notes: [] })
		expect(risk({ to: OTHER, value: 1n }, false)).toEqual({ danger: false, notes: [] })
		expect(risk({ data: call('transferFrom', [OTHER, OWNER, 1n]) }).notes).toEqual(['foreign-from'])
	})

	test('calldata hacia una dirección sin código, y crear un contrato', () => {
		expect(risk({ data: call('transfer', [OTHER, 1n]) }, false)).toEqual({ danger: true, notes: ['not-a-contract'] })
		expect(risk({ data: call('transfer', [OTHER, 1n]) }, null)).toEqual({ danger: false, notes: [] })
		expect(risk({ to: null, data: '0x6080' })).toEqual({ danger: true, notes: ['create'] })
	})
})

describe('preparar y firmar', () => {
	const RPC = { url: 'https://nodo.test', priority: 0 }
	const realFetch = global.fetch
	afterEach(() => { global.fetch = realFetch })

	/** Nodo falso: contesta cada método con lo que diga `answers` y apunta lo que se le pidió. */
	const node = (answers) => {
		const calls = []
		global.fetch = jest.fn(async (url, init) => {
			const { method, params, id } = JSON.parse(init.body)
			calls.push({ method, params })
			const answer = answers[method]
			const body = answer && answer.error ? { jsonrpc: '2.0', id, error: answer.error } : { jsonrpc: '2.0', id, result: answer }
			return { ok: true, status: 200, json: async () => body }
		})
		return calls
	}
	const ANSWERS = {
		eth_getTransactionCount: '0x7',
		eth_getBlockByNumber: { baseFeePerGas: '0x3b9aca00' },
		eth_maxPriorityFeePerGas: '0x3b9aca00',
		eth_estimateGas: '0x186a0',
		eth_getBalance: '0xde0b6b3a7640000',
		eth_getCode: '0x6080',
	}
	const approve = request({ data: call('approve', [SPENDER, 5n]) })

	test('nonce, gas y comisión son de la red, no de la dApp', async () => {
		const calls = node(ANSWERS)
		const prepared = await prepareDappTransaction(RPC, 1, approve, { now: 1000 })
		expect(prepared.tx).toMatchObject({ chainId: 1, nonce: 7, to: USDC, value: 0n, data: approve.data, gas: 130000n, type: 'eip1559', maxFeePerGas: 3000000000n, maxPriorityFeePerGas: 1000000000n })
		expect(prepared.fee).toMatchObject({ gasLimit: 130000n, estimatedWei: 130000n * 2000000000n, maxWei: 130000n * 3000000000n })
		expect(prepared.call.kind).toBe('approve')
		expect(prepared.toIsContract).toBe(true)
		// Se simula desde la wallet, con su valor
		expect(calls.find(item => item.method === 'eth_estimateGas').params[0]).toEqual({ from: OWNER, to: USDC, data: approve.data, value: '0x0' })
		expect(calls.find(item => item.method === 'eth_getTransactionCount').params).toEqual([OWNER, 'pending'])
		expect(isStaleDappTx(prepared, 1000 + DAPP_TX_TTL_MS - 1)).toBe(false)
		expect(isStaleDappTx(prepared, 1000 + DAPP_TX_TTL_MS)).toBe(true)
	})

	test('si la simulación revierte no hay nada que firmar, y no se prueba otro nodo', async () => {
		node({ ...ANSWERS, eth_estimateGas: { error: { code: 3, message: 'execution reverted: ERC20: insufficient allowance' } } })
		await expect(prepareDappTransaction(RPC, 1, approve)).rejects.toMatchObject({ retryable: false, message: expect.stringMatching(/revert/) })
	})

	test('el nativo tiene que cubrir valor + comisión máxima', async () => {
		node({ ...ANSWERS, eth_getBalance: '0x1' })
		await expect(prepareDappTransaction(RPC, 1, approve)).rejects.toBeInstanceOf(EvmInsufficientFundsError)
	})

	test('una estimación disparatada', async () => {
		node({ ...ANSWERS, eth_estimateGas: '0x989680' })
		await expect(prepareDappTransaction(RPC, 1, approve)).rejects.toThrow('anómalo')
	})

	test('destino sin código, o que el nodo no deja consultar', async () => {
		node({ ...ANSWERS, eth_getCode: '0x' })
		expect((await prepareDappTransaction(RPC, 1, approve)).toIsContract).toBe(false)
		node({ ...ANSWERS, eth_getCode: { error: { code: -32601, message: 'method not found' } } })
		expect((await prepareDappTransaction(RPC, 1, approve)).toIsContract).toBeNull()
	})

	test('se firma exactamente lo preparado', async () => {
		node(ANSWERS)
		const prepared = await prepareDappTransaction(RPC, 1, approve)
		const signed = await signDappTransaction(prepared, KEY)
		const parsed = parseTransaction(signed.raw)
		expect(parsed).toMatchObject({ chainId: 1, nonce: 7, data: approve.data, gas: 130000n })
		expect(parsed.value ?? 0n).toBe(0n)
		expect(parsed.to.toLowerCase()).toBe(USDC.toLowerCase())
		expect(await recoverTransactionAddress({ serializedTransaction: signed.raw })).toBe(OWNER)
	})

	test('si lo preparado no es lo esperado, no sale firma', async () => {
		node(ANSWERS)
		const prepared = await prepareDappTransaction(RPC, 1, approve)
		await expect(signDappTransaction({ ...prepared, tx: { ...prepared.tx, to: OTHER } }, KEY)).rejects.toThrow('destino distinto')
		await expect(signDappTransaction({ ...prepared, tx: { ...prepared.tx, data: call('approve', [OTHER, 5n]) } }, KEY)).rejects.toThrow('calldata distinta')
		await expect(signDappTransaction({ ...prepared, tx: { ...prepared.tx, value: 1n } }, KEY)).rejects.toThrow('valor distinto')
		await expect(signDappTransaction({ ...prepared, expected: { ...prepared.expected, from: OTHER } }, KEY)).rejects.toThrow('firmante distinto')
	})

	test('red sin EIP-1559', async () => {
		node({ ...ANSWERS, eth_getBlockByNumber: {}, eth_gasPrice: '0xb2d05e00' })
		const prepared = await prepareDappTransaction(RPC, 56, approve)
		expect(prepared.tx).toMatchObject({ type: 'legacy', gasPrice: 3000000000n, chainId: 56 })
	})
})
