import { useState, useEffect } from 'react'
import { View, Text, ScrollView, Switch } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, tint } from '../../../theme/themeUtils'

// API
import { userApi } from '../../../api/userApi'

// Icons
import QPIcon from '../../../ui/particles/QPIcon'

// Notifications
import { toast } from 'sonner-native'

// Push propias: el permiso del sistema (apagar = solo el flag del backend)
import { requestPushPermission } from '../../../push'

// UI
import QPLoader from '../../../ui/particles/QPLoader'
import QPCard from '../../../ui/particles/QPCard'
import QPNotice from '../../../ui/particles/QPNotice'
import { QPBadge } from '../../../ui/particles/QPBadge'

// Channel config — el copy vive en claves i18n (settings.notifications.channels.<id>)
// resueltas en render, así el panel cambia de idioma en vivo
// Tipos
import type { IconName } from '../../../ui/icons/map'

/** Flags de canal que devuelve/acepta el backend. */
type NotificationChannels = {
	email_enabled: boolean
	telegram_enabled: boolean
	push_enabled: boolean
	sms_enabled: boolean
}

type NotificationChannelKey = keyof NotificationChannels

/** Fila de canal del panel (algunos aún no existen: comingSoon + disabled). */
type NotificationChannel = {
	/** Sufijo de las claves i18n settings.notifications.channels.<id>.* */
	id: string
	key: NotificationChannelKey
	icon: IconName
	comingSoon?: boolean
}

const CHANNELS: NotificationChannel[] = [
	{
		id: 'email',
		key: 'email_enabled',
		icon: 'envelope',
	},
	{
		id: 'telegram',
		key: 'telegram_enabled',
		icon: 'telegram',
	},
	{
		id: 'push',
		key: 'push_enabled',
		icon: 'bell',
	},
	// {
	// 	id: 'sms',
	// 	key: 'sms_enabled',
	// 	icon: 'comment-sms',
	// 	comingSoon: true,
	// },
]

const Notifications = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)

	const [isLoading, setIsLoading] = useState(true)
	const [settings, setSettings] = useState<NotificationChannels>({
		email_enabled: true,
		telegram_enabled: true,
		push_enabled: true,
		sms_enabled: false,
	})

	useEffect(() => {
		const fetchSettings = async () => {
			try {
				const result = await userApi.getNotificationSettings()
				if (result.success && result.data) {
					// getNotificationSettings declara `ApiResult<unknown>`: forma local del envelope.
					const payload = result.data as Partial<NotificationChannels>
					setSettings({
						email_enabled: !!payload.email_enabled,
						telegram_enabled: !!payload.telegram_enabled,
						push_enabled: !!payload.push_enabled,
						sms_enabled: !!payload.sms_enabled,
					})
				}
			} catch (error) { /* fetch failed silently */ }
			finally { setIsLoading(false) }
		}
		fetchSettings()
	}, [])

	const handleToggle = async (key: NotificationChannelKey, value: boolean) => {
		const previous = settings[key]
		setSettings(prev => ({ ...prev, [key]: value }))

		// Encender pide el permiso del sistema (y registra el token al concederse);
		// apagar no toca el dispositivo: el backend respeta `push_enabled` al mandar
		if (key === 'push_enabled' && value) {
			requestPushPermission({ fallbackToSettings: true }).catch(() => {})
		}

		try {
			const result = await userApi.updateNotificationSettings({ [key]: value })
			if (!result.success) {
				setSettings(prev => ({ ...prev, [key]: previous }))
				toast.error(t('settings.notifications.toasts.updateFailed'))
			}
		} catch (error) {
			setSettings(prev => ({ ...prev, [key]: previous }))
			toast.error(t('settings.notifications.toasts.connectionError'))
		}
	}

	if (isLoading) return <QPLoader />

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false}>

				<Text style={textStyles.h1}>{t('settings.notifications.title')}</Text>
				<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
					{t('settings.notifications.subtitle')}
				</Text>

				<View style={{ marginTop: theme.spacing.mdl, gap: theme.spacing.smd }}>
					{CHANNELS.map((channel) => (
						<QPCard
							key={channel.key}
							style={{
								flexDirection: 'row',
								alignItems: 'center',
								opacity: channel.comingSoon ? 0.5 : 1,
							}}
						>
							<View style={{
								width: 40,
								height: 40,
								borderRadius: 20,
								alignItems: 'center',
								justifyContent: 'center',
								backgroundColor: tint(theme, settings[channel.key] && !channel.comingSoon ? 'primary' : 'neutral'),
								marginRight: theme.spacing.smd,
							}}>
								<QPIcon
									name={channel.icon}
									size={18}
									color={settings[channel.key] && !channel.comingSoon ? theme.colors.primaryInk : theme.colors.tertiaryText}
								/>
							</View>

							<View style={{ flex: 1 }}>
								<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
									<Text style={[textStyles.h4, { marginBottom: 0 }]}>{t(`settings.notifications.channels.${channel.id}.label`)}</Text>
									{channel.comingSoon && (
										<QPBadge label={t('settings.notifications.comingSoon')} tone="warning" size="sm" />
									)}
								</View>
								<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: 2 }]}>
									{t(`settings.notifications.channels.${channel.id}.description`)}
								</Text>
							</View>

							<Switch
								value={settings[channel.key]}
								onValueChange={(value) => handleToggle(channel.key, value)}
								disabled={channel.comingSoon}
								trackColor={{ false: theme.colors.tertiaryText, true: theme.colors.primary }}
							/>
						</QPCard>
					))}
				</View>

				{/* Info card */}
				<QPNotice tone="info" style={{ marginTop: theme.spacing.mdl }}>{t('settings.notifications.info')}</QPNotice>

			</ScrollView>
		</View>
	)
}

export default Notifications
