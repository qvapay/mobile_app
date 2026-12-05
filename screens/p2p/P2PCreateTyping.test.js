/**
 * Crear una oferta tecleando como en el teléfono, con el formulario de verdad: lo que se
 * publica es lo que se ve en las tarjetas, en cualquier orden y tecla a tecla.
 * @jest-environment node
 */
jest.mock('../../hooks/useCoins', () => ({ __esModule: true, default: () => ({ coins: [], isLoading: false }) }))
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../../auth/AuthContext', () => ({ useAuth: jest.fn() }))
jest.mock('../../api/p2pApi', () => ({ __esModule: true, default: { create: jest.fn() } }))
jest.mock('../../api/userApi', () => ({ userApi: { getPaymentMethods: jest.fn() } }))
jest.mock('../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../ui/QPCoinPicker', () => 'QPCoinPicker')
jest.mock('../../ui/QPKeyboardView', () => {
	const React = require('react')
	const { View } = require('react-native')
	return ({ children, actions }) => React.createElement(View, null, children, actions)
})
jest.mock('../../ui/SavedMethodsModal', () => 'SavedMethodsModal')
jest.mock('./P2PRequirementsGate', () => 'P2PRequirementsGate')
jest.mock('../../hooks/useCipGate', () => ({ __esModule: true, default: () => ({ requirement: null, blocking: false, openCip: jest.fn(), handleRejection: () => false }) }))
jest.mock('../../ui/CipRequiredNotice', () => 'CipRequiredNotice')
jest.mock('sonner-native', () => ({ toast: { error: jest.fn(), success: jest.fn() } }))
// Las piezas de dentro del formulario: las dos tarjetas se manejan por sus props
jest.mock('../../ui/QPAmountCard', () => 'QPAmountCard')
jest.mock('../../ui/particles/QPFlipButton', () => ({ __esModule: true, default: 'QPFlipButton', FLIP_BUTTON_SIZE: 40 }))
jest.mock('../../ui/particles/QPInput', () => 'QPInput')
jest.mock('../../ui/particles/QPSwitch', () => 'QPSwitch')
jest.mock('./P2PApplicantRequirementsPicker', () => 'P2PApplicantRequirementsPicker')
jest.mock('@react-native-vector-icons/fontawesome6', () => 'FontAwesome6')

import React from 'react'
import { act, create } from 'react-test-renderer'
import { useAuth } from '../../auth/AuthContext'
import p2pApi from '../../api/p2pApi'
import { userApi } from '../../api/userApi'
import P2PCreate from './P2PCreate'
import P2PCreateForm from './P2PCreateForm'

const BANK_CUP = { tick: 'BANK_CUP', name: 'CUP', coins_categories_id: 3 }
const USDT = { tick: 'USDT', name: 'Tether', coins_categories_id: 3 }

describe('crear una oferta tecleando', () => {
	let tree

	const cards = () => tree.root.findAllByType('QPAmountCard')
	const amountCard = () => cards()[0]
	const receiveCard = () => cards()[1]
	const form = () => tree.root.findByType(P2PCreateForm).props.form
	const selectCoin = (coin) => act(() => { tree.root.findByType('QPCoinPicker').props.onSelect(coin) })
	// Una llamada por tecla, con lo escrito hasta ahí, como un TextInput
	const typeInto = async (card, text) => {
		for (let i = 1; i <= text.length; i++) {
			await act(async () => { card().props.onChangeAmount(text.slice(0, i)) })
		}
	}
	const publish = () => act(async () => { tree.root.findByType('QPButton').props.onPress() })

	beforeEach(async () => {
		jest.clearAllMocks()
		useAuth.mockReturnValue({ user: { p2p_enabled: true, kyc: 1, phone_verified: 1, telegram_id: '123', balance: 100 } })
		p2pApi.create.mockResolvedValue({ success: true, status: 201, data: { p2p: { uuid: 'offer-1' } } })
		userApi.getPaymentMethods.mockResolvedValue({ success: true, data: [] })
		await act(async () => { tree = create(<P2PCreate navigation={{ navigate: jest.fn() }} />) })
		await selectCoin(BANK_CUP)
	})

	afterEach(async () => {
		await act(async () => { tree.unmount() })
	})

	test('el total primero y luego el importe: se publica el total que se tecleó', async () => {
		await typeInto(receiveCard, '6500')
		await typeInto(amountCard, '10')
		// Antes, el «1» de «10» fijaba una tasa de 6500 y la tarjeta pasaba a 65000
		expect(receiveCard().props.amount).toBe('6500')
		await publish()
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'buy', coin: 'BANK_CUP', amount: 10, receive: 6500 }))
	})

	test('el importe primero y luego el total: igual', async () => {
		await typeInto(amountCard, '10')
		await typeInto(receiveCard, '6500')
		await publish()
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 10, receive: 6500 }))
	})

	test('cambiar de moneda borra la tasa y de dónde salió', async () => {
		await typeInto(receiveCard, '6500')
		await typeInto(amountCard, '10')
		expect(form()).toMatchObject({ rate: '650', rateFrom: 'amount' })
		await selectCoin(USDT)
		expect(form()).toMatchObject({ amount: '10', receive: '', rate: '', rateFrom: '' })
	})
})
