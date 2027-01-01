/**
 * Catálogo de activos de la wallet (un activo = una moneda EN una red: USDT
 * en TRON y USDT en BSC son filas distintas, como en Trust/SafePal) y la
 * lógica de qué se ve, en qué orden y cuánto vale. Módulo PURO.
 *
 * Todo sale del registry: añadir un token allí lo hace aparecer en
 * "Gestionar activos" sin publicar versión. Lo único estático son los ticks
 * de QvaPay para precio y logo, que no viven en el registry.
 */
import type { WalletAddresses } from './derive'
import type { ChainKind, RegistryChain, RpcRegistry } from './registry/types'
import { displayAmount, formatUnits } from './chains/units'
import { xStockPriceTick } from './xstocks'

export type WalletAsset = {
	/** `${chainKey}:native` o `${chainKey}:${contract}` (contract tal cual en el registry). */
	id: string
	chainKey: string
	chainName: string
	kind: ChainKind
	symbol: string
	decimals: number
	/** null = nativo de la cadena. */
	contract: string | null
	/** Tick de QvaPay con el precio USD (catálogo de monedas). */
	priceTick: string | null
	/** Stablecoin: sin precio en catálogo vale 1 USD. */
	stable: boolean
	/** Nombre del logo de la moneda en el CDN (media.qvapay.com/coins/{logoTick}.svg). */
	logoTick: string
	/** Nombre del logo de la red para el badge (misma ruta que `logoTick`). */
	networkTick: string
	/** Solana: programa del mint (`token2022` en los xStocks). null = clásico o no aplica. */
	tokenProgram: 'token2022' | null
	/**
	 * Acción tokenizada (xStocks): su subyacente y nombre. Su `priceTick` apunta al precio por
	 * unidad CRUDA, así que `usd` sale bien sin aplicar el multiplicador de dividendos; las
	 * ACCIONES que se enseñan sí lo llevan (ver `wallet/solana/mint.ts`).
	 */
	stock: { underlying: string, name: string } | null
}

/** Balances crudos (unidades mínimas, bigint serializado a string) por id de activo. */
export type RawBalances = Record<string, string>

export const nativeAssetId = (chainKey: string): string => `${chainKey}:native`

/**
 * Clave del saldo COMPROMETIDO en staking de un activo dentro de `RawBalances`
 * (STX bloqueado por PoX, SOL en stake accounts, TRX congelado). Vive junto al
 * saldo gastable para que una cadena caída conserve ambos de la pasada anterior.
 */
export const stakedAssetId = (assetId: string): string => `${assetId}#staked`
export const tokenAssetId = (chainKey: string, contract: string): string => `${chainKey}:${contract}`

/** Ticks del catálogo de QvaPay por símbolo nativo/red (BNB en QvaPay es BNBBSC, POL es MATICMAINNET). */
const NATIVE_TICKS: Record<string, string> = {
	ETH: 'ETH',
	BNB: 'BNBBSC',
	POL: 'MATICMAINNET',
	MATIC: 'MATICMAINNET',
	TRX: 'TRX',
	BTC: 'BTC',
	STX: 'STX',
	SOL: 'SOL',
}

const NETWORK_TICKS: Record<string, string> = {
	ethereum: 'ETH',
	bsc: 'BNBBSC',
	base: 'BASE',
	polygon: 'MATICMAINNET',
	tron: 'TRX',
	bitcoin: 'BTC',
	stacks: 'STX',
	solana: 'SOL',
}

/**
 * Nombre del FICHERO del logo en el CDN (`media.qvapay.com/coins/{logo}.svg`). No siempre
 * coincide con el tick: en el catálogo de QvaPay la columna `logo` se aparta del tick en
 * 30 de las 113 monedas, y Polygon es una de ellas — su tick de precio es `MATICMAINNET`
 * pero su logo se llama `matic`, así que la insignia pedía `maticmainnet.svg`, recibía un
 * 404 y se caía al placeholder de tres letras. Solo van aquí las divergencias que tocan a
 * la wallet; el resto de la app ya lee `coin.logo` del backend en vez de adivinarlo.
 */
const LOGO_TICKS: Record<string, string> = {
	MATICMAINNET: 'MATIC',
}

const logoFor = (tick: string): string => LOGO_TICKS[tick] ?? tick

const STABLES = new Set(['USDT', 'USDC', 'DAI', 'PYUSD', 'TUSD', 'QUSD'])

/** Nombre corto de red para las filas ("BNB Chain" se lee mejor que "BNB Smart Chain"). */
const SHORT_CHAIN_NAMES: Record<string, string> = {
	bsc: 'BNB Chain',
	polygon: 'Polygon',
}

const chainDisplayName = (chainKey: string, chain: RegistryChain): string =>
	SHORT_CHAIN_NAMES[chainKey] ?? chain.name ?? chainKey

/**
 * Activos visibles por defecto (aunque estén en cero), en este orden: lo que
 * de verdad mueve el usuario de QvaPay. Referenciados por símbolo+red para no
 * atar la lista a una dirección de contrato concreta del registry.
 */
export const DEFAULT_ASSETS: Array<{ chainKey: string, symbol: string }> = [
	// QUSD, el token de QvaPay, en sus dos redes y delante de fábrica (`LEADING_ASSETS`)
	{ chainKey: 'bsc', symbol: 'QUSD' },
	{ chainKey: 'stacks', symbol: 'QUSD' },
	{ chainKey: 'tron', symbol: 'USDT' },
	// USDC acompaña a USDT en las mismas tres redes: hasta ahora no estaba en la lista base
	// de NINGUNA, así que su fila solo aparecía si ya había saldo — y quien quería recibir
	// USDC no encontraba dónde. Cada una junto a su USDT para que el par no se separe.
	{ chainKey: 'tron', symbol: 'USDC' },
	{ chainKey: 'bsc', symbol: 'USDT' },
	{ chainKey: 'bsc', symbol: 'USDC' },
	{ chainKey: 'solana', symbol: 'USDT' },
	{ chainKey: 'solana', symbol: 'USDC' },
	{ chainKey: 'bitcoin', symbol: 'BTC' },
	{ chainKey: 'ethereum', symbol: 'ETH' },
	{ chainKey: 'base', symbol: 'ETH' },
	{ chainKey: 'bsc', symbol: 'BNB' },
	{ chainKey: 'tron', symbol: 'TRX' },
	{ chainKey: 'solana', symbol: 'SOL' },
]

/** Todos los activos del registry: por cadena, el nativo y luego sus tokens. */
export const buildAssetCatalog = (registry: RpcRegistry): WalletAsset[] =>
	Object.entries(registry.chains).flatMap(([chainKey, chain]) => {
		const chainName = chainDisplayName(chainKey, chain)
		const networkTick = logoFor(NETWORK_TICKS[chainKey] ?? chain.native.symbol)
		const native: WalletAsset = {
			id: nativeAssetId(chainKey),
			chainKey,
			chainName,
			kind: chain.kind,
			symbol: chain.native.symbol,
			decimals: chain.native.decimals,
			contract: null,
			priceTick: NATIVE_TICKS[chain.native.symbol] ?? null,
			stable: false,
			logoTick: logoFor(NATIVE_TICKS[chain.native.symbol] ?? chain.native.symbol),
			networkTick,
			tokenProgram: null,
			stock: null,
		}
		const tokens = (chain.tokens ?? []).map<WalletAsset>(token => {
			const upper = token.symbol.toUpperCase()
			// USDC.e (puenteado) usa el logo y el precio de USDC
			const baseSymbol = upper.replace(/\.E$/, '')
			const stock = token.kind === 'stock' && token.underlying ? { underlying: token.underlying, name: token.name ?? token.underlying } : null
			return {
				id: tokenAssetId(chainKey, token.address),
				chainKey,
				chainName,
				kind: chain.kind,
				symbol: token.symbol,
				decimals: token.decimals,
				contract: token.address,
				priceTick: stock ? xStockPriceTick(token.address) : STABLES.has(upper) ? baseSymbol : null,
				stable: STABLES.has(upper),
				// Logo de la acción: el del subyacente en el CDN (`stocks/TSLA.svg`), ver `stockLogoUrl`
				logoTick: stock ? stock.underlying : baseSymbol,
				networkTick,
				tokenProgram: token.program === 'token2022' ? 'token2022' : null,
				stock,
			}
		})
		return [native, ...tokens]
	})

/** Dirección del usuario que corresponde a la familia de la cadena. */
export const addressForKind = (addresses: WalletAddresses, kind: ChainKind): string =>
	kind === 'evm' ? addresses.evm : kind === 'tron' ? addresses.tron : kind === 'stacks' ? addresses.stx : kind === 'solana' ? addresses.sol : addresses.btc

/**
 * ¿Es la misma dirección en esa familia? EVM no distingue mayúsculas (el
 * checksum EIP-55 solo las usa de control) y bech32 tampoco (los QR BIP-21 la
 * escriben en MAYÚSCULAS); base58 (TRON, Solana, BTC 1…/3…) sí distingue, así
 * que ahí se compara tal cual.
 */
export const isSameAddress = (kind: ChainKind, a: string, b: string): boolean => {
	const x = a.trim()
	const y = b.trim()
	if (!x || !y) return false
	const caseless = kind === 'evm' || kind === 'stacks' || (kind === 'btc' && /^bc1/i.test(x))
	return caseless ? x.toLowerCase() === y.toLowerCase() : x === y
}

const defaultRank = (asset: WalletAsset): number =>
	DEFAULT_ASSETS.findIndex(d => d.chainKey === asset.chainKey && d.symbol === asset.symbol)

export const isDefaultAsset = (asset: WalletAsset): boolean => defaultRank(asset) !== -1

/** Precio USD por tick (`Coin.price` del catálogo de QvaPay). */
export type PriceMap = Record<string, number>

export const assetPrice = (asset: WalletAsset, prices: PriceMap): number | null => {
	const price = asset.priceTick ? prices[asset.priceTick] : undefined
	if (typeof price === 'number' && Number.isFinite(price) && price > 0) return price
	return asset.stable ? 1 : null
}

export type AssetView = WalletAsset & {
	/** Saldo GASTABLE, decimal humano exacto ('12.5'). Es lo que usan Enviar/MÁX/Swap. */
	amount: string
	/** El mismo saldo gastable en unidades mínimas (bigint en texto). */
	rawAmount: string
	/** Para pintar ('1,240.5', '<0.000001'). */
	amountLabel: string
	/** Comprometido en staking (no gastable hasta salir). '0' si no hay. */
	staked: string
	stakedLabel: string
	/** Gastable + staking: lo que el usuario TIENE. Es lo que pintan filas y héroe. */
	total: string
	totalLabel: string
	/** Valor USD del TOTAL (el staking sigue siendo dinero del usuario). null = sin precio conocido. */
	usd: number | null
	/** Hay saldo gastable. */
	hasBalance: boolean
	hasStake: boolean
}

export const toAssetView = (asset: WalletAsset, balances: RawBalances, prices: PriceMap): AssetView => {
	const raw = BigInt(balances[asset.id] ?? '0')
	const stakedRaw = BigInt(balances[stakedAssetId(asset.id)] ?? '0')
	const amount = formatUnits(raw, asset.decimals)
	const staked = formatUnits(stakedRaw, asset.decimals)
	const total = formatUnits(raw + stakedRaw, asset.decimals)
	const price = assetPrice(asset, prices)
	return {
		...asset,
		amount,
		rawAmount: raw.toString(),
		amountLabel: displayAmount(amount),
		staked,
		stakedLabel: displayAmount(staked),
		total,
		totalLabel: displayAmount(total),
		usd: price === null ? null : Number(total) * price,
		hasBalance: raw > 0n,
		hasStake: stakedRaw > 0n,
	}
}

/** Preferencias explícitas del usuario en "Gestionar activos": id → visible. */
export type AssetVisibility = Record<string, boolean>

/**
 * Visible si el usuario lo encendió; si no lo apagó explícitamente, también
 * los de la lista base y cualquiera con saldo (un depósito inesperado de USDC
 * en Base no puede quedar escondido).
 */
export const isAssetVisible = (view: AssetView, prefs: AssetVisibility): boolean => {
	const pref = prefs[view.id]
	if (pref !== undefined) return pref
	return isDefaultAsset(view) || view.hasBalance || view.hasStake
}

/**
 * Los primeros de la lista de fábrica, tengan el saldo que tengan: QUSD, el de BNB Chain delante
 * del de Stacks. Es solo el punto de partida: el usuario los mueve como cualquier otro activo.
 */
const LEADING_ASSETS: Array<{ chainKey: string, symbol: string }> = [
	{ chainKey: 'bsc', symbol: 'QUSD' },
	{ chainKey: 'stacks', symbol: 'QUSD' },
]

const leadingRank = (asset: Pick<WalletAsset, 'chainKey' | 'symbol'>): number => {
	const rank = LEADING_ASSETS.findIndex(l => l.chainKey === asset.chainKey && l.symbol === asset.symbol)
	return rank === -1 ? LEADING_ASSETS.length : rank
}

/**
 * El QUSD con par 1:1 con el saldo QvaPay: solo el de STACKS. Decide el swap saldo ↔ QUSD, no el
 * puesto en la lista (eso es `LEADING_ASSETS`): el de BNB Chain es otra cadena y otro contrato, sin
 * par, y entra al saldo por el riel de depósito (moneda `QUSDBSC`).
 */
export const isHouseToken = (asset: Pick<WalletAsset, 'chainKey' | 'symbol'>): boolean => asset.chainKey === 'stacks' && asset.symbol.toUpperCase() === 'QUSD'

/**
 * Orden MANUAL del usuario ("Gestionar activos" → arrastrar): ids en el orden
 * elegido. Vacío = automático. Lo que no esté en la lista (un activo nuevo, uno
 * que reaparece con saldo) va detrás, en orden automático.
 */
export type AssetOrder = string[]

/**
 * Activos que el usuario FIJÓ arriba (mantener pulsada su fila en la wallet): ids, en su orden.
 * Mandan sobre el orden manual y sobre el automático.
 */
export type PinnedAssets = string[]

/** Fija un activo, el primero de todos, o lo suelta si ya lo estaba. */
export const togglePinned = (pinned: PinnedAssets, id: string): PinnedAssets =>
	pinned.includes(id) ? pinned.filter(other => other !== id) : [id, ...pinned]

/**
 * Orden de la lista: lo fijado por el usuario, luego el manual si lo hay; si no, los QUSD primero, luego valor USD
 * desc y, a igualdad, orden de la lista base y luego del registry.
 */
export const sortAssets = (views: AssetView[], order: AssetOrder = [], pinned: PinnedAssets = []): AssetView[] => {
	const sorted = sortUnpinned(views, order)
	if (!pinned.length) return sorted
	const place = (view: AssetView) => {
		const index = pinned.indexOf(view.id)
		return index === -1 ? pinned.length : index
	}
	return sorted.slice().sort((a, b) => place(a) - place(b))
}

const sortUnpinned = (views: AssetView[], order: AssetOrder): AssetView[] => {
	const auto = sortAssetsAuto(views)
	if (!order.length) return auto
	const position = new Map(order.map((id, index) => [id, index]))
	// Sin sitio en el orden manual: los QUSD delante (un orden guardado cuando iban fijos no los
	// lleva) y cualquier otro detrás
	const place = (view: AssetView) =>
		position.get(view.id) ?? (leadingRank(view) < LEADING_ASSETS.length ? -1 : order.length)
	// sort estable: los empatados conservan el automático entre sí
	return auto.slice().sort((a, b) => place(a) - place(b))
}

/** Mueve un elemento de `from` a `to` (índices) sin mutar la lista. */
export const moveItem = <T,>(items: readonly T[], from: number, to: number): T[] => {
	const next = items.slice()
	if (from < 0 || from >= next.length) return next
	const [item] = next.splice(from, 1)
	next.splice(Math.max(0, Math.min(to, next.length)), 0, item)
	return next
}

const sortAssetsAuto = (views: AssetView[]): AssetView[] => {
	const catalogIndex = new Map(views.map((view, index) => [view.id, index]))
	const rank = (view: AssetView) => {
		const r = defaultRank(view)
		return r === -1 ? DEFAULT_ASSETS.length : r
	}
	return views.slice().sort((a, b) => {
		const leading = leadingRank(a) - leadingRank(b)
		if (leading !== 0) return leading
		const usdDiff = (b.usd ?? 0) - (a.usd ?? 0)
		// Diferencias por debajo de un centavo cuentan como empate: el polvo no reordena la lista
		if (Math.abs(usdDiff) >= 0.01) return usdDiff
		return rank(a) - rank(b) || (catalogIndex.get(a.id)! - catalogIndex.get(b.id)!)
	})
}

/** Catálogo para un selector sin saldos: la lista base en su orden y detrás el resto del registry. */
export const sortCatalog = (catalog: WalletAsset[]): WalletAsset[] => {
	const rank = (asset: WalletAsset) => (isDefaultAsset(asset) ? defaultRank(asset) : DEFAULT_ASSETS.length)
	return catalog.slice().sort((a, b) => rank(a) - rank(b))
}

export const totalUsd = (views: AssetView[]): number =>
	views.reduce((sum, view) => sum + (view.usd ?? 0), 0)

/** URL de explorador para una tx a partir del template del registry (`{tx}`). */
export const explorerTxUrl = (chain: RegistryChain | undefined, hash: string): string | null =>
	chain?.explorer ? chain.explorer.replace('{tx}', encodeURIComponent(hash)) : null

/** URL de explorador para una dirección: mismo host, ruta de address del explorador. */
export const explorerAddressUrl = (chain: RegistryChain | undefined, address: string): string | null => {
	if (!chain?.explorer) return null
	const encoded = encodeURIComponent(address)
	if (chain.explorer.includes('#/transaction/{tx}')) return chain.explorer.replace('#/transaction/{tx}', `#/address/${encoded}`)
	// Solscan llama "account" a las direcciones
	if (chain.explorer.includes('solscan.io/tx/{tx}')) return chain.explorer.replace('/tx/{tx}', `/account/${encoded}`)
	if (chain.explorer.includes('/tx/{tx}')) return chain.explorer.replace('/tx/{tx}', `/address/${encoded}`)
	if (chain.explorer.includes('/txid/{tx}')) return chain.explorer.replace('/txid/{tx}', `/address/${encoded}`)
	return null
}

// ---------------------------------------------------------------------------
// Puente con el saldo QvaPay: moneda del catálogo (`/coins/v2`) ↔ activo
// ---------------------------------------------------------------------------

/** `Coin.network` de QvaPay → chainKey del registry. Redes sin wallet (SOL, TON, ARBITRUM…) quedan fuera. */
const QVAPAY_NETWORK_TO_CHAIN: Record<string, string> = {
	TRON: 'tron',
	BSC: 'bsc',
	ETH: 'ethereum',
	BASE: 'base',
	POL: 'polygon',
	BTC: 'bitcoin',
	STX: 'stacks',
	// En /coins/v2 los tokens de Solana llevan network 'SOL' (USDTSOL, USDCSOL)
	SOL: 'solana',
}

/** Ticks del catálogo que son el NATIVO de su red (BTCLN no: es Lightning, no on-chain). */
const NATIVE_COIN_TICKS = new Set(['ETH', 'BNBBSC', 'MATICMAINNET', 'TRX', 'BTC', 'STX', 'SOL'])

/** Nativos cuya moneda en el catálogo viene SIN network (el tick ya dice la red). */
const NATIVE_TICK_CHAIN: Record<string, string> = { SOL: 'solana' }

/**
 * Activo de la wallet que corresponde a una moneda de depósito/retiro de
 * QvaPay (por red + símbolo: USDT en TRON = `USDT (TRC20)`, etc.). null si la
 * red o el token no están en el registry — entonces no hay puente y el
 * usuario sigue con el flujo normal.
 */
export const findAssetForCoin = (catalog: WalletAsset[], coin: { tick: string, network?: string | null }): WalletAsset | null => {
	const tick = coin.tick.toUpperCase()
	const chainKey = coin.network ? QVAPAY_NETWORK_TO_CHAIN[coin.network.toUpperCase()] : NATIVE_TICK_CHAIN[tick]
	if (!chainKey) return null
	if (NATIVE_COIN_TICKS.has(tick)) return catalog.find(a => a.chainKey === chainKey && a.contract === null) ?? null
	const symbol = tick.startsWith('USDT') ? 'USDT' : tick.startsWith('USDC') ? 'USDC' : tick.startsWith('QUSD') ? 'QUSD' : null
	if (!symbol) return null
	return catalog.find(a => a.chainKey === chainKey && a.contract !== null && a.symbol.toUpperCase() === symbol) ?? null
}

/** Inversa: la moneda del catálogo que casa con un activo (para prellenar un retiro hacia la wallet). */
export const findCoinForAsset = <C extends { tick: string, network?: string | null }>(coins: C[], catalog: WalletAsset[], asset: WalletAsset): C | null =>
	coins.find(coin => findAssetForCoin(catalog, coin)?.id === asset.id) ?? null
