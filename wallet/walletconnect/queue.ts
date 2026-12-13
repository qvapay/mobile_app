/**
 * La cola de lo que las dApps piden. Módulo PURO (un reductor).
 *
 * El usuario ve UNA cosa a la vez: la cabeza de la cola. Lo demás espera. Reglas:
 *
 * - Entra por orden de llegada y sin repetir (el SDK reenvía lo pendiente al reconectar).
 * - La cabeza solo cambia cuando el usuario contesta o la cierra. Si caduca o la dApp se
 *   desconecta mientras la mira, NO desaparece de golpe ni deja pasar a la siguiente bajo
 *   su dedo: se queda con su estado («caducó») hasta que la cierra.
 * - Lo que caduca sin haber llegado a la cabeza se va en silencio: nunca lo vio.
 *
 * Lo segundo es lo que impide que un «mantener pulsado» empezado sobre una solicitud
 * termine confirmando otra.
 */

export type QueueItemStatus =
	| 'pending'
	/** Pasó su plazo. */
	| 'expired'
	/** La dApp cerró la sesión o el emparejamiento. */
	| 'gone'

export type QueueItem<P = unknown> = {
	/** Único en la cola: `proposal:<id>` o `request:<id>`. */
	key: string
	kind: 'proposal' | 'request'
	/** Tema de la sesión (solicitud) o del emparejamiento (propuesta). */
	topic: string
	/** Milisegundos; null si no caduca. */
	expiresAt: number | null
	status: QueueItemStatus
	payload: P
}

export type QueueState<P = unknown> = { items: QueueItem<P>[] }

export const EMPTY_QUEUE: QueueState<never> = { items: [] }

export type QueueAction<P = unknown> =
	| { type: 'enqueue', item: Omit<QueueItem<P>, 'status'> }
	/** El usuario contestó o cerró la cabeza. */
	| { type: 'settle', key: string }
	/** Venció un plazo: se marca lo que haya caducado a `now`. */
	| { type: 'tick', now: number }
	/** La dApp se fue: todo lo de ese tema queda sin dueño. */
	| { type: 'topic-gone', topic: string }
	/** El SDK avisó de que esa entrada ya no vale (caducó en su lado). */
	| { type: 'expire', key: string }
	| { type: 'clear' }

export const itemKey = (kind: QueueItem['kind'], id: number | string): string => `${kind}:${id}`

/** La cabeza se conserva aunque esté terminada; del resto, solo lo pendiente. */
const prune = <P>(items: QueueItem<P>[]): QueueItem<P>[] => items.filter((item, index) => index === 0 || item.status === 'pending')

const mark = <P>(state: QueueState<P>, matches: (item: QueueItem<P>) => boolean, status: QueueItemStatus): QueueState<P> => {
	if (!state.items.some(item => item.status === 'pending' && matches(item))) return state
	return { items: prune(state.items.map(item => (item.status === 'pending' && matches(item) ? { ...item, status } : item))) }
}

export const queueReducer = <P>(state: QueueState<P>, action: QueueAction<P>): QueueState<P> => {
	switch (action.type) {
		case 'enqueue':
			if (state.items.some(item => item.key === action.item.key)) return state
			return { items: [...state.items, { ...action.item, status: 'pending' }] }
		case 'settle': {
			if (!state.items.some(item => item.key === action.key)) return state
			// Al irse la cabeza, lo terminado que venía detrás no llega a enseñarse
			const rest = state.items.filter(item => item.key !== action.key)
			return { items: rest.filter(item => item.status === 'pending') }
		}
		case 'tick':
			return mark(state, item => item.expiresAt !== null && item.expiresAt <= action.now, 'expired')
		case 'expire':
			return mark(state, item => item.key === action.key, 'expired')
		case 'topic-gone':
			return mark(state, item => item.topic === action.topic, 'gone')
		case 'clear':
			return state.items.length === 0 ? state : { items: [] }
		default:
			return state
	}
}

export const queueHead = <P>(state: QueueState<P>): QueueItem<P> | null => state.items[0] ?? null

/** Cuándo vence lo próximo que puede caducar, para armar UN temporizador. Null si nada caduca. */
export const nextExpiry = (state: QueueState): number | null => {
	let next: number | null = null
	for (const item of state.items) {
		if (item.status !== 'pending' || item.expiresAt === null) continue
		if (next === null || item.expiresAt < next) next = item.expiresAt
	}
	return next
}
