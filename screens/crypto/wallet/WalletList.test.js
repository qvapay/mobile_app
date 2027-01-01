/** @jest-environment node */
jest.mock('../../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../../../wallet/WalletContext', () => ({ useWallet: jest.fn() }))
jest.mock('../../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../../ui/particles/QPPressable', () => 'QPPressable')
jest.mock('../../../ui/particles/QPAddress', () => 'QPAddress')

import React from 'react'
import { act, create } from 'react-test-renderer'
import { useWallet } from '../../../wallet/WalletContext'
import { ROUTES } from '../../../routes'
import WalletList from './WalletList'

const NONE = { evm: '', tron: '', btc: '', stx: '', stxPublicKey: '', sol: '' }
const WALLETS = [
	{ id: 'main', name: 'Principal', keyFamily: null, addresses: { ...NONE, evm: '0xA', sol: 'So1' }, isBackedUp: true, needsRecovery: false },
	{ id: 'b', name: 'Solana', keyFamily: 'solana', addresses: { ...NONE, sol: 'So2' }, isBackedUp: true, needsRecovery: true },
]
const switchWallet = jest.fn(async () => {})
const navigation = { goBack: jest.fn(), navigate: jest.fn() }
let tree
const render = async (wallets = WALLETS) => {
	useWallet.mockReturnValue({ wallets, activeId: 'main', switchWallet })
	await act(async () => { tree = create(<WalletList navigation={navigation} route={{}} />) })
}
const row = index => tree.root.find(node => node.type === 'QPPressable' && node.props.testID === `wallet-list-item-${index}`)
const add = () => tree.root.find(node => node.type === 'QPButton' && node.props.testID === 'wallet-list-add')
const texts = () => tree.root.findAll(node => typeof node.props.children === 'string').map(node => node.props.children)

beforeEach(() => { jest.clearAllMocks() })
afterEach(() => { act(() => { tree?.unmount() }) })

test('cada fila dice cuál es, su dirección y si está en uso', async () => {
	await render()
	expect(row(0).props.accessibilityState).toEqual({ checked: true })
	expect(row(1).props.accessibilityState).toEqual({ checked: false })
	expect(tree.root.findAllByType('QPAddress').map(node => node.props.address)).toEqual(['0xA', 'So2'])
	expect(texts()).toEqual(expect.arrayContaining(['Principal', 'Clave privada · Solana', 'Por restaurar']))
})

test('tocar una la pone en uso y vuelve', async () => {
	await render()
	await act(async () => { await row(1).props.onPress() })
	expect(switchWallet).toHaveBeenCalledWith('b')
	expect(navigation.goBack).toHaveBeenCalledTimes(1)
})

test('añadir lleva al alta de otra; con el máximo se apaga', async () => {
	await render()
	add().props.onPress()
	expect(navigation.navigate).toHaveBeenCalledWith(ROUTES.WALLET_ONBOARDING, { add: true })
	act(() => { tree.unmount() })
	await render(Array.from({ length: 20 }, (_, i) => ({ ...WALLETS[0], id: String(i) })))
	expect(add().props.disabled).toBe(true)
})
