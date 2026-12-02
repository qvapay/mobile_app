/**
 * Registro a medias: la cuenta ya existe pero el correo aún no está confirmado.
 *
 * Al pedir el código, el usuario sale a su app de correo y Android puede matar
 * el proceso por el camino. El wizard de registro vive en memoria, así que al
 * volver arrancaba de cero, y registrarse otra vez chocaba con «el correo ya
 * está en uso». Aquí se recuerda SOLO el correo (nunca la contraseña) para
 * ofrecer retomarlo: Login con ese correo; el servidor responde 202 con
 * `email_unverified` y el código del correo confirma la cuenta.
 *
 * Dura 7 días, lo que qpweb conserva una cuenta sin verificar antes de
 * retirarla (cron `unverified-cleanup`).
 */

import AsyncStorage from '@react-native-async-storage/async-storage'

export const PENDING_REGISTRATION_KEY = '@qpregister:pending'
export const PENDING_REGISTRATION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export type PendingRegistration = { email: string, at: number }

/**
 * Lee lo guardado en disco. PURO.
 *
 * @param raw - Valor de AsyncStorage (o null).
 * @param now - Hora actual en ms.
 * @returns El registro pendiente vigente, o null si no hay, está roto o caducó.
 */
export function parsePendingRegistration(raw: string | null | undefined, now: number = Date.now()): PendingRegistration | null {
	if (!raw) return null
	try {
		const value = JSON.parse(raw) as Partial<PendingRegistration> | null
		if (!value || typeof value.email !== 'string' || !value.email.includes('@')) return null
		if (typeof value.at !== 'number' || !Number.isFinite(value.at)) return null
		// Una fecha en el futuro (reloj movido) no alarga la vida del aviso
		if (now - value.at > PENDING_REGISTRATION_TTL_MS || value.at - now > PENDING_REGISTRATION_TTL_MS) return null
		return { email: value.email, at: value.at }
	} catch {
		return null
	}
}

/**
 * ¿El correo es el del registro pendiente? Sin distinguir mayúsculas ni espacios.
 *
 * @param pending - Registro pendiente.
 * @param email - Correo a comparar.
 * @returns Si coinciden.
 */
export function isPendingEmail(pending: PendingRegistration | null, email: string | null | undefined): boolean {
	if (!pending || !email) return false
	return pending.email.trim().toLowerCase() === email.trim().toLowerCase()
}

/**
 * Recuerda que la cuenta de `email` está creada y sin confirmar.
 *
 * @param email - Correo con el que se registró.
 */
export async function savePendingRegistration(email: string): Promise<void> {
	try {
		await AsyncStorage.setItem(PENDING_REGISTRATION_KEY, JSON.stringify({ email: email.trim(), at: Date.now() }))
	} catch { /* sin disco no hay aviso: el registro sigue igual */ }
}

/**
 * @returns El registro pendiente vigente, o null.
 */
export async function readPendingRegistration(): Promise<PendingRegistration | null> {
	try {
		return parsePendingRegistration(await AsyncStorage.getItem(PENDING_REGISTRATION_KEY))
	} catch {
		return null
	}
}

/**
 * Olvida el registro pendiente (correo ya confirmado, o se entró con esa cuenta).
 *
 * @param email - Si se pasa, solo se olvida cuando es ese correo.
 */
export async function clearPendingRegistration(email?: string): Promise<void> {
	try {
		if (email !== undefined && !isPendingEmail(await readPendingRegistration(), email)) return
		await AsyncStorage.removeItem(PENDING_REGISTRATION_KEY)
	} catch { /* nada que hacer */ }
}
