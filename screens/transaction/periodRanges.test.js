/**
 * @jest-environment node
 */
import { todayRange, thisWeekRange, thisMonthRange, lastMonthRange } from './periodRanges'

// Fechas LOCALES (el rango se calcula en la zona del teléfono)
const local = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 0, 0, 0)
const day = (iso) => { const d = new Date(iso); return [d.getFullYear(), d.getMonth() + 1, d.getDate()] }

describe('thisWeekRange', () => {
	test('un miércoles empieza el lunes de esa semana', () => {
		expect(day(thisWeekRange(local(2026, 12, 2)).date_from)).toEqual([2026, 11, 30])
	})

	test('un domingo empieza el lunes ANTERIOR, no el siguiente', () => {
		expect(day(thisWeekRange(local(2026, 12, 6)).date_from)).toEqual([2026, 11, 30])
	})

	test('un lunes empieza ese mismo día a las 00:00', () => {
		const { date_from } = thisWeekRange(local(2026, 11, 30, 9))
		expect(day(date_from)).toEqual([2026, 11, 30])
		expect(new Date(date_from).getHours()).toBe(0)
	})
})

describe('lastMonthRange', () => {
	test('el día 31 da el mes anterior, no el actual', () => {
		const { date_from, date_to } = lastMonthRange(local(2026, 3, 31))
		expect(day(date_from)).toEqual([2026, 2, 1])
		expect(day(date_to)).toEqual([2026, 2, 28])
	})

	test('en enero da diciembre del año anterior', () => {
		const { date_from, date_to } = lastMonthRange(local(2027, 1, 15))
		expect(day(date_from)).toEqual([2026, 12, 1])
		expect(day(date_to)).toEqual([2026, 12, 31])
		expect(new Date(date_to).getHours()).toBe(23)
	})
})

describe('todayRange / thisMonthRange', () => {
	test('empiezan a las 00:00 locales y terminan ahora', () => {
		const now = local(2026, 12, 1, 15)
		expect(new Date(todayRange(now).date_from).getHours()).toBe(0)
		expect(todayRange(now).date_to).toBe(now.toISOString())
		expect(day(thisMonthRange(local(2026, 12, 31)).date_from)).toEqual([2026, 12, 1])
	})
})
