import { useState, useEffect, useMemo } from 'react'
import { View, Text, StyleSheet, ScrollView, Pressable, Linking } from 'react-native'
import { useTranslation } from 'react-i18next'
import useContentPadding from '../../../hooks/useContentPadding'
import FastImage from '@d11/react-native-fast-image'
import QPIcon from '../../../ui/particles/QPIcon'

// Toast
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createContainerStyles, createTextStyles, scaleType } from '../../../theme/themeUtils'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPBadge from '../../../ui/particles/QPBadge'
import QPCard from '../../../ui/particles/QPCard'
import QPQuantityStepper from '../../../ui/particles/QPQuantityStepper'

// Routes & API
import { ROUTES } from '../../../routes'
import { shopApi } from '../../../api/shopApi'

// i18n (call-time inside effects, so `t` stays out of the dep arrays)
import i18n from '../../../i18n'

// Constants
import { money, providerLabel, feePercent } from './assistedConstants'

// Types
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { ApiFailure, ApiResult } from '../../../types/api'
import type { AssistedProductData } from './assistedConstants'

type Props = NativeStackScreenProps<RootStackParamList, 'AssistedProduct'>

const MAX_QUANTITY = 10

/**
 * Assisted-shopping product view. Receives the parsed `product` from the URL
 * search (or only a `uuid` when coming from the recent shelf, in which case it
 * re-hydrates via `GET /shop/assisted-shopping/product/{uuid}`). Gallery +
 * price with the QvaPay fee spelled out + quantity stepper + add to cart.
 */
const AssistedProduct = ({ navigation, route }: Props) => {

	const { t } = useTranslation()
	const { theme, styles: themeStyles } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	const contentPadding = useContentPadding(30)

	// `route.params.product` viaja como `Record<string, unknown>` (types/navigation.ts
	// no modela las formas de esta carpeta): se estrecha al leerlo, sin mutarlo
	const [product, setProduct] = useState<AssistedProductData | null>((route.params?.product as AssistedProductData | undefined) || null)
	const [quantity, setQuantity] = useState(1)
	const [adding, setAdding] = useState(false)
	// `undefined` en la unión porque el re-hydrate vuelca `main_image` tal cual (puede no venir)
	const [selectedImage, setSelectedImage] = useState<string | null | undefined>((route.params?.product as AssistedProductData | undefined)?.main_image || null)

	// Re-hydrate when only a uuid was passed (recent shelf, future deep links).
	useEffect(() => {
		const uuid = route.params?.uuid
		if (product || !uuid) return
		let cancelled = false
		const fetchProduct = async () => {
			// shopApi devuelve ApiResult<unknown>: el cast documenta el sobre `{ product }`
			const res = await shopApi.getProduct(uuid) as ApiResult<{ product?: AssistedProductData }>
			if (cancelled) return
			if (res.success && res.data?.product) {
				setProduct(res.data.product)
				setSelectedImage(res.data.product.main_image)
			} else {
				// El `else` cubre también el éxito sin `product`: TS no estrecha a fallo
				toast.error(i18n.t('assisted.common.assistedTitle'), { description: (res as ApiFailure).error })
				navigation.goBack()
			}
		}
		fetchProduct()
		return () => { cancelled = true }
	}, [route.params?.uuid, product, navigation])

	const gallery = useMemo(() => {
		if (!product) return []
		const extras = Array.isArray(product.images) ? product.images : []
		// `filter(Boolean)` no estrecha en TS: el cast recoge lo que el filtro ya garantiza
		return [...new Set([product.main_image, ...extras].filter(Boolean) as string[])].slice(0, 8)
	}, [product])

	const fee = product ? feePercent(product.price, product.qp_price) : 0
	const total = product ? Number(product.qp_price) * quantity : 0

	const handleAddToCart = async () => {
		setAdding(true)
		const res = await shopApi.addToCart({ product_uuid: product!.uuid, quantity })
		setAdding(false)
		if (res.success) {
			toast.success(t('assisted.product.toasts.addedTitle'), { description: `${quantity} × ${product!.title.slice(0, 60)}` })
			navigation.navigate(ROUTES.ASSISTED_CART)
		} else { toast.error(t('assisted.common.cartTitle'), { description: res.error }) }
	}

	if (!product) { return <View style={containerStyles.subContainer} /> }

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={contentPadding} showsVerticalScrollIndicator={false}>

				{/* Gallery */}
				<View style={styles.mainImageWrap}>
					{selectedImage ? (
						<FastImage
							source={{ uri: selectedImage, priority: FastImage.priority.high }}
							style={themeStyles.container.fill}
							resizeMode={FastImage.resizeMode.contain}
						/>
					) : (
						<QPIcon name="image" size={40} color={theme.colors.secondaryText} />
					)}
				</View>
				{gallery.length > 1 && (
					<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbsRow}>
						{gallery.map(img => (
							<Pressable
								key={img}
								onPress={() => setSelectedImage(img)}
								style={[styles.thumb, selectedImage === img && { borderColor: theme.colors.primary, borderWidth: 2 }]}
							>
								<FastImage source={{ uri: img }} style={themeStyles.container.fill} resizeMode={FastImage.resizeMode.contain} />
							</Pressable>
						))}
					</ScrollView>
				)}

				{/* Provider + title */}
				<View style={styles.providerRow}>
					<QPBadge label={providerLabel(product.provider)} tone="primary" />
					<Pressable style={styles.externalLink} onPress={() => Linking.openURL(product.url)}>
						<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{t('assisted.product.viewOn', { store: providerLabel(product.provider) })}</Text>
						<QPIcon name="arrow-up-right-from-square" size={12} color={theme.colors.secondaryText} />
					</Pressable>
				</View>
				<Text style={[textStyles.h4, { fontFamily: theme.typography.fontFamily.semiBold, marginTop: theme.spacing.smd, lineHeight: scaleType(theme, 24) }]}>
					{product.title}
				</Text>

				{/* Price */}
				<View style={styles.priceRow}>
					<Text style={[textStyles.h2, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.bold, fontVariant: ['tabular-nums'] }]}>
						{money(product.qp_price)}
					</Text>
					<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>
						{fee > 0 ? t('assisted.product.feeIncluded', { fee }) : t('assisted.product.feeNone')}
					</Text>
				</View>
				<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: theme.spacing.xs }]}>
					{t('assisted.product.taxNote')}
				</Text>

				{/* Quantity + total */}
				<QPCard style={styles.quantityCard}>
					<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold }]}>{t('assisted.product.quantity')}</Text>
					<QPQuantityStepper value={quantity} onChange={setQuantity} min={1} max={MAX_QUANTITY} />
				</QPCard>

				{/* Description */}
				{!!product.description && (
					<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: theme.spacing.md, lineHeight: scaleType(theme, 18) }]} numberOfLines={8}>
						{product.description}
					</Text>
				)}

				<QPButton
					title={t('assisted.product.addToCart', { amount: money(total) })}
					icon="basket-shopping"
					onPress={handleAddToCart}
					loading={adding}
					style={{ marginTop: theme.spacing.lg }}
				/>

			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	// Fondos blancos fijos a propósito: las fotos de Amazon/eBay vienen sobre blanco
	mainImageWrap: {
		height: 280,
		borderRadius: 12,
		backgroundColor: '#FFFFFF',
		alignItems: 'center',
		justifyContent: 'center',
		overflow: 'hidden',
		marginTop: 12,
	},
	thumbsRow: {
		gap: 8,
		marginTop: 12,
	},
	thumb: {
		width: 56,
		height: 56,
		borderRadius: 8,
		backgroundColor: '#FFFFFF',
		overflow: 'hidden',
	},
	providerRow: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		marginTop: 16,
	},
	externalLink: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 4,
	},
	priceRow: {
		flexDirection: 'row',
		alignItems: 'baseline',
		gap: 12,
		marginTop: 12,
	},
	quantityCard: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		marginTop: 16,
	},
})

export default AssistedProduct
