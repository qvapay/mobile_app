import { useQuery } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'
import { guestApi } from '../../../api/guestApi'
import { unwrap } from '../../../api/unwrap'
import { serverNow } from '../../../helpers/serverClock'
import { guestPollDelay } from './guestRules'
import type { GuestConfig, GuestOrder } from '../../../types/domain'

/** Raíz de las claves de la compra sin cuenta. */
export const GUEST_QUERY_KEY = ['guest'] as const
export const GUEST_CONFIG_KEY = ['guest', 'config'] as const
export const guestOrderKey = (code: string) => ['guest', 'order', code] as const

/**
 * Qué se vende sin cuenta y con qué se paga (`GET /guest/config`, 30 por minuto por IP). Se
 * persiste (no tiene nada privado) para pintar la tienda al instante, y se revalida al montar.
 */
export const useGuestConfigQuery = ({ enabled = true }: { enabled?: boolean } = {}): UseQueryResult<GuestConfig | null> => useQuery({
	queryKey: GUEST_CONFIG_KEY,
	queryFn: async () => unwrap(await guestApi.getConfig()),
	staleTime: 60 * 1000,
	enabled,
	placeholderData: previous => previous,
})

/**
 * Estado de un pedido, consultado solo mientras puede cambiar (`guestPollDelay`: cada 5 s los
 * primeros 10 minutos, luego cada 20 s). Nunca va a disco: lleva la dirección de pago.
 *
 * @param code - Código del pedido.
 * @param opts - `enabled`: pausar (p. ej. con la pantalla fuera de foco).
 */
export const useGuestOrderQuery = (code: string | null | undefined, { enabled = true }: { enabled?: boolean } = {}): UseQueryResult<GuestOrder | null> => useQuery({
	queryKey: guestOrderKey(code || ''),
	queryFn: async () => unwrap(await guestApi.getOrder(code as string)),
	enabled: enabled && !!code,
	meta: { noPersist: true },
	refetchInterval: (query) => guestPollDelay({ status: query.state.data?.status, createdAt: query.state.data?.created_at, now: serverNow() }),
})
