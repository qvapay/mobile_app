/** @jest-environment node */
import { act, create } from 'react-test-renderer'
import WalletAsset from './WalletAsset'

const mockLoadMore = jest.fn(async () => true)
const mockUpdate = jest.fn()
let mockCrypto
let mockHistory

jest.mock('@shopify/flash-list', () => ({ FlashList: ({ ListHeaderComponent, ListFooterComponent, ...props }) => {
	const { createElement, Fragment } = require('react')
	return createElement(Fragment, null, ListHeaderComponent, createElement('List', props), ListFooterComponent)
} }))
jest.mock('sonner-native', () => ({ toast: { error: jest.fn() } }))
jest.mock('../../../helpers', () => ({ timeAgo: () => '' }))
jest.mock('../../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('../../../settings/SettingsContext', () => ({ useSettings: () => ({
	getSetting: (_category, key, fallback) => mockCrypto[key] ?? fallback,
	updateSettings: mockUpdate,
}) }))
jest.mock('../../../auth/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false }) }))
jest.mock('../../../wallet/WalletContext', () => ({ useWallet: () => ({ addresses: { sol: 'yo' }, isBackedUp: true }) }))
jest.mock('../../../wallet/registry/appRpcRouter', () => ({ useEffectiveRegistry: () => ({ chains: {} }) }))
jest.mock('../../../hooks/useCoins', () => ({ __esModule: true, default: () => ({ coins: [] }) }))
jest.mock('../stocks/xstocksPrices', () => ({ useXStockShares: () => () => ({ shares: null }) }))
jest.mock('./useCanSwapAsset', () => ({ __esModule: true, default: () => false }))
jest.mock('./walletSendActions', () => ({ canSendAsset: () => true }))
const mockNoAccounts = new Set()
jest.mock('./stakingQueries', () => ({ useStakeAccountSet: () => mockNoAccounts, useStakingConfig: () => null }))
jest.mock('./components/AccountUpsellCard', () => 'AccountUpsellCard')
jest.mock('./components/TronControlWarning', () => 'TronControlWarning')
jest.mock('./components/CustomNodeNotice', () => ({ __esModule: true, default: 'CustomNodeNotice', useCustomNodeChains: () => [] }))
jest.mock('./components/ActivityFilterSheet', () => 'ActivityFilterSheet')
jest.mock('../../../ui/QPRefreshIndicator', () => ({ createHiddenRefreshControl: () => null }))
jest.mock('../../../ui/particles/QPAssetIcon', () => 'QPAssetIcon')
jest.mock('../../../ui/particles/QPAddress', () => ({ ADDRESS_SLOT: '', InlineAddress: 'InlineAddress' }))
jest.mock('../../../ui/particles/QPFitText', () => 'QPFitText')
jest.mock('../../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../../ui/particles/QPChip', () => 'QPChip')
jest.mock('../../../ui/particles/QPIconButton', () => 'QPIconButton')
jest.mock('../../../ui/particles/QPPressable', () => 'QPPressable')
jest.mock('../../../ui/particles/QPEmptyState', () => 'QPEmptyState')
jest.mock('../../../ui/particles/QPSkeletonList', () => 'QPSkeletonList')
jest.mock('./walletQueries', () => ({
	markHistoryFresh: jest.fn(),
	useAssetBalanceWatch: () => {},
	usePriceMap: () => ({ SOL: 57.59 }),
	useTronForeignControl: () => null,
	// Otro objeto en cada render, como al releer el saldo
	useWalletAssets: () => ({ all: [{ id: 'solana:native', chainKey: 'solana', chainName: 'Solana', kind: 'solana', contract: null, symbol: 'SOL', priceTick: 'SOL', amount: '1', amountLabel: '1', totalLabel: '1', usd: 57.59 }], isLoading: false, refetch: jest.fn() }),
	useWalletHistory: () => mockHistory,
}))

const TXS = [
	{ hash: 'recibido', time: 3, direction: 'in', amount: '0.000754', symbol: 'SOL', contract: null, status: 'confirmed' },
	{ hash: 'enviado', time: 2, direction: 'out', amount: '1', symbol: 'SOL', contract: null, status: 'confirmed' },
	{ hash: 'comision', time: 1, kind: 'fee', direction: 'out', amount: '0.000005', symbol: 'SOL', contract: null, status: 'confirmed' },
]
const SCREEN = <WalletAsset navigation={{ setOptions: jest.fn(), navigate: jest.fn() }} route={{ params: { assetId: 'solana:native' } }} />

let tree
const mount = async () => { await act(async () => { tree = create(SCREEN) }) }
const shown = () => tree.root.findByType('List').props.data.map(tx => tx.hash)
const byId = testID => tree.root.findByProps({ testID })

beforeEach(() => {
	jest.clearAllMocks()
	mockCrypto = {}
	mockHistory = { items: TXS, hasMore: false, isLoadingMore: false, loadMore: mockLoadMore, isReady: true, isError: false, error: null, isInitialLoading: false, refetch: jest.fn() }
})
afterEach(async () => { await act(async () => tree.unmount()) })

test('las píldoras separan entradas y salidas', async () => {
	await mount()
	expect(shown()).toEqual(['recibido', 'enviado', 'comision'])
	await act(async () => byId('activity-in').props.onPress())
	expect(shown()).toEqual(['recibido'])
	await act(async () => byId('activity-out').props.onPress())
	expect(shown()).toEqual(['enviado', 'comision'])
})

test('tipo e importe guardados se aplican, y el botón lo avisa', async () => {
	mockCrypto = { hiddenActivityTypes: ['fee'], dustMinUsd: 0.1 }
	await mount()
	expect(shown()).toEqual(['enviado'])
	expect(byId('activity-filter').props.variant).toBe('soft')
	await act(async () => tree.root.findByType('ActivityFilterSheet').props.onReset())
	expect(mockUpdate).toHaveBeenCalledWith('crypto', { hideDust: true, dustMinUsd: 0.01, hiddenActivityTypes: [] })
})

test('con un filtro busca más atrás un número fijo de veces, aunque la pantalla se redibuje', async () => {
	mockCrypto = { hiddenActivityTypes: ['fee'] }
	mockHistory.hasMore = true
	await mount()
	for (let i = 0; i < 6; i++) {
		mockHistory = { ...mockHistory, isLoadingMore: i % 2 === 0 }
		await act(async () => tree.update(<WalletAsset {...SCREEN.props} />))
	}
	expect(mockLoadMore).toHaveBeenCalledTimes(2)
})

test('sin filtros no pide nada por su cuenta', async () => {
	mockHistory.hasMore = true
	await mount()
	expect(mockLoadMore).not.toHaveBeenCalled()
})
