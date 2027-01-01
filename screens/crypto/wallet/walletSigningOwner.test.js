/**
 * Con varias wallets, firmar lee las llaves de la que está EN USO y comprueba que son las de la
 * cuenta de la que sale la transacción. Si se cambió de wallet entre prepararla y firmarla, no
 * se firma. Y la Lightning es de una frase: una clave privada no la abre.
 * @jest-environment node
 */
jest.mock('../../../wallet/registry/appRpcRouter', () => ({ getAppRpcRouter: jest.fn() }))
jest.mock('../../../wallet/keystore', () => ({ readWalletSecret: jest.fn() }))

import { readWalletSecret } from '../../../wallet/keystore'
import { setActiveWallet } from '../../../wallet/activeWallet'
import { addressesFromPrivateKey, deriveAddresses, derivePrivateKey } from '../../../wallet/derive'
import { mnemonicToSeed } from '../../../wallet/seed'
import { keyToHex } from '../../../wallet/privateKey'
import { withLightningKey, withWalletKey } from './walletSendActions'

const PHRASE_A = 'legal winner thank year wave sausage worth useful legal winner thank yellow'
const PHRASE_B = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const SEED_A = mnemonicToSeed(PHRASE_A)
const A = deriveAddresses(SEED_A)
const B = deriveAddresses(mnemonicToSeed(PHRASE_B))
const KEY_HEX = keyToHex(derivePrivateKey(SEED_A, 'tron'))
const EXTRA = '00112233aabbccdd'

const secrets = { main: { source: 'mnemonic', secret: PHRASE_A }, [EXTRA]: { source: 'tron', secret: KEY_HEX } }

beforeEach(() => {
	jest.clearAllMocks()
	readWalletSecret.mockImplementation(async id => secrets[id] ?? null)
	setActiveWallet({ id: 'main', source: 'mnemonic' })
})

test.each([['evm', 'evm'], ['tron', 'tron'], ['btc', 'btc'], ['stacks', 'stx'], ['solana', 'sol']])('%s: con la cuenta de la frase en uso presta la clave y la pone a cero', async (family, field) => {
	let lent
	const used = await withWalletKey(family, A[field], key => { lent = key; return keyToHex(key) })
	expect(used).toBe(keyToHex(derivePrivateKey(SEED_A, family)))
	expect(lent.every(byte => byte === 0)).toBe(true)
})

test('en EVM las mayúsculas de la dirección dan igual', async () => {
	await expect(withWalletKey('evm', A.evm.toLowerCase(), () => 'ok')).resolves.toBe('ok')
})

test.each([['evm', 'evm'], ['tron', 'tron'], ['btc', 'btc'], ['stacks', 'stx'], ['solana', 'sol']])('%s: una transacción de OTRA wallet no se firma', async (family, field) => {
	const fn = jest.fn()
	await expect(withWalletKey(family, B[field], fn)).rejects.toThrow('otra wallet')
	expect(fn).not.toHaveBeenCalled()
})

describe('wallet de clave privada', () => {
	beforeEach(() => { setActiveWallet({ id: EXTRA, source: 'tron' }) })

	test('firma en su red, con su clave', async () => {
		const { tron } = addressesFromPrivateKey('tron', derivePrivateKey(SEED_A, 'tron'))
		await expect(withWalletKey('tron', tron, keyToHex)).resolves.toBe(KEY_HEX)
		expect(readWalletSecret).toHaveBeenCalledWith(EXTRA)
	})

	test('en otra red no firma, aunque los bytes valieran', async () => {
		const fn = jest.fn()
		await expect(withWalletKey('evm', A.evm, fn)).rejects.toThrow('no firma en esa red')
		expect(fn).not.toHaveBeenCalled()
	})

	test('no tiene Lightning', async () => {
		await expect(withLightningKey(A.evm, jest.fn())).rejects.toThrow()
	})
})

test('Lightning: solo la de la wallet en uso', async () => {
	await expect(withLightningKey(A.evm, key => key.publicKey.length)).resolves.toBe(33)
	const fn = jest.fn()
	await expect(withLightningKey(B.evm, fn)).rejects.toThrow('otra wallet')
	expect(fn).not.toHaveBeenCalled()
})
