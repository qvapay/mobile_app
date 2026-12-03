import { Text, View, Pressable, ActivityIndicator } from 'react-native'
import { useTranslation } from 'react-i18next'

import QPInput from '../../../ui/particles/QPInput'
import QPIcon from '../../../ui/particles/QPIcon'
import QPNotice from '../../../ui/particles/QPNotice'
import QPSectionHeader from '../../../ui/particles/QPSectionHeader'
import { tint } from '../../../theme/themeUtils'

// Tipos
import type { Theme } from '../../../theme/ThemeContext'
import type { TextStyles, ContainerStyles } from '../../../theme/themeUtils'
import type { ContactsPermissionStatus } from '../../../hooks/useDeviceContacts'

type ContactsListHeaderProps = {
	contactsCount: number
	filteredCount: number
	filterQuery: string
	onChangeFilter: (value: string) => void
	error?: string | null
	isSyncing?: boolean
	permissionStatus: ContactsPermissionStatus
	isResolvingPermission: boolean
	onSyncPress: () => void
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

// Header for the contacts list: title, local filter, error/sync banners, sync-agenda CTA.
const ContactsListHeader = ({ contactsCount, filteredCount, filterQuery, onChangeFilter, error, isSyncing, permissionStatus, isResolvingPermission, onSyncPress, theme, textStyles, containerStyles }: ContactsListHeaderProps) => {

	const { t } = useTranslation()

	return (
	<>
		<Text style={textStyles.h1}>{t('settings.contacts.title')}</Text>
		<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>{t('settings.contacts.subtitle')}</Text>

		{contactsCount > 0 && (
			<QPInput
				placeholder={t('settings.contacts.filterPlaceholder')}
				value={filterQuery}
				onChangeText={onChangeFilter}
				autoCapitalize="none"
				prefixIconName="magnifying-glass"
				style={{ marginTop: theme.spacing.smd, marginBottom: 0 }}
			/>
		)}

		{error && (
			<QPNotice tone="danger" style={{ marginTop: theme.spacing.smd }}>{String(error)}</QPNotice>
		)}

		{isSyncing && (
			<View style={[containerStyles.card, { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.smd, marginTop: theme.spacing.smd }]}>
				<ActivityIndicator size="small" color={theme.colors.primary} />
				<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('settings.contacts.syncing')}</Text>
			</View>
		)}

		{permissionStatus !== 'authorized' && permissionStatus !== 'limited' && (
			<Pressable
				onPress={isResolvingPermission ? undefined : onSyncPress}
				disabled={isResolvingPermission}
				style={[containerStyles.card, {
					borderColor: tint(theme, 'primary', 'ring'),
					borderWidth: 1,
					flexDirection: 'row',
					alignItems: 'center',
					gap: theme.spacing.smd,
					marginTop: theme.spacing.smd,
					opacity: isResolvingPermission ? 0.8 : 1,
				}]}
			>
				{isResolvingPermission ? (
					<ActivityIndicator size="small" color={theme.colors.primary} />
				) : (
					<View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: tint(theme, 'primary'), alignItems: 'center', justifyContent: 'center' }}>
						<QPIcon name="address-book" size={18} color={theme.colors.primaryInk} />
					</View>
				)}
				<View style={{ flex: 1 }}>
					<Text style={[textStyles.h5, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
						{isResolvingPermission ? t('settings.contacts.requestingPermission') : t('settings.contacts.syncAgenda')}
					</Text>
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>
						{t('settings.contacts.findFriends')}
					</Text>
				</View>
				{!isResolvingPermission && (
					<QPIcon name="chevron-right" size={14} color={theme.colors.tertiaryText} />
				)}
			</Pressable>
		)}

		{filteredCount > 0 && (
			<QPSectionHeader title={t('settings.contacts.savedCount', { count: filteredCount })} style={{ marginTop: theme.spacing.md, marginBottom: theme.spacing.sm }} />
		)}
	</>
	)
}

export default ContactsListHeader
