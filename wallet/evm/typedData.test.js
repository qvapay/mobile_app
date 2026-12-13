/**
 * eth_signTypedData_v4. El resumen se contrasta con el ejemplo de la especificación EIP-712
 * y la firma con viem.
 * @jest-environment node
 */
import { hexToBytes, recoverTypedDataAddress } from 'viem'

import { MAX_TYPED_DATA_CHARS, PERMIT2_ADDRESS, classifyTypedData, parseTypedData, signTypedData } from './typedData'

// Cuenta 0 de anvil/hardhat: clave pública de pruebas, sin fondos reales
const KEY = hexToBytes('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const OWNER = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'
const OTHER = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const SPENDER = '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD'
const MAX_UINT = (2n ** 256n - 1n).toString()

const DOMAIN_TYPE = [
	{ name: 'name', type: 'string' }, { name: 'version', type: 'string' },
	{ name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' },
]

// El ejemplo de la especificación
const MAIL = {
	types: {
		EIP712Domain: DOMAIN_TYPE,
		Person: [{ name: 'name', type: 'string' }, { name: 'wallet', type: 'address' }],
		Mail: [{ name: 'from', type: 'Person' }, { name: 'to', type: 'Person' }, { name: 'contents', type: 'string' }],
	},
	primaryType: 'Mail',
	domain: { name: 'Ether Mail', version: '1', chainId: 1, verifyingContract: '0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC' },
	message: {
		from: { name: 'Cow', wallet: '0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826' },
		to: { name: 'Bob', wallet: '0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB' },
		contents: 'Hello, Bob!',
	},
}

const permit = (overrides = {}, domain = {}) => ({
	types: {
		EIP712Domain: DOMAIN_TYPE,
		Permit: [
			{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }, { name: 'value', type: 'uint256' },
			{ name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' },
		],
	},
	primaryType: 'Permit',
	domain: { name: 'USD Coin', version: '2', chainId: 1, verifyingContract: USDC, ...domain },
	message: { owner: OWNER, spender: SPENDER, value: '1000000', nonce: 0, deadline: '1800000000', ...overrides },
})

const PERMIT_DETAILS = [
	{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint160' },
	{ name: 'expiration', type: 'uint48' }, { name: 'nonce', type: 'uint48' },
]
const PERMIT2_DOMAIN = { name: 'Permit2', chainId: 1, verifyingContract: PERMIT2_ADDRESS }
const PERMIT2_DOMAIN_TYPE = [{ name: 'name', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }]

const read = (data, chainId = 1) => parseTypedData([OWNER, JSON.stringify(data)], OWNER, chainId)
const view = (data) => classifyTypedData(read(data).data, OWNER)

describe('leer la solicitud', () => {
	test('el resumen es el de la especificación', () => {
		const parsed = read(MAIL)
		expect(parsed.ok).toBe(true)
		expect(parsed.data.digest).toBe('0xbe609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2')
	})

	test('los datos llegan como texto o como objeto, y la dirección delante o detrás', () => {
		expect(parseTypedData([OWNER.toLowerCase(), MAIL], OWNER, 1).data.digest).toBe(read(MAIL).data.digest)
		expect(parseTypedData([JSON.stringify(MAIL), OWNER], OWNER, 1).data.digest).toBe(read(MAIL).data.digest)
	})

	test('sin EIP712Domain declarado se deduce del dominio', () => {
		const { EIP712Domain, ...types } = MAIL.types
		expect(EIP712Domain).toBeDefined()
		expect(read({ ...MAIL, types }).data.digest).toBe(read(MAIL).data.digest)
	})

	test('otra dirección, otra red, parámetros rotos', () => {
		expect(parseTypedData([OTHER, JSON.stringify(MAIL)], OWNER, 1)).toEqual({ ok: false, problem: 'unauthorized' })
		expect(read(MAIL, 56)).toEqual({ ok: false, problem: 'wrong-chain' })
		expect(parseTypedData([OWNER, '{no json'], OWNER, 1)).toEqual({ ok: false, problem: 'invalid-params' })
		expect(parseTypedData([OWNER], OWNER, 1)).toEqual({ ok: false, problem: 'invalid-params' })
		expect(parseTypedData(['hola', 'mundo'], OWNER, 1)).toEqual({ ok: false, problem: 'invalid-params' })
		expect(parseTypedData([OWNER, 'x'.repeat(MAX_TYPED_DATA_CHARS + 1)], OWNER, 1)).toEqual({ ok: false, problem: 'too-long' })
	})

	test('un campo que no está en el tipo no se firma, así que no se acepta', () => {
		expect(read({ ...MAIL, message: { ...MAIL.message, extra: 'x' } })).toEqual({ ok: false, problem: 'malformed' })
		expect(read({ ...MAIL, message: { ...MAIL.message, from: { ...MAIL.message.from, extra: 1 } } })).toEqual({ ok: false, problem: 'malformed' })
		expect(read({ ...MAIL, domain: { ...MAIL.domain, extra: 'x' } })).toEqual({ ok: false, problem: 'malformed' })
	})

	test('un campo declarado que falta', () => {
		const { contents, ...message } = MAIL.message
		expect(contents).toBeDefined()
		expect(read({ ...MAIL, message })).toEqual({ ok: false, problem: 'malformed' })
	})

	test('tipos mal formados', () => {
		expect(read({ ...MAIL, primaryType: 'Nope' }).problem).toBe('malformed')
		expect(read({ ...MAIL, primaryType: 'EIP712Domain' }).problem).toBe('malformed')
		expect(read({ ...MAIL, types: { ...MAIL.types, Mail: [...MAIL.types.Mail, { name: 'x', type: 'Fantasma' }] } }).problem).toBe('malformed')
		expect(read({ ...MAIL, types: { ...MAIL.types, EIP712Domain: [{ name: 'chainId', type: 'string' }] } }).problem).toBe('malformed')
		expect(read({ ...MAIL, types: { ...MAIL.types, Mail: [...MAIL.types.Mail, MAIL.types.Mail[0]] } }).problem).toBe('malformed')
	})

	test('valores que no son de su tipo', () => {
		expect(read(permit({ spender: '0x1234' })).problem).toBe('malformed')
		expect(read(permit({ value: '-1' })).problem).toBe('malformed')
		expect(read(permit({ value: (2n ** 256n).toString() })).problem).toBe('malformed')
		// Un número que JSON ya redondeó
		expect(read(permit({ value: 1e21 })).problem).toBe('malformed')
		expect(read(permit({ value: 'mucho' })).problem).toBe('malformed')
	})
})

describe('qué es', () => {
	test('Permit (EIP-2612): token, a quién, cuánto y hasta cuándo', () => {
		const result = view(permit())
		expect(result).toMatchObject({ kind: 'permit', risk: 'danger', block: null, noChain: false, domainName: 'USD Coin' })
		expect(result.grants).toEqual([{ token: USDC, spender: SPENDER, amount: 1000000n, unlimited: false, expiresAt: 1800000000n }])
	})

	test('ilimitado, y de importe cero (retira el permiso: sin rojo)', () => {
		expect(view(permit({ value: MAX_UINT })).grants[0].unlimited).toBe(true)
		expect(view(permit({ value: 0 })).risk).toBe('warning')
	})

	test('el permiso de otra cuenta no se firma', () => {
		expect(view(permit({ owner: OTHER }))).toMatchObject({ risk: 'blocked', block: 'foreign-owner' })
	})

	test('DAI: todo o nada', () => {
		const dai = {
			types: {
				EIP712Domain: DOMAIN_TYPE,
				Permit: [
					{ name: 'holder', type: 'address' }, { name: 'spender', type: 'address' }, { name: 'nonce', type: 'uint256' },
					{ name: 'expiry', type: 'uint256' }, { name: 'allowed', type: 'bool' },
				],
			},
			primaryType: 'Permit',
			domain: { name: 'Dai Stablecoin', version: '1', chainId: 1, verifyingContract: '0x6B175474E89094C44Da98b954EedeAC495271d0F' },
			message: { holder: OWNER, spender: SPENDER, nonce: 1, expiry: 0, allowed: true },
		}
		expect(view(dai).grants[0]).toMatchObject({ unlimited: true, expiresAt: null })
		expect(view({ ...dai, message: { ...dai.message, allowed: false } }).risk).toBe('warning')
	})

	const permitSingle = {
		types: {
			EIP712Domain: PERMIT2_DOMAIN_TYPE,
			PermitSingle: [{ name: 'details', type: 'PermitDetails' }, { name: 'spender', type: 'address' }, { name: 'sigDeadline', type: 'uint256' }],
			PermitDetails: PERMIT_DETAILS,
		},
		primaryType: 'PermitSingle',
		domain: PERMIT2_DOMAIN,
		message: { details: { token: USDC, amount: (2n ** 160n - 1n).toString(), expiration: '1800000000', nonce: 0 }, spender: SPENDER, sigDeadline: '1790000000' },
	}

	test('Permit2 de Uniswap (PermitSingle)', () => {
		const result = view(permitSingle)
		expect(result).toMatchObject({ kind: 'permit2', risk: 'danger', permit2: true })
		expect(result.grants).toEqual([{ token: USDC, spender: SPENDER, amount: 2n ** 160n - 1n, unlimited: true, expiresAt: 1800000000n }])
	})

	test('Permit2 por lotes: salen TODOS los tokens', () => {
		const batch = {
			...permitSingle,
			types: { ...permitSingle.types, PermitBatch: [{ name: 'details', type: 'PermitDetails[]' }, { name: 'spender', type: 'address' }, { name: 'sigDeadline', type: 'uint256' }] },
			primaryType: 'PermitBatch',
			message: {
				details: [
					{ token: USDC, amount: '5', expiration: '1800000000', nonce: 0 },
					{ token: OTHER, amount: (2n ** 160n - 1n).toString(), expiration: '1800000000', nonce: 3 },
				],
				spender: SPENDER, sigDeadline: '1790000000',
			},
		}
		expect(view(batch).grants.map(grant => [grant.token, grant.unlimited])).toEqual([[USDC, false], [OTHER, true]])
	})

	test('Permit2 de un solo uso con datos de otro contrato (UniswapX)', () => {
		const witness = {
			types: {
				EIP712Domain: PERMIT2_DOMAIN_TYPE,
				PermitWitnessTransferFrom: [
					{ name: 'permitted', type: 'TokenPermissions' }, { name: 'spender', type: 'address' },
					{ name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' }, { name: 'witness', type: 'Orden' },
				],
				TokenPermissions: [{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint256' }],
				Orden: [{ name: 'recipient', type: 'address' }],
			},
			primaryType: 'PermitWitnessTransferFrom',
			domain: PERMIT2_DOMAIN,
			message: { permitted: { token: USDC, amount: '250' }, spender: SPENDER, nonce: '7', deadline: '1790000000', witness: { recipient: OTHER } },
		}
		expect(view(witness)).toMatchObject({ kind: 'permit2', risk: 'danger', witness: true, grants: [{ token: USDC, amount: 250n, expiresAt: 1790000000n }] })
	})

	test('la misma forma en otro contrato sigue siendo un permiso, pero no es el Permit2 canónico', () => {
		expect(view({ ...permitSingle, domain: { ...PERMIT2_DOMAIN, verifyingContract: OTHER } })).toMatchObject({ kind: 'permit2', risk: 'danger', permit2: false })
	})

	test('EIP-3009: una transferencia firmada', () => {
		const authorization = {
			types: {
				EIP712Domain: DOMAIN_TYPE,
				TransferWithAuthorization: [
					{ name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' },
					{ name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' },
				],
			},
			primaryType: 'TransferWithAuthorization',
			domain: { name: 'USD Coin', version: '2', chainId: 1, verifyingContract: USDC },
			message: { from: OWNER, to: OTHER, value: '42', validAfter: 0, validBefore: '1800000000', nonce: `0x${'11'.repeat(32)}` },
		}
		expect(view(authorization)).toMatchObject({ kind: 'transfer', risk: 'danger', recipient: OTHER, grants: [{ token: USDC, amount: 42n }] })
		expect(view({ ...authorization, message: { ...authorization.message, from: OTHER } }).block).toBe('foreign-owner')
	})

	const ITEM = [
		{ name: 'itemType', type: 'uint8' }, { name: 'token', type: 'address' }, { name: 'identifierOrCriteria', type: 'uint256' },
		{ name: 'startAmount', type: 'uint256' }, { name: 'endAmount', type: 'uint256' },
	]
	const order = {
		types: {
			EIP712Domain: DOMAIN_TYPE,
			OrderComponents: [
				{ name: 'offerer', type: 'address' }, { name: 'zone', type: 'address' }, { name: 'offer', type: 'OfferItem[]' },
				{ name: 'consideration', type: 'ConsiderationItem[]' }, { name: 'orderType', type: 'uint8' }, { name: 'startTime', type: 'uint256' },
				{ name: 'endTime', type: 'uint256' }, { name: 'zoneHash', type: 'bytes32' }, { name: 'salt', type: 'uint256' },
				{ name: 'conduitKey', type: 'bytes32' }, { name: 'counter', type: 'uint256' },
			],
			OfferItem: ITEM,
			ConsiderationItem: [...ITEM, { name: 'recipient', type: 'address' }],
		},
		primaryType: 'OrderComponents',
		domain: { name: 'Seaport', version: '1.6', chainId: 1, verifyingContract: '0x0000000000000068F116a894984e2DB1123eB395' },
		message: {
			offerer: OWNER, zone: `0x${'00'.repeat(20)}`,
			offer: [{ itemType: 2, token: OTHER, identifierOrCriteria: '1234', startAmount: '1', endAmount: '1' }],
			consideration: [
				{ itemType: 0, token: `0x${'00'.repeat(20)}`, identifierOrCriteria: '0', startAmount: '975', endAmount: '900', recipient: OWNER },
				{ itemType: 0, token: `0x${'00'.repeat(20)}`, identifierOrCriteria: '0', startAmount: '25', endAmount: '25', recipient: SPENDER },
			],
			orderType: 0, startTime: '1700000000', endTime: '1800000000', zoneHash: `0x${'00'.repeat(32)}`, salt: '1',
			conduitKey: `0x${'00'.repeat(32)}`, counter: '0',
		},
	}

	test('orden de Seaport: lo que se entrega y lo que se recibe (por su mínimo)', () => {
		const result = view(order)
		expect(result).toMatchObject({ kind: 'order', risk: 'danger' })
		expect(result.offer).toEqual([{ itemType: 2, token: OTHER, id: 1234n, amount: 1n, recipient: null }])
		expect(result.consideration.map(item => [item.amount, item.recipient])).toEqual([[900n, OWNER], [25n, SPENDER]])
		expect(view({ ...order, message: { ...order.message, offerer: OTHER } }).block).toBe('foreign-owner')
	})

	test('un lote que solo lleva una raíz no se puede leer: bloqueado', () => {
		const root = {
			types: { EIP712Domain: DOMAIN_TYPE, Root: [{ name: 'root', type: 'bytes32' }] },
			primaryType: 'Root',
			domain: { name: 'Blur Exchange', version: '1.0', chainId: 1, verifyingContract: OTHER },
			message: { root: `0x${'ab'.repeat(32)}` },
		}
		expect(view(root)).toMatchObject({ risk: 'blocked', block: 'unreadable-batch' })
	})

	test('lo desconocido se enseña campo a campo, con aviso', () => {
		const result = view(MAIL)
		expect(result).toMatchObject({ kind: 'unknown', risk: 'warning', grants: [] })
		expect(result.lines).toEqual([
			{ depth: 0, label: 'from', value: null },
			{ depth: 1, label: 'name', value: 'Cow' },
			{ depth: 1, label: 'wallet', value: '0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826' },
			{ depth: 0, label: 'to', value: null },
			{ depth: 1, label: 'name', value: 'Bob' },
			{ depth: 1, label: 'wallet', value: '0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB' },
			{ depth: 0, label: 'contents', value: 'Hello, Bob!' },
		])
	})

	test('sin red en el dominio', () => {
		const { chainId, ...domain } = MAIL.domain
		expect(chainId).toBe(1)
		const types = { ...MAIL.types, EIP712Domain: DOMAIN_TYPE.filter(field => field.name !== 'chainId') }
		expect(view({ ...MAIL, types, domain }).noChain).toBe(true)
	})
})

describe('firmar', () => {
	test('la firma es de la wallet y de ESOS datos, según viem', async () => {
		const data = permit()
		const parsed = read(data)
		const signature = await signTypedData(parsed.data, KEY, OWNER)
		expect(await recoverTypedDataAddress({ ...data, signature })).toBe(OWNER)
		await expect(signTypedData(parsed.data, KEY, OTHER)).rejects.toThrow('no es de esta wallet')
	})
})
