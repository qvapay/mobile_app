/** @jest-environment node */
import { isRecentTx, shortTxDate } from './walletFormat'

const at = (y, m, d, h = 12) => new Date(y, m, d, h).getTime() / 1000
const now = new Date(2027, 0, 1, 12).getTime()

test('fecha corta: el año solo sale si no es el actual', () => {
	expect(shortTxDate(at(2027, 0, 1), now)).toBe('1 ene')
	expect(shortTxDate(at(2026, 11, 4), now)).toBe('4 dic 2026')
})

test('«hace…» hasta cumplir un día', () => {
	expect(isRecentTx(at(2026, 11, 31, 13), now)).toBe(true)
	expect(isRecentTx(at(2026, 11, 31, 12), now)).toBe(false)
})
