import { useState, useCallback, useLayoutEffect, useMemo, useReducer, useRef } from 'react'
import type { ReactElement } from 'react'
import { View, Text, ActivityIndicator, Pressable, Platform, useWindowDimensions } from 'react-native'
import type { RefreshControlProps } from 'react-native'
import { useTranslation } from 'react-i18next'
import { FlashList } from '@shopify/flash-list'
import type { FlashListProps } from '@shopify/flash-list'
import type { ComponentType } from 'react'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Contexts
import { useTheme } from '../../theme/ThemeContext'
import { useTextStyles, createContainerStyles } from '../../theme/themeUtils'

// Data
import useTransactionsList from './useTransactionsList'
import { groupTransactionsByDay } from './transactionsGrouping'
import type { TransactionListItem } from './transactionsGrouping'

// UI
import QPTransaction from '../../ui/particles/QPTransaction'
import QPInput from '../../ui/particles/QPInput'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import TransactionFilterModal from './TransactionFilterModal'

// Pull-to-refresh
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'

// Icons
import QPIcon from '../../ui/particles/QPIcon'

// Tipos
import type { TransactionsFilters } from './transactionsQueries'
import type { RootStackParamList } from '../../types/navigation'

/** Rango ISO que produce un preset de periodo del modal. */
type PeriodRange = { date_from: string, date_to: string }

/**
 * Borrador del modal de filtros: los mismos query params planos que viajan a la
 * query, más el índice del preset de periodo seleccionado.
 */
type DraftState = { filters: TransactionsFilters, period: number | null }

/** Acciones del borrador (una por gesto del modal). */
type DraftAction =
	| { type: 'seed', filters: TransactionsFilters, period: number | null }
	| { type: 'updateFilter', key: string, value: string | undefined }
	| { type: 'setPeriod', idx: number, range: PeriodRange }
	| { type: 'clearPeriod' }
	| { type: 'clearAll' }

// The filter-modal draft (pending filters + selected period preset) is one unit
const initialDraft: DraftState = { filters: {}, period: null }

function draftReducer(state: DraftState, action: DraftAction): DraftState {
	switch (action.type) {
		case 'seed':
			return { filters: { ...action.filters }, period: action.period }
		case 'updateFilter': {
			const next = { ...state.filters }
			if (action.value === undefined || action.value === null || action.value === '') { delete next[action.key] }
			else { next[action.key] = action.value }
			return { ...state, filters: next }
		}
		case 'setPeriod':
			return { filters: { ...state.filters, date_from: action.range.date_from, date_to: action.range.date_to }, period: action.idx }
		case 'clearPeriod': {
			const next = { ...state.filters }
			delete next.date_from
			delete next.date_to
			return { period: null, filters: next }
		}
		case 'clearAll':
			return { filters: {}, period: null }
		default:
			return state
	}
}

/**
 * FlashList 2 ya no declara `estimatedItemSize` (mide sola), pero la pantalla lo
 * sigue pasando desde la v1 y la lista lo ignora. Cast local para conservar el
 * prop sin tocar el runtime.
 */
const TransactionsFlashList = FlashList as ComponentType<FlashListProps<TransactionListItem> & { estimatedItemSize?: number }>

type Props = NativeStackScreenProps<RootStackParamList, 'Transactions'>

/**
 * Full transaction history with search, filters and infinite scroll (FlashList).
 * Pages through `GET /transaction` (20 per page); accepts `route.params.showSearch`
 * to open with the search bar already visible.
 *
 * Los datos viven en React Query (`useTransactionsList`): cada juego de filtros
 * es su propia query infinita, la primera página sin filtrar se persiste en
 * disco para el arranque en frío, y aplicar filtros o buscar es simplemente
 * cambiar el estado `filters` — la query nueva arranca sola.
 *
 * Header search/filter buttons use iOS native `unstable_headerRightItems`
 * (SF Symbols, liquid-glass) with a `headerRight` fallback on Android.
 * The filter modal edits a draft that only takes effect on "Aplicar".
 */
const Transactions = ({ navigation, route }: Props) => {

	// Applied filter state
	const [filters, setFilters] = useState<TransactionsFilters>({})
	const [showFilters, setShowFilters] = useState(false)

	// Search state
	const [showSearch, setShowSearch] = useState(route?.params?.showSearch ?? false)
	const [searchText, setSearchText] = useState('')

	// Draft filter state (only applied on "Aplicar")
	const [draft, dispatchDraft] = useReducer(draftReducer, initialDraft)
	// Currently-applied period preset — only read when seeding the draft, never rendered
	const selectedPeriodRef = useRef<number | null>(null)

	// Paginated history for the applied filters
	const { transactions, isPending, isFetchingNextPage, refreshing, onRefresh, loadMore } = useTransactionsList(filters)

	// Separadores por día (estilo Mercury): cada día es su propia tarjeta con
	// una fecha minúscula encima; las posiciones relativas al grupo hacen que
	// QPTransaction redondee las esquinas de cada bloque, no de la lista entera
	const listItems = useMemo(() => groupTransactionsByDay(transactions), [transactions])

	// Contexts
	const { t } = useTranslation()
	const { theme } = useTheme()
	// Memorizado: es dependencia de `renderItem` y un objeto nuevo por render lo invalidaría
	const textStyles = useTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const { height: windowHeight } = useWindowDimensions()

	// Check if any filters are active
	const hasActiveFilters = useMemo(() => Object.keys(filters).length > 0, [filters])

	// Open filter modal with current filters as draft
	const openFilters = useCallback(() => {
		dispatchDraft({ type: 'seed', filters, period: selectedPeriodRef.current })
		setShowFilters(true)
	}, [filters])

	// Toggle search
	const toggleSearch = useCallback(() => {
		// Los otros setters van FUERA del updater: React puede invocarlo más de
		// una vez, y un updater debe limitarse a calcular el siguiente estado
		if (showSearch && searchText) {
			// Closing search — clear search text and drop the search filter
			setSearchText('')
			setFilters(current => {
				const next = { ...current }
				delete next.search
				return next
			})
		}
		setShowSearch(prev => !prev)
	}, [showSearch, searchText])

	// Header buttons (search + filter)
	useLayoutEffect(() => {
		const filterColor = hasActiveFilters ? theme.colors.primaryInk : theme.colors.primaryText
		const searchColor = showSearch ? theme.colors.primaryInk : theme.colors.primaryText
		navigation.setOptions({
			// Android fallback
			headerRight: () => (
				<View style={[containerStyles.headerRight, { gap: theme.spacing.mdl }]}>
					<Pressable onPress={toggleSearch} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.actions.search')}>
						<QPIcon name="magnifying-glass" size={18} color={searchColor} />
					</Pressable>
					<Pressable onPress={openFilters} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('transactions.filters.title')}>
						<QPIcon name="filter" size={18} color={filterColor} />
					</Pressable>
				</View>
			),
			// iOS native header items
			...(Platform.OS === 'ios' && {
				unstable_headerRightItems: () => [
					{
						type: 'button',
						label: t('common.actions.search'),
						icon: { type: 'sfSymbol', name: 'magnifyingglass' },
						tintColor: showSearch ? theme.colors.primary : undefined,
						onPress: toggleSearch,
					},
					{
						type: 'button',
						label: t('transactions.filters.title'),
						icon: { type: 'sfSymbol', name: 'line.3.horizontal.decrease' },
						tintColor: hasActiveFilters ? theme.colors.primary : undefined,
						onPress: openFilters,
					},
				],
			}),
		})
	}, [hasActiveFilters, showSearch, theme, navigation, containerStyles.headerRight, openFilters, toggleSearch, t])

	// Apply filters from modal — cambiar `filters` cambia de query; no hay nada
	// más que resetear (cursores y lista los gestiona React Query)
	const applyFilters = () => {
		setFilters(draft.filters)
		selectedPeriodRef.current = draft.period
		setShowFilters(false)
	}

	// Clear all draft filters
	const clearFilters = () => {
		dispatchDraft({ type: 'clearAll' })
	}

	// Estable a propósito: las celdas de FlashList solo se saltan el redibujado si
	// `renderItem` es la misma función (la pantalla se redibuja al buscar, filtrar y con el SSE)
	const renderItem = useCallback(({ item }: { item: TransactionListItem }) => (
		item.type === 'header'
			? <Text style={[textStyles.h7, { color: theme.colors.secondaryText, marginTop: theme.spacing.sm, marginBottom: theme.spacing.sm, marginLeft: theme.spacing.xs }]}>{item.label}</Text>
			: <QPTransaction transaction={item.transaction} navigation={navigation} index={item.groupIndex} totalItems={item.groupSize} />
	), [textStyles, theme, navigation])

	// Footer loader (next page in flight)
	const renderFooter = () => {
		if (!isFetchingNextPage) return null
		return (
			<View style={{ paddingVertical: theme.spacing.mdl, alignItems: 'center' }}>
				<ActivityIndicator size="small" color={theme.colors.primary} />
			</View>
		)
	}

	// Handle search submit
	const handleSearch = useCallback((text: string) => {
		const term = text.trim()
		setFilters(current => {
			const next = { ...current }
			if (term) { next.search = term }
			else { delete next.search }
			return next
		})
	}, [])

	return (
		<View style={containerStyles.subContainer}>
			{showSearch && (
				<View style={{ paddingHorizontal: 0, paddingBottom: theme.spacing.sm }}>
					<QPInput
						placeholder={t('transactions.list.searchPlaceholder')}
						value={searchText}
						onChangeText={setSearchText}
						onSubmitEditing={() => handleSearch(searchText)}
						returnKeyType="search"
						autoCapitalize="none"
						autoCorrect={false}
						autoFocus={true}
						prefixIconName="magnifying-glass"
						style={{ marginVertical: 0 }}
					/>
				</View>
			)}
			{/* `createHiddenRefreshControl` declara `ReactElement` (props `unknown`) y la
			    lista pide `ReactElement<RefreshControlProps>` — mismo cast que Home */}
			<TransactionsFlashList
				data={listItems}
				getItemType={(item) => item.type}
				renderItem={renderItem}
				keyExtractor={(item) => (item.type === 'header' ? item.key : item.transaction.uuid)}
				ListEmptyComponent={!isPending ? <QPEmptyState icon="receipt" title={t('transactions.list.empty')} /> : null}
				ListFooterComponent={renderFooter}
				onEndReached={loadMore}
				onEndReachedThreshold={0.3}
				refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
				showsVerticalScrollIndicator={false}
				estimatedItemSize={70}
			/>

			<TransactionFilterModal
				visible={showFilters}
				draftFilters={draft.filters}
				draftPeriod={draft.period}
				onUpdateDraft={(key, value) => dispatchDraft({ type: 'updateFilter', key, value })}
				onSetPeriod={(idx, range) => dispatchDraft({ type: 'setPeriod', idx, range })}
				onClearPeriod={() => dispatchDraft({ type: 'clearPeriod' })}
				onClear={clearFilters}
				onApply={applyFilters}
				onClose={() => setShowFilters(false)}
				theme={theme}
				textStyles={textStyles}
				windowHeight={windowHeight}
			/>
		</View>
	)
}

export default Transactions
