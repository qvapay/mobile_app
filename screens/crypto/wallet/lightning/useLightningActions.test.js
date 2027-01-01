/**
 * Pagar por Lightning: qué se cuenta cuando la respuesta no llega. El reintento silencioso
 * lleva la misma clave y su `duplicate` es ESTE pago; lo que falla antes de salir del teléfono
 * no es un pago sin confirmar.
 * @jest-environment node
 */
jest.mock('../../../../wallet/WalletContext', () => ({ useWallet: () => ({ addresses: { evm: '0xabc' } }) }))
jest.mock('./lightningQueries', () => ({ applyLightningState: jest.fn() }))
jest.mock('./lightningSession', () => ({
	signLightningOperation: jest.fn(),
	withLightningSession: jest.fn((_evm, call) => call('token')),
}))
jest.mock('../../../../api/walletLightningApi', () => ({ walletLightningApi: { pay: jest.fn() } }))

import React from 'react'
import { act, create } from 'react-test-renderer'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { walletLightningApi } from '../../../../api/walletLightningApi'
import { applyLightningState } from './lightningQueries'
import { signLightningOperation, withLightningSession } from './lightningSession'
import { useLightningActions } from './useLightningActions'

const PAYMENT = { id: 'p1', kind: 'send', status: 'succeeded', amount_sat: 5000, fee_sat: 3 }
const STATE = { balance_sat: 10 }
const done = duplicate => ({ success: true, data: { payment: PAYMENT, state: STATE, duplicate }, status: 200 })
const noAnswer = { success: false, error: 'sin conexión' }

let client
let tree
let actions
const Probe = () => { actions = useLightningActions(); return null }

beforeEach(() => {
	jest.useFakeTimers()
	jest.clearAllMocks()
	signLightningOperation.mockResolvedValue({ nonce: 'n', sig: 's' })
	withLightningSession.mockImplementation((_evm, call) => call('token'))
	client = new QueryClient()
	act(() => { tree = create(<QueryClientProvider client={client}><Probe /></QueryClientProvider>) })
})

afterEach(() => {
	act(() => tree.unmount())
	client.clear()
	client.unmount()
	jest.useRealTimers()
})

// Importe distinto por caso: la clave de idempotencia de un pago sin resolver se recuerda
const pay = async amountSat => {
	const promise = actions.pay({ input: 'ana@qvpay.me', amountSat })
	await jest.advanceTimersByTimeAsync(30_000)
	return promise
}

test('el reintento silencioso lleva la misma clave y su duplicado es un pago normal', async () => {
	walletLightningApi.pay.mockResolvedValueOnce(noAnswer).mockResolvedValueOnce(done(true))
	const result = await pay(1)
	expect(result.data.duplicate).toBe(false)
	expect(walletLightningApi.pay).toHaveBeenCalledTimes(2)
	const [first, second] = walletLightningApi.pay.mock.calls.map(call => call[1].idempotencyKey)
	expect(first).toBe(second)
	expect(applyLightningState).toHaveBeenCalledWith(client, '0xabc', STATE)
})

test('un duplicado a la primera es este pago: lo reenvió la capa HTTP del teléfono', async () => {
	walletLightningApi.pay.mockResolvedValueOnce(done(true))
	expect((await pay(2)).data.duplicate).toBe(false)
})

test('tras un 409 «en proceso», el duplicado sigue siendo este pago', async () => {
	walletLightningApi.pay.mockResolvedValueOnce({ success: false, error: 'x', status: 409, details: { code: 'DUPLICATE_REQUEST' } }).mockResolvedValueOnce(done(true))
	expect((await pay(7)).data.duplicate).toBe(false)
	expect(walletLightningApi.pay).toHaveBeenCalledTimes(2)
})

test('tras un intento sin resolver, el duplicado sí se dice: ese pago ya estaba hecho', async () => {
	walletLightningApi.pay.mockResolvedValueOnce(noAnswer).mockResolvedValueOnce(noAnswer).mockResolvedValueOnce(noAnswer).mockResolvedValueOnce(done(true))
	expect((await pay(6)).success).toBe(false)
	expect((await pay(6)).data.duplicate).toBe(true)
})

test('sin respuesta ni tras los reintentos: no se sabe, y volver a confirmar usa la misma clave', async () => {
	walletLightningApi.pay.mockResolvedValue(noAnswer)
	const result = await pay(3)
	expect(result).toMatchObject({ success: false })
	expect(result.details?.code).toBeUndefined()
	await pay(3)
	expect(new Set(walletLightningApi.pay.mock.calls.map(call => call[1].idempotencyKey)).size).toBe(1)
})

describe('comentario', () => {
	const sent = async (comment) => {
		walletLightningApi.pay.mockResolvedValueOnce(done(false))
		await actions.pay({ input: 'ana@example.com', amountSat: 900, comment })
		return { signed: signLightningOperation.mock.calls[0], body: walletLightningApi.pay.mock.calls[0][1] }
	}

	test('va firmado, y es el mismo que viaja', async () => {
		const { signed, body } = await sent('Gracias')
		// Lo último es la wallet dueña: con otra en uso no se firma
		expect(signed).toEqual(['pay', ['ana@example.com', 900, 'Gracias'], '0xabc'])
		expect(body.comment).toBe('Gracias')
	})

	test('con el separador o un salto de línea se limpia UNA vez para la firma y para el cuerpo', async () => {
		const { signed, body } = await sent('pan | café\ny leche')
		expect(signed[1][2]).toBe('pan café y leche')
		expect(body.comment).toBe('pan café y leche')
	})

	test.each([[undefined], [null], ['  ']])('%j es «sin comentario» en los dos sitios', async (comment) => {
		const { signed, body } = await sent(comment)
		expect(signed[1]).toEqual(['ana@example.com', 900, null])
		expect(body.comment).toBeNull()
	})
})

test('si falla antes de salir del teléfono, consta que no se pagó', async () => {
	signLightningOperation.mockRejectedValueOnce(new Error('sin conexión'))
	expect((await pay(4)).details.code).toBe('LN_NOT_SENT')
	expect(walletLightningApi.pay).not.toHaveBeenCalled()
})

test('si se corta la sesión DESPUÉS de un intento enviado, sigue sin confirmar', async () => {
	walletLightningApi.pay.mockResolvedValueOnce(noAnswer)
	withLightningSession.mockImplementationOnce((_evm, call) => call('token')).mockImplementationOnce(() => Promise.reject(new Error('sin conexión')))
	const result = await pay(5)
	expect(result.success).toBe(false)
	expect(result.details?.code).toBeUndefined()
})
