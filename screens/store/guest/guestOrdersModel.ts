/**
 * Modelo PURO de los pedidos sin cuenta guardados en el teléfono (Keychain
 * `com.qvapay.guestorders`, lo lee y escribe `guestOrdersStore`). Sin react-native: se testea con
 * `@jest-environment node`.
 *
 * El servidor no tiene «mis pedidos» para quien no tiene cuenta: el código y el correo los
 * recuerda el teléfono. Se guarda lo justo para pintar la lista y volver a preguntar; la
 * dirección de pago y la entrega NUNCA se guardan (se piden cada vez).
 */
import { isFinalGuestStatus, normalizeOrderCode } from './guestRules'
import type { GuestOrderStatus, GuestSource } from '../../../types/domain'

/** Un pedido recordado. */
export type GuestOrderEntry = {
	code: string
	email: string
	source: GuestSource
	country: string | null
	brand: string | null
	/** Producto del pedido (`guestOfferKey`): para ofrecer el que ya está sin pagar en vez de crear otro. */
	offerKey: string | null
	description: string
	payTick: string | null
	totalUsd: number | null
	createdAt: number
	/** Fin del plazo de pago; null si no se sabe (un pedido seguido a mano). */
	expiresAt: number | null
	lastStatus: GuestOrderStatus | null
}

export type GuestOrdersState = {
	orders: GuestOrderEntry[]
	/** El último correo usado, para precargar el formulario. */
	lastEmail: string | null
}

export const EMPTY_GUEST_ORDERS: GuestOrdersState = { orders: [], lastEmail: null }

/** Cuántos pedidos se recuerdan como mucho. */
export const MAX_GUEST_ORDERS = 30

/** Pasado esto, un pedido vencido sin pagar desaparece también del servidor. */
export const EXPIRED_KEEP_MS = 30 * 24 * 60 * 60 * 1000

const SOURCES: readonly GuestSource[] = ['topup', 'voucher', 'esim']
const STATUSES: readonly GuestOrderStatus[] = ['pending', 'processing', 'delivered', 'expired', 'refund_due', 'refunded']

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function parseEntry(raw: unknown): GuestOrderEntry | null {
	if (!raw || typeof raw !== 'object') { return null }
	const o = raw as Record<string, unknown>
	const code = normalizeOrderCode(o.code)
	const email = str(o.email)
	const source = SOURCES.includes(o.source as GuestSource) ? o.source as GuestSource : null
	const createdAt = num(o.createdAt)
	if (!code || !email || !source || createdAt == null) { return null }
	return {
		code,
		email,
		source,
		country: str(o.country),
		brand: str(o.brand),
		offerKey: str(o.offerKey),
		description: str(o.description) || '',
		payTick: str(o.payTick),
		totalUsd: num(o.totalUsd),
		createdAt,
		expiresAt: num(o.expiresAt),
		lastStatus: STATUSES.includes(o.lastStatus as GuestOrderStatus) ? o.lastStatus as GuestOrderStatus : null,
	}
}

/**
 * Lo más nuevo primero, sin duplicados por código, sin vencidos de más de 30 días y con el
 * tope: si sobran, salen primero los terminados más viejos.
 */
export function pruneGuestOrders(orders: GuestOrderEntry[], now: number): GuestOrderEntry[] {
	const seen = new Set<string>()
	const kept = [...orders]
		.sort((a, b) => b.createdAt - a.createdAt)
		.filter((o) => {
			if (seen.has(o.code)) { return false }
			seen.add(o.code)
			return !(o.lastStatus === 'expired' && now - o.createdAt > EXPIRED_KEEP_MS)
		})
	if (kept.length <= MAX_GUEST_ORDERS) { return kept }
	const drop = new Set<string>()
	const surplus = kept.length - MAX_GUEST_ORDERS
	for (const o of [...kept].reverse()) {
		if (drop.size >= surplus) { break }
		if (isFinalGuestStatus(o.lastStatus)) { drop.add(o.code) }
	}
	return kept.filter(o => !drop.has(o.code)).slice(0, MAX_GUEST_ORDERS)
}

/**
 * Lee lo guardado. Algo ilegible cuenta como vacío (perder la lista no pierde los pedidos: el
 * código también va por correo).
 *
 * @param raw - Texto del Keychain.
 * @param now - Reloj, para podar.
 * @returns Estado.
 */
export function parseGuestOrders(raw: string | null | undefined, now: number): GuestOrdersState {
	if (!raw) { return EMPTY_GUEST_ORDERS }
	try {
		const data = JSON.parse(raw) as { orders?: unknown, lastEmail?: unknown }
		const list = Array.isArray(data?.orders) ? data.orders.map(parseEntry).filter((o): o is GuestOrderEntry => o !== null) : []
		return { orders: pruneGuestOrders(list, now), lastEmail: str(data?.lastEmail) }
	} catch {
		return EMPTY_GUEST_ORDERS
	}
}

export const serializeGuestOrders = (state: GuestOrdersState): string => JSON.stringify({ v: 1, orders: state.orders, lastEmail: state.lastEmail })

/** Guarda (o actualiza) un pedido y recuerda su correo. */
export function upsertGuestOrder(state: GuestOrdersState, entry: GuestOrderEntry, now: number): GuestOrdersState {
	const previous = state.orders.find(o => o.code === entry.code)
	const merged: GuestOrderEntry = previous ? { ...previous, ...entry, createdAt: Math.min(previous.createdAt, entry.createdAt) } : entry
	return {
		orders: pruneGuestOrders([merged, ...state.orders.filter(o => o.code !== entry.code)], now),
		lastEmail: entry.email,
	}
}

/** Anota el último estado visto. Devuelve el MISMO estado si no cambia (no se reescribe el Keychain). */
export function setGuestOrderStatus(state: GuestOrdersState, code: string, status: GuestOrderStatus, extra: { expiresAt?: number | null } = {}): GuestOrdersState {
	let changed = false
	const orders = state.orders.map((o) => {
		if (o.code !== code) { return o }
		const expiresAt = extra.expiresAt !== undefined && extra.expiresAt !== null ? extra.expiresAt : o.expiresAt
		if (o.lastStatus === status && o.expiresAt === expiresAt) { return o }
		changed = true
		return { ...o, lastStatus: status, expiresAt }
	})
	return changed ? { ...state, orders } : state
}

export function removeGuestOrder(state: GuestOrdersState, code: string): GuestOrdersState {
	const orders = state.orders.filter(o => o.code !== code)
	return orders.length === state.orders.length ? state : { ...state, orders }
}

/** Pedidos que aún pueden cambiar (los que se vuelven a consultar). */
export const openGuestOrders = (state: GuestOrdersState): GuestOrderEntry[] => state.orders.filter(o => !isFinalGuestStatus(o.lastStatus))

/**
 * Un pedido de ESE producto aún sin pagar y dentro de plazo: se ofrece abrirlo en vez de crear
 * otro (el servidor admite pocos abiertos por IP).
 *
 * @returns El pedido, o null.
 */
export function pendingOrderFor(state: GuestOrdersState, offerKey: string, now: number): GuestOrderEntry | null {
	return state.orders.find(o => o.offerKey === offerKey
		&& (o.lastStatus === 'pending' || o.lastStatus === null)
		&& o.expiresAt != null && now < o.expiresAt) || null
}
