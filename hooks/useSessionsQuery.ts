import { useQuery } from '@tanstack/react-query'

import { authApi } from '../api/authApi'
import { unwrap } from '../api/unwrap'
import type { AuthSessionsPayload } from '../types/domain'

/**
 * Sesiones abiertas de la cuenta (`GET /auth/sessions`), las mismas que la pestaña
 * Seguridad de la web. Siempre fresca al entrar (staleTime 0) y sin persistir: lleva
 * IPs y dispositivos, nunca a disco (`meta.noPersist`).
 */
export const SESSIONS_KEY = ['user', 'sessions'] as const

export const useSessionsQuery = () => useQuery({
	queryKey: SESSIONS_KEY,
	queryFn: async (): Promise<AuthSessionsPayload> => unwrap(await authApi.getSessions()) ?? { sessions: [], currentSessionId: null },
	staleTime: 0,
	meta: { noPersist: true },
})
