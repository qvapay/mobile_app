/**
 * Reglas puras del cierre de depósitos en Ahorros (gemelas de qpweb).
 * @jest-environment node
 */
import { balanceAfterMove, debtPaymentMin, exceedsAmount, savingsDebt, savingsRejection, savingsVisible } from './savings'

describe('savingsVisible', () => {
	test.each([[125.4, true], ['0.01', true], [-3, true], [0, false], ['0.00', false], [0.004, false], [undefined, false], [null, false], ['x', false]])('%p → %p', (balance, expected) => {
		expect(savingsVisible(balance)).toBe(expected)
	})
})

describe('savingsDebt', () => {
	test('manda debtRepaymentMax', () => {
		expect(savingsDebt({ balance: -12.5, debtRepaymentMax: 12.5 })).toBe(12.5)
		expect(savingsDebt({ balance: 40, debtRepaymentMax: 0 })).toBe(0)
	})

	test('sin el campo, sale del saldo negativo', () => {
		expect(savingsDebt({ balance: -0.4 })).toBe(0.4)
		expect(savingsDebt({ balance: 40 })).toBe(0)
		expect(savingsDebt({ balance: 0 })).toBe(0)
	})

	test('sin resumen no hay deuda', () => {
		expect(savingsDebt(null)).toBe(0)
		expect(savingsDebt(undefined)).toBe(0)
	})
})

test('el mínimo es $1, salvo una deuda menor, que se paga entera', () => {
	expect(debtPaymentMin(25)).toBe(1)
	expect(debtPaymentMin(0.4)).toBe(0.4)
})

test('exceedsAmount compara en centavos', () => {
	expect(exceedsAmount(0.1 + 0.2, 0.3)).toBe(false)
	expect(exceedsAmount(12.51, 12.5)).toBe(true)
})

test('balanceAfterMove lee el saldo de la respuesta o no afirma nada', () => {
	expect(balanceAfterMove({ data: { account: { balance: 0 } } })).toBe(0)
	expect(balanceAfterMove({ data: { account: { balance: '12.50' } } })).toBe(12.5)
	expect(balanceAfterMove({ data: {} })).toBeNull()
	expect(balanceAfterMove(undefined)).toBeNull()
})

test('savingsRejection reúne los códigos de todas las cuentas', () => {
	expect(savingsRejection({ code: 'SAVINGS_DEPOSITS_CLOSED' })).toBe('closed')
	expect(savingsRejection({ code: 'US_SAVINGS_RESTRICTED' })).toBe('closed')
	expect(savingsRejection({ code: 'SAVINGS_DEBT_CAP', max: 3 })).toBe('debtCap')
	expect(savingsRejection({ code: 'US_SAVINGS_DEBT_CAP' })).toBe('debtCap')
	expect(savingsRejection({ code: 'RATE_LIMITED' })).toBeNull()
	expect(savingsRejection(undefined)).toBeNull()
})
