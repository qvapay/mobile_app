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
		expect(applyRate({ amount: '5', receive: '6000', rate: '1200' }, '1300', 2)).toEqual({ amount: '5', receive: '6500', rate: '1300' })
	})
	it('sin importe y con lo recibido, saca el importe', () => {
		expect(applyRate({ amount: '', receive: '6500', rate: '' }, '1300', 2)).toEqual({ amount: '5', receive: '6500', rate: '1300' })
	})
	it('a medio teclear (vacío o "0.") no toca los importes', () => {
		const fields = { amount: '5', receive: '6500', rate: '1300' }
		expect(applyRate(fields, '', 2)).toEqual({ ...fields, rate: '' })
		expect(applyRate(fields, '0.', 2)).toEqual({ ...fields, rate: '0.' })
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
		expect(fields).toEqual({ amount: '5', receive: '6500', rate: '1300' })
		fields = applyAmount(fields, '12.5', 2)
		expect(fields).toEqual({ amount: '12.5', receive: '16250', rate: '1300' })
	})
	it('vaciar el importe vacía lo recibido pero conserva la tasa', () => {
		expect(applyAmount({ amount: '5', receive: '6500', rate: '1300' }, '', 2)).toEqual({ amount: '', receive: '', rate: '1300' })
	})
	it('sin tasa y con lo recibido puesto, la deriva', () => {
		expect(applyAmount({ ...EMPTY, receive: '6500' }, '5', 2)).toEqual({ amount: '5', receive: '6500', rate: '1300' })
	})
	it('sin tasa ni recibido, solo el importe', () => {
		expect(applyAmount(EMPTY, '5', 2)).toEqual({ ...EMPTY, amount: '5' })
	})
})

describe('applyReceive', () => {
	it('con importe, la tasa sigue a lo recibido (como en la web)', () => {
		expect(applyReceive({ amount: '5', receive: '6500', rate: '1300' }, '6600')).toEqual({ amount: '5', receive: '6600', rate: '1320' })
	})
	it('vaciar lo recibido conserva la tasa', () => {
		expect(applyReceive({ amount: '5', receive: '6500', rate: '1300' }, '')).toEqual({ amount: '5', receive: '', rate: '1300' })
	})
	it('sin importe y con tasa, saca el importe', () => {
		expect(applyReceive({ ...EMPTY, rate: '1300' }, '6500')).toEqual({ amount: '5', receive: '6500', rate: '1300' })
	})
})
