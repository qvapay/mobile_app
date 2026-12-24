/**
 * Enviar con lo que trae el escáner (el «QR inteligente»): la dirección puesta, el selector
 * acotado a los activos que encajan y el importe que pide el QR como propuesta.
 * @jest-environment node
 */
jest.mock('../../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../../../wallet/WalletContext', () => ({ useWallet: () => ({ addresses: { tron: 'TMeMeMeMeMeMeMeMeMeMeMeMeMeMeMeMeMe', evm: '0x2A6f3C8bD3eE0c4F5a1b7c9D0e1F2a3B4c5D6e7F' } }) }))
jest.mock('../../../wallet/registry/appRpcRouter', () => ({ useEffectiveRegistry: () => ({ chains: {} }) }))
jest.mock('./walletQueries', () => ({ useWalletAssets: jest.fn(), usePriceMap: () => ({}), useTronForeignControl: () => null }))
jest.mock('./walletSendActions', () => ({ ...jest.requireActual('./walletSendActions'), estimateNativeReserve: jest.fn(async () => null) }))
jest.mock('../../../settings/SettingsContext', () => ({ useSettings: () => ({ getSetting: (_section, _key, fallback) => fallback }) }))
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { getString: jest.fn(async () => '') } }))
jest.mock('../../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../../ui/particles/QPPressable', () => 'QPPressable')
jest.mock('../../../ui/particles/QPAssetIcon', () => 'QPAssetIcon')
jest.mock('../../../ui/QPKeyboardAvoidingView', () => 'QPKeyboardAvoidingView')
jest.mock('./components/TronControlWarning', () => 'TronControlWarning')

import React from 'react'
import { Text, TextInput } from 'react-native'
import { act, create } from 'react-test-renderer'
import { useWalletAssets } from './walletQueries'
import WalletSend from './WalletSend'

const TRON = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7'
const TRON_USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'

const asset = (chainKey, kind, contract, symbol, decimals) => ({
	id: `${chainKey}:${contract ?? 'native'}`, chainKey, chainName: chainKey.toUpperCase(), kind, symbol, decimals,
	contract, priceTick: null, stable: !!contract, logoTick: symbol, networkTick: chainKey, tokenProgram: null, stock: null,
	amount: '100', rawAmount: String(100n * 10n ** BigInt(decimals)), amountLabel: '100', staked: '0', stakedLabel: '0',
	total: '100', totalLabel: '100', usd: null, hasBalance: true, hasStake: false,
})
const TRX = asset('tron', 'tron', null, 'TRX', 6)
const USDT = asset('tron', 'tron', TRON_USDT, 'USDT', 6)
const BNB = asset('bsc', 'evm', null, 'BNB', 18)

let tree
let navigation

const render = (params) => {
	navigation = { navigate: jest.fn(), setParams: jest.fn() }
	act(() => { tree = create(<WalletSend navigation={navigation} route={{ key: 'WalletSend', name: 'WalletSend', params }} />) })
	return tree.root
}
const texts = root => root.findAllByType(Text).map(node => [].concat(node.props.children).join(''))
const pickRows = root => root.findAll(node => typeof node.props.testID === 'string' && node.props.testID.startsWith('wallet-send-pick-') && node.type === 'QPPressable')

beforeEach(() => { useWalletAssets.mockReturnValue({ all: [TRX, USDT, BNB] }) })
afterEach(() => { act(() => tree?.unmount()) })

test('sin params: el selector de siempre, con todos los activos enviables', () => {
	const root = render(undefined)
	expect(texts(root)).toContain('¿Qué quieres enviar?')
	expect(pickRows(root).map(row => row.props.testID)).toEqual(['wallet-send-pick-tron:native', `wallet-send-pick-tron:${TRON_USDT}`, 'wallet-send-pick-bsc:native'])
})

test('una dirección escaneada que vale para varios: solo esos, con la dirección arriba', () => {
	const root = render({ address: TRON, assetIds: ['tron:native', `tron:${TRON_USDT}`] })
	expect(texts(root)).toContain('¿Qué quieres enviar a esta dirección?')
	expect(root.findAll(node => node.props.testID === 'wallet-send-scanned-address').length).toBeGreaterThan(0)
	const rows = pickRows(root)
	expect(rows.map(row => row.props.testID)).toEqual(['wallet-send-pick-tron:native', `wallet-send-pick-tron:${TRON_USDT}`])
	act(() => { rows[1].props.onPress() })
	expect(navigation.setParams).toHaveBeenCalledWith({ assetId: `tron:${TRON_USDT}` })
})

test('con el activo elegido: destino e importe del QR ya puestos', () => {
	const root = render({ assetId: `tron:${TRON_USDT}`, address: TRON, amount: '25' })
	const input = testID => root.findAll(node => node.type === TextInput && node.props.testID === testID)[0]
	// el destino se pinta como hijos (para resaltar sus extremos), no con `value`
	expect(input('wallet-send-to').findAllByType(Text).map(node => [].concat(node.props.children).flat(Infinity).map(String).join('')).join('')).toContain(TRON.slice(0, 6))
	expect(input('wallet-send-amount').props.value).toBe('25')
})
