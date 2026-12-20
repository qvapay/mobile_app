import type { AssetView } from '../../../wallet/assets'
import type { SwapPair, SwapPairsPayload } from '../../../types/domain'

export const SWAP_PAIRS_KEY = ['swap', 'pairs']

// Saldo ↔ QUSD es de la cuenta QvaPay: en esta edición solo hay wallet ↔ wallet
const NONE = {
	query: { data: undefined as SwapPairsPayload | undefined, isLoading: false, isSuccess: false, isError: false, refetch: async () => {} },
	enabledPairs: [] as SwapPair[],
	pair: null as SwapPair | null,
	asset: undefined as AssetView | undefined,
	assetFor: (_pair: SwapPair | null): AssetView | undefined => undefined,
	setPairId: (_id: string | null) => {},
	registered: null as string | null,
	walletReady: false,
	limitAvailable: null as number | null,
}

export const useSwapPairs = () => NONE

export default useSwapPairs
