import { useSyncExternalStore } from 'react'
import {
	forgetGuestOrder, getGuestOrdersState, isGuestOrdersHydrated, noteGuestOrderStatus, saveGuestOrder, subscribe,
} from './guestOrdersStore'
import type { GuestOrdersState } from './guestOrdersModel'

export type GuestOrders = GuestOrdersState & {
	/** Hasta que se lee el Keychain, una lista vacía no quiere decir nada. */
	hydrated: boolean
	save: typeof saveGuestOrder
	noteStatus: typeof noteGuestOrderStatus
	forget: typeof forgetGuestOrder
}

/**
 * Los pedidos sin cuenta recordados en el teléfono. Cualquier componente que lo use se
 * repinta al cambiar, sin Provider: el estado vive en `guestOrdersStore`.
 *
 * @returns Pedidos, último correo y mutadores.
 */
export default function useGuestOrders(): GuestOrders {
	const state = useSyncExternalStore(subscribe, getGuestOrdersState)
	const hydrated = useSyncExternalStore(subscribe, isGuestOrdersHydrated)
	return { ...state, hydrated, save: saveGuestOrder, noteStatus: noteGuestOrderStatus, forget: forgetGuestOrder }
}
