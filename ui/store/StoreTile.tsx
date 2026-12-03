import { View, Text, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import FastImage from '@d11/react-native-fast-image'

import QPPressable from '../particles/QPPressable'
import QPIcon from '../particles/QPIcon'
import OperatorAvatar from './OperatorAvatar'
import { useTheme } from '../../theme/ThemeContext'
import { createTextStyles, surfaceCard } from '../../theme/themeUtils'
import { mediaUrl } from '../../helpers/mediaUrl'

import type { StyleProp, TextStyle, ViewStyle } from 'react-native'

/** Public marketplace store (only the fields this card reads). */
export type MarketStore = {
	slug?: string
	name?: string | null
	logo?: string | null
	banner?: string | null
	rating_avg?: number | string | null
	sales_count?: number | null
	product_count?: number | null
	product_images?: string[] | null
	featured?: boolean | number | null
}

type Props = {
	/** Public store: slug, name, logo, banner, rating_avg, sales_count, product_count, product_images, featured. */
	store: MarketStore
	/** Tap handler. */
	onPress: () => void
	/** Extra tile styles. */
	style?: StyleProp<ViewStyle>
}

/**
 * Marketplace store card: cover (banner → first product photo → flat surface)
 * with the shop logo floating over it, then name and a meta line with rating,
 * product count and sales. Mirrors the web's StoreTile. Light mode adds a
 * hairline border; dark surfaces stay borderless (house style).
 */
const StoreTile = ({ store, onPress, style }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	// themeUtils.js aún es JS (@returns {Object}): cast estructural hasta que se tipe
	const textStyles = createTextStyles(theme) as Record<string, TextStyle>

	const cover = mediaUrl(store?.banner) || mediaUrl(store?.product_images?.[0])
	const rating = store?.rating_avg != null && Number(store.rating_avg) > 0 ? Number(store.rating_avg).toFixed(1) : null
	const meta = [
		store?.product_count ? t('ui.storeTile.products', { count: store.product_count }) : null,
		store?.sales_count ? t('ui.storeTile.sales', { count: store.sales_count }) : null,
	].filter(Boolean).join(' · ')

	return (
		<QPPressable
			onPress={onPress}
			style={[
				surfaceCard(theme),
				styles.tile,
				style,
			]}
		>
			{/* featured se señala con el halo del logo — sin badge */}
			<View style={[styles.cover, { backgroundColor: theme.colors.elevationLight }]}>
				{cover && (
					<FastImage
						source={{ uri: cover, priority: FastImage.priority.normal, cache: FastImage.cacheControl.immutable }}
						style={StyleSheet.absoluteFill}
						resizeMode={FastImage.resizeMode.cover}
					/>
				)}
			</View>
			<View style={styles.logoRow}>
				<View style={[styles.logoRing, { backgroundColor: theme.colors.surface }]}>
					<OperatorAvatar brand={store?.name} logoUrl={store?.logo} size="md" featured={!!store?.featured} />
				</View>
			</View>
			<View style={styles.body}>
				<Text numberOfLines={1} style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
					{store?.name}
				</Text>
				<View style={styles.meta}>
					{rating ? (
						<>
							<QPIcon name="star-solid" size={11} color={theme.colors.warning} />
							<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>{rating}</Text>
							{meta ? <Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>·</Text> : null}
						</>
					) : null}
					{meta || !rating ? (
						<Text numberOfLines={1} style={[textStyles.caption, styles.metaText, { color: theme.colors.tertiaryText }]}>
							{meta || t('ui.storeTile.verified')}
						</Text>
					) : null}
				</View>
			</View>
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	tile: {
		overflow: 'hidden',
	},
	cover: {
		height: 74,
	},
	// El logo pisa el cover a mitad (estilo perfil): -22 = mitad del md (44).
	logoRow: {
		marginTop: -22,
		paddingHorizontal: 12,
	},
	logoRing: {
		width: 52,
		height: 52,
		borderRadius: 14,
		alignItems: 'center',
		justifyContent: 'center',
	},
	body: {
		paddingHorizontal: 12,
		paddingTop: 4,
		paddingBottom: 12,
		gap: 2,
	},
	meta: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 4,
	},
	metaText: { flexShrink: 1 },
})

export default StoreTile
