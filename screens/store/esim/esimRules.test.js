/**
 * La eSIM comprada con cuenta llega en camelCase y vacía mientras se emite.
 * @jest-environment node
 */
import { accountEsimActivation, esimReady, isPendingEsim } from './esimRules'

const ISSUED = { iccid: '8944500000000000000', activationCode: 'K2-1ABCDE-2FGHIJ', confirmationCode: '0000', smdpAddress: 'rsp.example.com', lpa: 'LPA:1$rsp.example.com$K2-1ABCDE-2FGHIJ', instructions: 'Install before arrival.' }
const EMPTY = { iccid: '', activationCode: '', confirmationCode: '', smdpAddress: '', lpa: '', instructions: '' }

test('traduce la forma de la compra con cuenta a la común', () => {
	expect(accountEsimActivation(ISSUED)).toEqual({
		lpa: ISSUED.lpa, smdp_address: 'rsp.example.com', matching_id: 'K2-1ABCDE-2FGHIJ', confirmation_code: '0000', iccid: ISSUED.iccid, instructions: 'Install before arrival.',
	})
	expect(accountEsimActivation(EMPTY)).toEqual({ lpa: null, smdp_address: null, matching_id: null, confirmation_code: null, iccid: null, instructions: null })
})

test('lista con el QR, o con la dirección y el código para hacerlo a mano', () => {
	expect(esimReady(accountEsimActivation(ISSUED))).toBe(true)
	expect(esimReady(accountEsimActivation({ smdpAddress: 'rsp.example.com', activationCode: 'K2' }))).toBe(true)
	expect(esimReady(accountEsimActivation({ smdpAddress: 'rsp.example.com' }))).toBe(false)
	expect(esimReady(null)).toBe(false)
})

test('se sigue consultando una eSIM vacía, no una compra sin eSIM ni una fallida', () => {
	expect(isPendingEsim({ status: 'pending', service_data: { esim: EMPTY } })).toBe(true)
	expect(isPendingEsim({ status: 'paid', service_data: { esim: ISSUED } })).toBe(false)
	expect(isPendingEsim({ status: 'paid', service_data: { receipt: {} } })).toBe(false)
	expect(isPendingEsim({ status: 'cancelled', service_data: { esim: EMPTY } })).toBe(false)
	expect(isPendingEsim(null)).toBe(false)
})
