/**
 * @jest-environment node
 */
import { applyTyped, formatRate, receiveDecimals, resetForCoin, trimFixed } from './p2pCreateRate'

const EMPTY = { amount: '', receive: '', rate: '', typed: [] }

/** Teclea cifra a cifra, como una persona: meter el número de golpe escondía el fallo. */
const type = (fields, field, text, decimals = 2) => {
	let next = applyTyped(fields, field, '', decimals)
	for (let i = 1; i <= text.length; i++) next = applyTyped(next, field, text.slice(0, i), decimals)
	return next
}
const numbers = ({ amount, receive, rate }) => ({ amount, receive, rate })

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

describe('applyTyped: con dos sale el tercero', () => {
	const OFFER = { amount: '12.5', receive: '8125', rate: '650' }

	it.each([
		['amount', 'receive'], ['amount', 'rate'],
		['receive', 'amount'], ['receive', 'rate'],
		['rate', 'amount'], ['rate', 'receive'],
	])('%s y después %s', (first, second) => {
		const fields = type(type(EMPTY, first, OFFER[first]), second, OFFER[second])
		expect(numbers(fields)).toEqual(OFFER)
		expect(fields.typed).toEqual([first, second])
	})

	it('con uno solo no calcula nada', () => {
		expect(numbers(type(EMPTY, 'receive', '8125'))).toEqual({ amount: '', receive: '8125', rate: '' })
	})

	it('cripto: 8 decimales en lo recibido', () => {
		expect(type(type(EMPTY, 'amount', '3', 8), 'rate', '0.0000105', 8).receive).toBe('0.0000315')
	})
})

describe('applyTyped: corregir después', () => {
	const paidAndGot = type(type(EMPTY, 'amount', '12.5'), 'receive', '8125')

	it('importe y recibido tecleados: cambiar el importe mueve la tasa, no lo recibido', () => {
		expect(numbers(type(paidAndGot, 'amount', '10'))).toEqual({ amount: '10', receive: '8125', rate: '812.5' })
	})

	it('teclear el que estaba calculado: se queda el último tecleado y se recalcula el más antiguo', () => {
		expect(numbers(type(paidAndGot, 'rate', '500'))).toEqual({ amount: '16.25', receive: '8125', rate: '500' })
	})

	it('con la tasa puesta, cada importe nuevo calcula lo recibido (varias ofertas seguidas)', () => {
		const fields = type(type(EMPTY, 'rate', '650'), 'amount', '5')
		expect(numbers(fields)).toEqual({ amount: '5', receive: '3250', rate: '650' })
		expect(numbers(type(fields, 'amount', '12.5'))).toEqual({ amount: '12.5', receive: '8125', rate: '650' })
	})

	it('vaciar uno tecleado vacía el calculado y respeta el otro', () => {
		expect(applyTyped(paidAndGot, 'amount', '', 2)).toEqual({ amount: '', receive: '8125', rate: '', typed: ['receive'] })
	})

	it('vaciar el calculado o dejarlo a medias no toca los tecleados', () => {
		expect(numbers(applyTyped(paidAndGot, 'rate', '', 2))).toEqual({ amount: '12.5', receive: '8125', rate: '' })
		expect(numbers(applyTyped(paidAndGot, 'rate', '0.', 2))).toEqual({ amount: '12.5', receive: '8125', rate: '0.' })
	})
})

describe('resetForCoin', () => {
	it('conserva solo el importe en QUSD, que cuenta como tecleado', () => {
		const fields = resetForCoin('12.5')
		expect(fields).toEqual({ amount: '12.5', receive: '', rate: '', typed: ['amount'] })
		expect(numbers(type(fields, 'rate', '650'))).toEqual({ amount: '12.5', receive: '8125', rate: '650' })
		expect(resetForCoin('')).toEqual(EMPTY)
	})
})
