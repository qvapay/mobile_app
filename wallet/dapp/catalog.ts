import { isDomainBlocked, hostOf, type WcPolicy } from '../walletconnect/policy'

/**
 * Catálogo de dApps de la pestaña Apps. Es una lista CERRADA y empaquetada: una dApp nueva (o
 * una patrocinada) es una versión nueva de la app, igual que un token o una red. El registro
 * remoto solo puede QUITAR (su lista de dominios bloqueados), nunca añadir.
 *
 * Las URL son las oficiales de cada proyecto y se abren en el navegador del sistema: la app
 * no las carga dentro ni les inyecta nada. La conexión va por WalletConnect.
 */

export type DappCategory = 'swap' | 'lending' | 'staking' | 'nft' | 'identity'

export const DAPP_CATEGORIES: readonly DappCategory[] = ['swap', 'lending', 'staking', 'nft', 'identity']

export type DappEntry = {
	id: string
	name: string
	/** https, sin ruta de campaña ni parámetros. */
	url: string
	category: DappCategory
	/** Claves de red del registro en las que la dApp funciona. */
	chains: readonly string[]
	/** Patrocinada o propia: va en «Destacadas», por delante. */
	featured?: boolean
}

export const DAPP_CATALOG: readonly DappEntry[] = [
	{ id: 'uniswap', name: 'Uniswap', url: 'https://app.uniswap.org', category: 'swap', chains: ['ethereum', 'bsc', 'polygon', 'base'] },
	{ id: 'pancakeswap', name: 'PancakeSwap', url: 'https://pancakeswap.finance', category: 'swap', chains: ['bsc', 'ethereum', 'base'] },
	{ id: '1inch', name: '1inch', url: 'https://app.1inch.io', category: 'swap', chains: ['ethereum', 'bsc', 'polygon', 'base'] },
	{ id: 'aerodrome', name: 'Aerodrome', url: 'https://aerodrome.finance', category: 'swap', chains: ['base'] },
	{ id: 'quickswap', name: 'QuickSwap', url: 'https://quickswap.exchange', category: 'swap', chains: ['polygon'] },
	{ id: 'aave', name: 'Aave', url: 'https://app.aave.com', category: 'lending', chains: ['ethereum', 'bsc', 'polygon', 'base'] },
	{ id: 'morpho', name: 'Morpho', url: 'https://app.morpho.org', category: 'lending', chains: ['ethereum', 'base'] },
	{ id: 'lido', name: 'Lido', url: 'https://stake.lido.fi', category: 'staking', chains: ['ethereum'] },
	{ id: 'opensea', name: 'OpenSea', url: 'https://opensea.io', category: 'nft', chains: ['ethereum', 'polygon', 'base'] },
	{ id: 'ens', name: 'ENS', url: 'https://app.ens.domains', category: 'identity', chains: ['ethereum'] },
]

export type DappCatalogView = {
	featured: DappEntry[]
	apps: DappEntry[]
	/** Categorías con al menos una dApp, en el orden de `DAPP_CATEGORIES`. */
	categories: DappCategory[]
}

/**
 * Lo que se enseña: sin los dominios bloqueados, y cada dApp solo con las redes que la wallet
 * ofrece por WalletConnect (una sin ninguna no sale).
 *
 * @param chainKeys - Redes que la wallet conecta hoy.
 * @param policy - Política vigente (lista de dominios bloqueados).
 * @param catalog - El catálogo (inyectable en tests).
 */
export const dappCatalogView = (chainKeys: readonly string[], policy: WcPolicy, catalog: readonly DappEntry[] = DAPP_CATALOG): DappCatalogView => {
	const usable = catalog
		.filter(entry => !isDomainBlocked(hostOf(entry.url), policy))
		.map(entry => ({ ...entry, chains: entry.chains.filter(key => chainKeys.includes(key)) }))
		.filter(entry => entry.chains.length > 0)
	return {
		featured: usable.filter(entry => entry.featured),
		apps: usable.filter(entry => !entry.featured),
		categories: DAPP_CATEGORIES.filter(category => usable.some(entry => entry.category === category)),
	}
}

/** Las de una categoría (`null` = todas). */
export const dappsOfCategory = (apps: readonly DappEntry[], category: DappCategory | null): DappEntry[] =>
	category ? apps.filter(entry => entry.category === category) : [...apps]
