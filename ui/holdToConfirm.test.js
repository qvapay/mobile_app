/**
 * @jest-environment node
 */
import { HOLD_MS, holdTick, remainingHoldMs } from './holdToConfirm'

describe('holdTick', () => {
	test('vibra cada vez más fuerte según se llena', () => {
		expect(holdTick(0).haptic).toBe('impactLight')
		expect(holdTick(0.5).haptic).toBe('impactMedium')
		expect(holdTick(0.9).haptic).toBe('impactHeavy')
	})

	test('y cada vez más deprisa', () => {
		const delays = [0, 0.25, 0.5, 0.75, 0.99].map(f => holdTick(f).delay)
		expect(delays[0]).toBe(140)
		delays.reduce((previous, delay) => { expect(delay).toBeLessThan(previous); return delay })
		expect(delays[4]).toBeGreaterThanOrEqual(60)
	})

	test('lleno o con un valor raro no vibra: el final lo marca el éxito', () => {
		expect(holdTick(1)).toBeNull()
		expect(holdTick(1.2)).toBeNull()
		expect(holdTick(-0.1)).toBeNull()
		expect(holdTick(NaN)).toBeNull()
	})
})

describe('remainingHoldMs', () => {
	test('desde vacío es el gesto entero', () => {
		expect(remainingHoldMs(0)).toBe(HOLD_MS)
	})

	test('volver a pulsar a medio vaciar sigue desde ahí', () => {
		expect(remainingHoldMs(0.5)).toBe(HOLD_MS / 2)
	})

	test('acota lo que llega de la animación', () => {
		expect(remainingHoldMs(1.3)).toBe(0)
		expect(remainingHoldMs(-1)).toBe(HOLD_MS)
		expect(remainingHoldMs(NaN)).toBe(HOLD_MS)
	})
})
