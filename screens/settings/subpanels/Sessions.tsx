import { useMemo, useState } from 'react'
import { View, Text, ScrollView, Pressable, ActivityIndicator, Alert, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import FontAwesome6 from '@react-native-vector-icons/fontawesome6'
import { toast } from 'sonner-native'

import { useTheme } from '../../../theme/ThemeContext'
import { useTextStyles, useContainerStyles } from '../../../theme/themeUtils'
import usePullRefresh from '../../../hooks/usePullRefresh'
import QPLoader from '../../../ui/particles/QPLoader'
import QPButton from '../../../ui/particles/QPButton'
import { timeAgo } from '../../../helpers'

import { authApi } from '../../../api/authApi'
import { SESSIONS_KEY, useSessionsQuery } from '../../../hooks/useSessionsQuery'
import { toSessionRows, withoutSession } from './sessions/sessionsModel'
import type { SessionRow } from './sessions/sessionsModel'
import type { AuthSessionsPayload } from '../../../types/domain'

/**
 * Ajustes → Sesiones activas: dónde está abierta la cuenta (app y navegadores), con la
 * misma lista que la pestaña Seguridad de la web. Cada sesión ajena se cierra con un
 * toque; «Cerrar las demás» deja solo esta. La de este dispositivo no se cierra desde
 * aquí: para eso está «Cerrar sesión» de Ajustes, que además limpia el teléfono.
 */
const Sessions = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const queryClient = useQueryClient()

	const { data, isPending, isError, refetch } = useSessionsQuery()
	const refreshControl = usePullRefresh(refetch)
	const rows = useMemo(() => toSessionRows(data?.sessions, data?.currentSessionId), [data])
	const others = rows.filter(r => !r.isCurrent)

	const [closing, setClosing] = useState<string | null>(null)
	const [closingOthers, setClosingOthers] = useState(false)
	const busy = !!closing || closingOthers

	const closeSession = async (row: SessionRow) => {
		if (busy) return
		setClosing(row.id)
		const result = await authApi.deleteSession(row.id)
		setClosing(null)
		if (result.success) {
			queryClient.setQueryData<AuthSessionsPayload>(SESSIONS_KEY, prev => withoutSession(prev, row.id))
			toast.success(t('settings.sessions.closed'))
		} else {
			toast.error(t('transactions.common.errorTitle'), { description: result.error })
		}
	}

	const closeOthers = () => {
		if (busy) return
		Alert.alert(t('settings.sessions.closeOthersTitle'), t('settings.sessions.closeOthersBody'), [
			{ text: t('common.actions.cancel'), style: 'cancel' },
			{
				text: t('settings.sessions.closeOthers'), style: 'destructive',
				onPress: async () => {
					setClosingOthers(true)
					const result = await authApi.logoutOtherSessions()
					if (result.success) {
						toast.success(t('settings.sessions.closedOthers'))
						await refetch()
					} else {
						toast.error(t('transactions.common.errorTitle'), { description: result.error })
					}
					setClosingOthers(false)
				},
			},
		])
	}

	if (isPending) return <QPLoader />

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>

				<Text style={textStyles.h1}>{t('settings.sessions.title')}</Text>
				<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>{t('settings.sessions.subtitle')}</Text>

				{isError && !data ? (
					<Pressable onPress={() => refetch()} style={styles.retry} accessibilityRole="button">
						<Text style={[textStyles.h6, { color: theme.colors.primary, textAlign: 'center' }]}>{t('settings.sessions.retry')}</Text>
					</Pressable>
				) : (
					<View style={styles.list}>
						{rows.map(row => {
							const name = row.title || t('settings.sessions.unknownDevice')
							const meta = [
								row.ip ? t('settings.sessions.ip', { ip: row.ip }) : null,
								!row.isCurrent && row.lastActiveAt ? t('settings.sessions.lastActive', { time: timeAgo(row.lastActiveAt) }) : null,
							].filter(Boolean).join(' · ')
							return (
								<View
									key={row.id}
									style={[
										styles.row,
										{ backgroundColor: row.isCurrent ? theme.colors.primary + '14' : theme.colors.surface },
										!theme.isDark && { borderWidth: StyleSheet.hairlineWidth, borderColor: row.isCurrent ? theme.colors.primary + '4D' : theme.colors.border },
									]}
								>
									<View style={[styles.icon, { backgroundColor: row.isCurrent ? theme.colors.primary + '26' : theme.colors.background }]}>
										<FontAwesome6 name={row.device === 'phone' ? 'mobile-screen-button' : 'laptop'} size={16} color={row.isCurrent ? theme.colors.primary : theme.colors.secondaryText} iconStyle="solid" />
									</View>
									<View style={styles.info}>
										<Text style={[textStyles.body, { fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={2}>{name}</Text>
										{row.isCurrent && (
											<View style={styles.currentTag}>
												<FontAwesome6 name="circle-check" size={11} color={theme.colors.primary} iconStyle="solid" />
												<Text style={[textStyles.caption, { color: theme.colors.primary, fontFamily: theme.typography.fontFamily.medium }]}>{t('settings.sessions.current')}</Text>
											</View>
										)}
										{!!meta && <Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]} numberOfLines={2}>{meta}</Text>}
									</View>
									{!row.isCurrent && (
										<Pressable onPress={() => closeSession(row)} hitSlop={10} disabled={busy} accessibilityRole="button" accessibilityLabel={t('settings.sessions.closeA11y', { name })}>
											{closing === row.id
												? <ActivityIndicator size="small" color={theme.colors.danger} />
												: <Text style={[textStyles.h6, { color: busy ? theme.colors.tertiaryText : theme.colors.danger }]}>{t('settings.sessions.close')}</Text>}
										</Pressable>
									)}
								</View>
							)
						})}
						{others.length === 0 && (
							<Text style={[textStyles.h6, styles.empty, { color: theme.colors.tertiaryText }]}>{t('settings.sessions.empty')}</Text>
						)}
					</View>
				)}
			</ScrollView>

			{others.length > 0 && (
				<View style={containerStyles.bottomButtonContainer}>
					<QPButton title={t('settings.sessions.closeOthers')} onPress={closeOthers} loading={closingOthers} disabled={busy} danger outlined />
				</View>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	retry: { marginTop: 24, alignItems: 'center' },
	list: { marginTop: 16 },
	row: { borderRadius: 12, borderCurve: 'continuous', padding: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'center' },
	icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
	info: { flex: 1, marginLeft: 12, marginRight: 8, gap: 2 },
	currentTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
	empty: { textAlign: 'center', marginTop: 12 },
})

export default Sessions
