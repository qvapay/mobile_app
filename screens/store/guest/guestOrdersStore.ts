import { getGuestOrdersRecord, setGuestOrdersRecord } from '../../../api/client'
import {
	EMPTY_GUEST_ORDERS, parseGuestOrders, removeGuestOrder, serializeGuestOrders, setGuestOrderStatus, upsertGuestOrder,
} from './guestOrdersModel'
import type { GuestOrderEntry, GuestOrdersState } from './guestOrdersModel'
import type { GuestOrderStatus } from '../../../types/domain'

/**
 * Store de módulo de los pedidos sin cuenta (singleton, sin Context). Lo consumen los
 * componentes vía `useGuestOrders` (useSyncExternalStore). Vive en el Keychain
 * (`com.qvapay.guestorders`) y NO se borra al cerrar sesión: los pedidos son de quien los
 * pagó, no de la cuenta. Nunca se escribe el código ni el correo en un log.
 */

let state: GuestOrdersState = EMPTY_GUEST_ORDERS
let hydrated = false
let hydrating: Promise<void> | null = null
let writing: Promise<unknown> = Promise.resolve()
const listeners = new Set<() => void>()

const notify = () => { listeners.forEach((cb) => cb()) }

// Las escrituras van en cola: dos seguidas no se pisan, y la última gana
const persist = () => {
	const record = serializeGuestOrders(state)
	writing = writing.then(() => setGuestOrdersRecord(record)).catch(() => {})
}

/**
 * Lee lo guardado una vez por sesión. Lo que se anotó antes de terminar la lectura se funde
 * encima (gana lo nuevo).
 *
 * @returns Resuelve al terminar (o fallar en silencio).
 */
export function hydrate(): Promise<void> {
	if (hydrated) { return Promise.resolve() }
	if (hydrating) { return hydrating }
	hydrating = getGuestOrdersRecord()
		.then((raw) => {
			const stored = parseGuestOrders(raw, Date.now())
			if (state === EMPTY_GUEST_ORDERS) {
				state = stored
				return
			}
			let merged = stored
			for (const entry of [...state.orders].reverse()) { merged = upsertGuestOrder(merged, entry, Date.now()) }
			state = { ...merged, lastEmail: state.lastEmail ?? stored.lastEmail }
			persist()
		})
		.catch(() => {})
		.finally(() => {
			hydrated = true
			notify()
		})
	return hydrating
}

/** Snapshot para useSyncExternalStore: la misma referencia hasta un cambio. */
export const getGuestOrdersState = (): GuestOrdersState => state

/** ¿Ya se leyó el Keychain? Hasta entonces, una lista vacía no significa «sin pedidos». */
export const isGuestOrdersHydrated = (): boolean => hydrated

/**
 * Suscribe a los cambios (y arranca la lectura).
 *
 * @returns Cancelar la suscripción.
 */
export function subscribe(callback: () => void): () => void {
	listeners.add(callback)
	hydrate()
	return () => { listeners.delete(callback) }
}

const commit = (next: GuestOrdersState) => {
	if (next === state) { return }
	state = next
	persist()
	notify()
}

/** Guarda un pedido recién creado o seguido a mano. */
export function saveGuestOrder(entry: GuestOrderEntry): void {
	commit(upsertGuestOrder(state, entry, Date.now()))
}

/** Anota el último estado visto de un pedido (y su plazo, si llega). */
export function noteGuestOrderStatus(code: string, status: GuestOrderStatus, extra: { expiresAt?: number | null } = {}): void {
	commit(setGuestOrderStatus(state, code, status, extra))
}

/** Quita un pedido de la lista del teléfono (en el servidor sigue existiendo). */
export function forgetGuestOrder(code: string): void {
	commit(removeGuestOrder(state, code))
}

/** Vacía el store en memoria (tests). */
export function resetGuestOrdersForTests(): void {
	state = EMPTY_GUEST_ORDERS
	hydrated = false
	hydrating = null
	writing = Promise.resolve()
	listeners.clear()
}
