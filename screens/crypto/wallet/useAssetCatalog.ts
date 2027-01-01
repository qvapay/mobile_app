import { useMemo } from 'react'

import { useEffectiveRegistry } from '../../../wallet/registry/appRpcRouter'
import { useWallet } from '../../../wallet/WalletContext'
import { addressForKind, buildAssetCatalog } from '../../../wallet/assets'
import type { WalletAsset } from '../../../wallet/assets'

/**
 * Catálogo completo del registro efectivo (remoto/bundled + nodos custom).
 * Módulo aparte de walletQueries a propósito: lo consumen pantallas ajenas a
 * la wallet (Add, el puente de depósito) sin arrastrar navegación ni saldos.
 *
 * Con una wallet de clave privada, solo los activos de SU red: en las demás no tiene dirección
 * ni puede firmar, así que no se ofrecen en ningún sitio.
 */
export const useAssetCatalog = (): WalletAsset[] => {
	const registry = useEffectiveRegistry()
	const { addresses } = useWallet()
	return useMemo(() => {
		const catalog = buildAssetCatalog(registry)
		return addresses ? catalog.filter(asset => !!addressForKind(addresses, asset.kind)) : catalog
	}, [registry, addresses])
}
