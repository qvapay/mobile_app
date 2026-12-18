/**
 * Datos personales con el bloque del SSN de verdad: la consulta usa la ficha GUARDADA, así
 * que no se ofrece con cambios a medias, y lo que permite se refresca al entrar y al volver.
 * @jest-environment node
 */
jest.mock('../../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../../../auth/AuthContext', () => ({ useAuth: () => ({ updateUser: jest.fn() }) }))
const mockScrollTo = jest.fn()
jest.mock('../../../ui/QPKeyboardView', () => {
	const React = require('react')
	const { View } = require('react-native')
	return ({ children, actions, scrollViewRef, scrollViewProps }) => {
		React.useImperativeHandle(scrollViewRef, () => ({ scrollTo: mockScrollTo }))
		return React.createElement(View, { testID: 'scroll', ...scrollViewProps }, children, actions)
	}
})
jest.mock('../../../ui/particles/QPInput', () => 'QPInput')
jest.mock('../../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../../ui/particles/QPLoader', () => 'QPLoader')
jest.mock('../../../ui/particles/QPPressable', () => 'QPPressable')
jest.mock('../../../ui/QPModalCard', () => 'QPModalCard')
jest.mock('../../../ui/OptionPickerModal', () => 'OptionPickerModal')
jest.mock('../../../ui/AddressAutocomplete', () => 'AddressAutocomplete')
jest.mock('lottie-react-native', () => 'LottieView')
jest.mock('react-native/Libraries/Modal/Modal', () => ({ __esModule: true, default: 'Modal' }))
// El useFocusEffect de React Navigation corre al enfocar la pantalla (el paquete real es
// ESM y jest no lo transforma); `mockRefocus` es volver a ella desde otra
let mockRefocus
const mockNavigate = jest.fn()
jest.mock('@react-navigation/native', () => {
	const { useEffect } = require('react')
	return {
		useNavigation: () => ({ navigate: mockNavigate }),
		useFocusEffect: (effect) => { useEffect(() => { mockRefocus = effect; return effect() }, [effect]) },
	}
})
jest.mock('sonner-native', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() } }))
jest.mock('../../../api/userApi', () => ({
	userApi: { verifySsn: jest.fn(), getCip: jest.fn(), getUserProfile: jest.fn(), updateUser: jest.fn(), getDepositEligibility: jest.fn(), getEmailChangeState: jest.fn() },
}))
jest.mock('../../../api/transferApi', () => ({ transferApi: {} }))

import React from 'react'
import { Text } from 'react-native'
import { act, create } from 'react-test-renderer'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner-native'
import { userApi } from '../../../api/userApi'
import Userdata from './Userdata'
import CipSection from './userdata/CipSection'

const VERIFY = 'Verificar mi SSN'
const GOLD_MESSAGE = 'disponible para cuentas GOLD'

const ssn = (over = {}) => ({ status: 'none', verified_at: null, attempts_left: 3, attempts_max: 3, can_start: true, block_reason: null, message: null, ...over })
const cipWith = (verification) => ({
	us_person: true, ssn_itin_last4: '1234', addr_line1: '818 Leahy Cir', addr_line2: '', addr_city: 'Dover', addr_state: 'DE', addr_postal: '19901', addr_country: 'US',
	cip_status: 'complete', has_document_hash: true, ssn_verification: verification,
})
const NO_MATCH = cipWith(ssn({ status: 'no_match', attempts_left: 2 }))
const NEEDS_GOLD = cipWith(ssn({ can_start: false, block_reason: 'GOLD_REQUIRED' }))
const READY = cipWith(ssn())

const serveCip = (data) => userApi.getCip.mockResolvedValue({ success: true, data })

// Respuestas de la ficha retenidas por un test. Se sueltan siempre al acabar, también si
// falla: una query sin terminar programa su limpieza al cancelarse y jest no llega a cerrar
const heldCip = []
const answerHeldCip = (data) => act(async () => { heldCip.splice(0).forEach(answer => answer({ success: true, data })) })
const holdCip = () => {
	userApi.getCip.mockImplementation(() => new Promise((resolve) => { heldCip.push(resolve) }))
	return answerHeldCip
}

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })

let client
let trees = []
const open = async (params) => {
	let tree
	await act(async () => { tree = create(<QueryClientProvider client={client}><Userdata route={{ params }} /></QueryClientProvider>) })
	trees.push(tree)
	await settle()
	return tree
}
const leave = async (tree) => {
	await act(async () => { tree.unmount() })
	trees = trees.filter(item => item !== tree)
}

const buttons = (tree) => tree.root.findAllByType('QPButton')
const verifyButton = (tree) => buttons(tree).find(button => button.props.title === VERIFY)
const saveButton = (tree) => buttons(tree).at(-1)
const byTestId = (tree, testID) => tree.root.findAll(node => node.props.testID === testID && typeof node.type === 'string')
const hasText = (tree, needle) => tree.root.findAllByType(Text).some(node => [].concat(node.props.children).join('').includes(needle))
const editCip = (tree, patch) => act(async () => { tree.root.findByType(CipSection).props.onChange(patch) })

beforeEach(() => {
	jest.clearAllMocks()
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	userApi.getUserProfile.mockResolvedValue({ success: true, data: { name: 'Ana', lastname: 'Diaz', username: 'ana', email: 'ana@example.invalid', bio: '' } })
	userApi.updateUser.mockResolvedValue({ success: true, data: { name: 'Ana', lastname: 'Diaz' } })
	userApi.getDepositEligibility.mockResolvedValue({ success: true, data: {} })
	userApi.getEmailChangeState.mockResolvedValue({ success: true, data: { enabled: false } })
	serveCip(NO_MATCH)
})
afterEach(async () => {
	await answerHeldCip(READY)
	for (const tree of trees) { await act(async () => { tree.unmount() }) }
	trees = []
	client.clear()
})

describe('verificar con la ficha sin guardar', () => {
	test('un SSN corregido sin guardar no deja verificar: se gastaría un intento con el viejo', async () => {
		const tree = await open()
		expect(verifyButton(tree).props.disabled).toBe(false)
		await act(async () => { byTestId(tree, 'cip-ssn')[0].props.onChangeText('987654321') })
		expect(verifyButton(tree).props.disabled).toBe(true)
		expect(byTestId(tree, 'ssn-unsaved-hint')).toHaveLength(1)
		expect(userApi.verifySsn).not.toHaveBeenCalled()
	})

	test('una dirección a medias tampoco, y deshacer el cambio lo devuelve', async () => {
		const tree = await open()
		await editCip(tree, { addrCity: 'Newark' })
		expect(verifyButton(tree).props.disabled).toBe(true)
		await editCip(tree, { addrCity: 'Dover' })
		expect(verifyButton(tree).props.disabled).toBe(false)
		expect(byTestId(tree, 'ssn-unsaved-hint')).toHaveLength(0)
	})

	test('cambiar la bio no toca la ficha: se puede verificar', async () => {
		const tree = await open()
		await act(async () => { tree.root.findAllByType('QPInput').find(input => input.props.multiline).props.onChangeText('Hola') })
		expect(verifyButton(tree).props.disabled).toBe(false)
	})

	test('al guardar se puede verificar, y primero viaja el SSN nuevo', async () => {
		userApi.verifySsn.mockResolvedValue({ success: false, status: 409, error: 'x', details: { code: 'SSN_NO_MATCH', attempts_left: 1 } })
		const tree = await open()
		await act(async () => { byTestId(tree, 'cip-ssn')[0].props.onChangeText('987654321') })
		serveCip(cipWith(ssn()))
		await act(async () => { saveButton(tree).props.onPress() })
		await settle()
		expect(userApi.updateUser).toHaveBeenCalledWith(expect.objectContaining({ cip: expect.objectContaining({ ssn: '987654321' }) }))
		expect(verifyButton(tree).props.disabled).toBe(false)

		await act(async () => { verifyButton(tree).props.onPress() })
		await settle()
		await act(async () => { byTestId(tree, 'ssn-confirm-accept')[0].props.onPress() })
		await settle()
		expect(userApi.verifySsn).toHaveBeenCalledTimes(1)
		expect(userApi.updateUser.mock.invocationCallOrder[0]).toBeLessThan(userApi.verifySsn.mock.invocationCallOrder[0])
	})

	test('si la dirección del buscador llega con la confirmación abierta, la cierra y no verifica', async () => {
		const tree = await open()
		await act(async () => { verifyButton(tree).props.onPress() })
		await settle()
		const modal = () => tree.root.findAllByType('Modal')[0]
		await act(async () => { modal().props.onShow() })
		await settle()
		expect(modal().props.visible).toBe(true)

		await act(async () => { tree.root.findByType('AddressAutocomplete').props.onSelect({ line1: '1 Main St', city: 'Newark', state: 'DE', postal_code: '19711' }) })
		await settle()
		expect(verifyButton(tree).props.disabled).toBe(true)
		expect(modal().props.visible).toBe(false)
		// iOS lo mantiene montado mientras se va: un toque en ese momento tampoco consulta
		await act(async () => { byTestId(tree, 'ssn-confirm-accept')[0].props.onPress() })
		await settle()
		expect(userApi.verifySsn).not.toHaveBeenCalled()

		// Deshacer el cambio reactiva el botón, pero la confirmación no se reabre sola
		await act(async () => { modal().props.onDismiss() })
		await editCip(tree, { addrLine1: '818 Leahy Cir', addrCity: 'Dover', addrPostal: '19901' })
		await settle()
		expect(verifyButton(tree).props.disabled).toBe(false)
		expect(tree.root.findAllByType('Modal')).toHaveLength(0)
	})
})

describe('dirección de quien no es persona de EE. UU.', () => {
	const EMPTY = { ...cipWith(ssn({ can_start: false, block_reason: 'NOT_US_PERSON' })), us_person: false, ssn_itin_last4: null, addr_line1: '', addr_line2: '', addr_city: '', addr_state: '', addr_postal: '', addr_country: '', cip_status: 'incomplete' }

	test('con la casilla apagada salen los campos y el guardado manda la dirección con su país', async () => {
		serveCip(EMPTY)
		const tree = await open()
		expect(byTestId(tree, 'cip-intl-fields').length).toBeGreaterThan(0)
		await editCip(tree, { addrLine1: 'Calle Mayor 1', addrCity: 'Madrid', addrPostal: '28001', addrCountry: 'ES' })
		await act(async () => { saveButton(tree).props.onPress() })
		await settle()
		expect(userApi.updateUser).toHaveBeenCalledWith(expect.objectContaining({ cip: { us_person: false, addr_line1: 'Calle Mayor 1', addr_line2: '', addr_city: 'Madrid', addr_state: '', addr_postal: '28001', addr_country: 'ES' } }))
	})

	test('sin país no se manda nada', async () => {
		serveCip(EMPTY)
		const tree = await open()
		await editCip(tree, { addrLine1: 'Calle Mayor 1', addrCity: 'Madrid' })
		await act(async () => { saveButton(tree).props.onPress() })
		await settle()
		expect(userApi.updateUser).not.toHaveBeenCalled()
	})
})

describe('ficha incompleta: llegar a la sección y saber qué falta', () => {
	const EMPTY = { ...cipWith(ssn({ can_start: false, block_reason: 'NOT_US_PERSON' })), us_person: false, ssn_itin_last4: null, addr_line1: '', addr_city: '', addr_state: '', addr_postal: '', addr_country: '', cip_status: 'incomplete' }
	const highlight = (tree) => tree.root.findByType(CipSection).props.highlight
	const layout = (tree, y) => act(async () => { tree.root.findByType(CipSection).props.onLayout({ nativeEvent: { layout: { y } } }) })
	const save = async (tree) => {
		await act(async () => { saveButton(tree).props.onPress() })
		await settle()
	}

	test('desde el aviso se desplaza a la sección y resalta lo que falta; rellenarlo lo apaga', async () => {
		serveCip(EMPTY)
		const tree = await open({ focus: 'cip' })
		await layout(tree, 700)
		expect(mockScrollTo).toHaveBeenLastCalledWith({ y: 692, animated: true })
		expect(highlight(tree)).toEqual(['addrLine1', 'addrCity', 'addrCountry'])
		await editCip(tree, { addrLine1: 'Calle 1' })
		expect(highlight(tree)).toEqual(['addrCity', 'addrCountry'])
	})

	test('sigue a la sección si se mueve, hasta que el usuario arrastra', async () => {
		serveCip(EMPTY)
		const tree = await open({ focus: 'cip' })
		await layout(tree, 700)
		await layout(tree, 740)
		expect(mockScrollTo).toHaveBeenLastCalledWith({ y: 732, animated: true })
		await act(async () => { byTestId(tree, 'scroll')[0].props.onScrollBeginDrag() })
		await layout(tree, 800)
		expect(mockScrollTo).toHaveBeenCalledTimes(2)
	})

	test('desde Ajustes ni se desplaza ni resalta', async () => {
		serveCip(EMPTY)
		const tree = await open()
		await layout(tree, 700)
		expect(mockScrollTo).not.toHaveBeenCalled()
		expect(highlight(tree)).toEqual([])
	})

	test('con la ficha completa no resalta nada', async () => {
		serveCip(READY)
		expect(highlight(await open({ focus: 'cip' }))).toEqual([])
	})

	test('guardar con solo el país no dice que está completo: dice lo que falta', async () => {
		serveCip(EMPTY)
		const tree = await open()
		await editCip(tree, { addrCountry: 'CU' })
		await save(tree)
		expect(toast.success).not.toHaveBeenCalled()
		expect(toast.warning).toHaveBeenCalledWith('Perfil guardado. Faltan datos de tu cuenta', { description: 'Falta: Calle y número, Ciudad' })
		expect(highlight(tree)).toEqual(['addrLine1', 'addrCity'])
		expect(tree.root.findByType(CipSection).props.form.addrCountry).toBe('CU')
	})

	test('guardar la dirección entera es un éxito normal', async () => {
		serveCip(EMPTY)
		const tree = await open({ focus: 'cip' })
		await editCip(tree, { addrLine1: 'Calle 1', addrCity: 'Artemisa', addrCountry: 'CU' })
		await save(tree)
		expect(toast.success).toHaveBeenCalledWith('Datos actualizados correctamente')
		expect(toast.warning).not.toHaveBeenCalled()
	})

	test('si la ficha no se pudo leer no afirma que falte nada', async () => {
		userApi.getCip.mockResolvedValue({ success: false, error: 'red' })
		const tree = await open()
		await save(tree)
		expect(toast.success).toHaveBeenCalledTimes(1)
		expect(toast.warning).not.toHaveBeenCalled()
	})
})

describe('tras guardar la ficha', () => {
	const FIRST_FORM = { usPerson: true, ssn: '123-45-6789', addrLine1: '1 Main St', addrLine2: '', addrCity: 'Dover', addrState: 'DE', addrPostal: '19901' }
	const NOT_DECLARED = { ...cipWith(ssn({ can_start: false, block_reason: 'NOT_US_PERSON' })), us_person: false, ssn_itin_last4: null, addr_line1: '', addr_city: '', addr_state: '', addr_postal: '', addr_country: '', cip_status: 'incomplete' }
	const form = (tree) => tree.root.findByType(CipSection).props.form
	const SAVED_FORM = { ...FIRST_FORM, ssn: '', addrCountry: 'US' }

	const saveFirstTime = async () => {
		serveCip(NOT_DECLARED)
		const tree = await open()
		await editCip(tree, FIRST_FORM)
		return tree
	}
	const press = async (tree) => {
		await act(async () => { saveButton(tree).props.onPress() })
		await settle()
	}
	test('mientras responde la ficha, el formulario se queda con lo guardado, sin el SSN', async () => {
		const tree = await saveFirstTime()
		holdCip()
		await press(tree)
		expect(userApi.updateUser).toHaveBeenCalledTimes(1)
		expect(form(tree)).toEqual(SAVED_FORM)
	})

	test('si esa petición falla, también: el servidor ya lo aceptó', async () => {
		const tree = await saveFirstTime()
		userApi.getCip.mockResolvedValue({ success: false, error: 'red' })
		await press(tree)
		expect(form(tree)).toEqual(SAVED_FORM)
	})

	test('guardar otra vez sin cambios no reenvía la ficha', async () => {
		const tree = await saveFirstTime()
		holdCip()
		await press(tree)
		await press(tree)
		expect(userApi.updateUser).toHaveBeenCalledTimes(2)
		expect(userApi.updateUser.mock.calls[1][0]).not.toHaveProperty('cip')
	})

	test('cuando responde, manda lo del servidor y aparece el bloque', async () => {
		const tree = await saveFirstTime()
		serveCip(cipWith(ssn()))
		expect(verifyButton(tree)).toBeUndefined()
		await press(tree)
		expect(form(tree)).toEqual({ usPerson: true, ssn: '', addrLine1: '818 Leahy Cir', addrLine2: '', addrCity: 'Dover', addrState: 'DE', addrPostal: '19901', addrCountry: 'US' })
		expect(verifyButton(tree).props.disabled).toBe(false)
	})

	test('con la misma ficha en el servidor, el formulario tampoco se queda sin seguirla después', async () => {
		serveCip(READY)
		const tree = await open()
		await act(async () => { byTestId(tree, 'cip-ssn')[0].props.onChangeText('123456789') })
		await press(tree) // el mismo SSN: la ficha no cambia
		expect(form(tree).ssn).toBe('')
		serveCip(cipWith(ssn({ status: 'verified', can_start: false })))
		await act(async () => { mockRefocus() })
		await settle()
		expect(form(tree).addrLine1).toBe('818 Leahy Cir')
		serveCip({ ...READY, addr_line1: '2 Web St' })
		await act(async () => { mockRefocus() })
		await settle()
		expect(form(tree).addrLine1).toBe('2 Web St')
	})

	test('lo que se teclea mientras responde no se pisa', async () => {
		const tree = await saveFirstTime()
		const answerCip = holdCip()
		await press(tree)
		await editCip(tree, { addrCity: 'Newark' })
		await answerCip(cipWith(ssn()))
		await settle()
		expect(form(tree).addrCity).toBe('Newark')
		expect(verifyButton(tree).props.disabled).toBe(true)
	})
})

describe('lo que permite la ficha se refresca', () => {
	test('al volver de comprar GOLD ofrece verificar, sin esperar a que caduque la caché', async () => {
		serveCip(NEEDS_GOLD)
		const tree = await open()
		expect(hasText(tree, GOLD_MESSAGE)).toBe(true)
		expect(verifyButton(tree)).toBeUndefined()

		serveCip(READY)
		await act(async () => { mockRefocus() })
		await settle()
		expect(hasText(tree, GOLD_MESSAGE)).toBe(false)
		expect(verifyButton(tree).props.disabled).toBe(false)
	})

	test('al entrar de nuevo con la ficha aún en caché, también', async () => {
		serveCip(NEEDS_GOLD)
		await leave(await open())

		serveCip(READY)
		const tree = await open()
		expect(hasText(tree, GOLD_MESSAGE)).toBe(false)
		expect(verifyButton(tree).props.disabled).toBe(false)
	})

	test('al entrar con la ficha caducada se pide una sola vez', async () => {
		client.setQueryData(['user', 'cip'], READY, { updatedAt: Date.now() - 11 * 60 * 1000 })
		await open()
		expect(userApi.getCip).toHaveBeenCalledTimes(1)
	})

	test('refrescar no pisa lo que se está tecleando', async () => {
		const tree = await open()
		await act(async () => { byTestId(tree, 'cip-ssn')[0].props.onChangeText('987654321') })
		serveCip(READY)
		await act(async () => { mockRefocus() })
		await settle()
		expect(byTestId(tree, 'cip-ssn')[0].props.value).toBe('987-65-4321')
		expect(verifyButton(tree).props.disabled).toBe(true)
	})
})

describe('cambiar el correo', () => {
	const ENABLED = { enabled: true, can_start: true, problem: null, methods: ['totp'], hold_hours: 48, pending: null }
	const PENDING = { uuid: 'u', new_email: 'nu***@e***.com', execute_after: '2026-11-08T20:00:00.000Z', cancel_methods: ['totp'] }
	const entry = (tree) => tree.root.findAll(node => node.props.testID === 'userdata-email-change')
	const serveEmailChange = (data) => userApi.getEmailChangeState.mockResolvedValue({ success: true, data })

	test('sin el flujo abierto no se ofrece, y el campo sigue bloqueado', async () => {
		const tree = await open()
		expect(entry(tree)).toHaveLength(0)
		expect(tree.root.findAllByType('QPInput').find(input => input.props.prefixIconName === 'envelope').props.editable).toBe(false)
	})

	test('si la consulta falla tampoco se ofrece', async () => {
		userApi.getEmailChangeState.mockResolvedValue({ success: false, error: 'x' })
		const tree = await open()
		expect(entry(tree)).toHaveLength(0)
	})

	test('con el flujo abierto ofrece cambiarlo y lleva a la pantalla', async () => {
		serveEmailChange(ENABLED)
		const tree = await open()
		expect(hasText(tree, 'Cambiar')).toBe(true)
		await act(async () => { entry(tree)[0].props.onPress() })
		expect(mockNavigate).toHaveBeenCalledWith('EmailChange')
	})

	test('con un cambio en curso enseña a qué correo y lleva a verlo', async () => {
		serveEmailChange({ ...ENABLED, can_start: false, pending: PENDING })
		const tree = await open()
		expect(hasText(tree, 'Ver cambio')).toBe(true)
		expect(hasText(tree, 'Cambio a nu***@e***.com en curso')).toBe(true)
	})

	test('al volver a la pantalla relee el estado', async () => {
		const tree = await open()
		serveEmailChange(ENABLED)
		await act(async () => { mockRefocus() })
		await settle()
		expect(entry(tree)).toHaveLength(1)
	})
})
