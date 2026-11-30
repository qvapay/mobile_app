/**
 * @jest-environment node
 */
import { applyAmount, applyRate, applyReceive, formatRate, receiveDecimals, trimFixed } from './p2pCreateRate'

const EMPTY = { amount: '', receive: '', rate: '' }

describe('receiveDecimals', () => {
	it('8 en cripto, 2 en el resto', () => {
		expect(receiveDecimals({ coins_categories_id: 1 })).toBe(8)
		expect(receiveDecimals({ coins_categories_id: '1' })).toBe(8)
		expect(receiveDecimals({ coins_categories_id: 3 })).toBe(2)
		expect(receiveDecimals(null)).toBe(2)
	})
})

describe('trimFixed / formatRate', () => {
	it('quita ceros de cola y nunca da notación exponencial', () => {
		expect(trimFixed(6500, 2)).toBe('6500')
		expect(trimFixed(0.1 * 3, 8)).toBe('0.3')
		expect(trimFixed(0.00000012, 8)).toBe('0.00000012')
		expect(trimFixed(0, 2)).toBe('')
	})
	it('4 decimales desde 1, 8 por debajo', () => {
		expect(formatRate(7400 / 5.55)).toBe('1333.3333')
		expect(formatRate(1300)).toBe('1300')
		expect(formatRate(0.0000105)).toBe('0.0000105')
	})
})

describe('applyRate', () => {
	it('con importe, recalcula lo recibido', () => {
		expect(applyRate({ amount: '5', receive: '6000', rate: '1200' }, '1300', 2)).toEqual({ amount: '5', receive: '6500', rate: '1300', rateFrom: 'typed' })
	})
	it('sin importe y con lo recibido, saca el importe', () => {
		expect(applyRate({ amount: '', receive: '6500', rate: '' }, '1300', 2)).toEqual({ amount: '5', receive: '6500', rate: '1300', rateFrom: 'typed' })
	})
	it('a medio teclear (vacío o "0.") no toca los importes', () => {
		const fields = { amount: '5', receive: '6500', rate: '1300' }
		expect(applyRate(fields, '', 2)).toEqual({ ...fields, rate: '', rateFrom: 'typed' })
		expect(applyRate(fields, '0.', 2)).toEqual({ ...fields, rate: '0.', rateFrom: 'typed' })
	})
	it('redondea lo recibido a los decimales de la moneda', () => {
		expect(applyRate({ ...EMPTY, amount: '3' }, '0.0000105', 8).receive).toBe('0.0000315')
		expect(applyRate({ ...EMPTY, amount: '1.11' }, '333.333', 2).receive).toBe('370')
	})
})

describe('applyAmount', () => {
	it('con tasa fija, cada importe nuevo calcula lo recibido (varias ofertas seguidas)', () => {
		let fields = applyRate(EMPTY, '1300', 2)
		fields = applyAmount(fields, '5', 2)
		expect(fields).toEqual({ amount: '5', receive: '6500', rate: '1300', rateFrom: 'typed' })
		fields = applyAmount(fields, '12.5', 2)
		expect(fields).toEqual({ amount: '12.5', receive: '16250', rate: '1300', rateFrom: 'typed' })
	})
	it('vaciar el importe vacía lo recibido pero conserva la tasa', () => {
		expect(applyAmount({ amount: '5', receive: '6500', rate: '1300' }, '', 2)).toEqual({ amount: '', receive: '', rate: '1300' })
	})
	it('sin tasa y con lo recibido puesto, la deriva', () => {
		expect(applyAmount({ ...EMPTY, receive: '6500' }, '5', 2)).toEqual({ amount: '5', receive: '6500', rate: '1300', rateFrom: 'amount' })
	})
	it('sin tasa ni recibido, solo el importe', () => {
		expect(applyAmount(EMPTY, '5', 2)).toEqual({ ...EMPTY, amount: '5' })
	})
})

describe('applyReceive', () => {
	it('con importe, la tasa sigue a lo recibido (como en la web)', () => {
		expect(applyReceive({ amount: '5', receive: '6500', rate: '1300' }, '6600')).toEqual({ amount: '5', receive: '6600', rate: '1320', rateFrom: 'total' })
	})
	it('vaciar lo recibido conserva la tasa', () => {
		expect(applyReceive({ amount: '5', receive: '6500', rate: '1300' }, '')).toEqual({ amount: '5', receive: '', rate: '1300' })
	})
	it('sin importe y con tasa, saca el importe', () => {
		expect(applyReceive({ ...EMPTY, rate: '1300' }, '6500')).toEqual({ amount: '5', receive: '6500', rate: '1300' })
	})
})

describe('tecla a tecla', () => {
	// Como un TextInput: una llamada por tecla, con lo escrito hasta ahí
	const typeAmount = (fields, text, decimals = 2) => [...text].reduce((next, _, i) => applyAmount(next, text.slice(0, i + 1), decimals), fields)
	const typeReceive = (fields, text) => [...text].reduce((next, _, i) => applyReceive(next, text.slice(0, i + 1)), fields)

	it('lo recibido primero y luego el importe: lo recibido se queda y la tasa lo sigue', () => {
		// Con el «1» de «10» salía una tasa de 6500, y con el «0» lo recibido pasaba a 65000
		const fields = typeAmount(typeReceive(EMPTY, '6500'), '10')
		expect(fields).toEqual({ amount: '10', receive: '6500', rate: '650', rateFrom: 'amount' })
	})

	it('igual con decimales en el importe', () => {
		expect(typeAmount(typeReceive(EMPTY, '6500'), '5.5')).toMatchObject({ amount: '5.5', receive: '6500', rate: '1181.8182' })
	})

	it('teclear el importe da lo mismo que pegarlo o tocar un chip', () => {
		const start = typeReceive(EMPTY, '6500')
		expect(typeAmount(start, '10')).toEqual(applyAmount(start, '10', 2))
	})

	it('vaciar el importe quita la tasa provisional y deja lo recibido; volver a teclearlo la saca de nuevo', () => {
		let fields = typeAmount(typeReceive(EMPTY, '6500'), '10')
		fields = applyAmount(fields, '', 2)
		expect(fields).toEqual({ amount: '', receive: '6500', rate: '', rateFrom: '' })
		expect(typeAmount(fields, '20')).toEqual({ amount: '20', receive: '6500', rate: '325', rateFrom: 'amount' })
	})

	it('el importe primero y luego lo recibido: la tasa queda fija, como antes', () => {
		let fields = typeReceive(typeAmount(EMPTY, '10'), '6500')
		expect(fields).toEqual({ amount: '10', receive: '6500', rate: '650', rateFrom: 'total' })
		// Corregir el importe recalcula lo recibido con esa tasa
		fields = typeAmount(applyAmount(fields, '', 2), '12')
		expect(fields).toEqual({ amount: '12', receive: '7800', rate: '650', rateFrom: 'total' })
	})

	it('tras una tasa provisional, editar lo recibido la fija', () => {
		let fields = typeAmount(typeReceive(EMPTY, '6500'), '10')
		fields = applyReceive(fields, '7000')
		expect(fields).toMatchObject({ rate: '700', rateFrom: 'total' })
		fields = typeAmount(applyAmount(fields, '', 2), '20')
		expect(fields).toEqual({ amount: '20', receive: '14000', rate: '700', rateFrom: 'total' })
	})

	it('una tasa tecleada manda aunque lo recibido ya estuviera puesto', () => {
		let fields = applyRate(typeReceive(EMPTY, '6500'), '1300', 2)
		expect(fields).toEqual({ amount: '5', receive: '6500', rate: '1300', rateFrom: 'typed' })
		fields = typeAmount(applyAmount(fields, '', 2), '10')
		expect(fields).toEqual({ amount: '10', receive: '13000', rate: '1300', rateFrom: 'typed' })
	})

	it('teclear la tasa tras una provisional la fija', () => {
		let fields = typeAmount(typeReceive(EMPTY, '6500'), '10')
		fields = applyRate(fields, '700', 2)
		expect(fields).toEqual({ amount: '10', receive: '7000', rate: '700', rateFrom: 'typed' })
		fields = typeAmount(applyAmount(fields, '', 2), '20')
		expect(fields).toEqual({ amount: '20', receive: '14000', rate: '700', rateFrom: 'typed' })
	})

	it('en cripto, lo recibido se queda con sus 8 decimales', () => {
		expect(typeAmount(typeReceive(EMPTY, '0.00105'), '100', 8)).toEqual({ amount: '100', receive: '0.00105', rate: '0.0000105', rateFrom: 'amount' })
	})
})
