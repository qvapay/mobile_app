/**
 * Rangos de fecha de los atajos de periodo del filtro del historial. PURO: reciben
 * el «ahora» para poder probarse (Hoy / Esta semana / Este mes / Mes pasado).
 *
 * Dos bugs viejos: un domingo, «esta semana» empezaba el lunes SIGUIENTE (getDay()
 * es 0 y se sumaba un día), y un día 31 «el mes pasado» era el actual (setMonth(-1)
 * sobre el 31 se desborda al mes en curso antes de ir al día 1).
 */

/** Rango para `GET /transaction` (`date_from`/`date_to` en ISO). */
export type PeriodRange = { date_from: string, date_to: string }

const startOfDay = (d: Date): Date => { const out = new Date(d); out.setHours(0, 0, 0, 0); return out }

/** Hoy, de las 00:00 locales a ahora. */
export function todayRange(now: Date = new Date()): PeriodRange {
	return { date_from: startOfDay(now).toISOString(), date_to: now.toISOString() }
}

/** Esta semana, del lunes a las 00:00 locales hasta ahora (el domingo es el último día). */
export function thisWeekRange(now: Date = new Date()): PeriodRange {
	const monday = startOfDay(now)
	const daysSinceMonday = (monday.getDay() + 6) % 7
	monday.setDate(monday.getDate() - daysSinceMonday)
	return { date_from: monday.toISOString(), date_to: now.toISOString() }
}

/** Este mes, del día 1 a las 00:00 locales hasta ahora. */
export function thisMonthRange(now: Date = new Date()): PeriodRange {
	const first = startOfDay(now)
	first.setDate(1)
	return { date_from: first.toISOString(), date_to: now.toISOString() }
}

/** El mes pasado entero: del día 1 a las 00:00 al último día a las 23:59:59.999 locales. */
export function lastMonthRange(now: Date = new Date()): PeriodRange {
	// Día 1 ANTES de restar el mes: sobre un 31 el mes anterior no se desborda
	const from = startOfDay(now)
	from.setDate(1)
	from.setMonth(from.getMonth() - 1)
	// Día 0 del mes en curso = último del anterior
	const to = new Date(now)
	to.setDate(0)
	to.setHours(23, 59, 59, 999)
	return { date_from: from.toISOString(), date_to: to.toISOString() }
}
