/**
 * Behavior tests for the SendConfirm screen — recipient resolution, the
 * PIN/OTP confirmation step, the transferMoney payload and success/error
 * handling — node environment with every collaborator mocked (see
 * keypadAmount.test.js for why node env, and auth/screens/Login.test.js for
 * the screen-testing pattern).
 * @jest-environment node
 */
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../../auth/AuthContext', () => ({ useAuth: jest.fn() }))
jest.mock('../../hooks/OnlineStatusContext', () => ({ useOnlineStatus: jest.fn() }))
jest.mock('../../ui/QPKeyboardView', () => {
	const React = require('react')
	const { View } = require('react-native')
	return ({ children, actions }) => React.createElement(View, null, children, actions)
})
jest.mock('../../ui/particles/QPButton', () => 'QPButton')
jest.mock('./PinConfirmStep', () => 'PinConfirmStep')
jest.mock('./TransferSummaryCards', () => 'TransferSummaryCards')
jest.mock('../../api/userApi', () => ({ userApi: { searchUser: jest.fn() } }))
jest.mock('../../api/transferApi', () => ({ transferApi: { transferMoney: jest.fn() } }))
jest.mock('../../api/withdrawApi', () => ({ withdrawApi: { requestPin: jest.fn() } }))
jest.mock('@react-native-vector-icons/fontawesome6', () => 'FontAwesome6')
// Gate de KYC en passthrough — su lógica se prueba en hooks/useKycGate.test.js
jest.mock('../../hooks/useKycGate', () => ({
	__esModule: true,
	default: () => ({ requireKyc: () => true, gateVisible: false, gateMessage: null, closeGate: jest.fn() }),
	KYC_TRANSFER_THRESHOLD: 500,
}))
jest.mock('../../ui/KycGateModal', () => 'KycGateModal')
// Comprobación OFAC del destinatario controlable; modal como host (el gate real corre)
const mockResolveTransferRequired = jest.fn()
jest.mock('../../hooks/useOfacQueries', () => ({
	useOfacChecks: () => ({ resolveTransferRequired: mockResolveTransferRequired, prefetchTransfer: jest.fn() }),
}))
jest.mock('../../ui/OfacAttestationModal', () => 'OfacAttestationModal')
jest.mock('sonner-native', () => {
	const toast = jest.fn()
	toast.success = jest.fn()
	toast.error = jest.fn()
	return { toast }
})
// usePreventRemove registra si la salida está bloqueada y con qué callback
const mockPreventRemove = { enabled: false, callback: null }
jest.mock('@react-navigation/native', () => ({
	usePreventRemove: (enabled, callback) => { mockPreventRemove.enabled = enabled; mockPreventRemove.callback = callback },
}))

import React from 'react'
import { act, create } from 'react-test-renderer'
import { useAuth } from '../../auth/AuthContext'
import { useOnlineStatus } from '../../hooks/OnlineStatusContext'
import { userApi } from '../../api/userApi'
import { transferApi } from '../../api/transferApi'
import { withdrawApi } from '../../api/withdrawApi'
import { toast } from 'sonner-native'
import { ROUTES } from '../../routes'
import { resetIdempotencyKeys } from '../../helpers/idempotency'
import SendConfirm from './SendConfirm'

const RECIPIENT = { uuid: 'u-9', name: 'Ana', username: 'ana' }
const PARAMS = { send_amount: '25', user_uuid: 'u-9', description: 'para el café' }
const navigation = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() }

const renderConfirm = async (params = PARAMS) => {
	let tree
	await act(async () => { tree = create(<SendConfirm navigation={navigation} route={{ params }} />) })
	return tree
}

const buttonByTitle = (tree, title) => tree.root.findAllByType('QPButton').find(b => b.props.title === title)
const pressContinuar = (tree) => act(async () => { buttonByTitle(tree, 'Continuar').props.onPress() })
const pinStep = (tree) => tree.root.findByType('PinConfirmStep')
const enterPin = (tree, code) => act(async () => { pinStep(tree).props.onChangePin(code) })

beforeEach(() => {
	jest.clearAllMocks()
	resetIdempotencyKeys()
	mockPreventRemove.enabled = false
	mockPreventRemove.callback = null
	jest.useFakeTimers()
	useAuth.mockReturnValue({ user: { balance: 100, two_factor_secret: null } })
	useOnlineStatus.mockReturnValue({ trackUsers: jest.fn(), untrackUsers: jest.fn(), isUserOnline: jest.fn(() => false) })
	userApi.searchUser.mockResolvedValue({ success: true, data: [RECIPIENT] })
	transferApi.transferMoney.mockResolvedValue({ success: true, data: {} })
	withdrawApi.requestPin.mockResolvedValue({ success: true })
	mockResolveTransferRequired.mockResolvedValue(false)
})
afterEach(() => { jest.useRealTimers() })

describe('recipient resolution', () => {
	test('resolves the recipient and shows the transfer summary', async () => {
		const tree = await renderConfirm()
		expect(userApi.searchUser).toHaveBeenCalledWith('u-9')
		const summary = tree.root.findByType('TransferSummaryCards')
		expect(summary.props.recipientUser).toEqual(RECIPIENT)
		expect(summary.props.sendAmount).toBe('25')
		expect(summary.props.description).toBe('para el café')
	})

	test('an unknown recipient toasts an error and goes back', async () => {
		userApi.searchUser.mockResolvedValue({ success: true, data: [] })
		await renderConfirm()
		expect(toast.error).toHaveBeenCalledWith('Error', { description: 'No se pudo encontrar el usuario destinatario' })
		expect(navigation.goBack).toHaveBeenCalled()
	})

	test('a thrown lookup error toasts and goes back too', async () => {
		userApi.searchUser.mockRejectedValue(new Error('network'))
		await renderConfirm()
		expect(toast.error).toHaveBeenCalledWith('Error', { description: 'Error al cargar los datos del destinatario' })
		expect(navigation.goBack).toHaveBeenCalled()
	})

	test('no user_uuid param renders the not-found state with a Volver button', async () => {
		const tree = await renderConfirm({ send_amount: '25' })
		expect(JSON.stringify(tree.toJSON())).toContain('Usuario no encontrado')
		await act(async () => { buttonByTitle(tree, 'Volver').props.onPress() })
		expect(navigation.goBack).toHaveBeenCalled()
	})
})

describe('PIN step', () => {
	test('Continuar opens the PIN step expecting a 4-digit emailed PIN', async () => {
		const tree = await renderConfirm()
		expect(tree.root.findAllByType('PinConfirmStep')).toHaveLength(0)
		await pressContinuar(tree)
		expect(pinStep(tree).props.codeLength).toBe(4)
		expect(pinStep(tree).props.hasOTP).toBe(false)
	})

	test('a successful PIN request toasts the email hint; a failure surfaces the error', async () => {
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await act(async () => { await pinStep(tree).props.onRequestPin() })
		expect(toast.success).toHaveBeenCalledWith('PIN enviado', { description: 'Revisa tu correo electrónico' })
		withdrawApi.requestPin.mockResolvedValue({ success: false, error: 'Espera un momento' })
		await act(async () => { await pinStep(tree).props.onRequestPin() })
		expect(toast.error).toHaveBeenCalledWith('Espera un momento')
	})

	test('pressing Confirmar with an incomplete PIN toasts a validation error', async () => {
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await enterPin(tree, '1')
		await act(async () => { buttonByTitle(tree, 'Confirmar Envío').props.onPress() })
		expect(transferApi.transferMoney).not.toHaveBeenCalled()
		expect(toast.error).toHaveBeenCalledWith('Ingresa un PIN de 4 dígitos')
	})
})

describe('transfer execution', () => {
	test('a complete PIN auto-submits the transfer payload and navigates to SendSuccess', async () => {
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await enterPin(tree, '1234')
		expect(transferApi.transferMoney).toHaveBeenCalledWith({
			amount: '25',
			description: 'para el café',
			to: 'u-9',
			pin: '1234',
			idempotencyKey: expect.stringMatching(/^[A-Za-z0-9._-]{8,64}$/),
			compliance: null,
		})
		// replace: SendConfirm sale de la pila, el atrás del éxito no vuelve a ella
		expect(navigation.replace).toHaveBeenCalledWith(ROUTES.SEND_SUCCESS, {
			amount: '25',
			recipient: RECIPIENT,
			description: 'para el café',
			duplicate: false,
		})
		expect(navigation.navigate).not.toHaveBeenCalled()
	})

	test('after success nothing stays armed: the PIN step closes and its code is cleared', async () => {
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await enterPin(tree, '1234')
		expect(tree.root.findAllByType('PinConfirmStep')).toHaveLength(0)
		expect(buttonByTitle(tree, 'Confirmar Envío')).toBeUndefined()
	})

	test('a replay of a transfer already done reaches the success screen flagged as duplicate', async () => {
		transferApi.transferMoney.mockResolvedValue({ success: true, data: { transaction: 'tx-1', duplicate: true } })
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await enterPin(tree, '1234')
		expect(navigation.replace).toHaveBeenCalledWith(ROUTES.SEND_SUCCESS, expect.objectContaining({ duplicate: true }))
	})

	test('a second tap while the transfer is in flight sends nothing more', async () => {
		let resolve
		transferApi.transferMoney.mockReturnValue(new Promise(r => { resolve = r }))
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await enterPin(tree, '1234')
		// El envío automático ya salió; el toque en Confirmar no manda otro
		await act(async () => { buttonByTitle(tree, 'Confirmar Envío').props.onPress() })
		expect(transferApi.transferMoney).toHaveBeenCalledTimes(1)
		await act(async () => { resolve({ success: true, data: {} }) })
	})

	test('leaving is blocked while the request is out, and allowed once it succeeded', async () => {
		let resolve
		transferApi.transferMoney.mockReturnValue(new Promise(r => { resolve = r }))
		const tree = await renderConfirm()
		await pressContinuar(tree)
		expect(mockPreventRemove.enabled).toBe(false)
		await enterPin(tree, '1234')
		expect(mockPreventRemove.enabled).toBe(true)
		const action = { type: 'GO_BACK' }
		await act(async () => { mockPreventRemove.callback({ data: { action } }) })
		expect(toast).toHaveBeenCalledWith('Enviando el pago, espera la respuesta antes de salir')
		expect(navigation.dispatch).not.toHaveBeenCalled()
		await act(async () => { resolve({ success: true, data: {} }) })
		// El replace al éxito, si llegara mientras el bloqueo sigue puesto, pasa
		mockPreventRemove.callback({ data: { action } })
		expect(navigation.dispatch).toHaveBeenCalledWith(action)
		expect(mockPreventRemove.enabled).toBe(false)
	})

	test('a failed transfer surfaces the backend error and stays on the screen', async () => {
		transferApi.transferMoney.mockResolvedValue({ success: false, error: 'Saldo insuficiente', status: 422 })
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await enterPin(tree, '1234')
		expect(toast.error).toHaveBeenCalledWith('Error en la transacción', { description: 'Saldo insuficiente' })
		expect(navigation.replace).not.toHaveBeenCalled()
	})

	test('a network failure (no HTTP status) promises a safe retry and keeps the SAME idempotency key', async () => {
		transferApi.transferMoney.mockResolvedValue({ success: false, error: 'No se ha podido conectar con el servidor' })
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await enterPin(tree, '1234')
		expect(toast.error).toHaveBeenCalledWith('Error de red', {
			description: 'No se ha podido conectar con el servidor. Puedes reintentar sin riesgo de duplicar la operación.',
		})
		// Retry the same attempt (the pin state is unchanged, so submit via the
		// button): the key must not rotate on failure
		await act(async () => { buttonByTitle(tree, 'Confirmar Envío').props.onPress() })
		const keys = transferApi.transferMoney.mock.calls.map(([args]) => args.idempotencyKey)
		expect(keys).toHaveLength(2)
		expect(keys[1]).toBe(keys[0])
	})

	test('a thrown transfer error toasts its message', async () => {
		transferApi.transferMoney.mockRejectedValue(new Error('network down'))
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await enterPin(tree, '1234')
		expect(toast.error).toHaveBeenCalledWith('Error', { description: 'network down' })
	})
})

describe('OTP method (TOTP 2FA)', () => {
	test('toggling to OTP expects 6 digits and the pin travels as a string, leading zero intact', async () => {
		useAuth.mockReturnValue({ user: { balance: 100, two_factor_secret: 'SECRET' } })
		const tree = await renderConfirm()
		await pressContinuar(tree)
		expect(pinStep(tree).props.hasOTP).toBe(true)
		await act(async () => { pinStep(tree).props.onMethodToggle('right') })
		expect(pinStep(tree).props.codeLength).toBe(6)
		// 4 digits are not enough in OTP mode — no auto-submit yet
		await enterPin(tree, '1234')
		expect(transferApi.transferMoney).not.toHaveBeenCalled()
		await enterPin(tree, '012345')
		// transferMoney stringifies the pin, so the leading zero survives here
		// (unlike withdrawApi.withdraw — see api/withdrawApi.test.js)
		expect(transferApi.transferMoney).toHaveBeenCalledWith(expect.objectContaining({ pin: '012345' }))
	})
})

describe('OFAC certification (Cuban-national recipient)', () => {
	const ATTESTATION = {
		purposeCode: 'P-1',
		attestations: { notProhibitedOfficial: true, notProhibitedPartyMember: true, notRestrictedList: true, lawfulPurpose: true },
		language: 'es',
	}
	const ofacModal = (tree) => tree.root.findByType('OfacAttestationModal')

	test('a non-Cuban recipient never sees the certification', async () => {
		const tree = await renderConfirm()
		await pressContinuar(tree)
		expect(mockResolveTransferRequired).toHaveBeenCalledWith('u-9')
		expect(ofacModal(tree).props.visible).toBe(false)
		expect(pinStep(tree)).toBeTruthy()
	})

	test('a Cuban-national recipient must certify before the PIN step, and the payload travels', async () => {
		mockResolveTransferRequired.mockResolvedValue(true)
		const tree = await renderConfirm()
		await pressContinuar(tree)
		expect(ofacModal(tree).props).toMatchObject({ visible: true, scope: 'cuba_value', context: 'transfer' })
		expect(tree.root.findAllByType('PinConfirmStep')).toHaveLength(0)
		await act(async () => { ofacModal(tree).props.onConfirm(ATTESTATION) })
		await enterPin(tree, '1234')
		expect(transferApi.transferMoney).toHaveBeenCalledWith(expect.objectContaining({ to: 'u-9', compliance: ATTESTATION }))
	})

	test('closing the certification leaves the transfer unsent', async () => {
		mockResolveTransferRequired.mockResolvedValue(true)
		const tree = await renderConfirm()
		await pressContinuar(tree)
		await act(async () => { ofacModal(tree).props.onClose() })
		expect(tree.root.findAllByType('PinConfirmStep')).toHaveLength(0)
		expect(transferApi.transferMoney).not.toHaveBeenCalled()
	})
})
