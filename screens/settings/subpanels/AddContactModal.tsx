import { useState, useEffect } from 'react'
import { FlashList } from '@shopify/flash-list'
import { Text, View, Modal } from 'react-native'
import { useTranslation } from 'react-i18next'

// UI Particles
import QPInput from '../../../ui/particles/QPInput'
import QPButton from '../../../ui/particles/QPButton'
import QPAvatar from '../../../ui/particles/QPAvatar'
import QPPressable from '../../../ui/particles/QPPressable'
import QPIconButton from '../../../ui/particles/QPIconButton'
import QPEmptyState from '../../../ui/particles/QPEmptyState'

// API
import { userApi } from '../../../api/userApi'

// Notifications
import { toast } from 'sonner-native'
import { useOnlineStatus } from '../../../hooks/OnlineStatusContext'

// Helpers
import { displayFullName } from '../../../helpers/displayName'

// Tipos
import type { Theme } from '../../../theme/ThemeContext'
import { surfaceCard } from '../../../theme/themeUtils'
import type { TextStyles, ContainerStyles } from '../../../theme/themeUtils'

/** Resultado de `POST /user/search`: subset del perfil que la fila pinta. */
type SearchedUser = {
	uuid: string
	name?: string
	lastname?: string
	username?: string
	image?: string | null
	vip?: boolean
	golden_check?: boolean
}

type AddContactModalProps = {
	visible: boolean
	onClose: () => void
	onAdded: () => void
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

// Self-contained "add contact" modal: user search + add. Reports success via onAdded.
const AddContactModal = ({ visible, onClose, onAdded, theme, textStyles, containerStyles }: AddContactModalProps) => {

	const { t } = useTranslation()
	const { trackUsers, untrackUsers, isUserOnline } = useOnlineStatus()

	const [userSearch, setUserSearch] = useState('')
	const [searchResults, setSearchResults] = useState<SearchedUser[]>([])
	const [isSearching, setIsSearching] = useState(false)

	// Track search results for online status
	useEffect(() => {
		const ids = searchResults.map(u => u.uuid).filter(Boolean)
		if (ids.length) trackUsers(ids)
		return () => { if (ids.length) untrackUsers(ids) }
	}, [searchResults, trackUsers, untrackUsers])

	// Search handler
	const handleSearch = async () => {
		if (!userSearch.trim()) {
			setSearchResults([])
			return
		}
		try {
			setIsSearching(true)
			const result = await userApi.searchUser(userSearch)
			if (result.success) {
				// userApi.searchUser declara `ApiResult<unknown>`: forma local del listado.
				setSearchResults((result.data as SearchedUser[] | undefined) || [])
			} else {
				setSearchResults([])
				toast.error(result.error || t('settings.contacts.addModal.toasts.searchError'))
			}
		} catch (e) {
			setSearchResults([])
			toast.error((e as Error).message || t('settings.contacts.toasts.networkError'))
		} finally { setIsSearching(false) }
	}

	// Add contact handler
	const handleAddContact = async (selectedUser: SearchedUser) => {
		try {
			// `name` es opcional en el resultado de búsqueda pero addContact lo declara requerido.
			const res = await userApi.addContact(selectedUser.uuid, selectedUser.name as string)
			if (res.success) {
				toast.success(t('settings.contacts.addModal.toasts.added'))
				onClose()
				setUserSearch('')
				setSearchResults([])
				onAdded()
			} else { toast.error(res.error || t('settings.contacts.addModal.toasts.addFailed')) }
		} catch (e) { toast.error((e as Error).message || t('settings.contacts.toasts.networkError')) }
	}

	return (
		<Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>

			<View style={[containerStyles.subContainer, { flex: 1, backgroundColor: theme.colors.background, paddingTop: theme.spacing.mdl, paddingHorizontal: 0 }]}>

				{/* Modal Header */}
				<View style={{
					flexDirection: 'row',
					alignItems: 'center',
					justifyContent: 'space-between',
					marginBottom: theme.spacing.mdl,
					paddingHorizontal: theme.spacing.mdl
				}}>
					<Text style={[textStyles.h4, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
						{t('settings.contacts.addModal.title')}
					</Text>
					<QPIconButton icon="xmark" label={t('common.actions.close')} onPress={onClose} variant="soft" size={32} round />
				</View>

				{/* Search Input */}
				<View style={{ paddingHorizontal: theme.spacing.mdl, marginBottom: theme.spacing.mdl }}>
					<View style={{ flexDirection: 'row', borderRadius: theme.borderRadius.control, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.primary, backgroundColor: theme.colors.surface, alignItems: 'center', height: 50 }}>
						<View style={{ flex: 1 }}>
							{/* OJO (pre-existente): QPInput es TextInputProps y NO declara `disabled`
							    (RN usa `editable`) — el prop llega al TextInput y se ignora. */}
							<QPInput
								placeholder={t('settings.contacts.addModal.searchPlaceholder')}
								value={userSearch}
								onChangeText={setUserSearch}
								{...({ disabled: isSearching } as object)}
								autoCapitalize="none"
								prefixIconName="user"
								style={{
									borderTopRightRadius: 0,
									borderBottomRightRadius: 0,
									borderWidth: 0,
									marginVertical: 0,
									height: '100%',
								}}
							/>
						</View>
						<QPButton
							title=""
							onPress={handleSearch}
							disabled={isSearching}
							loading={isSearching}
							icon="magnifying-glass"
							accessibilityLabel={t('settings.contacts.addModal.searchPlaceholder')}
							style={{
								width: 50,
								height: '100%',
								borderRadius: 0,
								marginVertical: 0,
							}}
						/>
					</View>
				</View>

				{/* Search Results */}
				<View style={{ flex: 1, paddingHorizontal: theme.spacing.mdl }}>
					{searchResults.length > 0 ? (
						<FlashList
							data={searchResults}
							keyExtractor={(item) => item.uuid}
							showsVerticalScrollIndicator={false}
							{...({ estimatedItemSize: 80 } as object)}
							renderItem={({ item }) => (
								<View style={{
									...surfaceCard(theme),
									padding: theme.spacing.md,
									marginBottom: theme.spacing.sm,
									flexDirection: 'row',
									alignItems: 'center',
									gap: 12
								}}>
									<QPAvatar user={item} size={48} isOnline={isUserOnline(item.uuid)} />
									<View style={{ flex: 1 }}>
										<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
											{displayFullName(item)}
										</Text>
										<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>
											@{item.username}
										</Text>
									</View>
									<QPPressable
										onPress={() => handleAddContact(item)}
										style={{
											backgroundColor: theme.colors.primary,
											borderRadius: theme.borderRadius.control,
											borderCurve: 'continuous',
											paddingHorizontal: theme.spacing.smd,
											paddingVertical: 6,
										}}
										accessibilityRole="button"
									>
										<Text style={[textStyles.h6, { color: theme.colors.buttonText, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('settings.contacts.addModal.addButton')}</Text>
									</QPPressable>
								</View>
							)}
						/>
					) : userSearch.trim() && !isSearching ? (
						<QPEmptyState variant="plain" icon="user-slash" title={t('settings.contacts.addModal.noUsersFound')} body={t('settings.contacts.addModal.tryAnotherName')} />
					) : (
						<QPEmptyState variant="plain" icon="magnifying-glass" title={t('settings.contacts.addModal.searchHint')} />
					)}
				</View>
			</View>
		</Modal>
	)
}

export default AddContactModal
