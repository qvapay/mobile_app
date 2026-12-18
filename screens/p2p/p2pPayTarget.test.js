/**
 * Aviso «paga solo a la tarjeta del trato»: espejo de tests/p2p-pay-target.test.mjs de qpweb.
 * @jest-environment node
 */
import { payTargetNotice, showPayTargetNotice } from './p2pPayTarget'

describe('payTargetNotice', () => {

	test('tarjeta cubana en una venta: la que aparece aquí', () => {
		expect(payTargetNotice({ tick: 'BANK_CUP', type: 'sell' })).toEqual({ titleKey: 'p2p.payTarget.cardHere', messageKey: 'p2p.payTarget.cardScam' })
		expect(payTargetNotice({ tick: 'bandecprepago', type: 'sell' }).titleKey).toBe('p2p.payTarget.cardHere')
	})

	test('en una compra: la que te envíen por el chat', () => {
		expect(payTargetNotice({ tick: 'CLASICA', type: 'buy' }).titleKey).toBe('p2p.payTarget.cardChat')
		expect(payTargetNotice({ tick: 'ETECSA', type: 'buy' }).titleKey).toBe('p2p.payTarget.phoneChat')
	})

	test('saldo móvil: al número', () => {
		expect(payTargetNotice({ tick: 'BOLSATM', type: 'sell' })).toEqual({ titleKey: 'p2p.payTarget.phoneHere', messageKey: 'p2p.payTarget.phoneScam' })
	})

	test('efectivo, cripto y demás no llevan aviso', () => {
		for (const tick of ['USDCASH', 'CUPCASH', 'USDT', 'ZELLE', '', null, undefined]) {
			expect(payTargetNotice({ tick, type: 'sell' })).toBeNull()
		}
	})
})

describe('showPayTargetNotice', () => {

	test('solo quien paga con el trato en curso', () => {
		expect(showPayTargetNotice({ isPayer: true, status: 'processing' })).toBe(true)
		expect(showPayTargetNotice({ isPayer: false, status: 'processing' })).toBe(false)
		expect(showPayTargetNotice({ isPayer: true, status: 'paid' })).toBe(false)
		expect(showPayTargetNotice({ isPayer: true, status: 'processing', isFlexibleOverview: true })).toBe(false)
	})
})
