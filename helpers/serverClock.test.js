/**
 * @jest-environment node
 */
import { skewFromDateHeader, noteServerDate, serverNow, serverSkewMs, resetServerClock, SKEW_TOLERANCE_MS } from './serverClock'

const RECEIVED = Date.parse('Tue, 01 Dec 2026 15:00:00 GMT')

describe('skewFromDateHeader', () => {
	test('un teléfono una hora atrasado: hay que sumar una hora', () => {
		expect(skewFromDateHeader('Tue, 01 Dec 2026 16:00:00 GMT', RECEIVED)).toBe(3600_000)
	})

	test('un teléfono adelantado: hay que restar', () => {
		expect(skewFromDateHeader('Tue, 01 Dec 2026 14:00:00 GMT', RECEIVED)).toBe(-3600_000)
	})

	test('unos segundos de diferencia son ruido de la red y de la cabecera', () => {
		expect(skewFromDateHeader('Tue, 01 Dec 2026 15:00:05 GMT', RECEIVED)).toBe(0)
		expect(skewFromDateHeader(new Date(RECEIVED + SKEW_TOLERANCE_MS - 1000).toUTCString(), RECEIVED)).toBe(0)
	})

	test('una cabecera ausente o rota no mide nada', () => {
		expect(skewFromDateHeader(undefined, RECEIVED)).toBeNull()
		expect(skewFromDateHeader('', RECEIVED)).toBeNull()
		expect(skewFromDateHeader('ayer', RECEIVED)).toBeNull()
	})
})

describe('serverNow', () => {
	beforeEach(() => resetServerClock())

	test('sin medidas es el reloj del teléfono', () => {
		expect(serverSkewMs()).toBe(0)
		expect(Math.abs(serverNow() - Date.now())).toBeLessThan(50)
	})

	test('aplica el desfase medido, y una cabecera rota no lo borra', () => {
		const now = Date.now()
		noteServerDate(new Date(now + 3600_000).toUTCString(), now)
		expect(Math.abs(serverSkewMs() - 3600_000)).toBeLessThan(1000)
		noteServerDate(undefined, now)
		expect(Math.abs(serverSkewMs() - 3600_000)).toBeLessThan(1000)
		expect(serverNow() - Date.now()).toBeGreaterThan(3590_000)
	})
})
