/**
 * Los tres números de una oferta tecleados en el formulario real, cifra a cifra y con el
 * estado vivo entre pulsaciones: con dos cualesquiera sale el tercero.
 * @jest-environment node
 */
jest.mock('../../ui/QPAmountCard', () => 'QPAmountCard')
jest.mock('../../ui/particles/QPFlipButton', () => ({ __esModule: true, default: 'QPFlipButton', FLIP_BUTTON_SIZE: 40 }))
jest.mock('../../ui/particles/QPInput', () => 'QPInput')
jest.mock('../../ui/particles/QPSwitch', () => 'QPSwitch')
jest.mock('../../ui/particles/QPBadge', () => 'QPBadge')
jest.mock('../../ui/particles/QPSectionHeader', () => 'QPSectionHeader')
jest.mock('./P2PApplicantRequirementsPicker', () => 'P2PApplicantRequirementsPicker')

import React, { useState } from 'react'
import { act, create } from 'react-test-renderer'
import { createTheme } from '../../theme/themeTokens'
import { createTextStyles, createContainerStyles } from '../../theme/themeUtils'
import P2PCreateForm from './P2PCreateForm'

const theme = createTheme(true)
const textStyles = createTextStyles(theme)
const containerStyles = createContainerStyles(theme)

const INITIAL = { type: 'buy', amount: '', receive: '', rate: '', rateTyped: [], message: '', advancedOpen: false, onlyVIP: false, privateOffer: false, flexible: false, orderMin: '', orderMax: '', requirements: {} }

const Harness = ({ type }) => {
	const [form, setForm] = useState({ ...INITIAL, type })
	return (
		<P2PCreateForm
			form={form}
			onField={(field, value) => setForm(prev => ({ ...prev, [field]: value }))}
			selectedCoin={{ tick: 'BANK_CUP', name: 'CUP', coins_categories_id: 2 }}
			workingFields={[]}
			workingForm={{}}
			onChangeWorkingField={jest.fn()}
			onOpenCoinPicker={jest.fn()}
			onLaunchSavedMethods={jest.fn()}
			canCreateFlexible={false}
			user={{ balance: '20' }}
			theme={theme}
			textStyles={textStyles}
			containerStyles={containerStyles}
		/>
	)
}

const renderForm = (type = 'buy') => {
	let tree
	act(() => { tree = create(<Harness type={type} />) })
	const cards = () => tree.root.findAllByType('QPAmountCard')
	// La tasa viaja como accesorio de la segunda tarjeta: [«1 QUSD =», input, moneda]
	const rateInput = () => cards()[1].props.balanceAccessory.props.children[1]
	const change = {
		amount: (text) => cards()[0].props.onChangeAmount(text),
		receive: (text) => cards()[1].props.onChangeAmount(text),
		rate: (text) => rateInput().props.onChangeText(text),
	}
	const typeIn = (field, text) => {
		for (let i = 1; i <= text.length; i++) act(() => { change[field](text.slice(0, i)) })
	}
	const values = () => ({ amount: cards()[0].props.amount, receive: cards()[1].props.amount, rate: rateInput().props.value })
	return { typeIn, values, cards }
}

const OFFER = { amount: '12.5', receive: '8125', rate: '650' }
const ORDERS = [
	['amount', 'receive'], ['amount', 'rate'],
	['receive', 'amount'], ['receive', 'rate'],
	['rate', 'amount'], ['rate', 'receive'],
]

describe.each(['buy', 'sell'])('importe, recibido y tasa (%s)', (side) => {
	test.each(ORDERS)('%s y después %s', (first, second) => {
		const { typeIn, values } = renderForm(side)
		typeIn(first, OFFER[first])
		typeIn(second, OFFER[second])
		expect(values()).toEqual(OFFER)
	})
})

test('al vender, el chip de porcentaje cuenta como importe tecleado y respeta la tasa', () => {
	const { typeIn, values, cards } = renderForm('sell')
	typeIn('rate', '650')
	act(() => { cards()[0].props.chips.find(c => c.key === '50').onPress() })
	expect(Number(values().amount)).toBe(10)
	expect(values()).toEqual(expect.objectContaining({ receive: '6500', rate: '650' }))
})
