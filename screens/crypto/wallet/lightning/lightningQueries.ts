/**
 * Lecturas de la Lightning de la wallet (React Query, raíz `['wallet','lightning']`).
 *
 * Orden de las peticiones, para no leer la seed por nada:
 *   1. `config` con la pública LUD-05 si ya está guardada (sin abrir la seed para esto). 404,
 *      `enabled: false` o sin dominio = la función no existe para esta wallet y no se pinta nada.
 *      En beta depende de la clave, así que la respuesta es de ESTA wallet. Trae `registered`.
 *   2. Solo con `enabled` y sin clave guardada (una wallet anterior a esto): la clave se deriva
 *      UNA vez y se repite `config?key=` para saber si ya tiene dirección. En beta no se llega
 *      aquí: sin clave, el paso 1 da 404.
 *   3. Solo con dirección: el estado y los movimientos, con sesión.
 *
 * La copia de arranque en frío (config, «tiene dirección» y último estado) va en la foto de la
 * wallet (`walletDiskCache.ts`), no en el persister de React Query: sin sesión, cada arranque pasa
 * por `clearAuthData` y lo vacía, y con el servidor caído desaparecía la fila de quien tiene sats.
 */
import { useEffect, useMemo, useState } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

import { walletLightningApi } from '../../../../api/walletLightningApi'
import { unwrap } from '../../../../api/unwrap'
import { trimToFirstPage } from '../../../../api/queryUtils'
import { useWallet } from '../../../../wallet/WalletContext'
import { dropWalletQuery, saveWalletQuery, useWalletQueriesPrimed } from '../walletDiskCache'
import { balanceMoved, errorCodeOf, parseLnConfig } from '../../../../wallet/lightning/lightningModel'
import { lnNameProblem, normalizeLnName } from '../../../../helpers/lightningAddress'
import { getLightningKeyFor, getStoredLightningKey, withLightningSession } from './lightningSession'
import type { WalletLnConfig, WalletLnNameCheck, WalletLnOverview, WalletLnPaymentsPage, WalletLnState } from '../../../../types/domain'

export const LN_ROOT = ['wallet', 'lightning'] as const
export const lnConfigKey = (evm: string) => [...LN_ROOT, 'config', evm.toLowerCase()]
const lnIdentityKey = (evm: string) => [...LN_ROOT, 'identity', evm.toLowerCase()]
const lnRegisteredKey = (key: string) => [...LN_ROOT, 'registered', key]
export const lnStateKey = (evm: string) => [...LN_ROOT, 'state', evm.toLowerCase()]
export const lnPaymentsKey = (evm: string) => [...LN_ROOT, 'payments', evm.toLowerCase()]

/** Lo que el servidor dice de si esta clave tiene dirección: a la caché y a la foto de disco. */
const rememberRegistered = (queryClient: QueryClient, evm: string, key: string, registered: boolean): void => {
	queryClient.setQueryData(lnRegisteredKey(key), registered)
	if (registered) saveWalletQuery(evm, lnRegisteredKey(key), true)
	else dropWalletQuery(evm, lnRegisteredKey(key))
}

/**
 * Configuración pública: null = no hay Lightning en la wallet (no se pinta). Solo lo dicen un
 * 404 o `enabled: false`. Un 5xx o un corte es un fallo y conserva lo que se sabía: convertirlo
 * en «no existe» escondería su saldo a quien ya tiene sats mientras dure la caída.
 */
export const useLightningConfig = () => {
	const { addresses } = useWallet()
	const queryClient = useQueryClient()
	const evm = addresses?.evm ?? ''
	// Como las de la cadena: primero la foto de disco. Guardar antes de haberla leído la pisaría
	// entera, saldos incluidos
	const primed = useWalletQueriesPrimed(queryClient, evm)
	return useQuery<WalletLnConfig | null>({
		queryKey: lnConfigKey(evm),
		queryFn: async () => {
			const key = await getStoredLightningKey(evm)
			const result = await walletLightningApi.config(key)
			const config = !result.success && result.status === 404 ? null : parseLnConfig(unwrap(result))
			if (!config?.enabled) { dropWalletQuery(evm, lnConfigKey(evm)); return null }
			saveWalletQuery(evm, lnConfigKey(evm), config)
			if (key && config.registered !== undefined) rememberRegistered(queryClient, evm, key, config.registered)
			return config
		},
		// Un «no hay» se vuelve a preguntar antes, para no tardar en encenderse
		staleTime: query => query.state.data ? 10 * 60_000 : 60_000,
		enabled: primed && !!evm,
		meta: { noPersist: true },
	})
}

/** La pública de enlace de esta wallet (hex), solo si la función existe. */
export const useLightningKey = (enabled: boolean) => {
	const { addresses } = useWallet()
	const evm = addresses?.evm ?? ''
	return useQuery<string | null>({
		queryKey: lnIdentityKey(evm),
		queryFn: () => getLightningKeyFor(evm),
		enabled: enabled && !!evm,
		staleTime: Infinity,
		meta: { noPersist: true },
	})
}

/** ¿Esta frase ya tiene dirección? Pública: no firma nada ni lee la seed. */
const useLightningRegistered = (key: string | null | undefined) => {
	const { addresses } = useWallet()
	const queryClient = useQueryClient()
	const evm = addresses?.evm ?? ''
	return useQuery<boolean>({
		queryKey: lnRegisteredKey(key ?? ''),
		queryFn: async () => {
			const registered = unwrap(await walletLightningApi.config(key))?.registered === true
			rememberRegistered(queryClient, evm, key ?? '', registered)
			return registered
		},
		enabled: !!key,
		staleTime: 5 * 60_000,
		meta: { noPersist: true },
	})
}

/** Relee los movimientos: solo la primera página, que es donde entra lo nuevo. */
export const refreshLightningPayments = (queryClient: QueryClient, evm: string): void => {
	queryClient.setQueryData(lnPaymentsKey(evm), trimToFirstPage)
	queryClient.invalidateQueries({ queryKey: lnPaymentsKey(evm) })
}

/**
 * Estado del saldo Lightning. `null` = la clave no tiene dirección (el servidor dice
 * `LN_NOT_REGISTERED`). Sondea cada 30 s con la wallet delante, como los saldos on-chain. Si el
 * saldo se movió, los movimientos se releen: si no, subía el número y la lista seguía vacía.
 */
export const useLightningStateQuery = (enabled: boolean) => {
	const { addresses } = useWallet()
	const queryClient = useQueryClient()
	const evm = addresses?.evm ?? ''
	return useQuery<WalletLnState | null>({
		queryKey: lnStateKey(evm),
		queryFn: async () => {
			const result = await withLightningSession(evm, token => walletLightningApi.state(token))
			if (!result.success && errorCodeOf(result) === 'LN_NOT_REGISTERED') { dropWalletQuery(evm, lnStateKey(evm)); return null }
			const next = unwrap(result)
			saveWalletQuery(evm, lnStateKey(evm), next)
			const previous = queryClient.getQueryData<WalletLnState | null>(lnStateKey(evm))
			if (previous && next && balanceMoved(previous, next)) refreshLightningPayments(queryClient, evm)
			return next
		},
		enabled: enabled && !!evm,
		staleTime: 15_000,
		refetchInterval: 30_000,
		placeholderData: previous => previous,
		meta: { noPersist: true },
	})
}

/**
 * ¿Esta wallet tiene dirección Lightning? Sale de lo ya leído (la home de la wallet lo tiene
 * montado) y no pide nada: lo usa el escáner para saber si una factura se puede pagar desde aquí.
 */
export const hasLightningAddress = (queryClient: QueryClient, evm: string | null | undefined): boolean =>
	!!evm && !!queryClient.getQueryData<WalletLnState | null>(lnStateKey(evm))

/**
 * Todo lo que necesita la home de la wallet para la fila de Lightning. Lo registrado lo
 * decide primero el estado (si ya se tiene) y si no la consulta pública.
 */
export const useLightningOverview = (): WalletLnOverview => {
	const { hasWallet } = useWallet()
	const configQuery = useLightningConfig()
	const config = hasWallet ? configQuery.data ?? null : null
	const keyQuery = useLightningKey(!!config)
	const registeredQuery = useLightningRegistered(config ? keyQuery.data : null)
	const stateQuery = useLightningStateQuery(!!config && registeredQuery.data === true)

	const state = stateQuery.data ?? null
	const registered = state ? true : stateQuery.data === null && stateQuery.isFetched ? false : registeredQuery.data ?? null
	const refetch = configQuery.refetch
	const checking = hasWallet && configQuery.isPending
	const refetchState = stateQuery.refetch
	const refetchRegistered = registeredQuery.refetch
	return useMemo(() => ({
		available: !!config,
		checking,
		config,
		registered,
		state,
		isLoading: !!config && registered !== false && !state && (keyQuery.isLoading || registeredQuery.isLoading || stateQuery.isLoading),
		isError: stateQuery.isError && !state,
		isStale: stateQuery.isError,
		refetch: () => { refetch(); refetchRegistered(); refetchState() },
	}), [config, checking, registered, state, keyQuery.isLoading, registeredQuery.isLoading, stateQuery.isLoading, stateQuery.isError, refetch, refetchRegistered, refetchState])
}

/** Movimientos, por páginas (cursor del servidor). */
export const useLightningPayments = (enabled: boolean) => {
	const { addresses } = useWallet()
	const evm = addresses?.evm ?? ''
	return useInfiniteQuery<WalletLnPaymentsPage>({
		queryKey: lnPaymentsKey(evm),
		queryFn: async ({ pageParam }) => {
			const page = unwrap(await withLightningSession(evm, token => walletLightningApi.payments(token, pageParam as string | null)))
			return page ?? { items: [], next_cursor: null }
		},
		initialPageParam: null as string | null,
		getNextPageParam: last => last.next_cursor ?? undefined,
		enabled: enabled && !!evm,
		staleTime: 15_000,
		meta: { noPersist: true },
	})
}

/** Tras una acción que devuelve el estado nuevo: se pinta ya y el historial se relee. */
export const applyLightningState = (queryClient: QueryClient, evm: string, state: WalletLnState | null): void => {
	queryClient.setQueryData(lnStateKey(evm), state)
	saveWalletQuery(evm, lnStateKey(evm), state)
	refreshLightningPayments(queryClient, evm)
	queryClient.invalidateQueries({ queryKey: [...LN_ROOT, 'registered'] })
}

/** «Eliminar wallet»: nada de la Lightning de la wallet anterior queda en memoria. */
export const clearLightningQueries = (queryClient: QueryClient): void => {
	queryClient.removeQueries({ queryKey: LN_ROOT })
}

export type NameAvailability =
	| { status: 'idle' }
	| { status: 'invalid', problem: 'length' | 'format' | 'reserved' }
	| { status: 'checking' }
	| { status: 'available' }
	| { status: 'taken' }
	| { status: 'error' }

const NAME_DEBOUNCE_MS = 400

/**
 * Disponibilidad del nombre mientras se escribe: primero las reglas locales (las mismas que
 * el servidor), y solo con un nombre válido y tras 400 ms sin teclear, la consulta. El
 * servidor sigue mandando al activar: entre la consulta y el toque, otro puede quedárselo.
 */
export const useNameAvailability = (raw: string, current?: string | null): NameAvailability => {
	const name = normalizeLnName(raw)
	const problem = name ? lnNameProblem(name) : null
	const [debounced, setDebounced] = useState(name)
	useEffect(() => {
		const timer = setTimeout(() => setDebounced(name), NAME_DEBOUNCE_MS)
		return () => clearTimeout(timer)
	}, [name])

	const same = !!current && name === current
	const ready = !!name && !problem && !same && debounced === name
	const query = useQuery<WalletLnNameCheck | null>({
		queryKey: [...LN_ROOT, 'name', debounced],
		queryFn: async () => unwrap(await walletLightningApi.checkName(debounced)),
		enabled: ready,
		staleTime: 30_000,
		retry: false,
		meta: { noPersist: true },
	})

	if (!name || same) return { status: 'idle' }
	if (problem) return { status: 'invalid', problem }
	if (!ready || query.isFetching) return { status: 'checking' }
	if (query.isError) return { status: 'error' }
	const check = query.data
	if (!check) return { status: 'checking' }
	if (check.available) return { status: 'available' }
	if (check.problem && check.problem !== 'taken') return { status: 'invalid', problem: check.problem }
	return { status: 'taken' }
}

/** Un nombre al azar libre (lo propone el servidor). */
export const useSuggestName = () => {
	const queryClient = useQueryClient()
	return async (): Promise<string | null> => {
		const result = await walletLightningApi.suggestName()
		const name = result.success ? result.data?.name : null
		if (!name) return null
		queryClient.setQueryData([...LN_ROOT, 'name', name], { available: true, problem: null })
		return name
	}
}

