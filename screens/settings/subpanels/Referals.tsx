import { useState, useEffect, useCallback } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StyleSheet, Text, View, ScrollView, Pressable, Linking, Platform } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme Context
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, hexToRgba, surfaceCard } from '../../../theme/themeUtils'

// Auth Context
import { useAuth } from '../../../auth/AuthContext'

// API
import { userApi } from '../../../api/userApi'
import { unwrap } from '../../../api/unwrap'
import { useQuery } from '@tanstack/react-query'

// UI Components
import QPLoader from '../../../ui/particles/QPLoader'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPSectionHeader from '../../../ui/particles/QPSectionHeader'
import { QPBadge } from '../../../ui/particles/QPBadge'
import { QPStepList } from '../../../ui/particles/QPList'
import ProfileContainerHorizontal from '../../../ui/ProfileContainerHorizontal'

// Icons
import QPIcon from '../../../ui/particles/QPIcon'

// Toast
import { toast } from 'sonner-native'

// Helpers
import { copyTextToClipboard } from '../../../helpers'
import { buildPlayReferralLink, buildWebReferralLink, buildReferralMessage } from '../../../helpers/referralLinks'

// Online Status
import { useOnlineStatus } from '../../../hooks/OnlineStatusContext'

// Pull-to-refresh
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'

// Tipos
import type { ReactElement } from 'react'
import type { RefreshControlProps } from 'react-native'
import type { IconName } from '../../../ui/icons/map'
import type { Theme } from '../../../theme/ThemeContext'

/** Referido tal como lo pinta la lista (subset del perfil + flag KYC). */
type Referral = {
	uuid: string
	username?: string
	name?: string
	lastname?: string
	image?: string | null
	kyc?: boolean
}

/** Payload de `GET /user/referrals` (el módulo declara `unknown`). */
type ReferralsPayload = {
	referrals?: Referral[]
	totalReferrals?: number
	smsEarningsThisMonth?: number
	smsBudgetRemaining?: number
}

// Referral stats all arrive together from one API call — keep them as one unit
/** Referidos del usuario, normalizados a lo que pinta la pantalla. */
const useReferralsQuery = () => useQuery({
	queryKey: ['user', 'referrals'],
	queryFn: async () => {
		// userApi.getReferrals declara `ApiResult<unknown>`: forma local del envelope.
		const data = (unwrap(await userApi.getReferrals()) || {}) as ReferralsPayload
		return {
			referrals: data.referrals || [],
			totalReferrals: data.totalReferrals || 0,
			smsEarnings: data.smsEarningsThisMonth || 0,
			smsBudgetRemaining: data.smsBudgetRemaining ?? 5,
		}
	},
	placeholderData: previous => previous,
})

// Share with source tracking
const shareWithTracking = (channel: string, openUrl: () => void) => {
	openUrl()
	userApi.trackShareAttempt(channel).catch(() => { })
}

// Referals Component
const Referals = () => {

	// Contexts
	const { t } = useTranslation()
	const { user } = useAuth()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const insets = useSafeAreaInsets()

	// Online status
	const { trackUsers, untrackUsers, isUserOnline } = useOnlineStatus()

	// Data en React Query (persistida: la lista pinta al instante al volver)
	const query = useReferralsQuery()
	const { referrals = [], totalReferrals = 0, smsEarnings = 0, smsBudgetRemaining = 5 } = query.data || {}
	const loading = query.isPending
	const [refreshing, setRefreshing] = useState(false)

	// Referral link shown in the copy box (short); the share buttons send the
	// multiplatform invite (Play link with the invite embedded in the Install
	// Referrer + web fallback for iPhone/desktop)
	const referralLink = buildWebReferralLink(user!.username!)

	// El toast solo cuando no hay NADA que pintar
	useEffect(() => {
		if (query.isError && !query.data) { toast.error(t('settings.referals.toasts.loadFailed')) }
	}, [query.isError, query.data, t])

	// Refresh data
	const { refetch } = query
	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try { await refetch() }
		catch { /* lo anterior sigue en pantalla */ }
		finally { setRefreshing(false) }
	}, [refetch])

	// Track referrals for online status
	useEffect(() => {
		// `filter(Boolean)` no estrecha el tipo en TS: el cast fija el contrato de trackUsers.
		const ids = referrals.map((r: Referral) => r.uuid).filter(Boolean) as string[]
		if (ids.length) trackUsers(ids)
		return () => { if (ids.length) untrackUsers(ids) }
	}, [referrals, trackUsers, untrackUsers])

	// Copy the full multiplatform invite (for WhatsApp and any other channel)
	const handleCopyLink = () => {
		copyTextToClipboard(buildReferralMessage(user!.username!, 'link'))
		toast.success(t('settings.referals.toasts.inviteCopied'))
	}

	// Social share handlers — text channels carry the full invite message;
	// Facebook's sharer only accepts a URL, so it gets the Play link directly
	const shareToX = () => shareWithTracking('x', () => {
		const msg = buildReferralMessage(user!.username!, 'x')
		Linking.openURL(`https://x.com/intent/tweet?text=${encodeURIComponent(msg)}`)
	})

	const shareToFacebook = () => shareWithTracking('facebook', () => {
		const link = buildPlayReferralLink(user!.username!, 'facebook')
		Linking.openURL(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`)
	})

	const shareToTelegram = () => shareWithTracking('telegram', () => {
		const link = buildPlayReferralLink(user!.username!, 'telegram')
		const text = t('settings.referals.shareMessages.telegram', { username: user!.username!, link: buildWebReferralLink(user!.username!, 'telegram') })
		Linking.openURL(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`)
	})

	const shareToSMS = () => shareWithTracking('sms', () => {
		const msg = buildReferralMessage(user!.username!, 'sms')
		const separator = Platform.OS === 'ios' ? '&' : '?'
		Linking.openURL(`sms:${separator}body=${encodeURIComponent(msg)}`)
	})

	// Derived stats
	const verifiedCount = referrals.filter((r: Referral) => r.kyc).length

	if (loading) return <QPLoader />

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView
				style={{ flex: 1 }}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
			>

				<Text style={textStyles.h1}>{t('settings.referals.title')}</Text>
				<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
					{t('settings.referals.subtitle')}
				</Text>

				{/* Stats Row */}
				<QPCard style={styles.statsCard}>
					<View style={styles.statItem}>
						<Text style={[styles.statValue, { color: theme.colors.primaryInk, fontSize: theme.typography.fontSize.xl, fontFamily: theme.typography.fontFamily.medium }]}>{totalReferrals}</Text>
						<Text style={[styles.statLabel, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular }]}>{t('settings.referals.stats.referrals')}</Text>
					</View>
					<View style={[styles.statDivider, { backgroundColor: theme.colors.line }]} />
					<View style={styles.statItem}>
						<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
							<QPIcon name="circle-check" size={14} color={theme.colors.successText} />
							<Text style={[styles.statValue, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.xl, fontFamily: theme.typography.fontFamily.medium }]}>{verifiedCount}</Text>
						</View>
						<Text style={[styles.statLabel, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular }]}>{t('settings.referals.stats.verified')}</Text>
					</View>
					<View style={[styles.statDivider, { backgroundColor: theme.colors.line }]} />
					<View style={styles.statItem}>
						<Text style={[styles.statValue, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.xl, fontFamily: theme.typography.fontFamily.medium }]}>{referrals.length - verifiedCount}</Text>
						<Text style={[styles.statLabel, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular }]}>{t('settings.referals.stats.pending')}</Text>
					</View>
				</QPCard>

				{/* SMS Earnings Card */}
				<QPCard style={[styles.statsCard, { marginTop: theme.spacing.smd }]}>
					<View style={styles.statItem}>
						<Text style={[styles.statValue, { color: theme.colors.successText, fontSize: theme.typography.fontSize.xl, fontFamily: theme.typography.fontFamily.medium }]}>
							${smsEarnings.toFixed(2)}
						</Text>
						<Text style={[styles.statLabel, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular }]}>{t('settings.referals.stats.earnedThisMonth')}</Text>
					</View>
					<View style={[styles.statDivider, { backgroundColor: theme.colors.line }]} />
					<View style={styles.statItem}>
						<Text style={[styles.statValue, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.xl, fontFamily: theme.typography.fontFamily.medium }]}>
							${smsBudgetRemaining.toFixed(2)}
						</Text>
						<Text style={[styles.statLabel, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular }]}>{t('settings.referals.stats.available')}</Text>
					</View>
				</QPCard>

				{/* Share Card */}
				<QPCard style={styles.shareCard}>
					<Text style={[styles.shareTitle, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.medium }]}>{t('settings.referals.shareTitle')}</Text>
					<Pressable onPress={handleCopyLink} style={[styles.linkBox, { backgroundColor: theme.colors.background }]}>
						<QPIcon name="link" size={14} color={theme.colors.primaryInk} />
						<Text style={[styles.linkText, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.regular }]} numberOfLines={1}>
							{referralLink}
						</Text>
						<QPIcon name="copy" size={14} color={theme.colors.secondaryText} />
					</Pressable>
					<View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: theme.spacing.md, paddingHorizontal: theme.spacing.sm }}>
						<SocialButton icon="x-twitter" label="X" color="#000" onPress={shareToX} theme={theme} />
						<SocialButton icon="facebook" label="Facebook" color="#1877F2" onPress={shareToFacebook} theme={theme} />
						<SocialButton icon="telegram" label="Telegram" color="#26A5E4" onPress={shareToTelegram} theme={theme} />
						<SocialButton icon="comment-sms" label="SMS" color={theme.colors.successText} onPress={shareToSMS} theme={theme} />
					</View>
				</QPCard>

				{/* How it works */}
				<QPCard title={t('settings.referals.howItWorks.title')} icon="lightbulb" iconTone="warning" style={styles.howItWorks}>
					<QPStepList steps={[
						t('settings.referals.howItWorks.step1'),
						t('settings.referals.howItWorks.step2'),
						t('settings.referals.howItWorks.step3'),
					]} />
				</QPCard>

				{/* Referrals List */}
				<View style={{ marginTop: theme.spacing.mdl }}>
					<QPSectionHeader title={t('settings.referals.myReferrals', { count: totalReferrals })} style={{ marginBottom: theme.spacing.smd }} />

					{referrals.length === 0 ? (
						<QPEmptyState
							variant="card"
							icon="user-group"
							title={t('settings.referals.empty.title')}
							body={t('settings.referals.empty.subtitle')}
						/>
					) : (
						referrals.map((referral: Referral) => (
							<View key={referral.uuid} style={[styles.referralRow, surfaceCard(theme)]}>
								<ProfileContainerHorizontal user={referral} size={40} isOnline={isUserOnline(referral.uuid)} />
								{referral.kyc
									? <QPBadge label="KYC" tone="success" icon="circle-check" pill />
									: <QPBadge label={t('common.status.pending')} tone="warning" icon="clock" pill />}
							</View>
						))
					)}
				</View>

				{/* Bottom spacing */}
				<View style={{ height: insets.bottom + 20 }} />

			</ScrollView>
		</View>
	)
}

// Social share button
type SocialButtonProps = {
	icon: IconName
	label: string
	/** Hex de la marca; el círculo lo usa al 10 % de alfa. */
	color: string
	onPress: () => void
	theme: Theme
}

const SocialButton = ({ icon, label, color, onPress, theme }: SocialButtonProps) => (
	<Pressable onPress={onPress} style={styles.socialButton}>
		<View style={[styles.socialCircle, { backgroundColor: hexToRgba(color, 0.1) }]}>
			<QPIcon name={icon} size={18} color={color} />
		</View>
		<Text style={[styles.socialLabel, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.regular }]}>{label}</Text>
	</Pressable>
)

const styles = StyleSheet.create({
	statsCard: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingVertical: 16,
		paddingHorizontal: 20,
		marginTop: 16,
	},
	statItem: {
		flex: 1,
		alignItems: 'center',
		gap: 4,
	},
	statValue: {
		fontVariant: ['tabular-nums'],
	},
	statLabel: {
	},
	statDivider: {
		width: 1,
		height: 30,
	},
	shareCard: {
		marginTop: 12,
	},
	shareTitle: {
		marginBottom: 8,
	},
	linkBox: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		paddingHorizontal: 12,
		paddingVertical: 12,
		borderRadius: 8,
	},
	linkText: {
		flex: 1,
	},
	howItWorks: {
		marginTop: 12,
	},
	referralRow: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		paddingHorizontal: 12,
		paddingVertical: 8,
		marginBottom: 8,
	},
	socialButton: {
		alignItems: 'center',
		gap: 6,
	},
	socialCircle: {
		width: 48,
		height: 48,
		borderRadius: 24,
		alignItems: 'center',
		justifyContent: 'center',
	},
	socialLabel: {
	},
})

export default Referals
