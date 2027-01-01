/** @jest-environment node */
import { addressesFromPrivateKey, deriveAddresses, derivePrivateKey, NO_ADDRESSES } from './derive'
import { mnemonicToSeed } from './seed'
import { cleanWalletName, EMPTY_LIST, findDuplicate, MAX_WALLET_NAME, nextWalletName, parseWalletList, pickActive, serializeWalletList } from './walletList'

const SEED = mnemonicToSeed('legal winner thank year wave sausage worth useful legal winner thank yellow')
const PHRASE_ADDRESSES = deriveAddresses(SEED)
const EVM_KEY = addressesFromPrivateKey('evm', derivePrivateKey(SEED, 'evm'))
const ID = '00112233aabbccdd'
const slot = (over = {}) => ({ id: 'main', name: 'Wallet 1', source: 'mnemonic', meta: { addresses: PHRASE_ADDRESSES, backedUp: true }, recovery: null, ...over })
const keySlot = (over = {}) => slot({ id: ID, name: 'Clave', source: 'evm', meta: { addresses: EVM_KEY, backedUp: true }, ...over })

test('nombres: limpios, con tope y sin repetir número', () => {
	expect(cleanWalletName('  Mi \n wallet  ')).toBe('Mi wallet')
	expect(cleanWalletName('   ')).toBe('')
	expect([...cleanWalletName('😀'.repeat(40))]).toHaveLength(MAX_WALLET_NAME)
	expect(nextWalletName([])).toBe('Wallet 1')
	expect(nextWalletName(['wallet 1', 'Ahorros', 'Wallet 3'])).toBe('Wallet 2')
})

test('lo guardado vuelve igual, sin nada secreto', () => {
	const raw = serializeWalletList([slot({ name: 'Principal' }), keySlot()], ID)
	expect(parseWalletList(raw)).toEqual({ activeId: ID, mainName: 'Principal', extras: [{ id: ID, name: 'Clave', source: 'evm', addresses: EVM_KEY, backedUp: true }] })
})

test('una wallet ilegible conserva las direcciones con las que se restaura', () => {
	const raw = serializeWalletList([keySlot({ meta: null, recovery: { addresses: EVM_KEY, reason: 'unreadable' } })], ID)
	expect(parseWalletList(raw).extras[0].addresses).toEqual(EVM_KEY)
})

test('lista corrupta: se ignora lo que no sirve', () => {
	expect(parseWalletList('{')).toEqual(EMPTY_LIST)
	expect(parseWalletList('null').extras).toEqual([])
	const extras = [null, { id: '../x', source: 'evm' }, { id: ID, source: 'doge' }, { id: ID, source: 'tron', addresses: { tron: 5 } }, { id: ID, source: 'evm' }]
	expect(parseWalletList(JSON.stringify({ extras })).extras).toEqual([{ id: ID, name: '', source: 'tron', addresses: NO_ADDRESSES, backedUp: true }])
})

test('repetidas: la clave de una frase ya puesta sobra; la frase de una clave ya puesta, no', () => {
	expect(findDuplicate([slot()], 'evm', EVM_KEY)?.id).toBe('main')
	expect(findDuplicate([keySlot()], 'mnemonic', PHRASE_ADDRESSES)).toBeNull()
	expect(findDuplicate([slot()], 'mnemonic', PHRASE_ADDRESSES)?.id).toBe('main')
})

test('en uso: la pedida; si ya no está, una usable antes que una ilegible', () => {
	const broken = slot({ meta: null, recovery: { addresses: null, reason: 'unknown' } })
	expect(pickActive([broken, keySlot()], 'main')).toBe('main')
	expect(pickActive([broken, keySlot()], 'nada')).toBe(ID)
	expect(pickActive([], null)).toBeNull()
})
