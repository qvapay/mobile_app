/**
 * Registro a medias (correo sin confirmar) — node environment.
 * @jest-environment node
 */
import {
	parsePendingRegistration,
	isPendingEmail,
	savePendingRegistration,
	readPendingRegistration,
	clearPendingRegistration,
	PENDING_REGISTRATION_TTL_MS,
} from './pendingRegistration'

const NOW = 1_800_000_000_000

describe('parsePendingRegistration', () => {
	test('lee un registro vigente', () => {
		expect(parsePendingRegistration(JSON.stringify({ email: 'ana@mail.com', at: NOW - 1000 }), NOW)).toEqual({ email: 'ana@mail.com', at: NOW - 1000 })
	})

	test.each([
		['nada', null],
		['JSON roto', '{'],
		['sin correo', JSON.stringify({ at: NOW })],
		['correo sin arroba', JSON.stringify({ email: 'ana', at: NOW })],
		['sin fecha', JSON.stringify({ email: 'ana@mail.com' })],
	])('%s → null', (_name, raw) => {
		expect(parsePendingRegistration(raw, NOW)).toBeNull()
	})

	test('pasados 7 días caduca (qpweb retira la cuenta sin verificar)', () => {
		const raw = JSON.stringify({ email: 'ana@mail.com', at: NOW - PENDING_REGISTRATION_TTL_MS - 1 })
		expect(parsePendingRegistration(raw, NOW)).toBeNull()
	})

	test('una fecha muy en el futuro (reloj movido) no lo deja vivo para siempre', () => {
		const raw = JSON.stringify({ email: 'ana@mail.com', at: NOW + PENDING_REGISTRATION_TTL_MS + 1 })
		expect(parsePendingRegistration(raw, NOW)).toBeNull()
	})
})

describe('isPendingEmail', () => {
	test('compara sin mayúsculas ni espacios', () => {
		expect(isPendingEmail({ email: 'Ana@Mail.com', at: NOW }, ' ana@mail.com ')).toBe(true)
		expect(isPendingEmail({ email: 'ana@mail.com', at: NOW }, 'otro@mail.com')).toBe(false)
		expect(isPendingEmail(null, 'ana@mail.com')).toBe(false)
	})
})

describe('en disco', () => {
	beforeEach(() => clearPendingRegistration())

	test('guarda solo el correo y lo devuelve', async () => {
		await savePendingRegistration(' ana@mail.com ')
		expect(await readPendingRegistration()).toEqual({ email: 'ana@mail.com', at: expect.any(Number) })
	})

	test('olvidarlo con otro correo no lo toca; con el suyo, sí', async () => {
		await savePendingRegistration('ana@mail.com')
		await clearPendingRegistration('otro@mail.com')
		expect(await readPendingRegistration()).not.toBeNull()
		await clearPendingRegistration('ANA@mail.com')
		expect(await readPendingRegistration()).toBeNull()
	})
})
