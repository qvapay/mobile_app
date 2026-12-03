import { useState, useEffect, useMemo } from 'react'
import type { ComponentProps, ComponentType } from 'react'
import { View, Text, Modal, FlatList } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, rowDivider } from '../../theme/themeUtils'

// Particles
import QPInput from '../../ui/particles/QPInput'
import QPButton from '../../ui/particles/QPButton'
import QPAvatar from '../../ui/particles/QPAvatar'
import QPPressable from '../../ui/particles/QPPressable'
import QPIconButton from '../../ui/particles/QPIconButton'
import QPEmptyState from '../../ui/particles/QPEmptyState'

// Icons
import QPIcon from '../../ui/particles/QPIcon'

// API
import { userApi } from '../../api/userApi'

// Notifications
import { toast } from 'sonner-native'
import { useOnlineStatus } from '../../hooks/OnlineStatusContext'

// Helpers
import { displayFullName } from '../../helpers/displayName'

// Tipos
import type { SendCarouselUser } from './sendQueries'

/**
 * QPInput extiende TextInputProps, que no declara `disabled` (React Native usa
 * `editable`). La pantalla lo pasa desde antes de la migración y el TextInput lo
 * ignora en runtime; el cast local conserva el prop tal cual, sin tocar el
 * componente compartido.
 */
const QPInputWithDisabled = QPInput as ComponentType<ComponentProps<typeof QPInput> & { disabled?: boolean }>

type SendUserSearchModalProps = {
	visible: boolean
	onClose: () => void
	carouselUsers: SendCarouselUser[]
	onSelect: (user: SendCarouselUser) => void
}

// Self-contained "send to" user search: live-filters the carousel + queries the API.
const SendUserSearchModal = ({ visible, onClose, carouselUsers, onSelect }: SendUserSearchModalProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const { trackUsers, untrackUsers, isUserOnline } = useOnlineStatus()
	const [userSearch, setUserSearch] = useState('')
	const [searchResults, setSearchResults] = useState<SendCarouselUser[]>([])
	const [isSearching, setIsSearching] = useState(false)

	// Track search results for online status
	useEffect(() => {
		const ids = searchResults.map(u => u.uuid).filter(Boolean)
		if (ids.length) trackUsers(ids)
		return () => { if (ids.length) untrackUsers(ids) }
	}, [searchResults, trackUsers, untrackUsers])

	// Live filter carousel users by search query
	const filteredCarouselUsers = useMemo(() => {
		const q = userSearch.trim().toLowerCase()
		if (!q) return carouselUsers
		return carouselUsers.filter((u) => {
			const name = (u.name || '').toLowerCase()
			const lastname = (u.lastname || '').toLowerCase()
			const username = (u.username || '').toLowerCase()
			return name.includes(q) || lastname.includes(q) || username.includes(q)
		})
	}, [carouselUsers, userSearch])

	const handleSearch = async () => {
		if (!userSearch.trim()) {
			setSearchResults([])
			return
		}
		try {
			setIsSearching(true)
			const result = await userApi.searchUser(userSearch)
			if (result.success) {
				// `searchUser` tipa el cuerpo como unknown: `POST /user/search` devuelve
				// la lista de perfiles que consume el carrusel
				setSearchResults((result.data as SendCarouselUser[] | null) || [])
			} else {
				setSearchResults([])
				toast.error(t('transactions.common.errorTitle'), { description: result.error })
			}
		} catch (err) {
			setSearchResults([])
			toast.error(t('transactions.common.errorTitle'), { description: (err as Error).message })
		} finally { setIsSearching(false) }
	}

	const handleSelect = (selectedUser: SendCarouselUser) => {
		onSelect(selectedUser)
		setUserSearch('')
		setSearchResults([])
	}

	// Merge: local filtered contacts first, then API results (no duplicates)
	const localUuids = new Set(filteredCarouselUsers.map(u => u.uuid))
	const apiOnly = searchResults.filter(u => !localUuids.has(u.uuid))
	const merged = [...filteredCarouselUsers, ...apiOnly]
	const hasQuery = userSearch.trim().length > 0

	return (
		<Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
			<View style={[containerStyles.subContainer, { flex: 1, backgroundColor: theme.colors.background, paddingTop: theme.spacing.mdl, paddingHorizontal: 0 }]}>

				{/* Modal Header */}
				<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.spacing.mdl, paddingHorizontal: theme.spacing.mdl }}>
					<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('transactions.userSearch.title')}</Text>
					<QPIconButton icon="xmark" label={t('common.actions.close')} onPress={onClose} variant="soft" size={32} round color={theme.colors.primaryText} />
				</View>

				{/* Search Input */}
				<View style={{ paddingHorizontal: theme.spacing.mdl, marginBottom: theme.spacing.mdl }}>
					<View style={{ flexDirection: 'row', borderRadius: theme.borderRadius.control, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.lineStrong, backgroundColor: theme.colors.surface, alignItems: 'center', height: theme.controlHeight.lg }}>
						<View style={{ flex: 1 }}>
							<QPInputWithDisabled
								placeholder={t('transactions.userSearch.placeholder')}
								value={userSearch}
								onChangeText={setUserSearch}
								disabled={isSearching}
								autoCapitalize="none"
								prefixIconName="user"
								style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0, borderWidth: 0, marginVertical: 0, height: '100%' }}
							/>
						</View>
						<QPButton
							title=""
							onPress={handleSearch}
							disabled={isSearching}
							loading={isSearching}
							icon="magnifying-glass"
							size="lg"
							accessibilityLabel={t('common.actions.search')}
							style={{ width: theme.controlHeight.lg, height: '100%', borderRadius: 0, marginVertical: 0 }}
						/>
					</View>
				</View>

				{/* Search Results / Contacts list */}
				<View style={{ flex: 1, paddingHorizontal: theme.spacing.mdl }}>
					{merged.length > 0 ? (
						<FlatList
							data={merged}
							keyExtractor={(item) => item.uuid}
							showsVerticalScrollIndicator={false}
							renderItem={({ item, index }) => {
								// Filas de UNA tarjeta agrupada: esquinas solo arriba y abajo, hairline entre filas
								const radius = theme.borderRadius.card
								const first = index === 0
								const last = index === merged.length - 1
								const light = !theme.isDark
								return (
									<QPPressable
										variant="opacity"
										onPress={() => handleSelect(item)}
										accessibilityRole="button"
										style={[
											{
												flexDirection: 'row',
												alignItems: 'center',
												gap: theme.spacing.smd,
												padding: theme.spacing.md,
												backgroundColor: theme.colors.surface,
											},
											light && { borderLeftWidth: 1, borderRightWidth: 1, borderColor: theme.colors.line },
											first && { borderTopLeftRadius: radius, borderTopRightRadius: radius, ...(light && { borderTopWidth: 1 }) },
											last ? { borderBottomLeftRadius: radius, borderBottomRightRadius: radius, ...(light && { borderBottomWidth: 1 }) } : rowDivider(theme),
										]}
									>
										<QPAvatar user={item} size={48} isOnline={isUserOnline(item.uuid)} />
										<View style={{ flex: 1 }}>
											<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
												{displayFullName(item)}
											</Text>
											<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>
												@{item.username}
											</Text>
										</View>
										<QPIcon name="chevron-right" size={16} color={theme.colors.tertiaryText} />
									</QPPressable>
								)
							}}
						/>
					) : hasQuery && !isSearching ? (
						<QPEmptyState icon="user-slash" title={t('transactions.userSearch.noResults')} body={t('transactions.userSearch.tryAnother')} style={{ flex: 1 }} />
					) : (
						<QPEmptyState icon="magnifying-glass" title={t('transactions.userSearch.hint')} style={{ flex: 1 }} />
					)}
				</View>
			</View>
		</Modal>
	)
}

export default SendUserSearchModal
