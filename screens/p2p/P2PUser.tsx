import { useState, useCallback, useEffect } from "react"
import { useTranslation } from "react-i18next"
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Linking, Share, useWindowDimensions } from "react-native"
import { toast } from "sonner-native"
import FastImage from "@d11/react-native-fast-image"
import LinearGradient from "react-native-linear-gradient"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// Theme
import { useTheme } from "../../theme/ThemeContext"
import { createTextStyles, createContainerStyles, hexToRgba, rowDivider, surfaceCard, tint, toneInk } from "../../theme/themeUtils"

// API
import usePeerProfile from "./usePeerProfile"
import usePeerUuid from "./usePeerUuid"
import useUserModeration from "./useUserModeration"
import P2PUserModerationSheet from "./P2PUserModerationSheet"

// UI
import QPAvatar from "../../ui/particles/QPAvatar"
import QPCoin from "../../ui/particles/QPCoin"
import QPBadge from "../../ui/particles/QPBadge"
import QPCard from "../../ui/particles/QPCard"
import QPEmptyState from "../../ui/particles/QPEmptyState"
import QPIconButton from "../../ui/particles/QPIconButton"
import QPNotice from "../../ui/particles/QPNotice"
import QPSegmented from "../../ui/particles/QPSegmented"
import P2POfferItem from "../../ui/P2POfferItem"
import { createHiddenRefreshControl } from "../../ui/QPRefreshIndicator"

// Icons
import QPIcon from '../../ui/particles/QPIcon'

// Routes
import { ROUTES } from "../../routes"
import useGlassHeaderButtons from "../../hooks/useGlassHeaderButtons"
import { supportsLiquidGlass } from "../../helpers/liquidGlass"

// Helpers
import { displayName } from "../../helpers/displayName"

// i18n — locale de fechas/números acorde al idioma activo
import { getDateLocale } from "../../i18n"

import type { ReactElement } from "react"
import type { RefreshControlProps } from "react-native"
import type { EdgeInsets } from "react-native-safe-area-context"
import type { IconName } from '../../ui/icons/map'
import type { NativeStackScreenProps } from "@react-navigation/native-stack"
import type { RootStackParamList } from "../../types/navigation"
import type { Theme } from "../../theme/ThemeContext"
import type { TextStyles, Tone } from "../../theme/themeUtils"
import type { P2POffer as P2POfferModel, P2PUser as P2PUserModel } from "../../types/domain"
import type { PeerDomain, PeerRanking, PeerRatings, PeerStats, PeerTopCoin } from "./p2pQueries"

/** El payload trae campos que `P2PUser` no modela (bio, twitter, telegram_verified…). */
type PeerUser = P2PUserModel & Record<string, unknown>

/** Navegación del stack raíz, tal y como la reciben los subcomponentes de abajo. */
type RootNav = NativeStackScreenProps<RootStackParamList, 'P2PUser'>['navigation']

// Cover total (status bar incluido) = 20% del alto de pantalla
const COVER_HEIGHT_RATIO = 0.2

// Los labels se resuelven con t() en el render (`p2p.user.tabs.*`) — sin copy
// en constantes de módulo
const TABS = [{ id: "offers" }, { id: "reviews" }, { id: "stats" }] as const

function formatUSD(value: number | string | null | undefined) {
	const num = Number(value || 0)
	if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`
	if (num >= 1_000) return `$${(num / 1_000).toFixed(1)}k`
	return `$${num.toFixed(2)}`
}

function formatMinutes(min: number | string | null | undefined) {
	if (!min || Number(min) === 0) return "—"
	const m = Number(min)
	if (m < 60) return `${Math.round(m)} min`
	const h = Math.floor(m / 60)
	const rem = Math.round(m % 60)
	return rem > 0 ? `${h}h ${rem}m` : `${h}h`
}

function formatJoinDate(date: string | null | undefined) {
	if (!date) return "—"
	const d = new Date(date)
	return d.toLocaleDateString(getDateLocale(), { month: "short", year: "numeric" })
}

function formatRatingDate(date: string | null | undefined) {
	if (!date) return ""
	const d = new Date(date)
	return d.toLocaleDateString(getDateLocale(), { day: "2-digit", month: "short", year: "numeric" })
}

/**
 * Public P2P trader profile: cover photo, stats, active offers and reviews in tabs.
 * Route params: `uuid` — or `username` (the `/p2p/u/<username>` links and the mini-apps),
 * resolved to a uuid first by `usePeerUuid` — and optional `initialTab` ("offers" | "reviews" | "stats").
 * Everything loads in one call via `p2pApi.peerProfile(uuid)` — user, stats, ranking,
 * active offers, received/sent ratings; gold-gated sections trust the server's
 * `viewer_gold` flag rather than any locally-cached value.
 * The native header is disabled: the cover image extends behind the status bar.
 */
const P2PUser = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'P2PUser'>) => {

	const { t } = useTranslation()
	const { initialTab, gift } = route.params
	// Un regalo de GOLD pagado en la web (Stripe) vuelve a /p2p/user/<uuid>?gift=success|cancel,
	// y el sistema puede abrir esa URL en la app en vez de en el navegador: aquí sale el aviso
	// que la web enseña en GiftResultToast. Se quita el param para que no se repita
	useEffect(() => {
		if (gift !== 'success' && gift !== 'cancel') return
		if (gift === 'success') toast.success(t('p2p.user.gift.success'))
		else toast.error(t('p2p.user.gift.cancelled'))
		navigation.setParams({ gift: undefined })
	}, [gift, navigation, t])
	// Por @usuario hay que averiguar antes el uuid; mientras tanto `uuid` es '' y el perfil espera
	const peer = usePeerUuid(route.params)
	const { uuid } = peer
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const insets = useSafeAreaInsets()

	// Cover extends behind the status bar (header is disabled for this screen).
	// Proportional height: the status bar is part of the 20%.
	const { height: windowHeight } = useWindowDimensions()
	const topOverlay = insets.top
	const totalCoverHeight = Math.round(windowHeight * COVER_HEIGHT_RATIO)

	// Perfil en React Query (clave por uuid: volver a un trader pinta de caché); el hook
	// desempaqueta el payload con valores por defecto — aquí nada puede llegar "a medias"
	const profile = usePeerProfile(uuid)
	const { data, loading, error, refetch: fetchProfile, refreshing, onRefresh } = profile
	const { user, viewerGold, isSelf, stats, ranking, activeOffers, topCoins, received, sent, domain, coverUri, offersCount, reviewsCount } = profile

	const [activeTab, setActiveTab] = useState(initialTab === "reviews" || initialTab === "stats" ? initialTab : "offers")
	const [reviewMode, setReviewMode] = useState<'received' | 'sent'>("received")

	// Reportar · bloquear desde el ⋯ de la portada y el banner de bloqueo (nunca en el perfil propio)
	const moderation = useUserModeration(user, { enabled: !!user && !isSelf })


	// Share the profile — used by both Android header button and iOS native item
	const handleShare = useCallback(async () => {
		if (!user?.username) return
		const url = `https://www.qvapay.com/p2p/user/${uuid}`
		try {
			await Share.share({
				url, // iOS uses this as the payload
				message: t('p2p.user.share.message', { username: user.username, url }), // Android uses message
				title: t('p2p.user.share.title', { username: user.username }),
			})
		} catch (_) { /* cancelled */ }
	}, [uuid, user?.username, t])

	// iOS 26+: atrás es el nativo y compartir / ⋯ son botones de la barra (liquid glass)
	const canModerate = !!user && !isSelf
	useGlassHeaderButtons(navigation, {
		right: [
			!!user && { label: t('common.actions.share'), sfSymbol: 'square.and.arrow.up', onPress: handleShare },
			canModerate && { label: t('p2p.moderation.more'), sfSymbol: 'ellipsis', onPress: () => moderation.open("menu") },
		],
	})

	// Antes que el loader: sin uuid el perfil no se pide y se quedaría cargando para siempre.
	// Un @usuario que no existe no se reintenta (la respuesta fue «nadie»)
	const failure = peer.notFound
		? (peer.username ? t('p2p.user.usernameNotFound', { username: peer.username }) : "")
		: peer.error ?? (error && !data ? String(error) : null)
	if (failure !== null) {
		const retry = peer.notFound ? null : peer.error ? peer.retry : () => { fetchProfile() }
		return (
			<View style={[containerStyles.subContainer, { justifyContent: "center", alignItems: "center" }]}>
				<FloatingTopBar insets={insets} theme={theme} onBack={() => navigation.goBack()} />
				<QPEmptyState
					icon="circle-exclamation"
					title={t('p2p.user.notAvailable')}
					body={failure || undefined}
					onRetry={retry ?? undefined}
				/>
			</View>
		)
	}

	if (loading && !data) {
		return (
			<View style={[containerStyles.container, { justifyContent: "center", alignItems: "center" }]}>
				<FloatingTopBar insets={insets} theme={theme} onBack={() => navigation.goBack()} />
				<ActivityIndicator size="large" color={theme.colors.primary} />
			</View>
		)
	}

	return (
		<View style={containerStyles.container}>
			<ScrollView
				contentContainerStyle={{ paddingBottom: theme.spacing.xl }}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
				showsVerticalScrollIndicator={false}
				contentInsetAdjustmentBehavior="never"
			>
				{/* Cover + Avatar — extends under the transparent header and status bar */}
				<View style={{ height: totalCoverHeight, backgroundColor: theme.colors.surface }}>
					<FastImage source={{ uri: coverUri }} style={StyleSheet.absoluteFill} resizeMode={FastImage.resizeMode.cover} />
					{/* Top gradient: darkens area behind status bar + header for back/share button legibility */}
					<LinearGradient
						colors={["rgba(0,0,0,0.55)", "rgba(0,0,0,0.15)", "transparent"]}
						start={{ x: 0.5, y: 0 }}
						end={{ x: 0.5, y: 1 }}
						style={{ position: "absolute", top: 0, left: 0, right: 0, height: topOverlay + 20 }}
					/>
					{/* Bottom fade into the page background */}
					<LinearGradient
						colors={["transparent", theme.colors.background]}
						start={{ x: 0.5, y: 0.55 }}
						end={{ x: 0.5, y: 1 }}
						style={StyleSheet.absoluteFill}
					/>
					<View style={styles.avatarWrap}>
						<View style={[styles.avatarRing, { borderColor: theme.colors.background }]}>
							<QPAvatar user={user} size={92} />
						</View>
					</View>
				</View>

				<PeerIdentity theme={theme} textStyles={textStyles} user={user} stats={stats} domain={domain} />

				{/* Bloqueo en cualquier sentido: el servidor ya oculta las ofertas del uno al otro;
				    aquí se dice por qué y, si fui yo, se puede deshacer */}
				{(moderation.blocked || moderation.blockedBy) && (
					<QPNotice
						tone="danger"
						size="sm"
						icon="user-slash"
						style={styles.blockBanner}
						testID="block-banner"
						action={moderation.blocked ? (
							<Pressable onPress={() => moderation.open("unblock")} hitSlop={8} accessibilityRole="button">
								<Text style={[textStyles.h7, { color: theme.colors.dangerText, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('p2p.moderation.unblockShort')}</Text>
							</Pressable>
						) : undefined}
					>
						{moderation.blocked ? t('p2p.moderation.blockedBanner') : t('p2p.moderation.blockedByBanner')}
					</QPNotice>
				)}

				<PeerStatCards
					theme={theme}
					textStyles={textStyles}
					stats={stats}
					viewerGold={viewerGold}
					onPressUnlock={() => navigation.navigate(ROUTES.GOLD_CHECK)}
				/>

				{/* Tabs */}
				<QPSegmented
					variant="underline"
					style={styles.tabsRow}
					value={activeTab}
					onChange={setActiveTab}
					options={TABS.map(tab => ({
						value: tab.id,
						label: t(`p2p.user.tabs.${tab.id}`),
						badge: tab.id === "offers" ? offersCount : tab.id === "reviews" ? reviewsCount : undefined,
					}))}
				/>

				{/* Tab content */}
				<View style={{ paddingHorizontal: 16, marginTop: 16 }}>
					{activeTab === "offers" && (
						<OffersTab
							offers={activeOffers}
							navigation={navigation}
							username={user?.username}
						/>
					)}

					{activeTab === "reviews" && (
						<ReviewsTab
							theme={theme}
							textStyles={textStyles}
							received={received}
							sent={sent}
							averageRating={stats.averageRating || 0}
							isSelf={isSelf}
							mode={reviewMode}
							setMode={setReviewMode}
							onPressUser={(u: P2PUserModel) => navigation.push(ROUTES.P2P_USER_SCREEN, { uuid: u.uuid })}
						/>
					)}

					{activeTab === "stats" && (
						<StatsTab
							theme={theme}
							textStyles={textStyles}
							ranking={ranking}
							stats={stats}
							topCoins={topCoins}
							viewerGold={viewerGold}
							onPressUnlock={() => navigation.navigate(ROUTES.GOLD_CHECK)}
						/>
					)}
				</View>
			</ScrollView>

			<FloatingTopBar
				insets={insets}
				theme={theme}
				onBack={() => navigation.goBack()}
				onShare={user ? handleShare : undefined}
				onMore={canModerate ? () => moderation.open("menu") : undefined}
				moreLabel={t('p2p.moderation.more')}
			/>

			<P2PUserModerationSheet
				target={moderation.sheet}
				blocked={moderation.blocked}
				busy={moderation.busy}
				onClose={moderation.close}
				onReport={moderation.report}
				onBlock={moderation.block}
				onUnblock={moderation.unblock}
				theme={theme}
				textStyles={textStyles}
				containerStyles={containerStyles}
			/>
		</View>
	)
}

// ---------- Subcomponents ----------

/**
 * Insignias que acompañan al nombre (KYC, GOLD, VIP), en ese orden.
 * Data-driven: añadir una insignia es una fila más, no otra rama.
 */
const NAME_BADGES = [
	{ key: 'kyc', field: 'kyc', icon: 'circle-check', size: 16, tone: 'primary' },
	{ key: 'gold', field: 'golden_check', icon: 'crown', size: 16, tone: 'gold' },
	{ key: 'vip', field: 'vip', icon: 'gem', size: 16, tone: 'primary' },
] as const

const PeerNameBadges = ({ theme, user }: { theme: Theme, user?: PeerUser }) => (
	<>
		{NAME_BADGES.filter(badge => user?.[badge.field]).map(badge => (
			<QPIcon key={badge.key} name={badge.icon} size={badge.size} color={badge.tone === 'gold' ? theme.colors.gold : theme.colors.primaryInk} />
		))}
	</>
)

/**
 * Chips de canal verificado. `telegram_verified`/`twitter` no están modelados en
 * `P2PUser`: entran por el índice `unknown` del payload — los casts son solo de tipos.
 */
const VERIF_CHIPS = [
	{ key: 'phone', field: 'phone_verified', icon: 'phone', labelKey: 'p2p.user.chips.phone' },
	{ key: 'telegram', field: 'telegram_verified', icon: 'telegram', label: 'Telegram' },
	{ key: 'twitter', field: 'twitter', icon: 'x-twitter', label: 'X' },
] as const

const PeerVerifChips = ({ user }: { user?: PeerUser }) => {

	const { t } = useTranslation()

	return (
		<View style={styles.verifRow}>
			{VERIF_CHIPS.filter(chip => user?.[chip.field]).map(chip => (
				<QPBadge key={chip.key} pill size="sm" icon={chip.icon} label={'labelKey' in chip ? t(chip.labelKey) : chip.label} />
			))}
		</View>
	)
}

/**
 * Enlaces sociales del dominio verificado; sin ninguno, la fila no se pinta. Las marcas no
 * se traducen: solo «Sitio web» lleva clave.
 */
const SOCIAL_LINKS = [
	{ key: 'website', field: 'website', icon: 'globe', labelKey: 'p2p.user.social.website', href: (handle: string) => handle },
	{ key: 'twitter', field: 'twitter', icon: 'x-twitter', label: 'X', href: (handle: string) => `https://x.com/${handle}` },
	{ key: 'instagram', field: 'instagram', icon: 'instagram', label: 'Instagram', href: (handle: string) => `https://instagram.com/${handle}` },
	{ key: 'telegram', field: 'telegram', icon: 'telegram', label: 'Telegram', href: (handle: string) => `https://t.me/${handle}` },
	{ key: 'whatsapp', field: 'whatsapp', icon: 'whatsapp', label: 'WhatsApp', href: (handle: string) => `https://wa.me/${handle}` },
] as const

const PeerSocialLinks = ({ domain }: { domain?: PeerDomain | null }) => {

	const { t } = useTranslation()
	const links = SOCIAL_LINKS.flatMap(link => {
		const handle = domain?.[link.field]
		return handle ? [{ ...link, url: link.href(handle) }] : []
	})
	if (links.length === 0) return null

	return (
		<View style={styles.socialRow}>
			{links.map(link => (
				<QPIconButton
					key={link.key}
					icon={link.icon}
					label={'labelKey' in link ? t(link.labelKey) : link.label}
					variant="outline"
					tone="neutral"
					size={32}
					round
					onPress={() => Linking.openURL(link.url).catch(() => { })}
				/>
			))}
		</View>
	)
}

/**
 * Identidad del trader: nombre con sus insignias, chips de verificación, bio, la fila de
 * stats en línea y los enlaces sociales del dominio. Todo lo que hay entre la portada y
 * las tarjetas de métricas.
 */
const PeerIdentity = ({ theme, textStyles, user, stats, domain }: { theme: Theme, textStyles: TextStyles, user?: PeerUser, stats: PeerStats, domain?: PeerDomain | null }) => {

	const { t } = useTranslation()

	return (
		<View style={styles.identity}>
			<View style={styles.nameRow}>
				<Text style={[textStyles.h3, { color: theme.colors.primaryText }]}>{displayName(user)}</Text>
				<PeerNameBadges theme={theme} user={user} />
			</View>
			<Text style={[textStyles.h6, { color: theme.colors.secondaryText, marginTop: 2 }]}>@{user?.username}</Text>

			<PeerVerifChips user={user} />

			{user?.bio ? (
				<Text style={[textStyles.body, { color: theme.colors.primaryText, textAlign: "center", marginTop: 12, paddingHorizontal: 8 }]}>
					{user.bio as string}
				</Text>
			) : null}

			{/* Inline stats row */}
			<View style={styles.inlineStatsRow}>
				<InlineStat theme={theme} textStyles={textStyles} icon="star-solid" color={theme.colors.warning} value={Number(stats.averageRating || 0).toFixed(2)} label={t('p2p.user.inline.rating')} />
				<InlineStat theme={theme} textStyles={textStyles} icon="handshake" color={theme.colors.primaryInk} value={stats.completedP2P || 0} label={t('p2p.user.inline.ops')} />
				<InlineStat theme={theme} textStyles={textStyles} icon="calendar" color={theme.colors.secondaryText} value={formatJoinDate(user?.createdAt as string | undefined)} label={t('p2p.user.inline.since')} />
			</View>

			<PeerSocialLinks domain={domain} />
		</View>
	)
}

/** Rejilla de cuatro métricas; el volumen va tras el muro GOLD. */
const PeerStatCards = ({ theme, textStyles, stats, viewerGold, onPressUnlock }: { theme: Theme, textStyles: TextStyles, stats: PeerStats, viewerGold: boolean, onPressUnlock: () => void }) => {

	const { t } = useTranslation()

	return (
		<View style={[styles.cardsGrid, styles.cardsGridPage]}>
			<StatCard
				theme={theme}
				textStyles={textStyles}
				label={t('p2p.user.cards.operations')}
				value={Number(stats.completedP2P || 0).toLocaleString(getDateLocale())}
				icon="arrows-rotate"
				tone="primary"
			/>
			<GoldGateCard
				theme={theme}
				textStyles={textStyles}
				unlocked={viewerGold}
				label={t('p2p.user.cards.volume')}
				message={t('p2p.user.cards.goldOnly')}
				sublabel={t('p2p.user.cards.unlockMetrics')}
				onPressLocked={onPressUnlock}
				unlockedCard={(
					<StatCard
						theme={theme}
						textStyles={textStyles}
						label={t('p2p.user.cards.volume')}
						value={formatUSD(stats.totalVolume)}
						sublabel={(stats.volume30d as number) > 0 ? t('p2p.user.cards.volume30d', { amount: formatUSD(stats.volume30d) }) : null}
						icon="wallet"
						tone="gold"
					/>
				)}
			/>
			<StatCard
				theme={theme}
				textStyles={textStyles}
				label={t('p2p.user.cards.completionRate')}
				value={`${stats.completionRate || 0}%`}
				sublabel={(stats.total as number) > 0 ? `${stats.completed}/${stats.total}` : t('p2p.user.cards.noOps')}
				icon="circle-check"
				tone="success"
			/>
			<StatCard
				theme={theme}
				textStyles={textStyles}
				label={t('p2p.user.cards.ratings')}
				value={Number(stats.ratersCount || 0).toLocaleString(getDateLocale())}
				sublabel={(stats.averageRating as number) > 0 ? String(stats.averageRating) : t('p2p.user.cards.noData')}
				sublabelIcon={(stats.averageRating as number) > 0 ? "star-solid" : undefined}
				icon="star"
				tone="warning"
			/>
		</View>
	)
}


// Floating back + share + ⋯ (reportar · bloquear) buttons overlaid on the cover (Scan-style top controls).
// El velo negro de cada botón es funcional: la portada puede ser de cualquier color
const FloatingTopBar = ({ insets, theme: _theme, onBack, onShare, onMore, moreLabel }: { insets: EdgeInsets, theme: Theme, onBack: () => void, onShare?: () => void, onMore?: () => void, moreLabel?: string }) => {
	const { t } = useTranslation()
	if (supportsLiquidGlass) return null
	return (
		<View style={[styles.floatingTopBar, { top: insets.top + 6 }]} pointerEvents="box-none">
			<QPIconButton icon="arrow-left" label={t('common.actions.back')} onPress={onBack} color="white" style={styles.floatingBtn} />
			<View style={styles.floatingRight}>
				{onShare ? (
					<QPIconButton icon="share-nodes" label={t('common.actions.share')} onPress={onShare} color="white" style={styles.floatingBtn} />
				) : null}
				{onMore ? (
					<QPIconButton icon="ellipsis" label={moreLabel ?? t('p2p.moderation.more')} onPress={onMore} color="white" style={styles.floatingBtn} testID="profile-more" />
				) : null}
			</View>
		</View>
	)
}

const InlineStat = ({ theme, textStyles, icon, color, value, label }: { theme: Theme, textStyles: TextStyles, icon: IconName, color: string, value: number | string, label: string }) => (
	<View style={styles.inlineStat}>
		<View style={styles.inlineStatValue}>
			<QPIcon name={icon} size={14} color={color} />
			<Text style={[textStyles.figure, { color: theme.colors.primaryText }]}>{String(value)}</Text>
		</View>
		<Text style={[textStyles.kicker, { color: theme.colors.secondaryText, marginTop: 2 }]}>{label}</Text>
	</View>
)

/** Tono de una métrica: los del sistema, más el oro de GOLD (color de marca fijo). */
type StatTone = Tone | 'gold'

const statInk = (theme: Theme, tone: StatTone) => tone === 'gold' ? theme.colors.gold : toneInk(theme, tone)
const statTint = (theme: Theme, tone: StatTone) => tone === 'gold' ? hexToRgba(theme.colors.gold, theme.isDark ? 0.16 : 0.14) : tint(theme, tone)

const StatCard = ({ theme, textStyles, label, value, sublabel, sublabelIcon, icon, tone = 'primary' }: { theme: Theme, textStyles: TextStyles, label: string, value: number | string, sublabel?: string | null, sublabelIcon?: IconName, icon: IconName, tone?: StatTone }) => (
	<View style={[surfaceCard(theme), styles.statCard]}>
		<View style={styles.statHead}>
			<Text style={[textStyles.kicker, styles.statLabel, { color: theme.colors.secondaryText }]} numberOfLines={1}>{label}</Text>
			<View style={[styles.statIcon, { backgroundColor: statTint(theme, tone), borderRadius: theme.borderRadius.control }]}>
				<QPIcon name={icon} size={14} color={statInk(theme, tone)} />
			</View>
		</View>
		<Text style={[textStyles.h3, { color: theme.colors.primaryText, fontVariant: ["tabular-nums"], marginTop: 8 }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
		{sublabel ? (
			<View style={styles.statSub}>
				{sublabelIcon ? <QPIcon name={sublabelIcon} size={12} color={theme.colors.warning} /> : null}
				<Text style={[textStyles.h7, { color: theme.colors.tertiaryText }]} numberOfLines={1}>{sublabel}</Text>
			</View>
		) : null}
	</View>
)

// Yellow "Hazte GOLD →" pill, used inside every GOLD gate.
const HazteGoldPill = ({ theme, onPress, compact = false }: { theme: Theme, onPress: () => void, compact?: boolean }) => {
	const { t } = useTranslation()
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			style={[styles.goldPill, {
				backgroundColor: theme.colors.gold,
				height: compact ? theme.controlHeight.xs : theme.controlHeight.sm,
				paddingHorizontal: compact ? 12 : 16,
				borderRadius: theme.borderRadius.full,
			}]}
		>
			<QPIcon name="crown" size={compact ? 12 : 14} color={theme.colors.almostBlack} />
			<Text style={{ color: theme.colors.almostBlack, fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.xs }}>
				{t('p2p.user.goldPill')}
			</Text>
		</Pressable>
	)
}

// Static GOLD-locked stat card — matches the web "Volumen solo para GOLD" card.
const GoldGateCard = ({ theme, textStyles, unlocked, unlockedCard, label, message, sublabel, onPressLocked }: { theme: Theme, textStyles: TextStyles, unlocked: boolean, unlockedCard: ReactElement, label: string, message: string, sublabel?: string, onPressLocked: () => void }) => {
	if (unlocked) return unlockedCard
	return (
		<View style={[surfaceCard(theme), styles.statCard, !theme.isDark && { borderColor: hexToRgba(theme.colors.gold, 0.33) }]}>
			<View style={styles.statHead}>
				<Text style={[textStyles.kicker, styles.statLabel, { color: theme.colors.gold }]} numberOfLines={1}>{label}</Text>
				<View style={[styles.statIcon, { backgroundColor: statTint(theme, 'gold'), borderRadius: theme.borderRadius.control }]}>
					<QPIcon name="crown" size={14} color={theme.colors.gold} />
				</View>
			</View>
			<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, marginTop: 8, textAlign: "center" }]} numberOfLines={2}>
				{message}
			</Text>
			{sublabel ? (
				<Text style={[textStyles.h7, { color: theme.colors.tertiaryText, marginTop: 2, textAlign: "center", fontSize: theme.typography.fontSize.xxs }]} numberOfLines={2}>
					{sublabel}
				</Text>
			) : null}
			<View style={{ marginTop: 8 }}>
				<HazteGoldPill theme={theme} onPress={onPressLocked} compact />
			</View>
		</View>
	)
}

// Renders `children` dimmed + non-interactive and overlays a GOLD CTA on top —
// mirrors the web's `GoldGate` teaser (opacity-30 blur-sm + centered overlay).
const GoldWall = ({ theme, textStyles, unlocked, children, message, sublabel, onPress, minHeight = 220 }: { theme: Theme, textStyles: TextStyles, unlocked: boolean, children: ReactElement, message: string, sublabel?: string, onPress: () => void, minHeight?: number }) => {
	if (unlocked) return children
	return (
		<View style={{ position: "relative", minHeight, borderRadius: theme.borderRadius.card, overflow: "hidden" }}>
			{/* Real content, dimmed + non-interactive */}
			<View pointerEvents="none" style={{ opacity: 0.18 }}>
				{children}
			</View>
			{/* Velo oscuro: funcional, el texto del muro tiene que leerse sobre el contenido atenuado */}
			<View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(14,14,28,0.72)" }]} />
			{/* CTA */}
			<View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", paddingHorizontal: 20 }]}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<QPIcon name="crown" size={16} color={theme.colors.gold} />
					<Text style={[textStyles.h5, { color: theme.colors.almostWhite, textAlign: "center" }]}>
						{message}
					</Text>
				</View>
				{sublabel ? (
					<Text style={[textStyles.h7, { color: "rgba(255,255,255,0.7)", marginTop: 4, textAlign: "center" }]}>
						{sublabel}
					</Text>
				) : null}
				<View style={{ marginTop: 12 }}>
					<HazteGoldPill theme={theme} onPress={onPress} />
				</View>
			</View>
		</View>
	)
}

const Stars = ({ value, size = 14 }: { value: number | string | null | undefined, size?: number }) => {
	const { theme } = useTheme()
	const rounded = Math.round(Number(value) || 0)
	return (
		<View style={{ flexDirection: "row", gap: 2 }}>
			{[1, 2, 3, 4, 5].map((i) => (
				<QPIcon
					key={i}
					name="star-solid"
					size={size}
					color={i <= rounded ? theme.colors.warning : theme.colors.lineStrong}
				/>
			))}
		</View>
	)
}

const OffersTab = ({ offers, navigation, username }: { offers: P2POfferModel[], navigation: RootNav, username?: string }) => {
	const { t } = useTranslation()
	if (!offers || offers.length === 0) {
		return <QPEmptyState variant="card" icon="rectangle-list" title={t('p2p.user.offersEmpty', { username })} />
	}
	return (
		<View style={{ gap: 4 }}>
			{offers.map((o) => (<P2POfferItem key={o.uuid} offer={o} navigation={navigation} />))}
		</View>
	)
}

const Distribution = ({ theme, textStyles, distribution, total }: { theme: Theme, textStyles: TextStyles, distribution?: Record<number | string, number>, total: number }) => {
	return (
		<View style={{ gap: 8 }}>
			{[5, 4, 3, 2, 1].map((r) => {
				const n = distribution?.[r] || 0
				const pct = total > 0 ? (n / total) * 100 : 0
				return (
					<View key={r} style={styles.distRow}>
						<View style={styles.distLabel}>
							<Text style={[textStyles.h7, { color: theme.colors.secondaryText, fontVariant: ["tabular-nums"] }]}>{r}</Text>
							<QPIcon name="star-solid" size={10} color={theme.colors.secondaryText} />
						</View>
						<View style={[styles.bar, { height: 6, backgroundColor: theme.colors.elevation, borderRadius: theme.borderRadius.full }]}>
							<View style={{ width: `${pct}%`, height: "100%", backgroundColor: theme.colors.warning }} />
						</View>
						<Text style={[textStyles.h7, { color: theme.colors.tertiaryText, width: 28, textAlign: "right", fontVariant: ["tabular-nums"] }]}>{n}</Text>
					</View>
				)
			})}
		</View>
	)
}

/** Fecha y estrellas de una valoración, a la derecha de su fila. */
const RatingAside = ({ theme, textStyles, rating, date }: { theme: Theme, textStyles: TextStyles, rating: number, date?: string }) => (
	<View style={{ alignItems: "flex-end" }}>
		<Stars value={rating} size={12} />
		<Text style={[textStyles.h7, { color: theme.colors.tertiaryText, marginTop: 2, fontSize: theme.typography.fontSize.xxs }]}>{formatRatingDate(date)}</Text>
	</View>
)

const RatingRow = ({ theme, textStyles, rating, date, user, onPress }: { theme: Theme, textStyles: TextStyles, rating: number, date?: string, user?: P2PUserModel | null, onPress?: (user: P2PUserModel) => void }) => {
	const { t } = useTranslation()
	return (
		<Pressable
			disabled={!user || !onPress}
			onPress={() => user && onPress && onPress(user)}
			style={styles.ratingRow}
		>
			<View style={styles.ratingWho}>
				{user ? (
					<>
						<QPAvatar user={user} size={32} />
						<View style={{ flex: 1 }}>
							<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>{displayName(user)}</Text>
							<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]} numberOfLines={1}>@{user.username}</Text>
						</View>
					</>
				) : (
					<>
						<View style={[styles.avatarStub, { backgroundColor: theme.colors.elevation }]} />
						<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>{t('p2p.user.reviews.deletedUser')}</Text>
					</>
				)}
			</View>
			<RatingAside theme={theme} textStyles={textStyles} rating={rating} date={date} />
		</Pressable>
	)
}

const ReviewsTab = ({ theme, textStyles, received, sent, averageRating, isSelf, mode, setMode, onPressUser }: { theme: Theme, textStyles: TextStyles, received: PeerRatings, sent: PeerRatings, averageRating: number | string, isSelf: boolean, mode: 'received' | 'sent', setMode: (mode: 'received' | 'sent') => void, onPressUser: (user: P2PUserModel) => void }) => {

	const { t } = useTranslation()
	const avg = Number(averageRating) || 0

	return (
		<View style={{ gap: 12 }}>

			{/* Mode switcher */}
			<QPSegmented
				size="sm"
				value={mode}
				onChange={setMode}
				options={[
					{ value: "received", label: t('p2p.user.reviews.received', { total: received.total || 0 }) },
					{ value: "sent", label: t('p2p.user.reviews.sent', { total: sent.total || 0 }) },
				]}
			/>

			{mode === "received" ? (
				<>
					{received.total > 0 ? (
						<QPCard>
							<View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
								<View style={[styles.avgBlock, { borderRightColor: theme.colors.line }]}>
									<Text style={[textStyles.h1, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.bold, fontVariant: ["tabular-nums"] }]}>{avg.toFixed(2)}</Text>
									<Stars value={avg} size={16} />
									<Text style={[textStyles.h7, { color: theme.colors.secondaryText, marginTop: 4 }]}>
										{t('p2p.user.reviews.count', { count: received.total })}
									</Text>
								</View>
								<View style={{ flex: 1 }}>
									<Distribution theme={theme} textStyles={textStyles} distribution={received.distribution} total={received.total} />
								</View>
							</View>
						</QPCard>
					) : (
						<QPEmptyState variant="card" icon="star" title={t('p2p.user.reviews.none')} />
					)}

					<QPCard title={t('p2p.user.reviews.latestTitle')} subtitle={t('p2p.user.reviews.scoreOnly')}>
						{received.items?.length > 0 ? (
							received.items.map((r, i) => (
								<View key={r.id} style={rowDivider(theme, i === received.items.length - 1)}>
									{isSelf
										? <RatingRow theme={theme} textStyles={textStyles} rating={r.rating} date={r.created_at} user={r.rater} onPress={onPressUser} />
										: <AnonymousRatingRow theme={theme} textStyles={textStyles} rating={r.rating} date={r.created_at} />}
								</View>
							))
						) : (
							<Text style={[textStyles.h7, styles.listEmpty, { color: theme.colors.secondaryText }]}>{t('p2p.user.reviews.emptyList')}</Text>
						)}
					</QPCard>
				</>
			) : (
				<QPCard title={t('p2p.user.reviews.sentTitle')}>
					{sent.items?.length > 0 ? (
						sent.items.map((r, i) => (
							<View key={r.id} style={rowDivider(theme, i === sent.items.length - 1)}>
								{isSelf
									? <RatingRow theme={theme} textStyles={textStyles} rating={r.rating} date={r.created_at} user={r.rated} onPress={onPressUser} />
									: <AnonymousRatingRow theme={theme} textStyles={textStyles} rating={r.rating} date={r.created_at} />}
							</View>
						))
					) : (
						<Text style={[textStyles.h7, styles.listEmpty, { color: theme.colors.secondaryText }]}>{t('p2p.user.reviews.sentEmpty')}</Text>
					)}
				</QPCard>
			)}
		</View>
	)
}

const AnonymousRatingRow = ({ theme, textStyles, rating, date }: { theme: Theme, textStyles: TextStyles, rating: number, date?: string }) => {
	const { t } = useTranslation()
	return (
		<View style={styles.ratingRow}>
			<View style={styles.ratingWho}>
				<View style={[styles.avatarStub, { backgroundColor: theme.colors.elevation }]}>
					<QPIcon name="lock" size={14} color={theme.colors.secondaryText} />
				</View>
				<Text style={[textStyles.h7, { color: theme.colors.secondaryText, fontStyle: "italic" }]}>{t('p2p.user.reviews.privateUser')}</Text>
			</View>
			<RatingAside theme={theme} textStyles={textStyles} rating={rating} date={date} />
		</View>
	)
}

const StatsTab = ({ theme, textStyles, ranking, stats, topCoins, viewerGold, onPressUnlock }: { theme: Theme, textStyles: TextStyles, ranking?: PeerRanking | null, stats: PeerStats, topCoins: PeerTopCoin[], viewerGold: boolean, onPressUnlock: () => void }) => {

	const { t } = useTranslation()
	const maxCount = topCoins?.[0]?.count || 1

	return (
		<View style={{ gap: 12 }}>

			<View style={styles.cardsGrid}>
				<MiniCard theme={theme} textStyles={textStyles} label={t('p2p.user.stats.uniquePeers')} value={Number(ranking?.unique_peers || 0).toLocaleString(getDateLocale())} icon="users" />
				<MiniCard theme={theme} textStyles={textStyles} label={t('p2p.user.stats.avgClose')} value={formatMinutes(ranking?.avg_completion_time)} icon="stopwatch" />
				<MiniCard theme={theme} textStyles={textStyles} label={t('p2p.user.stats.ops30d')} value={Number(stats.operations30d || 0).toLocaleString(getDateLocale())} icon="chart-line" />
				<MiniCard theme={theme} textStyles={textStyles} label={t('p2p.user.stats.cancellation')} value={`${stats.cancellationRate || 0}%`} icon="ban" color={theme.colors.dangerText} />
			</View>

			<GoldWall
				theme={theme}
				textStyles={textStyles}
				unlocked={viewerGold}
				message={t('p2p.user.stats.coinsGoldMessage')}
				sublabel={t('p2p.user.stats.coinsGoldSublabel')}
				onPress={onPressUnlock}
				minHeight={300}
			>
				<QPCard title={t('p2p.user.stats.topCoinsTitle')} subtitle={t('p2p.user.stats.topCoinsSubtitle')}>
					{topCoins.length > 0 ? topCoins.map((c, i) => {
						const pct = (c.count / maxCount) * 100
						return (
							<View key={c.tick} style={[styles.coinRow, rowDivider(theme, i === topCoins.length - 1)]}>
								<QPCoin coin={c.logo || c.tick} size={28} />
								<View style={{ flex: 1 }}>
									<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
										<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>{c.name}</Text>
										<Text style={[textStyles.h7, { color: theme.colors.secondaryText, fontVariant: ["tabular-nums"] }]}>{t('p2p.user.stats.coinMeta', { ops: c.count, volume: formatUSD(c.volume) })}</Text>
									</View>
									<View style={[styles.bar, { height: 4, marginTop: 4, backgroundColor: theme.colors.elevation, borderRadius: theme.borderRadius.full }]}>
										<View style={{ width: `${pct}%`, height: "100%", backgroundColor: theme.colors.primary }} />
									</View>
								</View>
							</View>
						)
					}) : (
						<Text style={[textStyles.h7, styles.listEmpty, { color: theme.colors.secondaryText }]}>
							{t('p2p.user.stats.noCompletedOps')}
						</Text>
					)}
				</QPCard>
			</GoldWall>
		</View>
	)
}

const MiniCard = ({ theme, textStyles, label, value, icon, color }: { theme: Theme, textStyles: TextStyles, label: string, value: number | string, icon: IconName, color?: string }) => (
	<View style={[surfaceCard(theme), styles.statCard]}>
		<View style={styles.statHead}>
			<Text style={[textStyles.kicker, styles.statLabel, { color: theme.colors.secondaryText }]} numberOfLines={1}>{label}</Text>
			<QPIcon name={icon} size={14} color={color || theme.colors.secondaryText} />
		</View>
		<Text style={[textStyles.h4, { color: theme.colors.primaryText, fontVariant: ["tabular-nums"], marginTop: 4 }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
	</View>
)

const styles = StyleSheet.create({
	avatarWrap: {
		position: "absolute",
		bottom: -46,
		left: 0,
		right: 0,
		alignItems: "center",
	},
	avatarRing: {
		width: 104,
		height: 104,
		borderRadius: 52,
		borderWidth: 4,
		alignItems: "center",
		justifyContent: "center",
	},
	identity: {
		alignItems: "center",
		paddingHorizontal: 16,
		marginTop: 54,
	},
	nameRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 8,
		flexWrap: "wrap",
		justifyContent: "center",
	},
	verifRow: {
		flexDirection: "row",
		gap: 8,
		marginTop: 8,
		flexWrap: "wrap",
		justifyContent: "center",
	},
	inlineStatsRow: {
		flexDirection: "row",
		marginTop: 16,
		paddingVertical: 8,
		width: "100%",
		gap: 4,
	},
	inlineStat: {
		flex: 1,
		alignItems: "center",
	},
	inlineStatValue: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
	},
	socialRow: {
		flexDirection: "row",
		gap: 8,
		marginTop: 12,
	},
	cardsGrid: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
	},
	cardsGridPage: {
		paddingHorizontal: 16,
		marginTop: 16,
	},
	statCard: {
		flexBasis: "48%",
		flexGrow: 1,
		minWidth: 140,
		padding: 12,
	},
	statHead: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		gap: 8,
	},
	statLabel: {
		flexShrink: 1,
	},
	statIcon: {
		width: 28,
		height: 28,
		alignItems: "center",
		justifyContent: "center",
	},
	statSub: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
		marginTop: 2,
	},
	goldPill: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "center",
		gap: 8,
	},
	tabsRow: {
		marginTop: 20,
		marginHorizontal: 16,
	},
	avgBlock: {
		alignItems: "center",
		paddingRight: 16,
		borderRightWidth: StyleSheet.hairlineWidth,
	},
	distRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 8,
	},
	distLabel: {
		flexDirection: "row",
		alignItems: "center",
		gap: 2,
		width: 24,
	},
	bar: {
		flex: 1,
		overflow: "hidden",
	},
	ratingRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingVertical: 12,
	},
	ratingWho: {
		flexDirection: "row",
		alignItems: "center",
		gap: 12,
		flex: 1,
	},
	avatarStub: {
		width: 32,
		height: 32,
		borderRadius: 16,
		alignItems: "center",
		justifyContent: "center",
	},
	listEmpty: {
		textAlign: "center",
		paddingVertical: 16,
	},
	coinRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 12,
		paddingVertical: 8,
	},
	floatingTopBar: {
		position: "absolute",
		left: 16,
		right: 16,
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
	},
	floatingBtn: {
		backgroundColor: "rgba(0,0,0,0.4)",
	},
	floatingRight: {
		flexDirection: "row",
		gap: 8,
	},
	blockBanner: {
		marginHorizontal: 16,
		marginTop: 12,
	},
})

export default P2PUser
