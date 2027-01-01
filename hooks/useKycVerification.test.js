/**
 * Behavior tests de useKycVerification: pide la sesión, abre su URL en el
 * navegador, arranca la gracia del nudge solo si algo se abrió y propaga los
 * códigos HTTP del POST /user/kyc. Node environment con API/Linking mockeados.
 * @jest-environment node
 */
jest.mock('react-native', () => ({ Linking: { openURL: jest.fn(async () => true) } }))
jest.mock('../api/userApi', () => ({ userApi: { requestKYCSession: jest.fn() } }))
jest.mock('./useKycPrompt', () => ({ markKycSessionStarted: jest.fn() }))

import React from 'react'
import { act, create } from 'react-test-renderer'
import { Linking } from 'react-native'
import { userApi } from '../api/userApi'
import { markKycSessionStarted } from './useKycPrompt'
import useKycVerification from './useKycVerification'

const SESSION_URL = 'https://verify.didit.me/session/tok.en.jwt'

let hookValue
const Probe = () => {
	hookValue = useKycVerification()
	return null
}

const renderHook = async () => {
	await act(async () => { create(<Probe />) })
	return hookValue
}

beforeEach(() => {
	jest.clearAllMocks()
	userApi.requestKYCSession.mockResolvedValue({ success: true, data: SESSION_URL, status: 200 })
})

const launch = async (options) => {
	const value = await renderHook()
	let result
	await act(async () => { result = await value.launchKyc(options) })
	return result
}

describe('navegador', () => {
	test('abre la URL de la sesión y arranca la gracia del nudge', async () => {
		const result = await launch()
		expect(result).toEqual({ kind: 'browser' })
		expect(Linking.openURL).toHaveBeenCalledWith(SESSION_URL)
		expect(markKycSessionStarted).toHaveBeenCalled()
	})

	test('si la URL no se puede abrir degrada a open-error, sin gracia y sin reventar la pantalla', async () => {
		Linking.openURL.mockRejectedValueOnce(new Error('no browser'))
		const result = await launch()
		expect(result).toEqual({ kind: 'open-error', message: 'no browser' })
		expect(markKycSessionStarted).not.toHaveBeenCalled()
	})
})

describe('sesión nueva forzada', () => {
	test('refresh viaja al backend para saltar su caché de sesiones', async () => {
		// La salida de quien aterriza en el "esta sesión no existe" del proveedor.
		await launch({ refresh: true })
		expect(userApi.requestKYCSession).toHaveBeenCalledWith({ refresh: true })
	})

	test('sin argumentos no se fuerza nada', async () => {
		await launch()
		expect(userApi.requestKYCSession).toHaveBeenCalledWith({ refresh: false })
	})
})

describe('errores del POST /user/kyc', () => {
	test('propaga status y mensaje sin abrir nada', async () => {
		userApi.requestKYCSession.mockResolvedValue({ success: false, status: 409, error: 'En revisión' })
		const result = await launch()
		expect(result).toEqual({ kind: 'request-error', status: 409, reason: undefined, message: 'En revisión' })
		expect(Linking.openURL).not.toHaveBeenCalled()
		expect(markKycSessionStarted).not.toHaveBeenCalled()
	})

	test('propaga el reason que separa el 403 retenido del que no lo es', async () => {
		userApi.requestKYCSession.mockResolvedValue({ success: false, status: 403, reason: 'limit', error: 'Revisión manual' })
		const result = await launch()
		expect(result).toEqual({ kind: 'request-error', status: 403, reason: 'limit', message: 'Revisión manual' })
	})
})
