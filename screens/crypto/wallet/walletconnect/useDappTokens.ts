/**
 * Los tokens que nombra la solicitud de una dApp: símbolo y decimales para poder decir
 * «100 USDC» en vez de un número crudo. Los del registro salen de la app; los demás se leen
 * del contrato (`wallet/dapp/tokens`) y van marcados como sin verificar.
 */
import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'

import { readDappToken, registryToken, UNKNOWN_TOKEN, type DappToken } from '../../../../wallet/dapp/tokens'
import { getAppRpcRouter } from '../../../../wallet/registry/appRpcRouter'
import type { RegistryChain } from '../../../../wallet/registry/types'

export type DappTokens = (address: string) => DappToken

/**
 * @returns Función dirección → token. Mientras se lee (o si no se pudo), el token desconocido.
 */
const useDappTokens = (chainKey: string, chain: RegistryChain | undefined, addresses: string[]): DappTokens => {
	const unique = useMemo(() => [...new Set(addresses.map(address => address.toLowerCase()))], [addresses])
	const results = useQueries({
		queries: unique.map(address => ({
			queryKey: ['wallet', 'dapp-token', chainKey, address],
			queryFn: () => getAppRpcRouter().call(chainKey, (rpc, signal) => readDappToken(rpc, chain!, address, { signal }), { idempotent: true }),
			enabled: !!chain && !registryToken(chain, address),
			staleTime: 60 * 60 * 1000,
			retry: false,
			meta: { noPersist: true },
		})),
	})
	return useMemo(() => {
		const map = new Map<string, DappToken>()
		unique.forEach((address, index) => {
			const known = chain ? registryToken(chain, address) : null
			map.set(address, known ?? results[index]?.data ?? UNKNOWN_TOKEN)
		})
		return (address: string) => map.get(address.toLowerCase()) ?? UNKNOWN_TOKEN
	}, [unique, results, chain])
}

export default useDappTokens
