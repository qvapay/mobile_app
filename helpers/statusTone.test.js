/**
 * @jest-environment node
 */
import { statusTone } from './statusTone'

describe('statusTone (espejo de lib/status-tone.ts de qpweb)', () => {
	test.each([
		['pending', 'warning'], ['unpaid', 'warning'],
		['open', 'info'], ['processing', 'info'],
		['revision', 'primary'],
		['paid', 'success'], ['completed', 'success'], ['received', 'success'], ['delivered', 'success'],
		['cancelled', 'danger'], ['failed', 'danger'], ['rejected', 'danger'], ['expired', 'danger'],
		['deleted', 'neutral'], ['', 'neutral'], [null, 'neutral'], [undefined, 'neutral'],
	])('%s → %s', (status, tone) => {
		expect(statusTone(status)).toBe(tone)
	})

	test('is case-insensitive', () => {
		expect(statusTone('PAID')).toBe('success')
	})
})
