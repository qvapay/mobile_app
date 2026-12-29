/**
 * Behavior tests for the P2P offer creation screen: the requirements gate, the
 * coin catalog, publish validations (amounts, ratio fields from working_data),
 * the `POST /p2p/create` payload (201 contract) and the saved payment methods
 * picker — node environment with every collaborator mocked (see
 * auth/screens/Login.test.js for the screen-testing pattern).
 * @jest-environment node
 */
let mockCoinCatalog = []
jest.mock('../../hooks/useCoins', () => ({
	__esModule: true,
	default: () => ({ coins: mockCoinCatalog, isLoading: false }),
}))
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../../auth/AuthContext', () => ({ useAuth: jest.fn() }))
jest.mock('../../api/coinsApi', () => ({ __esModule: true, default: { index: jest.fn() } }))
jest.mock('../../api/p2pApi', () => ({ __esModule: true, default: { create: jest.fn() } }))
jest.mock('../../api/userApi', () => ({ userApi: { getPaymentMethods: jest.fn() } }))
jest.mock('../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../ui/QPCoinPicker', () => 'QPCoinPicker')
jest.mock('../../ui/QPKeyboardView', () => {
	const React = require('react')
	const { View } = require('react-native')
	return ({ children, actions }) => React.createElement(View, null, children, actions)
})
jest.mock('./P2PCreateForm', () => 'P2PCreateForm')
jest.mock('../../ui/SavedMethodsModal', () => 'SavedMethodsModal')
jest.mock('./P2PRequirementsGate', () => 'P2PRequirementsGate')
// Puerta de la ficha CIP en passthrough: sus reglas se prueban en helpers/cipRequirement.test.js
jest.mock('../../hooks/useCipGate', () => ({ __esModule: true, default: () => ({ requirement: null, blocking: false, openCip: jest.fn(), handleRejection: () => false }) }))
jest.mock('../../ui/CipRequiredNotice', () => 'CipRequiredNotice')
jest.mock('../../hooks/usePaymentMethodsQuery', () => ({ usePaymentMethodsQuery: () => ({ data: [] }) }))
jest.mock('./P2PPayerCard', () => 'P2PPayerCard')
jest.mock('sonner-native', () => ({ toast: { error: jest.fn(), success: jest.fn() } }))

import React from 'react'
import { act, create } from 'react-test-renderer'
import { useAuth } from '../../auth/AuthContext'
import coinsApi from '../../api/coinsApi'
import p2pApi from '../../api/p2pApi'
import { userApi } from '../../api/userApi'
import { toast } from 'sonner-native'
import P2PCreate from './P2PCreate'

const navigation = { navigate: jest.fn() }

// A coin whose working_data drives two dynamic payment-details fields
const BANK_CUP = {
	tick: 'BANK_CUP',
	name: 'CUP',
	working_data: JSON.stringify([{ name: 'Card Number' }, { name: 'Phone' }]),
}
// A coin without payment-details fields
const USDT = { tick: 'USDT', name: 'Tether' }
// Efectivo: `working_data` real de producción (2026-12-07), con el select viejo de provincia
const USDCASH = {
	tick: 'USDCASH',
	name: 'USD CASH',
	working_data: JSON.stringify([
		{ name: 'Nombre y Apellidos', type: 'text', required: true },
		{ name: 'Carnet de Identidad', type: 'text', required: true },
		{ name: 'Nro de Celular', type: 'phone', required: true },
		{ name: 'Dirección', type: 'text', required: true },
		{ name: 'Municipio', type: 'text', required: true },
		{ name: 'Provincia', type: 'select', options: [{ value: 'La Habana' }, { value: 'Santa Clara' }], required: true },
	]),
}

const renderCreate = async () => {
	let tree
	await act(async () => { tree = create(<P2PCreate navigation={navigation} />) })
	return tree
}

const formPanel = (tree) => tree.root.findByType('P2PCreateForm')
const publishButton = (tree) => tree.root.findByType('QPButton')

const selectCoin = (tree, coin) =>
	act(() => { tree.root.findByType('QPCoinPicker').props.onSelect(coin) })

const setField = (tree, field, value) =>
	act(() => { formPanel(tree).props.onField(field, value) })

const setWorkingField = (tree, key, value) =>
	act(() => { formPanel(tree).props.onChangeWorkingField(key, value) })

const fillOffer = async (tree, { coin = USDT, amount = '50', receive = '480' } = {}) => {
	selectCoin(tree, coin)
	setField(tree, 'amount', amount)
	setField(tree, 'receive', receive)
}

const pressPublish = (tree) => act(async () => { publishButton(tree).props.onPress() })

beforeEach(() => {
	jest.clearAllMocks()
	// Usuario que cumple los CUATRO requisitos del backend: con cualquiera sin
	// cumplir, la pantalla es la portada de requisitos y no el formulario
	useAuth.mockReturnValue({ user: { p2p_enabled: true, kyc: 1, phone_verified: 1, telegram_id: '123' } })
	coinsApi.index.mockResolvedValue({ data: [] })
	p2pApi.create.mockResolvedValue({ success: true, status: 201, data: { p2p: { uuid: 'offer-1' } } })
	userApi.getPaymentMethods.mockResolvedValue({ success: true, data: [] })
})

describe('requirements gate and coin catalog', () => {
	test('users without p2p_enabled only see the requirements gate', async () => {
		useAuth.mockReturnValue({ user: { p2p_enabled: false } })
		const tree = await renderCreate()
		expect(tree.root.findByType('P2PRequirementsGate')).toBeDefined()
		expect(tree.root.findAllByType('P2PCreateForm')).toHaveLength(0)
	})

	// /p2p/create comprueba los mismos cuatro requisitos que el mercado: sin KYC
	// el formulario solo llevaría a un 400
	test('sin KYC tampoco se llega al formulario', async () => {
		useAuth.mockReturnValue({ user: { p2p_enabled: true, kyc: 0, phone_verified: 1, telegram_id: '123' } })
		const tree = await renderCreate()
		expect(tree.root.findByType('P2PRequirementsGate')).toBeDefined()
		expect(tree.root.findAllByType('P2PCreateForm')).toHaveLength(0)
	})

	test('el catálogo llega de la caché compartida, sin pedirlo al montar', async () => {
		const coins = [{ name: 'Bancarias', coins: [BANK_CUP] }]
		mockCoinCatalog = coins
		const tree = await renderCreate()
		expect(tree.root.findByType('QPCoinPicker').props.coins).toBe(coins)
	})
})

describe('publish button state', () => {
	test('stays disabled until coin and both amounts are set, then shows the buy label', async () => {
		const tree = await renderCreate()
		expect(publishButton(tree).props.disabled).toBe(true)
		await fillOffer(tree)
		expect(publishButton(tree).props.disabled).toBe(false)
		expect(publishButton(tree).props.title).toBe('Comprar $50')
	})

	test('switching to sell flips the label', async () => {
		const tree = await renderCreate()
		await fillOffer(tree)
		setField(tree, 'type', 'sell')
		expect(publishButton(tree).props.title).toBe('Vender $50')
	})
})

describe('cambiar de moneda', () => {
	test('vacía la tasa y lo recibido, y deja el importe como único tecleado', async () => {
		const tree = await renderCreate()
		await fillOffer(tree, { coin: USDT })
		setField(tree, 'rate', '9.6')
		setField(tree, 'rateTyped', ['receive', 'rate'])
		selectCoin(tree, BANK_CUP)
		expect(formPanel(tree).props.form).toEqual(expect.objectContaining({ amount: '50', receive: '', rate: '', rateTyped: ['amount'] }))
	})
})

describe('publish validations', () => {
	test('rejects publishing without a coin', async () => {
		const tree = await renderCreate()
		setField(tree, 'amount', '50')
		setField(tree, 'receive', '480')
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Datos incompletos', { description: 'Debes seleccionar una moneda' })
		expect(p2pApi.create).not.toHaveBeenCalled()
	})

	test('rejects publishing with a missing amount', async () => {
		const tree = await renderCreate()
		selectCoin(tree, USDT)
		setField(tree, 'amount', '50')
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Datos incompletos', { description: 'Debes completar los montos de comprar y vender' })
		expect(p2pApi.create).not.toHaveBeenCalled()
	})

	test('rejects zero or non-numeric amounts', async () => {
		const tree = await renderCreate()
		await fillOffer(tree, { amount: '0', receive: 'abc' })
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Montos inválidos', expect.anything())
		expect(p2pApi.create).not.toHaveBeenCalled()
	})

	test('requires every working_data field of the selected coin before publishing', async () => {
		const tree = await renderCreate()
		await fillOffer(tree, { coin: BANK_CUP })
		setWorkingField(tree, 'card_number', '9224 0699 9632 8054')
		// "Phone" left empty
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Faltan datos', expect.anything())
		expect(p2pApi.create).not.toHaveBeenCalled()
	})
})

describe('offer creation', () => {
	test('publishes the full payload (normalizing comma decimals) and navigates to the created offer', async () => {
		useAuth.mockReturnValue({ user: { p2p_enabled: true, kyc: 1, phone_verified: 1, telegram_id: '123', golden_check: 1 } })
		const tree = await renderCreate()
		await fillOffer(tree, { coin: BANK_CUP, amount: '10,5', receive: '4200,75' })
		setWorkingField(tree, 'card_number', '9224 0699 9632 8054')
		setWorkingField(tree, 'phone', '55555555')
		setField(tree, 'message', 'Pago rápido')
		setField(tree, 'onlyVIP', true)
		await pressPublish(tree)
		expect(p2pApi.create).toHaveBeenCalledWith({
			type: 'buy',
			coin: 'BANK_CUP',
			amount: 10.5,
			receive: 4200.75,
			details: [
				{ name: 'Card Number', value: '9224 0699 9632 8054' },
				{ name: 'Phone', value: '55555555' },
			],
			only_vip: 1,
			private: 0,
			message: 'Pago rápido',
			idempotency_key: expect.stringMatching(/^[A-Za-z0-9._-]{8,64}$/),
		})
		expect(toast.success).toHaveBeenCalledWith('Listo', { description: 'Tu oferta se ha creado correctamente' })
		expect(navigation.navigate).toHaveBeenCalledWith('P2POffer', { p2p_uuid: 'offer-1' })
	})

	test('applicant requirements travel only with their active keys', async () => {
		const tree = await renderCreate()
		await fillOffer(tree)
		setField(tree, 'requirements', { min_completed: 25, min_rating: null, min_account_days: 30, min_trustscore: null })
		await pressPublish(tree)
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({ requirements: { min_completed: 25, min_account_days: 30 } }))
	})

	test('no requirements = no requirements key', async () => {
		const tree = await renderCreate()
		await fillOffer(tree)
		await pressPublish(tree)
		expect(p2pApi.create.mock.calls[0][0]).not.toHaveProperty('requirements')
	})

	test('the custom message is GOLD-only and capped at 79 chars', async () => {
		const tree = await renderCreate()
		await fillOffer(tree)
		setField(tree, 'message', 'hola')
		await pressPublish(tree)
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({ message: '' }))

		p2pApi.create.mockClear()
		useAuth.mockReturnValue({ user: { p2p_enabled: true, kyc: 1, phone_verified: 1, telegram_id: '123', golden_check: 1 } })
		const gold = await renderCreate()
		await fillOffer(gold)
		setField(gold, 'message', 'x'.repeat(100))
		await pressPublish(gold)
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({ message: 'x'.repeat(79) }))
	})

	test('range offers are open to KYC accounts (no VIP needed)', async () => {
		const tree = await renderCreate()
		expect(formPanel(tree).props.canCreateFlexible).toBe(true)
		await fillOffer(tree, { amount: '100' })
		setField(tree, 'flexible', true)
		setField(tree, 'orderMin', '10')
		setField(tree, 'orderMax', '50')
		await pressPublish(tree)
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({ offer_kind: 'flexible', order_min: 10, order_max: 50 }))
	})

	test('FLEXIBLE_OFFER_EXISTS shows the server explanation', async () => {
		p2pApi.create.mockResolvedValue({ success: false, status: 409, error: 'Ya tienes una oferta por rango de USDT', details: { code: 'FLEXIBLE_OFFER_EXISTS' } })
		const tree = await renderCreate()
		await fillOffer(tree)
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Ya tienes una oferta por rango', { description: 'Ya tienes una oferta por rango de USDT' })
	})

	test('coins without working_data publish an empty details array', async () => {
		const tree = await renderCreate()
		await fillOffer(tree)
		await pressPublish(tree)
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({ coin: 'USDT', details: [] }))
	})

	test('a non-201 response surfaces the API error and does not navigate', async () => {
		p2pApi.create.mockResolvedValue({ success: false, status: 422, error: 'Ya tienes una oferta abierta' })
		const tree = await renderCreate()
		await fillOffer(tree)
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Error al crear la oferta', { description: 'Ya tienes una oferta abierta' })
		expect(navigation.navigate).not.toHaveBeenCalled()
		expect(publishButton(tree).props.loading).toBe(false)
	})

	test('an idempotent replay (duplicate: true) navigates to the ORIGINAL offer', async () => {
		p2pApi.create.mockResolvedValue({ success: true, status: 200, data: { duplicate: true, p2p: { uuid: 'offer-original' } } })
		const tree = await renderCreate()
		await fillOffer(tree)
		await pressPublish(tree)
		expect(toast.success).toHaveBeenCalledWith('Listo', { description: 'Esta oferta ya se había creado — te llevamos a ella' })
		expect(navigation.navigate).toHaveBeenCalledWith('P2POffer', { p2p_uuid: 'offer-original' })
	})

	test('a network failure (no HTTP status) promises a safe retry and keeps the SAME idempotency key', async () => {
		p2pApi.create.mockResolvedValue({ success: false, error: 'No se ha podido conectar con el servidor' })
		const tree = await renderCreate()
		await fillOffer(tree)
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Error de red', {
			description: 'No se ha podido conectar con el servidor. Puedes reintentar sin riesgo de duplicar la operación.',
		})
		// Retry the same attempt: the key must not rotate on failure
		await pressPublish(tree)
		const keys = p2pApi.create.mock.calls.map(([payload]) => payload.idempotency_key)
		expect(keys).toHaveLength(2)
		expect(keys[1]).toBe(keys[0])
	})

	test('a thrown network error is toasted with its message', async () => {
		p2pApi.create.mockRejectedValue(new Error('Network Error'))
		const tree = await renderCreate()
		await fillOffer(tree)
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Error al crear la oferta', { description: 'Network Error' })
	})
})

describe('saved payment methods', () => {
	test('opening the picker without a coin selected only toasts', async () => {
		const tree = await renderCreate()
		await act(async () => { formPanel(tree).props.onLaunchSavedMethods() })
		expect(toast.error).toHaveBeenCalledWith('Selecciona una moneda')
		expect(userApi.getPaymentMethods).not.toHaveBeenCalled()
	})

	test('loads the saved methods filtered by the selected coin and opens the modal', async () => {
		const cupMethod = { id: 1, coin: { tick: 'BANK_CUP' }, details: [] }
		userApi.getPaymentMethods.mockResolvedValue({
			success: true,
			data: [cupMethod, { id: 2, coin: { tick: 'USDT' }, details: [] }],
		})
		const tree = await renderCreate()
		selectCoin(tree, BANK_CUP)
		await act(async () => { formPanel(tree).props.onLaunchSavedMethods() })
		const modal = tree.root.findByType('SavedMethodsModal')
		expect(modal.props.visible).toBe(true)
		expect(modal.props.methods).toEqual([cupMethod])
	})

	test('selecting a saved method maps its details into the working form and closes the modal', async () => {
		userApi.getPaymentMethods.mockResolvedValue({
			success: true,
			data: [{ id: 1, coin: { tick: 'BANK_CUP' }, details: [] }],
		})
		const tree = await renderCreate()
		selectCoin(tree, BANK_CUP)
		await act(async () => { formPanel(tree).props.onLaunchSavedMethods() })
		const method = {
			details: [
				{ name: 'Card Number', value: '9224 0699 9632 8054' },
				{ name: 'Other', value: 'ignored' },
			],
		}
		await act(async () => { tree.root.findByType('SavedMethodsModal').props.onSelect(method) })
		expect(formPanel(tree).props.workingForm).toEqual({ card_number: '9224 0699 9632 8054', phone: '' })
		expect(tree.root.findByType('SavedMethodsModal').props.visible).toBe(false)
	})

	test('a failed methods fetch surfaces the error without opening the modal', async () => {
		userApi.getPaymentMethods.mockResolvedValue({ success: false, error: 'No autorizado' })
		const tree = await renderCreate()
		selectCoin(tree, BANK_CUP)
		await act(async () => { formPanel(tree).props.onLaunchSavedMethods() })
		expect(toast.error).toHaveBeenCalledWith('No autorizado')
		expect(tree.root.findByType('SavedMethodsModal').props.visible).toBe(false)
	})
})

describe('lugar del efectivo', () => {
	test('una moneda de efectivo pide provincia y municipio del catálogo; las demás no', async () => {
		const tree = await renderCreate()
		selectCoin(tree, USDCASH)
		expect(formPanel(tree).props.cashPlace).toEqual({ provinceKey: 'provincia', municipalityKey: 'municipio' })
		selectCoin(tree, BANK_CUP)
		expect(formPanel(tree).props.cashPlace).toBeNull()
		selectCoin(tree, USDT)
		expect(formPanel(tree).props.cashPlace).toBeNull()
	})

	test('el lugar elegido viaja en details con los nombres del catálogo', async () => {
		const tree = await renderCreate()
		await fillOffer(tree, { coin: USDCASH, amount: '100', receive: '100' })
		setWorkingField(tree, 'nombre_y_apellidos', 'Ana Pérez')
		setWorkingField(tree, 'carnet_de_identidad', '87021332646')
		setWorkingField(tree, 'nro_de_celular', '55555555')
		setWorkingField(tree, 'direcci_n', 'Calle 23 #456')
		setWorkingField(tree, 'provincia', 'La Habana')
		setWorkingField(tree, 'municipio', 'Playa')
		await pressPublish(tree)
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({
			coin: 'USDCASH',
			details: expect.arrayContaining([
				{ name: 'Provincia', value: 'La Habana' },
				{ name: 'Municipio', value: 'Playa' },
			]),
		}))
	})

	test('sin municipio elegido no se publica', async () => {
		const tree = await renderCreate()
		await fillOffer(tree, { coin: USDCASH, amount: '100', receive: '100' })
		for (const key of ['nombre_y_apellidos', 'carnet_de_identidad', 'nro_de_celular', 'direcci_n']) setWorkingField(tree, key, 'x')
		setWorkingField(tree, 'provincia', 'La Habana')
		await pressPublish(tree)
		expect(toast.error).toHaveBeenCalledWith('Faltan datos', expect.anything())
		expect(p2pApi.create).not.toHaveBeenCalled()
	})

	test('un método guardado a mano llega con el lugar del catálogo; lo que no se reconoce, vacío', async () => {
		userApi.getPaymentMethods.mockResolvedValue({ success: true, data: [{ id: 1, coin: { tick: 'USDCASH' }, details: [] }] })
		const tree = await renderCreate()
		selectCoin(tree, USDCASH)
		await act(async () => { formPanel(tree).props.onLaunchSavedMethods() })
		const pick = (details) => act(async () => { tree.root.findByType('SavedMethodsModal').props.onSelect({ details }) })

		await pick([
			{ name: 'Nombre y Apellidos', value: 'Ana Pérez' },
			{ name: 'Municipio', value: '10 de octubre' },
			{ name: 'Provincia', value: 'Habana' },
		])
		expect(formPanel(tree).props.workingForm).toEqual(expect.objectContaining({ nombre_y_apellidos: 'Ana Pérez', provincia: 'La Habana', municipio: 'Diez de Octubre' }))

		await pick([{ name: 'Municipio', value: 'Vedado' }, { name: 'Provincia', value: 'La Habana' }])
		expect(formPanel(tree).props.workingForm).toEqual(expect.objectContaining({ provincia: 'La Habana', municipio: '' }))
	})
})

describe('¿desde qué cuenta vas a pagar?', () => {
	const ZELLE = { tick: 'ZELLE', name: 'Zelle' }
	const CUBA_USER = { p2p_enabled: true, kyc: 1, phone_verified: 1, telegram_id: '123', p2p_payer: { ask: true, ticks: ['ZELLE', 'PAYPAL'] } }
	const payerCard = (tree) => tree.root.findAllByType('P2PPayerCard')[0]

	test('una compra en ZELLE de una cuenta de Cuba espera a la cuenta y la manda', async () => {
		useAuth.mockReturnValue({ user: CUBA_USER })
		const tree = await renderCreate()
		await fillOffer(tree, { coin: ZELLE })
		expect(payerCard(tree)).toBeDefined()
		expect(publishButton(tree).props.disabled).toBe(true)

		act(() => { payerCard(tree).props.onChange({ source: 'typed', payment_method_id: null, name: 'Ana López Pérez', country: 'US', relationship: 'self' }) })
		expect(publishButton(tree).props.disabled).toBe(false)
		await pressPublish(tree)
		expect(p2pApi.create).toHaveBeenCalledWith(expect.objectContaining({
			type: 'buy',
			coin: 'ZELLE',
			payer: { source: 'typed', name: 'Ana López Pérez', country: 'US', relationship: 'self' },
		}))
	})

	test('un nombre con números deja el botón apagado', async () => {
		useAuth.mockReturnValue({ user: CUBA_USER })
		const tree = await renderCreate()
		await fillOffer(tree, { coin: ZELLE })
		act(() => { payerCard(tree).props.onChange({ source: 'typed', payment_method_id: null, name: 'Ana 123', country: 'US', relationship: '' }) })
		expect(publishButton(tree).props.disabled).toBe(true)
	})

	test('una venta, otra moneda o una cuenta sin la pregunta no la enseñan ni mandan payer', async () => {
		useAuth.mockReturnValue({ user: CUBA_USER })
		const tree = await renderCreate()
		await fillOffer(tree, { coin: ZELLE })
		setField(tree, 'type', 'sell')
		expect(payerCard(tree)).toBeUndefined()

		setField(tree, 'type', 'buy')
		selectCoin(tree, USDT)
		expect(payerCard(tree)).toBeUndefined()
		// Otra moneda vacía lo recibido: se vuelve a escribir
		setField(tree, 'receive', '480')
		await pressPublish(tree)
		expect(p2pApi.create.mock.calls[0][0].payer).toBeUndefined()
	})

	test('cambiar de moneda olvida la cuenta elegida', async () => {
		useAuth.mockReturnValue({ user: CUBA_USER })
		const tree = await renderCreate()
		await fillOffer(tree, { coin: ZELLE })
		act(() => { payerCard(tree).props.onChange({ source: 'saved', payment_method_id: '9', name: '', country: 'US', relationship: '' }) })
		selectCoin(tree, { tick: 'PAYPAL', name: 'PayPal' })
		expect(payerCard(tree).props.value.source).toBe(null)
	})
})
