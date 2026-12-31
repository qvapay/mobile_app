import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import type { UseInfiniteQueryResult, UseQueryResult, InfiniteData } from '@tanstack/react-query'

// API
import { marketApi } from '../../../api/marketApi'
import { unwrap } from '../../../api/unwrap'

import type { MarketStore as MarketStoreTile } from '../../../ui/store/StoreTile'
import type { MarketProduct as MarketProductTile } from '../../../ui/store/ProductTile'
import type { ShipTo } from './cartCore'

/**
 * Tienda pública del marketplace: lo que pinta `StoreTile` más los campos
 * extra que lee el escaparate (`MarketStore.tsx`) y el índice filtrado.
 * Derivado del uso, no del schema del backend.
 */
export type MarketShop = MarketStoreTile & {
	category?: string | null
	description?: string | null
	returns_policy?: string | null
	accept_reviews?: boolean | null
	rating_count?: number | null
	socials?: Record<string, unknown> | null
}

/** Variante de un producto en la ficha pública (`GET /market/products/{uuid}`). */
export type MarketVariant = {
	uuid?: string
	price?: number | string | null
	stock?: number | null
	image?: string | null
	options?: Record<string, string> | null
}

/** Ficha pública de un producto: lo que pinta `ProductTile` más el detalle. */
export type MarketProductDetail = MarketProductTile & {
	description?: string | null
	kind?: string | null
	images?: string[] | null
	option_axes?: string[] | null
	variants?: MarketVariant[] | null
	ship_to?: ShipTo | null
}

/** Pedido del marketplace como comprador (solo lo que leen lista y detalle). */
export type MarketOrder = {
	uuid?: string
	status?: string
	total?: number | string | null
	quantity?: number
	unit_price?: number | string | null
	gift_card_amount?: number | string | null
	tracking_code?: string | null
	note?: string | null
	created_at?: string
	delivered_at?: string | null
	product?: { title?: string | null, main_image?: string | null, kind?: string | null } | null
	variant?: { options?: Record<string, string> | null } | null
	shop?: { slug?: string | null, name?: string | null, logo?: string | null } | null
}

/** Página de `GET /market/orders` tal y como la normaliza la query infinita. */
export type OrdersPage = { orders: MarketOrder[], total: number | null }

export const ORDERS_PAGE_SIZE = 20

/** Página de `GET /market/stores` tal y como la normaliza la query infinita. */
export type StoresPage = { stores: MarketShop[], total: number | null }

/** Tamaño de página del índice (el backend acepta hasta 50). */
export const STORES_PAGE_SIZE = 24

/**
 * Política de paginación del índice: igual que la de pedidos, hay página
 * siguiente mientras lo acumulado no alcance el `total` del backend. Una
 * página vacía también corta (evita pedir en bucle si el total miente).
 *
 * @param lastPage - Última página recibida.
 * @param allPages - Todas las páginas acumuladas.
 * @param lastPageParam - Número de la última página pedida.
 * @returns La página siguiente, o undefined cuando no hay más.
 */
export const getNextStoresPage = (lastPage: StoresPage, allPages: StoresPage[], lastPageParam: number): number | undefined => {
	const total = lastPage?.total
	if (total == null || !lastPage.stores?.length) return undefined
	const loaded = allPages.reduce((sum, page) => sum + (page.stores?.length || 0), 0)
	return loaded < total ? lastPageParam + 1 : undefined
}

/**
 * Aplana las páginas del índice deduplicando por slug: una tienda aprobada
 * entre dos fetches corre los offsets y puede repetir una en la página siguiente.
 *
 * @param pages - Páginas acumuladas por la query infinita.
 * @returns Tiendas aplanadas y sin duplicados.
 */
export const flattenStores = (pages?: StoresPage[]): MarketShop[] => {
	const seen = new Set<string>()
	const flat: MarketShop[] = []
	for (const page of pages || []) {
		for (const store of page.stores || []) {
			if (store?.slug && seen.has(store.slug)) continue
			if (store?.slug) seen.add(store.slug)
			flat.push(store)
		}
	}
	return flat
}

/** Raíz de clave del índice paginado (el pull-to-refresh la recorta). */
export const marketStoresIndexKey = (category: string) => ['market', 'stores', 'index', category] as const

/**
 * Índice de tiendas aprobadas (`GET /market/stores`), paginado con scroll
 * infinito. La categoría se filtra en el SERVIDOR (va en la clave: cambiar de
 * chip = cambiar de query); 'ALL' no manda filtro. La búsqueda por nombre sigue
 * siendo de cliente sobre lo cargado + la federada de MarketStores.tsx.
 * Persistida solo con su primera página (el `serialize` global recorta toda
 * query infinita).
 *
 * @param category - Slug de categoría, o 'ALL'.
 * @returns La query infinita del índice.
 */
export const useMarketStoresInfiniteQuery = (category: string): UseInfiniteQueryResult<InfiniteData<StoresPage, number>> => useInfiniteQuery({
	queryKey: marketStoresIndexKey(category),
	queryFn: async ({ pageParam }): Promise<StoresPage> => {
		const data = unwrap(await marketApi.getStores({
			page: pageParam,
			take: STORES_PAGE_SIZE,
			...(category !== 'ALL' ? { category } : {}),
		})) as { stores?: MarketShop[], total?: number | null } | null
		return { stores: data?.stores || [], total: data?.total ?? null }
	},
	initialPageParam: 1,
	getNextPageParam: getNextStoresPage,
	placeholderData: previous => previous,
})

/**
 * Escaparate de una tienda (`GET /market/stores/{slug}`): la tienda con sus
 * primeros productos embebidos. Clave por slug — reemplaza al caché manual
 * `market_shop:{slug}` de dataCache. El resto del catálogo llega por
 * `useMarketShopCatalogInfiniteQuery`.
 *
 * @param slug - Slug público de la tienda.
 * @returns La query con `{ store, products }`.
 */
export const useMarketShopQuery = (slug: string | undefined): UseQueryResult<{ store: MarketShop | null, products: MarketProductDetail[] }> => useQuery({
	queryKey: ['market', 'shop', slug],
	queryFn: async () => {
		const data = unwrap(await marketApi.getStore(slug as string)) as { store?: MarketShop | null, products?: MarketProductDetail[] } | null
		return { store: data?.store || null, products: data?.products || [] }
	},
	enabled: !!slug,
	placeholderData: previous => previous,
})

/** Página de `GET /market/catalog?shop=` tal y como la normaliza la query infinita. */
export type CatalogPage = { products: MarketProductDetail[], total: number | null }

/** Tamaño de página del catálogo de una tienda. */
export const CATALOG_PAGE_SIZE = 24

/**
 * Política de paginación del catálogo de una tienda: la misma que la del índice
 * (sin `total` o con una página vacía se acaba el scroll).
 *
 * @param lastPage - Última página recibida.
 * @param allPages - Todas las páginas acumuladas.
 * @param lastPageParam - Número de la última página pedida.
 * @returns La página siguiente, o undefined cuando no hay más.
 */
export const getNextCatalogPage = (lastPage: CatalogPage, allPages: CatalogPage[], lastPageParam: number): number | undefined => {
	const total = lastPage?.total
	if (total == null || !lastPage.products?.length) return undefined
	const loaded = allPages.reduce((sum, page) => sum + (page.products?.length || 0), 0)
	return loaded < total ? lastPageParam + 1 : undefined
}

/**
 * Une los productos embebidos en la tienda con las páginas del catálogo,
 * deduplicando por uuid: la página 1 repite los embebidos, y un producto nuevo
 * entre dos fetches corre los offsets.
 *
 * @param embedded - Productos que trae `GET /market/stores/{slug}`.
 * @param pages - Páginas acumuladas por la query infinita.
 * @returns Productos aplanados y sin duplicados.
 */
export const mergeCatalog = (embedded?: MarketProductDetail[], pages?: CatalogPage[]): MarketProductDetail[] => {
	const seen = new Set<string>()
	const flat: MarketProductDetail[] = []
	for (const product of [...(embedded || []), ...(pages || []).flatMap(page => page.products || [])]) {
		if (product?.uuid && seen.has(product.uuid)) continue
		if (product?.uuid) seen.add(product.uuid)
		flat.push(product)
	}
	return flat
}

/** Clave del catálogo paginado de una tienda (el pull-to-refresh la recorta). */
export const marketShopCatalogKey = (slug: string | undefined) => ['market', 'shop', slug, 'catalog'] as const

/**
 * Catálogo de una tienda (`GET /market/catalog?shop=`) con scroll infinito.
 * Vive lo que la pantalla (`gcTime: 0`, sin disco): volver a una tienda muy
 * recorrida no revalida todas sus páginas en cadena, y el arranque en frío ya
 * lo dan los productos embebidos en `useMarketShopQuery`.
 *
 * @param slug - Slug público de la tienda.
 * @param enabled - Si la tienda tiene más productos que los embebidos.
 * @returns La query infinita del catálogo.
 */
export const useMarketShopCatalogInfiniteQuery = (slug: string | undefined, enabled: boolean): UseInfiniteQueryResult<InfiniteData<CatalogPage, number>> => useInfiniteQuery({
	queryKey: marketShopCatalogKey(slug),
	queryFn: async ({ pageParam }): Promise<CatalogPage> => {
		const data = unwrap(await marketApi.getCatalog({ shop: slug, page: pageParam, take: CATALOG_PAGE_SIZE, sort: 'newest' })) as { products?: MarketProductDetail[], total?: number | null } | null
		return { products: data?.products || [], total: data?.total ?? null }
	},
	initialPageParam: 1,
	getNextPageParam: getNextCatalogPage,
	enabled,
	staleTime: Infinity,
	gcTime: 0,
	meta: { noPersist: true },
})

/**
 * Política de paginación de pedidos: el backend devuelve `total`, así que hay
 * página siguiente mientras lo acumulado no lo alcance. Un `total` ausente
 * corta el scroll (mismo guard `total == null` de la versión manual).
 *
 * @param lastPage - Última página recibida.
 * @param allPages - Todas las páginas acumuladas.
 * @param lastPageParam - Número de la última página pedida.
 * @returns La página siguiente, o undefined cuando no hay más.
 */
export const getNextOrdersPage = (lastPage: OrdersPage, allPages: OrdersPage[], lastPageParam: number): number | undefined => {
	const total = lastPage?.total
	if (total == null) return undefined
	const loaded = allPages.reduce((sum, page) => sum + (page.orders?.length || 0), 0)
	return loaded < total ? lastPageParam + 1 : undefined
}

/**
 * Aplana las páginas de pedidos deduplicando por uuid: si un pedido nuevo
 * entra entre dos fetches, el corrimiento de offsets puede repetir uno en la
 * página siguiente (la versión manual tenía el mismo filtro).
 *
 * @param pages - Páginas acumuladas por la query infinita.
 * @returns Pedidos aplanados y sin duplicados.
 */
export const flattenOrders = (pages?: OrdersPage[]): MarketOrder[] => {
	const seen = new Set<string>()
	const flat: MarketOrder[] = []
	for (const page of pages || []) {
		for (const order of page.orders || []) {
			if (order?.uuid && seen.has(order.uuid)) continue
			if (order?.uuid) seen.add(order.uuid)
			flat.push(order)
		}
	}
	return flat
}

/**
 * Pedidos del usuario como comprador (`GET /market/orders`), paginado.
 * Persistido solo con su primera página (el `serialize` global recorta toda
 * query infinita), igual que hacía dataCache con `market_orders`.
 *
 * @returns La query infinita de pedidos.
 */
export const useMarketOrdersInfiniteQuery = (): UseInfiniteQueryResult<InfiniteData<OrdersPage, number>> => useInfiniteQuery({
	queryKey: ['market', 'orders'],
	queryFn: async ({ pageParam }): Promise<OrdersPage> => {
		const data = unwrap(await marketApi.getOrders({ page: pageParam, take: ORDERS_PAGE_SIZE })) as { orders?: MarketOrder[], total?: number | null } | null
		return { orders: data?.orders || [], total: data?.total ?? null }
	},
	initialPageParam: 1,
	getNextPageParam: getNextOrdersPage,
})
