/**
 * Provincia y municipio de una oferta de efectivo al crearla: los selectores del catálogo del
 * país y su sitio dentro del formulario (en lugar de los dos campos de texto).
 * @jest-environment node
 */
jest.mock('../../ui/particles/QPSelectField', () => 'QPSelectField')
jest.mock('../../ui/OptionPickerModal', () => 'OptionPickerModal')
// Formulario: solo interesa el bloque de los datos de pago
jest.mock('../../ui/QPAmountCard', () => 'QPAmountCard')
jest.mock('../../ui/particles/QPFlipButton', () => ({ __esModule: true, default: 'QPFlipButton', FLIP_BUTTON_SIZE: 40 }))
jest.mock('../../ui/particles/QPInput', () => 'QPInput')
jest.mock('../../ui/particles/QPSwitch', () => 'QPSwitch')
jest.mock('../../ui/particles/QPBadge', () => 'QPBadge')
jest.mock('../../ui/particles/QPSectionHeader', () => 'QPSectionHeader')
jest.mock('./P2PApplicantRequirementsPicker', () => 'P2PApplicantRequirementsPicker')

import React from 'react'
import { act, create } from 'react-test-renderer'
import { createTheme } from '../../theme/themeTokens'
import { createTextStyles, createContainerStyles } from '../../theme/themeUtils'
import P2PCashPlaceFields from './P2PCashPlaceFields'
import P2PCreateForm from './P2PCreateForm'

const theme = createTheme(true)
const textStyles = createTextStyles(theme)
const containerStyles = createContainerStyles(theme)

const render = (element) => {
	let tree
	act(() => { tree = create(element) })
	return tree
}

const renderFields = (props = {}) => {
	const onChange = jest.fn()
	const tree = render(<P2PCashPlaceFields province="" municipality="" onChange={onChange} theme={theme} textStyles={textStyles} {...props} />)
	const [provinceField, municipalityField] = tree.root.findAllByType('QPSelectField')
	const [provincePicker, municipalityPicker] = tree.root.findAllByType('OptionPickerModal')
	return { tree, onChange, provinceField, municipalityField, provincePicker, municipalityPicker }
}

describe('P2PCashPlaceFields', () => {

	test('sin provincia: las 16 provincias y el municipio deshabilitado', () => {
		const { provinceField, municipalityField, provincePicker } = renderFields()
		expect(provinceField.props.value).toBe('')
		expect(provinceField.props.placeholder).toBe('Provincia')
		expect(municipalityField.props.disabled).toBe(true)
		expect(municipalityField.props.placeholder).toBe('Elige la provincia primero')
		expect(provincePicker.props.options).toHaveLength(16)
		expect(provincePicker.props.options).toContainEqual({ value: 'IJV', label: 'Isla de la Juventud' })
		expect(provincePicker.props.searchable).toBe(true)
	})

	test('elegir una provincia escribe su nombre y vacía el municipio', () => {
		const { onChange, provinceField, provincePicker, tree } = renderFields({ province: 'La Habana', municipality: 'Playa' })
		act(() => { provinceField.props.onPress() })
		expect(tree.root.findAllByType('OptionPickerModal')[0].props.visible).toBe(true)
		act(() => { provincePicker.props.onSelect('HOL') })
		expect(onChange).toHaveBeenCalledWith({ province: 'Holguín', municipality: '' })
		expect(tree.root.findAllByType('OptionPickerModal')[0].props.visible).toBe(false)
	})

	test('volver a elegir la misma provincia no borra el municipio', () => {
		const { onChange, provincePicker } = renderFields({ province: 'La Habana', municipality: 'Playa' })
		act(() => { provincePicker.props.onSelect('LHA') })
		expect(onChange).not.toHaveBeenCalled()
	})

	test('los municipios son los de la provincia elegida, también fuera del tarifario de entregas', () => {
		const { municipalityField, municipalityPicker, onChange } = renderFields({ province: 'Holguín' })
		expect(municipalityField.props.disabled).toBe(false)
		expect(municipalityPicker.props.title).toBe('Municipio en Holguín')
		expect(municipalityPicker.props.options.map(o => o.label)).toEqual(expect.arrayContaining(['Holguín', 'Moa', 'Banes']))
		act(() => { municipalityPicker.props.onSelect('Moa') })
		expect(onChange).toHaveBeenCalledWith({ province: 'Holguín', municipality: 'Moa' })
	})

	test('pinta lo guardado con los nombres del catálogo', () => {
		const { provinceField, municipalityField, municipalityPicker } = renderFields({ province: 'La Habana', municipality: 'Plaza de la Revolución' })
		expect(provinceField.props.value).toBe('La Habana')
		expect(municipalityField.props.value).toBe('Plaza de la Revolución')
		expect(municipalityPicker.props.selected).toBe('Plaza de la Revolución')
	})
})

describe('P2PCreateForm con efectivo', () => {
	const FIELDS = [
		{ name: 'Nombre y Apellidos', type: 'text' },
		{ name: 'Municipio', type: 'text' },
		{ name: 'Provincia', type: 'select', options: [{ value: 'La Habana' }] },
		{ name: 'Nro de Celular', type: 'phone' },
	]
	const FORM = { type: 'sell', amount: '', receive: '', rate: '', rateTyped: [], message: '', advancedOpen: false, onlyVIP: false, privateOffer: false, flexible: false, orderMin: '', orderMax: '', requirements: {} }

	const renderForm = (cashPlace) => {
		const onChangeWorkingField = jest.fn()
		const tree = render(
			<P2PCreateForm
				form={FORM}
				onField={jest.fn()}
				selectedCoin={{ tick: 'USDCASH', name: 'USD CASH' }}
				workingFields={FIELDS}
				workingForm={{ provincia: 'La Habana', municipio: 'Playa' }}
				onChangeWorkingField={onChangeWorkingField}
				cashPlace={cashPlace}
				onOpenCoinPicker={jest.fn()}
				onLaunchSavedMethods={jest.fn()}
				canCreateFlexible={false}
				user={{ balance: '10' }}
				theme={theme}
				textStyles={textStyles}
				containerStyles={containerStyles}
			/>,
		)
		return { tree, onChangeWorkingField }
	}

	test('los dos selectores van donde estaba Municipio, y el resto sigue siendo texto', () => {
		const { tree, onChangeWorkingField } = renderForm({ provinceKey: 'provincia', municipalityKey: 'municipio' })
		const inputs = tree.root.findAllByType('QPInput').map(i => i.props.placeholder)
		expect(inputs).toEqual(['Nombre y Apellidos', 'Nro de Celular'])
		const place = tree.root.findAllByType(P2PCashPlaceFields)
		expect(place).toHaveLength(1)
		expect(place[0].props).toEqual(expect.objectContaining({ province: 'La Habana', municipality: 'Playa' }))
		act(() => { place[0].props.onChange({ province: 'Holguín', municipality: '' }) })
		expect(onChangeWorkingField).toHaveBeenCalledWith('provincia', 'Holguín')
		expect(onChangeWorkingField).toHaveBeenCalledWith('municipio', '')
	})

	test('sin lugar de efectivo, todos los campos son de texto como siempre', () => {
		const { tree } = renderForm(null)
		expect(tree.root.findAllByType('QPInput').map(i => i.props.placeholder)).toEqual(['Nombre y Apellidos', 'Municipio', 'Provincia', 'Nro de Celular'])
		expect(tree.root.findAllByType(P2PCashPlaceFields)).toHaveLength(0)
	})
})
