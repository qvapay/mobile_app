/**
 * El umbral para convertir: vaciar el campo lo deja VACÍO. Antes el recomendado volvía solo, y
 * quien borraba «10» para poner 5 acababa con 105 sin darse cuenta.
 * @jest-environment node
 */
jest.mock('../../../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('sonner-native', () => ({ toast: { error: jest.fn(), success: jest.fn() } }))
jest.mock('../../../../wallet/WalletContext', () => ({ useWallet: jest.fn() }))
jest.mock('../walletQueries', () => ({ useAssetCatalog: jest.fn() }))
jest.mock('./lightningQueries', () => ({ useLightningOverview: jest.fn() }))
jest.mock('./useLightningActions', () => ({ useLightningActions: jest.fn() }))
jest.mock('./LightningAddressRow', () => 'LightningAddressRow')
jest.mock('../../../settings/subpanels/lightning/LnRenameSheet', () => 'LnRenameSheet')
jest.mock('../components/WalletAuthModal', () => 'WalletAuthModal')
jest.mock('../../../../ui/QPKeyboardView', () => {
	const { createElement } = jest.requireActual('react')
	return { __esModule: true, default: ({ children, actions }) => createElement('QPKeyboardView', null, children, actions) }
})
jest.mock('../../../../ui/particles/QPAssetIcon', () => 'QPAssetIcon')
jest.mock('../../../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../../../ui/particles/QPInput', () => 'QPInput')
jest.mock('../../../../ui/particles/QPKeyValueRow', () => 'QPKeyValueRow')
jest.mock('../../../../ui/particles/QPPressable', () => 'QPPressable')
jest.mock('../../../../ui/particles/QPSegmented', () => 'QPSegmented')

import React from 'react'
import { Keyboard } from 'react-native'
import { act, create } from 'react-test-renderer'
import { useWallet } from '../../../../wallet/WalletContext'
import { useAssetCatalog } from '../walletQueries'
import { useLightningOverview } from './lightningQueries'
import { useLightningActions } from './useLightningActions'
import WalletLightningSettings from './WalletLightningSettings'

const SOL = { id: 'solana:USDT', symbol: 'USDT', stable: true, kind: 'solana', chainName: 'Solana' }
const TRON = { id: 'tron:USDT', symbol: 'USDT', stable: true, kind: 'tron', chainName: 'TRON' }
const setMode = jest.fn(async () => ({ success: true }))
const navigation = { goBack: jest.fn() }

let tree
const input = () => tree.root.findByType('QPInput')
const save = () => tree.root.find(node => node.type === 'QPButton' && node.props.testID === 'ln-settings-save')
const type = (text) => act(async () => { input().props.onChangeText(text) })
const choose = (asset) => act(async () => { tree.root.find(node => node.type === 'QPPressable' && node.props.testID === `ln-target-${asset.id}`).props.onPress() })

beforeEach(async () => {
	jest.clearAllMocks()
	useWallet.mockReturnValue({ addresses: { evm: '0x1', tron: 'T1', btc: 'bc1', stx: 'SP1', sol: 'So1' } })
	useAssetCatalog.mockReturnValue([SOL, TRON])
	useLightningActions.mockReturnValue({ setMode, rename: jest.fn() })
	useLightningOverview.mockReturnValue({
		config: {
			enabled: true, domain: 'qvpay.me', fee_bps: 40, min_threshold_usd: 5, default_threshold_usd: 10,
			targets: [{ asset: SOL.id, network_fee_usd: 0.01, min_threshold_usd: 5 }, { asset: TRON.id, network_fee_usd: 1, min_threshold_usd: 20 }],
			limits: { min_sendable_sat: 1, max_sendable_sat: 1000000, daily_usd: null },
		},
		state: { mode: 'sats', target: null, renames_left: 1, address: { name: 'pepe', address: 'pepe@qvpay.me' } },
	})
	await act(async () => { tree = create(<WalletLightningSettings navigation={navigation} route={{}} />) })
	await act(async () => { tree.root.findByType('QPSegmented').props.onChange('stable') })
})
afterEach(async () => { await act(async () => { tree.unmount() }) })

test('propone el recomendado y al vaciar el campo se queda vacío, sin dejar guardar', async () => {
	expect(input().props.value).toBe('10')
	expect(save().props.disabled).toBe(false)
	await type('')
	expect(input().props.value).toBe('')
	expect(save().props.disabled).toBe(true)
	await type('5')
	expect(input().props.value).toBe('5')
	expect(save().props.disabled).toBe(false)
})

test('por debajo del mínimo de la red no se guarda', async () => {
	await type('3')
	expect(save().props.disabled).toBe(true)
})

test('cambiar de red vuelve a su recomendado, y se guarda lo que se ve', async () => {
	await type('7')
	await choose(TRON)
	expect(input().props.value).toBe('20')
	await act(async () => { await tree.root.findByType('WalletAuthModal').props.onAuthorized() })
	expect(setMode).toHaveBeenCalledWith({ mode: 'stable', asset: TRON.id, address: 'T1', threshold: 20 })
	expect(navigation.goBack).toHaveBeenCalled()
})

test('suelta el campo antes de pedir el PIN: si no, el teclado vuelve y tapa el botón de abajo', async () => {
	const dismiss = jest.spyOn(Keyboard, 'dismiss')
	await choose(SOL)
	const modal = () => tree.root.findByType('WalletAuthModal').props.visible
	expect(modal()).toBe(false)
	await act(async () => { save().props.onPress() })
	expect(dismiss).toHaveBeenCalledTimes(1)
	expect(modal()).toBe(true)
	dismiss.mockRestore()
})
