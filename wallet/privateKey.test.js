/**
 * Claves privadas importadas. Vectores públicos: WIF de la spec BIP-84 y de la wiki de Bitcoin,
 * y las cuentas de «abandon … about» (importar su clave tiene que dar la misma dirección que
 * importar su frase).
 * @jest-environment node
 */
import bs58 from 'bs58'
import { ed25519 } from '@noble/curves/ed25519.js'
import { addressesFromPrivateKey, deriveAddresses, derivePrivateKey, NO_ADDRESSES, walletScope } from './derive'
import { mnemonicToSeed } from './seed'
import { exportPrivateKey, hexToKey, KEY_FAMILIES, keyToHex, parsePrivateKey } from './privateKey'

const seed = mnemonicToSeed('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about')
const fromPhrase = deriveAddresses(seed)
const FIELD = { evm: 'evm', tron: 'tron', btc: 'btc', stacks: 'stx', solana: 'sol' }

describe.each(KEY_FAMILIES)('%s', family => {
	const hex = keyToHex(derivePrivateKey(seed, family))

	test('exportar e importar da la misma clave, y su dirección es la de la frase', () => {
		const parsed = parsePrivateKey(family, `  ${exportPrivateKey(family, hex)}\n`)
		expect(parsed.ok).toBe(true)
		expect(keyToHex(parsed.key)).toBe(hex)
		const addresses = addressesFromPrivateKey(family, parsed.key)
		expect(addresses[FIELD[family]]).toBe(fromPhrase[FIELD[family]])
		expect(walletScope(addresses)).toBe(fromPhrase[FIELD[family]])
	})

	test('solo tiene dirección en su red', () => {
		const addresses = addressesFromPrivateKey(family, hexToKey(hex))
		const filled = Object.entries(addresses).filter(([, value]) => value).map(([key]) => key)
		expect(filled).toEqual(family === 'stacks' ? ['stx', 'stxPublicKey'] : [FIELD[family]])
		expect(Object.keys(addresses).sort()).toEqual(Object.keys(NO_ADDRESSES).sort())
	})
})

describe('formatos', () => {
	// m/84'/0'/0'/0/0 de la spec BIP-84
	const WIF = 'KyZpNDKnfs94vbrwhJneDi77V6jF64PWPF8x5cdJb8ifgg2DUc9d'
	const HEX = '0c28fca386c7a227600b2fe50b7cae11ec86d3bf1fbe471be89827e19d72aa1d'

	test('WIF comprimido (BIP-84) → bc1q…', () => {
		const parsed = parsePrivateKey('btc', WIF)
		expect(addressesFromPrivateKey('btc', parsed.key).btc).toBe('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu')
		expect(exportPrivateKey('btc', keyToHex(parsed.key))).toBe(WIF)
	})

	test('WIF sin comprimir: se dice, no se acepta', () => {
		expect(parsePrivateKey('btc', '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ')).toEqual({ ok: false, problem: 'uncompressed' })
	})

	test('hex con y sin 0x, en mayúsculas', () => {
		for (const text of [HEX, `0x${HEX}`, HEX.toUpperCase()]) {
			expect(keyToHex(parsePrivateKey('evm', text).key)).toBe(HEX)
		}
	})

	test('Solana: el id.json del CLI', () => {
		const key = derivePrivateKey(seed, 'solana')
		const pair = [...key, ...ed25519.getPublicKey(key)]
		expect(keyToHex(parsePrivateKey('solana', JSON.stringify(pair)).key)).toBe(keyToHex(key))
		// Con la pública cambiada, la clave está corrupta
		expect(parsePrivateKey('solana', bs58.encode(Uint8Array.from([...pair.slice(0, 63), pair[63] ^ 1])))).toEqual({ ok: false, problem: 'format' })
	})

	test('una clave de otra red se distingue de un texto que no es una clave', () => {
		expect(parsePrivateKey('evm', WIF)).toEqual({ ok: false, problem: 'network' })
		expect(parsePrivateKey('solana', HEX)).toEqual({ ok: false, problem: 'network' })
		expect(parsePrivateKey('evm', `${HEX}01`)).toEqual({ ok: false, problem: 'network' })
	})

	test.each([
		['vacío', ''],
		['una dirección', '0x9858EfFD232B4033E47d90003D41EC34EcaEda94'],
		['cero', '00'.repeat(32)],
		['fuera de la curva', 'ff'.repeat(32)],
		['hex impar', HEX.slice(1)],
		['WIF con una letra cambiada', `${WIF.slice(0, -1)}e`],
		['WIF de testnet', 'cMahea7zqjxrtgAbB7LSGbcQUr1uX1ojuat9jZodMN87JcbXMTcA'],
		['una frase', 'legal winner thank year wave sausage worth useful legal winner thank yellow'],
		['un array que no es de bytes', '[1,2,300]'],
	])('%s: no es una clave', (_name, text) => {
		for (const family of KEY_FAMILIES) expect(parsePrivateKey(family, text)).toEqual({ ok: false, problem: 'format' })
	})
})
