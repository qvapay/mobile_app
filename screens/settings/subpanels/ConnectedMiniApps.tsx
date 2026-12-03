import { useState } from 'react'
import { View, Text, ScrollView, Pressable, ActivityIndicator } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import usePullRefresh from '../../../hooks/usePullRefresh'
import { toast } from 'sonner-native'

import { useTheme } from '../../../theme/ThemeContext'
import { useTextStyles, useContainerStyles } from '../../../theme/themeUtils'
import QPLoader from '../../../ui/particles/QPLoader'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import { timeAgo } from '../../../helpers'

import { miniappsApi } from '../../../api/miniappsApi'
import { useMiniAppGrants, forgetGrant } from '../../miniapps/miniappsQueries'
import MiniAppIcon from '../../miniapps/MiniAppIcon'
import type { MiniAppGrant } from '../../../types/domain'

/**
 * Ajustes → Apps conectadas: mini-apps a las que el usuario dio acceso a su
 * identidad, con lo que comparten y un botón para revocarlo. Revocar no borra
 * lo que la mini-app ya recibió; impide que vuelva a recibirlo sin preguntar.
 */
const ConnectedMiniApps = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const queryClient = useQueryClient()

	const { data, isPending, isError, refetch } = useMiniAppGrants()
	const refreshControl = usePullRefresh(refetch)
	const [revoking, setRevoking] = useState<string | null>(null)

	const revoke = async (grant: MiniAppGrant) => {
		if (revoking) return
		setRevoking(grant.slug)
		const result = await miniappsApi.revokeGrant(grant.slug)
		setRevoking(null)
		if (result.success) {
			forgetGrant(queryClient, grant.slug)
			toast.success(t('miniapps.host.revoked', { name: grant.name }))
		} else {
			toast.error(t('transactions.common.errorTitle'), { description: result.error })
		}
	}

	if (isPending) return <QPLoader />

	const grants = data ?? []

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>

				<Text style={textStyles.h1}>{t('miniapps.connected.title')}</Text>
				<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>{t('miniapps.connected.subtitle')}</Text>

				{isError && !data ? (
					<Pressable onPress={() => refetch()} style={{ marginTop: theme.spacing.lg, alignItems: 'center' }} accessibilityRole="button">
						<Text style={[textStyles.h6, { color: theme.colors.primaryInk }]}>{t('miniapps.host.retry')}</Text>
					</Pressable>
				) : grants.length === 0 ? (
					<QPEmptyState variant="card" icon="puzzle-piece" title={t('miniapps.connected.empty')} style={{ marginTop: theme.spacing.lg }} />
				) : (
					<View style={{ marginTop: 16 }}>
						{grants.map(grant => (
							<QPCard key={grant.slug} style={{ marginBottom: theme.spacing.sm, flexDirection: 'row', alignItems: 'center' }}>
								<MiniAppIcon app={grant} size={40} />
								<View style={{ flex: 1, marginLeft: 12 }}>
									<Text style={[textStyles.body, { fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>{grant.name}</Text>
									<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]} numberOfLines={2}>
										{t('miniapps.connected.meta', {
											scopes: grant.scopes.map(s => t(`miniapps.connected.scopeNames.${s}`)).join(', '),
											time: timeAgo(grant.updated_at),
										})}
									</Text>
								</View>
								<Pressable onPress={() => revoke(grant)} hitSlop={10} disabled={!!revoking} accessibilityRole="button" accessibilityLabel={t('miniapps.host.revoke')}>
									{revoking === grant.slug
										? <ActivityIndicator size="small" color={theme.colors.dangerText} />
										: <Text style={[textStyles.h6, { color: theme.colors.dangerText }]}>{t('miniapps.connected.revoke')}</Text>}
								</Pressable>
							</QPCard>
						))}
					</View>
				)}
			</ScrollView>
		</View>
	)
}

export default ConnectedMiniApps
