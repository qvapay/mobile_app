// Sesiones activas de la cuenta (Ajustes → Sesiones activas). PURO: sin react-native,
// se testea con `@jest-environment node`. Contrato en qpweb `content/docs/auth/sessions.mdx`;
// el listado es el mismo que el modal «Sesiones activas» de la pestaña Seguridad de la web.

import type { AuthSession } from '../../../../types/domain'

/** Qué icono lleva una sesión: el teléfono o el ordenador desde el que se abrió. */
export type SessionDevice = 'phone' | 'desktop'

/** Sesión lista para pintar. */
export type SessionRow = {
	id: string
	/** Nombre sin la IP de cola: la IP va en su propia línea. */
	title: string
	ip: string | null
	device: SessionDevice
	/** Abierta desde la app (iOS/Android), no desde el navegador. */
	isApp: boolean
	isCurrent: boolean
	/** Último uso o, si nunca se usó, cuándo se abrió. */
	lastActiveAt: string | null
}

// qpweb nombra así las sesiones de la app (`app/api/auth/login/route.ts`) y con la misma
// expresión las distingue (`isAppSessionName` de `scripts/security/staff-idle.ts`)
const APP_SESSION_RE = / - QvaPay v\d/

const MOBILE_UA_RE = /mobile|android|iphone|ipad|ios/i

/** El nombre de una sesión web acaba en « - <IP>»: se quita si es la misma IP de la fila. */
export const sessionTitle = (name: string | null | undefined, ip: string | null | undefined): string => {
	const raw = String(name ?? '').trim()
	if (ip && raw.endsWith(` - ${ip}`)) return raw.slice(0, -(ip.length + 3)).trim()
	return raw
}

/**
 * Filas en el orden de lectura: la de este dispositivo primero y luego por actividad,
 * la más reciente arriba. `currentSessionId` es el id del token con el que se pidió la
 * lista (el servidor lo saca de «id|secreto»).
 */
export function toSessionRows(sessions: AuthSession[] | null | undefined, currentSessionId: string | number | null | undefined): SessionRow[] {
	const current = currentSessionId == null ? null : String(currentSessionId)
	const rows = (sessions ?? []).map((s): SessionRow => {
		const name = String(s.name ?? '')
		const isApp = APP_SESSION_RE.test(name)
		return {
			id: String(s.id),
			title: sessionTitle(name, s.ip_address),
			ip: s.ip_address || null,
			device: isApp || MOBILE_UA_RE.test(String(s.user_agent ?? '')) ? 'phone' : 'desktop',
			isApp,
			isCurrent: current !== null && String(s.id) === current,
			lastActiveAt: s.last_used_at || s.created_at || null,
		}
	})
	const time = (r: SessionRow) => (r.lastActiveAt ? Date.parse(r.lastActiveAt) || 0 : 0)
	return rows.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || time(b) - time(a))
}

/** Quita una sesión cerrada de la respuesta guardada, sin volver a pedir la lista. */
export const withoutSession = <T extends { sessions: AuthSession[] }>(data: T | undefined, id: string): T | undefined =>
	data ? { ...data, sessions: data.sessions.filter(s => String(s.id) !== id) } : data
