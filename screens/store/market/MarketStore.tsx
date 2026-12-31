import { useState, useEffect, useCallback, useMemo } from 'react'
import { View, Text, StyleSheet, Pressable, Linking, Share, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQueryClient } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import type { RefreshControlProps } from 'react-native'
import type { EdgeInsets } from 'react-native-safe-area-context'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import useContentPadding from '../../../hooks/useContentPadding'
import { FlashList } from '@shopify/flash-list'
import FastImage from '@d11/react-native-fast-image'
import LinearGradient from 'react-native-linear-gradient'
import QPIcon from '../../../ui/particles/QPIcon'

import { useTheme } from '../../../theme/ThemeContext'
import { createContainerStyles, createTextStyles, hexToRgba, tint, toneInk } from '../../../theme/themeUtils'

import QPLoader from '../../../ui/particles/QPLoader'
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import OperatorAvatar from '../../../ui/store/OperatorAvatar'
import ProductTile from '../../../ui/store/ProductTile'
import ProductTileSkeleton from '../../../ui/store/ProductTileSkeleton'
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'

import { trimToFirstPage } from '../../../api/queryUtils'
import { marketShopCatalogKey, mergeCatalog, useMarketShopCatalogInfiniteQuery, useMarketShopQuery } from './marketQueries'
import { mediaUrl } from '../../../helpers/mediaUrl'
import { ROUTES } from '../../../routes'
import useGlassHeaderButtons from '../../../hooks/useGlassHeaderButtons'
import { supportsLiquidGlass } from '../../../helpers/liquidGlass'
import useMarketCart from './useMarketCart'
import { MARKET_CATEGORIES, MARKET_SOCIAL_ICONS, socialHref } from './marketConstants'

import { toast } from 'sonner-native'

import type { Theme } from '../../../theme/ThemeContext'
import type { RootStackParamList } from '../../../types/navigation'
import type { MarketProductDetail } from './marketQueries'
import type { ApiError } from '../../../api/unwrap'

// Cover total (status bar incluido) = 20% del alto de pantalla, igual que
// P2PUser — headerShown:false arranca en y=0, sin márgenes negativos
const COVER_HEIGHT_RATIO = 0.2

// 16 de sección − 5 de padding de celda
const GRID_PADDING = 11

// Se pide la página siguiente a esta distancia del final, en altos de pantalla:
// con una conexión normal llega antes de que se vea el pie
const PRELOAD_SCREENS = 1.5

/**
 * Floating controls over the cover (Scan/Profile look): back pill on the left
 * and the cart pill (with live badge) on the right. Rendered OUTSIDE the
 * ScrollView — and also in the loading state — so back always exists.
 */
type FloatingTopBarProps = {
	insets: EdgeInsets
	onBack: () => void
	onCart: () => void
	cartCount: number
	theme: Theme
}

const FloatingTopBar = ({ insets, onBack, onCart, cartCount, theme }: FloatingTopBarProps) => supportsLiquidGlass ? null : (
	<View style={[styles.floatingTopBar, { top: insets.top + 6 }]} pointerEvents="box-none">
		<Pressable onPress={onBack} style={styles.floatingBtn} hitSlop={10}>
			<QPIcon name="arrow-left" size={18} color="white" />
		</Pressable>
		<Pressable onPress={onCart} style={styles.floatingBtn} hitSlop={10}>
			<QPIcon name="cart-shopping" size={16} color="white" />
			{cartCount > 0 && (
				<View style={[styles.cartBadge, { backgroundColor: theme.colors.primary }]}>
					<Text style={[styles.cartBadgeText, { fontFamily: theme.typography.fontFamily.semiBold }]}>{cartCount > 99 ? '99+' : cartCount}</Text>
				</View>
			)}
		</Pressable>
	</View>
)

/**
 * Public storefront of one approved marketplace store, with the profile
 * treatment (P2PUser look): full-bleed cover up to the status bar (no native
 * header), dark scrim for the floating back/cart pills, bottom fade into the
 * background and the shop logo overhanging the cover inside a ring. Identity
 * (name, rating, socials) is centered below; then returns policy and the
 * product grid. First 12 products arrive embedded in
 * `GET /market/stores/{slug}`; the rest is an infinite scroll over the
 * per-store catalog (`GET /market/catalog?shop=`). Route params: `{ slug }`.
 */
const MarketStore = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'MarketStore'>) => {

	const { slug } = route.params || {}
	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	const insets = useSafeAreaInsets()
	const contentPadding = useContentPadding(24)
	const listPadding = useMemo(() => ({ ...contentPadding, paddingHorizontal: GRID_PADDING }), [contentPadding])
	const { width, height: windowHeight } = useWindowDimensions()
	const numColumns = width >= 1024 ? 4 : width >= 600 ? 3 : 2
	const { count: cartCount } = useMarketCart()

	// Cover extends behind the status bar (header is disabled for this screen).
	const totalCoverHeight = Math.round(windowHeight * COVER_HEIGHT_RATIO)

	const queryClient = useQueryClient()
	const [refreshing, setRefreshing] = useState(false)
	const [policyOpen, setPolicyOpen] = useState(false)

	// Escaparate (tienda + primeros productos): React Query hace el fetch, la
	// persistencia en frío por slug y conserva lo último bueno si la red falla
	const shopQuery = useMarketShopQuery(slug)
	const { refetch: refetchShop } = shopQuery
	const store = shopQuery.data?.store || null
	const loading = shopQuery.isPending

	// Resto del catálogo: la página 1 se pide al abrir si hay más que lo embebido
	const embedded = shopQuery.data?.products
	const catalogQuery = useMarketShopCatalogInfiniteQuery(slug, !!store && (store.product_count ?? 0) > (embedded?.length ?? 0))
	const { hasNextPage, isFetching: catalogFetching, fetchNextPage, refetch: refetchCatalog } = catalogQuery
	const catalogPages = catalogQuery.data?.pages
	const products = useMemo(() => mergeCatalog(embedded, catalogPages), [embedded, catalogPages])

	// Tras un fallo no se insiste solo: el pie ofrece «Reintentar»
	const catalogFailed = catalogQuery.isError && !catalogFetching

	// El toast solo sin NADA que pintar; un 404 devuelve al índice, como antes
	useEffect(() => {
		if (shopQuery.isError && !shopQuery.data) {
			toast.error(t('market.store.toasts.loadErrorTitle'), { description: shopQuery.error?.message })
			// `error` llega como Error; `unwrap` lanza ApiError, que adjunta el status
			if ((shopQuery.error as ApiError | null)?.status === 404) navigation.goBack()
		}
	}, [shopQuery.isError, shopQuery.data, shopQuery.error, navigation, t])

	// Si el final llega con una página en vuelo no se pierde: FlashList vuelve a
	// avisar cuando cambian los datos
	const loadMore = useCallback(() => {
		if (hasNextPage && !catalogFetching && !catalogFailed) fetchNextPage()
	}, [hasNextPage, catalogFetching, catalogFailed, fetchNextPage])

	// Recortar a la página 1 antes de refetch: un refresh = UNA petición de catálogo
	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try {
			const catalogKey = marketShopCatalogKey(slug)
			const hasCatalog = !!queryClient.getQueryData(catalogKey)
			queryClient.setQueryData(catalogKey, trimToFirstPage)
			await Promise.all([refetchShop(), hasCatalog ? refetchCatalog() : null])
		} catch { /* lo anterior sigue en pantalla */ }
		finally { setRefreshing(false) }
	}, [slug, queryClient, refetchShop, refetchCatalog])

	const goBack = useCallback(() => { navigation.goBack() }, [navigation])
	const goCart = useCallback(() => { navigation.navigate(ROUTES.MARKET_CART) }, [navigation])

	// iOS 26+: atrás es el nativo y el carrito un botón de la barra (liquid glass) con su contador
	useGlassHeaderButtons(navigation, {
		right: [{
			label: t('navigation.headerItems.cart'),
			sfSymbol: 'cart',
			onPress: goCart,
			badge: cartCount > 0 ? (cartCount > 99 ? '99+' : String(cartCount)) : null,
			badgeColor: theme.colors.primary,
		}],
	})

	// Compartir la URL pública (la app la captura como deep link).
	// TODO(viralidad): añadir ?ref={username} a la URL cuando qpweb atribuya
	// puntos al que comparte — decidido 2026-08-12, pendiente del backend.
	const handleShare = useCallback(async () => {
		const url = `https://www.qvapay.com/store/${slug}`
		try {
			await Share.share({
				url, // iOS uses this as the payload
				message: t('market.store.share.message', { name: store?.name || t('market.store.share.fallbackName'), url }), // Android uses message
				title: store?.name || t('market.store.share.fallbackTitle'),
			})
		} catch (_) { /* cancelled */ }
	}, [slug, store?.name, t])

	if (loading || !store) {
		return (
			<View style={containerStyles.container}>
				<View style={[StyleSheet.absoluteFill, styles.center]}>
					<QPLoader />
				</View>
				<FloatingTopBar insets={insets} onBack={goBack} onCart={goCart} cartCount={cartCount} theme={theme} />
			</View>
		)
	}

	// Cover: banner → primera imagen de producto → fondo plano (el scrim mantiene
	// los pills legibles en todos los casos)
	const cover = mediaUrl(store.banner) || mediaUrl(store.product_images?.[0]) || mediaUrl(products[0]?.main_image)
	const rating = store.rating_avg != null && Number(store.rating_avg) > 0 ? Number(store.rating_avg).toFixed(1) : null
	const metaLine = [
		store.category && MARKET_CATEGORIES[store.category] ? t(MARKET_CATEGORIES[store.category]) : null,
		rating && store.accept_reviews !== false && (store.rating_count as number) > 0
			? t('market.store.reviews', { rating, count: store.rating_count })
			: null,
		store.sales_count ? t('market.store.sales', { count: store.sales_count }) : null,
	].filter(Boolean).join(' · ')
	// Una pasada: se resuelve el href y solo se conservan las redes con enlace
	// válido (el tipo sale del push, sin cast)
	const socials: { network: string, href: string }[] = []
	for (const [network, value] of Object.entries(store.socials || {})) {
		const href = socialHref(network, value)
		if (href) { socials.push({ network, href }) }
	}

	const renderProduct = ({ item }: { item: MarketProductDetail }) => (
		<View style={styles.cell}>
			<ProductTile product={item} onPress={() => navigation.navigate(ROUTES.MARKET_PRODUCT, { uuid: item.uuid as string })} />
		</View>
	)

	const header = (
		<View style={styles.header}>
			{/* Cover full-bleed hasta el status bar (tratamiento perfil) */}
			<View style={{ height: totalCoverHeight, backgroundColor: theme.colors.surface }}>
				{cover && (
					<FastImage
						source={{ uri: cover, priority: FastImage.priority.high, cache: FastImage.cacheControl.immutable }}
						style={StyleSheet.absoluteFill}
						resizeMode={FastImage.resizeMode.cover}
					/>
				)}
				{/* Scrim superior: legibilidad de los pills flotantes */}
				<LinearGradient
					colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.15)', 'transparent']}
					start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }}
					style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 56 }}
				/>
				{/* Fade inferior hacia el fondo de la pantalla */}
				<LinearGradient
					colors={['transparent', theme.colors.background]}
					start={{ x: 0.5, y: 0.55 }} end={{ x: 0.5, y: 1 }}
					style={StyleSheet.absoluteFill}
				/>
				{/* Logo sobresaliendo del cover, con anillo que funde con el fondo */}
				<View style={styles.logoWrap}>
					<View style={[styles.logoRing, { borderColor: theme.colors.background, backgroundColor: theme.colors.surface }]}>
						<OperatorAvatar brand={store.name} logoUrl={store.logo} size="lg" featured={!!store.featured} />
					</View>
				</View>
			</View>

			{/* Identidad centrada (estilo perfil) */}
			<View style={styles.identity}>
				<Text style={[textStyles.h3, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, textAlign: 'center' }]} numberOfLines={2}>
					{store.name}
				</Text>
				{!!metaLine && (
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: 4, textAlign: 'center' }]} numberOfLines={1}>
						{metaLine}
					</Text>
				)}
				{!!store.description && (
					<Text style={[textStyles.body, { color: theme.colors.secondaryText, marginTop: 12, textAlign: 'center' }]}>
						{store.description}
					</Text>
				)}
				<View style={styles.socialsRow}>
					{socials.map(({ network, href }) => {
						const social = MARKET_SOCIAL_ICONS[network]
						if (!social) return null
						// X y el globo web no tienen color de marca usable en dark → theme
						const color = social.color || theme.colors.primaryText
						return (
							<Pressable
								key={network}
								onPress={() => Linking.openURL(href)}
								hitSlop={6}
								style={[styles.socialCircle, { backgroundColor: hexToRgba(color, 0.1) }]}
							>
								{/* Icono y color de marca vienen de MARKET_SOCIAL_ICONS (dato, no literales) */}
								<QPIcon name={social.icon} size={17} color={color} />
							</Pressable>
						)
					})}
					{/* Compartir tienda — siempre presente, cierra la fila */}
					<Pressable
						onPress={handleShare}
						hitSlop={6}
						style={[styles.socialCircle, { backgroundColor: tint(theme, 'primary') }]}
					>
						<QPIcon name="share-nodes" size={16} color={toneInk(theme, 'primary')} />
					</Pressable>
				</View>
			</View>

			{/* Política de devoluciones (colapsable) — antes del grid: con scroll
			    infinito, al pie no se alcanzaría hasta agotar el catálogo */}
			{!!store.returns_policy && (
				<View style={styles.section}>
					<QPCard onPress={() => setPolicyOpen(o => !o)} style={styles.policyCard}>
						<View style={styles.policyHeader}>
							<Text style={[textStyles.kicker, styles.grow, { color: theme.colors.tertiaryText }]}>
								{t('market.store.returnsPolicy')}
							</Text>
							<QPIcon name={policyOpen ? 'chevron-down' : 'chevron-right'} size={12} color={theme.colors.tertiaryText} />
						</View>
						{policyOpen && (
							<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: theme.spacing.sm }]}>
								{store.returns_policy}
							</Text>
						)}
					</QPCard>
				</View>
			)}

			{/* Productos */}
			<View style={[styles.section, styles.gridHeader]}>
				<Text style={[textStyles.h5, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('market.store.products')}</Text>
				{store.product_count != null && (
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
						{t('market.common.products', { count: store.product_count })}
					</Text>
				)}
			</View>
		</View>
	)

	// Pie: el hueco de las siguientes tarjetas mientras quede catálogo, o reintentar
	let footer: ReactElement | null = null
	if (catalogFailed) {
		footer = (
			<View style={styles.footerError}>
				<Text style={[textStyles.caption, { color: theme.colors.secondaryText, textAlign: 'center' }]}>{t('api.market.catalogLoadFailed')}</Text>
				<QPButton title={t('common.actions.retry')} variant="ghost" size="md" onPress={() => { fetchNextPage() }} testID="market-store-retry" />
			</View>
		)
	} else if (hasNextPage || catalogQuery.isLoading) {
		footer = (
			<View style={styles.footerSkeleton} accessibilityLabel="loading">
				{Array.from({ length: numColumns * 2 }, (_, i) => (
					<View key={i} style={[styles.cell, { width: `${100 / numColumns}%` }]}><ProductTileSkeleton /></View>
				))}
			</View>
		)
	}

	return (
		<View style={containerStyles.container}>
			<FlashList
				data={products}
				keyExtractor={(item) => item.uuid as string}
				renderItem={renderProduct}
				numColumns={numColumns}
				key={numColumns}
				contentContainerStyle={listPadding}
				showsVerticalScrollIndicator={false}
				contentInsetAdjustmentBehavior="never"
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
				onEndReached={loadMore}
				onEndReachedThreshold={PRELOAD_SCREENS}
				ListHeaderComponent={header}
				ListEmptyComponent={footer ? null : (
					<View style={styles.empty}>
						<QPEmptyState variant="card" icon="box-open" title={t('market.store.emptyProducts')} />
					</View>
				)}
				ListFooterComponent={footer}
			/>

			<FloatingTopBar insets={insets} onBack={goBack} onCart={goCart} cartCount={cartCount} theme={theme} />
		</View>
	)
}

const styles = StyleSheet.create({
	center: {
		alignItems: 'center',
		justifyContent: 'center',
	},
	floatingTopBar: {
		position: 'absolute',
		left: 16,
		right: 16,
		flexDirection: 'row',
		justifyContent: 'space-between',
		alignItems: 'center',
	},
	floatingBtn: {
		width: 40,
		height: 40,
		borderRadius: 16,
		borderCurve: 'continuous',
		backgroundColor: 'rgba(0,0,0,0.4)',
		justifyContent: 'center',
		alignItems: 'center',
	},
	cartBadge: {
		position: 'absolute',
		top: -3,
		right: -5,
		minWidth: 16,
		height: 16,
		borderRadius: 8,
		paddingHorizontal: 3,
		alignItems: 'center',
		justifyContent: 'center',
	},
	cartBadgeText: {
		color: '#FFF',
		fontSize: 9,
	},
	// El logo sobresale 40px por debajo del cover; identity compensa con marginTop
	logoWrap: {
		position: 'absolute',
		bottom: -40,
		left: 0,
		right: 0,
		alignItems: 'center',
	},
	logoRing: {
		width: 84,
		height: 84,
		borderRadius: 16,
		borderWidth: 4,
		alignItems: 'center',
		justifyContent: 'center',
	},
	identity: {
		marginTop: 50,
		paddingHorizontal: 16,
		alignItems: 'center',
	},
	socialsRow: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		justifyContent: 'center',
		gap: 12,
		marginTop: 12,
	},
	socialCircle: {
		width: 38,
		height: 38,
		borderRadius: 19,
		alignItems: 'center',
		justifyContent: 'center',
	},
	section: {
		paddingHorizontal: 16,
	},
	policyCard: {
		marginTop: 16,
		padding: 12,
	},
	policyHeader: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
	},
	grow: { flex: 1 },
	gridHeader: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		marginTop: 20,
		marginBottom: 12,
	},
	// La cabecera deshace el margen del grid: el cover va de borde a borde
	header: {
		marginHorizontal: -GRID_PADDING,
	},
	cell: {
		padding: 5,
	},
	empty: {
		paddingHorizontal: 5,
	},
	footerSkeleton: {
		flexDirection: 'row',
		flexWrap: 'wrap',
	},
	footerError: {
		alignItems: 'center',
		paddingVertical: 16,
		gap: 8,
	},
})

export default MarketStore
