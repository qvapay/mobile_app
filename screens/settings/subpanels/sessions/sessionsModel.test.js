/**
 * @jest-environment node
 */
import { sessionTitle, toSessionRows, withoutSession } from './sessionsModel'

const web = { id: '10', name: 'macOS Chrome - 1.2.3.4', ip_address: '1.2.3.4', user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', last_used_at: '2026-11-27T10:00:00.000Z', created_at: '2026-11-01T10:00:00.000Z' }
const app = { id: '11', name: 'iPhone de Ana - QvaPay v3.16.11', ip_address: '5.6.7.8', user_agent: 'QvaPayAPP/3.16.11 (ios 18.1; iPhone15,2)', last_used_at: '2026-11-28T09:00:00.000Z', created_at: '2026-11-20T10:00:00.000Z' }
const androidWeb = { id: '12', name: 'Android Chrome - 9.9.9.9', ip_address: '9.9.9.9', user_agent: 'Mozilla/5.0 (Linux; Android 14) Mobile', last_used_at: null, created_at: '2026-11-28T08:00:00.000Z' }

describe('sessionTitle', () => {
	it('quita la IP de cola cuando es la de la fila', () => {
		expect(sessionTitle('macOS Chrome - 1.2.3.4', '1.2.3.4')).toBe('macOS Chrome')
	})
	it('deja el nombre si la IP no coincide o no hay', () => {
		expect(sessionTitle('macOS Chrome - 1.2.3.4', '4.4.4.4')).toBe('macOS Chrome - 1.2.3.4')
		expect(sessionTitle('iPhone de Ana - QvaPay v3.16.11', null)).toBe('iPhone de Ana - QvaPay v3.16.11')
		expect(sessionTitle(null, null)).toBe('')
	})
})

describe('toSessionRows', () => {
	it('este dispositivo primero y el resto por actividad', () => {
		const rows = toSessionRows([web, androidWeb, app], '10')
		expect(rows.map(r => r.id)).toEqual(['10', '11', '12'])
		expect(rows[0].isCurrent).toBe(true)
		expect(rows.filter(r => r.isCurrent)).toHaveLength(1)
	})
	it('reconoce la app por el nombre y el móvil por el user-agent', () => {
		const rows = toSessionRows([web, app, androidWeb], null)
		const byId = Object.fromEntries(rows.map(r => [r.id, r]))
		expect(byId['11']).toMatchObject({ isApp: true, device: 'phone' })
		expect(byId['12']).toMatchObject({ isApp: false, device: 'phone', title: 'Android Chrome' })
		expect(byId['10']).toMatchObject({ isApp: false, device: 'desktop', title: 'macOS Chrome', ip: '1.2.3.4' })
	})
	it('sin último uso, la actividad es la apertura', () => {
		expect(toSessionRows([androidWeb], null)[0].lastActiveAt).toBe(androidWeb.created_at)
	})
	it('ids numéricos o en texto casan igual', () => {
		expect(toSessionRows([{ ...web, id: 10 }], '10')[0].isCurrent).toBe(true)
		expect(toSessionRows(undefined, '10')).toEqual([])
	})
})

describe('withoutSession', () => {
	it('quita solo esa sesión', () => {
		const data = { sessions: [web, app], currentSessionId: '11' }
		expect(withoutSession(data, '10')).toEqual({ sessions: [app], currentSessionId: '11' })
		expect(withoutSession(undefined, '10')).toBeUndefined()
	})
})
