/**
 * Hora del servidor a partir de la cabecera `Date` de las respuestas de la API. PURO
 * (sin react-native): el interceptor de `api/client.ts` la alimenta.
 *
 * En Cuba es habitual corregir la hora del teléfono a mano en vez de la zona horaria,
 * y tras el cambio de horario muchos teléfonos quedaron una hora desfasados. Todo lo
 * que cuenta hacia un plazo del SERVIDOR (ventana de pago del P2P, QR de PIX) salía
 * entonces caducado al instante o con una hora de más. `serverNow()` es `Date.now()`
 * corregido con el desfase medido.
 *
 * - `Date` tiene resolución de segundos y llega con la latencia de la red, así que un
 *   desfase de menos de `SKEW_TOLERANCE_MS` se trata como 0 (sin baile en las cuentas atrás).
 * - Sin ninguna medida, `serverNow()` es `Date.now()`: nunca peor que antes.
 */

/** Por debajo de esto el desfase es ruido (resolución de la cabecera + latencia). */
export const SKEW_TOLERANCE_MS = 30_000

let skewMs = 0

/**
 * Desfase a partir de una cabecera `Date`. PURO.
 *
 * @param dateHeader - Valor de la cabecera (`Tue, 01 Dec 2026 15:04:05 GMT`).
 * @param receivedAt - `Date.now()` del teléfono al recibir la respuesta.
 * @returns Lo que hay que SUMAR al reloj del teléfono para tener el del servidor, o null si la cabecera no sirve.
 */
export function skewFromDateHeader(dateHeader: unknown, receivedAt: number): number | null {
	if (typeof dateHeader !== 'string' || !dateHeader) return null
	const serverMs = Date.parse(dateHeader)
	if (!Number.isFinite(serverMs)) return null
	const skew = serverMs - receivedAt
	return Math.abs(skew) < SKEW_TOLERANCE_MS ? 0 : skew
}

/**
 * Anota la cabecera `Date` de una respuesta.
 *
 * @param dateHeader - Valor de la cabecera.
 * @param receivedAt - Hora del teléfono al recibirla.
 */
export function noteServerDate(dateHeader: unknown, receivedAt: number = Date.now()): void {
	const skew = skewFromDateHeader(dateHeader, receivedAt)
	if (skew !== null) skewMs = skew
}

/** @returns La hora del servidor estimada, en ms. */
export function serverNow(): number { return Date.now() + skewMs }

/** @returns El desfase vigente (para tests y diagnóstico). */
export function serverSkewMs(): number { return skewMs }

/** Olvida el desfase (tests). */
export function resetServerClock(): void { skewMs = 0 }
