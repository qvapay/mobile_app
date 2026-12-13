/**
 * @jest-environment node
 */
import {
	EMPTY_PAYER, payerApplies, payerChoiceComplete, payerDisplayName, payerNameValid, payerPayload, savedMethodId, savedMethodLabel,
} from './p2pPayer'

const TICKS = ['ZELLE', 'PAYPAL', 'CASHAPP', 'VENMO', 'APPLECASH', 'CHIME', 'BANK', 'SKRILL']
const cuba = { p2p_payer: { ask: true, ticks: TICKS } }

describe('payerApplies', () => {
	it('pregunta a quien paga el fiat con un método de la lista', () => {
		expect(payerApplies(cuba, { action: 'apply', offerType: 'sell', tick: 'ZELLE' })).toBe(true)
		expect(payerApplies(cuba, { action: 'create', offerType: 'buy', tick: 'PAYPAL' })).toBe(true)
	})

	it('no pregunta a quien entrega el saldo', () => {
		expect(payerApplies(cuba, { action: 'apply', offerType: 'buy', tick: 'ZELLE' })).toBe(false)
		expect(payerApplies(cuba, { action: 'create', offerType: 'sell', tick: 'ZELLE' })).toBe(false)
	})

	it('compara el tick sin distinguir mayúsculas', () => {
		expect(payerApplies(cuba, { action: 'apply', offerType: 'sell', tick: 'zelle' })).toBe(true)
		expect(payerApplies({ p2p_payer: { ask: true, ticks: ['zelle'] } }, { action: 'apply', offerType: 'sell', tick: 'ZELLE' })).toBe(true)
	})

	it('no pregunta con métodos fuera de la lista', () => {
		expect(payerApplies(cuba, { action: 'apply', offerType: 'sell', tick: 'BANK_CUP' })).toBe(false)
		expect(payerApplies(cuba, { action: 'apply', offerType: 'sell', tick: '' })).toBe(false)
	})

	it('sin el campo, con ask false o con datos raros, nunca', () => {
		expect(payerApplies({}, { action: 'apply', offerType: 'sell', tick: 'ZELLE' })).toBe(false)
		expect(payerApplies(null, { action: 'apply', offerType: 'sell', tick: 'ZELLE' })).toBe(false)
		expect(payerApplies({ p2p_payer: { ask: false, ticks: TICKS } }, { action: 'apply', offerType: 'sell', tick: 'ZELLE' })).toBe(false)
		expect(payerApplies({ p2p_payer: { ask: true } }, { action: 'apply', offerType: 'sell', tick: 'ZELLE' })).toBe(false)
		expect(payerApplies({ p2p_payer: { ask: 'true', ticks: TICKS } }, { action: 'apply', offerType: 'sell', tick: 'ZELLE' })).toBe(false)
	})
})

describe('payerNameValid', () => {
	it('acepta nombres con acentos, ñ, apóstrofo, punto y guion', () => {
		expect(payerNameValid('Ana López Pérez')).toBe(true)
		expect(payerNameValid('José Ñúñez')).toBe(true)
		expect(payerNameValid("Mary O'Brien-Smith Jr.")).toBe(true)
		expect(payerNameValid('  Ana   López  ')).toBe(true)
	})

	it('rechaza números, símbolos y longitudes fuera de rango', () => {
		expect(payerNameValid('Ana 123')).toBe(false)
		expect(payerNameValid('ana@correo.com')).toBe(false)
		expect(payerNameValid('Al')).toBe(false)
		expect(payerNameValid('-Ana')).toBe(false)
		expect(payerNameValid('A'.repeat(121))).toBe(false)
		expect(payerNameValid('A'.repeat(120))).toBe(true)
		expect(payerNameValid('')).toBe(false)
	})
})

describe('savedMethodLabel', () => {
	it('titular de título, método y correo de subtítulo (details en array)', () => {
		const method = { id: 12, name: 'Mi Zelle', details: [{ name: 'Nombre y Apellidos', value: 'Ana López Pérez' }, { name: 'Correo', value: 'ana@correo.com' }] }
		expect(savedMethodLabel(method, 'Método guardado')).toEqual({ title: 'Ana López Pérez', subtitle: 'Mi Zelle · ana@correo.com' })
	})

	it('acepta details como mapa plano', () => {
		const method = { id: 3, name: 'PayPal', Details: { 'Nombre': 'Luis', 'Email': 'l@x.com' } }
		expect(savedMethodLabel(method, 'x')).toEqual({ title: 'Luis', subtitle: 'PayPal · l@x.com' })
	})

	it('sin titular, el título es el nombre del método', () => {
		const method = { id: 4, name: 'Mi Cash App', details: { Usuario: '$ana' } }
		expect(savedMethodLabel(method, 'x')).toEqual({ title: 'Mi Cash App', subtitle: '$ana' })
	})

	it('sin nada, el texto de reserva', () => {
		expect(savedMethodLabel({ id: 5 }, 'Método guardado')).toEqual({ title: 'Método guardado', subtitle: null })
	})
})

describe('savedMethodId', () => {
	it('solo ids de cifras', () => {
		expect(savedMethodId({ id: 1234 })).toBe('1234')
		expect(savedMethodId({ id: '77' })).toBe('77')
		expect(savedMethodId({ id: 'abc' })).toBe(null)
		expect(savedMethodId({})).toBe(null)
	})
})

describe('payerChoiceComplete / payerPayload', () => {
	it('sin elección no hay payload', () => {
		expect(payerChoiceComplete(EMPTY_PAYER)).toBe(false)
		expect(payerPayload(EMPTY_PAYER)).toBe(null)
	})

	it('guardado: manda el id y nunca el nombre', () => {
		const choice = { ...EMPTY_PAYER, source: 'saved', payment_method_id: '1234', name: 'no viaja', relationship: 'parent' }
		expect(payerChoiceComplete(choice)).toBe(true)
		expect(payerPayload(choice)).toEqual({ source: 'saved', payment_method_id: '1234', relationship: 'parent' })
	})

	it('escrito: nombre limpio, país ISO-2 y parentesco opcional', () => {
		const choice = { ...EMPTY_PAYER, source: 'typed', name: '  Ana   López Pérez ', country: 'us', relationship: '' }
		expect(payerPayload(choice)).toEqual({ source: 'typed', name: 'Ana López Pérez', country: 'US', relationship: null })
	})

	it('escrito con un nombre inválido no se puede enviar', () => {
		const choice = { ...EMPTY_PAYER, source: 'typed', name: 'Ana 2' }
		expect(payerChoiceComplete(choice)).toBe(false)
		expect(payerPayload(choice)).toBe(null)
	})

	it('un parentesco desconocido no viaja', () => {
		const choice = { ...EMPTY_PAYER, source: 'saved', payment_method_id: '9', relationship: 'boss' }
		expect(payerPayload(choice).relationship).toBe(null)
	})
})

describe('payerDisplayName', () => {
	const methods = [{ id: 9, name: 'Mi Zelle', details: { 'Nombre y Apellidos': 'Ana López' } }]
	it('nombre del titular del método elegido, o el escrito', () => {
		expect(payerDisplayName({ ...EMPTY_PAYER, source: 'saved', payment_method_id: '9' }, methods, 'x')).toBe('Ana López')
		expect(payerDisplayName({ ...EMPTY_PAYER, source: 'typed', name: 'Luis  Pérez' }, methods, 'x')).toBe('Luis Pérez')
		expect(payerDisplayName(EMPTY_PAYER, methods, 'x')).toBe(null)
	})
})
