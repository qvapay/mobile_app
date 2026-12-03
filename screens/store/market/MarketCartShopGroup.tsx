import { View, Text, StyleSheet, Pressable } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../../../ui/particles/QPIcon'
import QPCard from '../../../ui/particles/QPCard'
import QPQuantityStepper from '../../../ui/particles/QPQuantityStepper'
import FastImage from '@d11/react-native-fast-image'

import { ROUTES } from '../../../routes'
import { mediaUrl } from '../../../helpers/mediaUrl'
import { PROBLEM_LABELS } from './marketCheckout'

import type { NavigationProp } from '@react-navigation/native'
import type { Theme } from '../../../theme/ThemeContext'
import type { TextStyles } from '../../../theme/themeUtils'
import type { RootStackParamList } from '../../../types/navigation'
import type { ShopGroup } from './marketCheckout'

type MarketCartShopGroupProps = {
	group: ShopGroup
	/** Hay un pago en curso: las cantidades y el borrado quedan bloqueados. */
	paying: boolean
	onSetQty: (key: string, qty: number) => void
	onRemove: (key: string) => void
	navigation: NavigationProp<RootStackParamList>
	money: (v: number | string | null | undefined) => string
	theme: Theme
	textStyles: TextStyles
}

/**
 * Una tarjeta de tienda del carrito con sus líneas: imagen, título, variante,
 * selector de cantidad acotado al stock fresco y el estado por línea (problema,
 * envío bloqueado con su motivo, error de la orden o "procesando").
 *
 * Extraído de `MarketCart.tsx`, donde estas ~90 líneas de JSX anidado eran la
 * mitad ilegible del render.
 */
const MarketCartShopGroup = ({ group, paying, onSetQty, onRemove, navigation, money, theme, textStyles }: MarketCartShopGroupProps) => {

	const { t } = useTranslation()

	return (
		<QPCard style={styles.shopCard}>
			<Pressable
				disabled={!group.slug}
				onPress={() => navigation.navigate(ROUTES.MARKET_STORE, { slug: group.slug as string })}
				style={styles.shopHeader}
			>
				<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={1}>{group.name}</Text>
				{!!group.slug && <Text style={[textStyles.caption, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('market.cart.viewStore')}</Text>}
			</Pressable>

			{group.entries.map(e => {
				const image = mediaUrl(e.variant?.image || e.fresh?.main_image || e.item.image)
				const title = e.fresh?.title || e.item.title
				const errored = typeof e.status === 'object' && e.status?.error
				return (
					<View key={e.key} style={[styles.itemRow, e.problem && { opacity: 0.6 }]}>
						<View style={[styles.itemImage, { backgroundColor: theme.colors.elevationLight }]}>
							{image && (
								<FastImage source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode={FastImage.resizeMode.cover} />
							)}
						</View>
						<View style={{ flex: 1 }}>
							<Pressable onPress={() => navigation.navigate(ROUTES.MARKET_PRODUCT, { uuid: e.item.product_uuid })}>
								<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>{title}</Text>
							</Pressable>
							{!!e.item.variant_label && (
								<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: 2 }]} numberOfLines={1}>
									{e.item.variant_label}
								</Text>
							)}

							{e.problem ? (
								<Text style={[textStyles.caption, { color: theme.colors.dangerText, marginTop: 4, fontFamily: theme.typography.fontFamily.medium }]}>
									{t(PROBLEM_LABELS[e.problem])}
								</Text>
							) : (
								<View style={styles.qtyRow}>
									<QPQuantityStepper
										value={e.qty}
										onChange={(qty) => onSetQty(e.key, qty)}
										min={1}
										max={e.maxQty}
										disabled={paying}
										size="sm"
									/>
									{!!e.fresh?.track_inventory && e.maxQty < 999 && (
										<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginLeft: theme.spacing.sm }]}>{t('market.cart.stockLeft', { qty: e.maxQty })}</Text>
									)}
								</View>
							)}

							{e.shipBlocked && (
								<Text style={[textStyles.caption, { color: theme.colors.dangerText, marginTop: 4, fontFamily: theme.typography.fontFamily.medium }]}>
									{e.shipReason || t('market.cart.itemShipBlocked')}
								</Text>
							)}
							{!!errored && (
								<Text style={[textStyles.caption, { color: theme.colors.dangerText, marginTop: 4, fontFamily: theme.typography.fontFamily.medium }]}>
									{(e.status as { error: string }).error}
								</Text>
							)}
							{e.status === 'paying' && (
								<Text style={[textStyles.caption, { color: theme.colors.primaryInk, marginTop: 4, fontFamily: theme.typography.fontFamily.medium }]}>{t('market.cart.processing')}</Text>
							)}
						</View>
						<View style={styles.itemRight}>
							<Text style={textStyles.figure}>{money(e.unitPrice * e.qty)}</Text>
							<Pressable disabled={paying} onPress={() => onRemove(e.key)} hitSlop={8}>
								<QPIcon name="trash-can" size={13} color={theme.colors.tertiaryText} />
							</Pressable>
						</View>
					</View>
				)
			})}
		</QPCard>
	)
}

const styles = StyleSheet.create({
	shopCard: {
		paddingHorizontal: 12,
		paddingTop: 0,
		paddingBottom: 4,
	},
	shopHeader: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		paddingVertical: 12,
	},
	itemRow: {
		flexDirection: 'row',
		gap: 12,
		paddingVertical: 8,
	},
	itemImage: {
		width: 56,
		height: 56,
		borderRadius: 8,
		overflow: 'hidden',
	},
	itemRight: {
		alignItems: 'flex-end',
		justifyContent: 'space-between',
		paddingBottom: 2,
	},
	qtyRow: {
		flexDirection: 'row',
		alignItems: 'center',
		marginTop: 8,
	},
})

export default MarketCartShopGroup
