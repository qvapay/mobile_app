import { useCallback, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'

import { useWallet } from '../../wallet/WalletContext'
import { useEffectiveRegistry } from '../../wallet/registry/appRpcRouter'
import { useAssetCatalog } from '../crypto/wallet/useAssetCatalog'
import { canSendAsset } from '../crypto/wallet/walletSendActions'
import { hasLightningAddress, lnConfigKey } from '../crypto/wallet/lightning/lightningQueries'
import { useLightningOwner } from '../crypto/wallet/lightning/useLightningOwner'
import { decideScan } from './scanDecision'
import type { ScanDecision } from './scanDecision'

type Options = {
	returnTo?: 'WalletSend' | 'WalletLightningSend'
	assetId?: string
	/** Hay sesión de cuenta (solo Android). */
	account: boolean
}

/**
 * `decideScan` con lo que la app sabe EN EL MOMENTO de escanear: la wallet, sus activos
 * enviables (el catálogo, sin saldos: pedirlos haría ir a la cadena con la cámara abierta), el
 * `chainId` de cada red y lo ya leído de su Lightning (no pide nada al servidor).
 */
export const useScanDecision = ({ returnTo, assetId, account }: Options): (raw: unknown) => ScanDecision => {
	const { hasWallet } = useWallet()
	const catalog = useAssetCatalog()
	const registry = useEffectiveRegistry()
	const queryClient = useQueryClient()
	const evm = useLightningOwner()
	const assets = useMemo(() => catalog.filter(canSendAsset), [catalog])

	return useCallback((raw: unknown) => decideScan(raw, {
		returnTo: returnTo ?? null,
		assetId: assetId ?? null,
		account,
		hasWallet,
		lightningAddress: hasLightningAddress(queryClient, evm),
		lightningEnabled: !!evm && !!queryClient.getQueryData(lnConfigKey(evm)),
		assets,
		chainIdOf: chainKey => registry.chains[chainKey]?.chainId,
	}), [returnTo, assetId, account, hasWallet, queryClient, evm, assets, registry])
}

/** El aviso de un QR que no lleva a ningún sitio. */
export const scanErrorText = (t: TFunction, decision: Extract<ScanDecision, { kind: 'error' }>): string =>
	t(`misc.scan.${decision.key}`, { network: decision.network ?? '' })
