/**
 * @jest-environment node
 */
import { canonicalTick, displayTick } from './displayTick'

describe('displayTick', () => {
	it('BANDECPREPAGO se lee TROPICAL', () => {
		expect(displayTick('BANDECPREPAGO')).toBe('TROPICAL')
		expect(displayTick('bandecprepago')).toBe('TROPICAL')
	})
	it('el resto, tal cual', () => {
		expect(displayTick('BANK_CUP')).toBe('BANK_CUP')
		expect(displayTick('usdt')).toBe('usdt')
		expect(displayTick(null)).toBe('')
	})
})

describe('canonicalTick', () => {
	it('TROPICAL entra como BANDECPREPAGO', () => {
		expect(canonicalTick('TROPICAL')).toBe('BANDECPREPAGO')
		expect(canonicalTick(' tropical ')).toBe('BANDECPREPAGO')
	})
	it('lo que no es alias no se toca', () => {
		expect(canonicalTick('BANDECPREPAGO')).toBe('BANDECPREPAGO')
		expect(canonicalTick('ETECSA')).toBe('ETECSA')
		expect(canonicalTick(undefined)).toBeUndefined()
	})
})
