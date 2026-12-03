import { View, Text, ScrollView, StyleSheet } from 'react-native'
import QPDialog from '../../ui/QPDialog'
import { useTranslation } from 'react-i18next'

import QPInput from '../../ui/particles/QPInput'
import QPChip from '../../ui/particles/QPChip'
import QPSplitButton from '../../ui/particles/QPSplitButton'
import { sanitizeAmountInput } from '../../helpers/amountInput'

import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles } from '../../theme/themeUtils'

// Status options for filter chips — i18n keys resolved in render (module
// constants would freeze the boot language)
const STATUS_OPTIONS = [
	{ labelKey: 'transactions.filters.statusOptions.paid', value: 'paid' },
	{ labelKey: 'transactions.filters.statusOptions.pending', value: 'pending' },
	{ labelKey: 'transactions.filters.statusOptions.processing', value: 'processing' },
	{ labelKey: 'transactions.filters.statusOptions.cancelled', value: 'cancelled' },
]

// Period preset helpers
const getStartOfDay = () => {
	const d = new Date()
	d.setHours(0, 0, 0, 0)
	return d.toISOString()
}

const getStartOfWeek = () => {
	const d = new Date()
	d.setDate(d.getDate() - d.getDay() + 1) // Monday
	d.setHours(0, 0, 0, 0)
	return d.toISOString()
}

const getStartOfMonth = () => {
	const d = new Date()
	d.setDate(1)
	d.setHours(0, 0, 0, 0)
	return d.toISOString()
}

const getStartOfLastMonth = () => {
	const d = new Date()
	d.setMonth(d.getMonth() - 1)
	d.setDate(1)
	d.setHours(0, 0, 0, 0)
	return d.toISOString()
}

const getEndOfLastMonth = () => {
	const d = new Date()
	d.setDate(0) // last day of previous month
	d.setHours(23, 59, 59, 999)
	return d.toISOString()
}

const PERIOD_OPTIONS = [
	{ labelKey: 'common.dates.today', getRange: () => ({ date_from: getStartOfDay(), date_to: new Date().toISOString() }) },
	{ labelKey: 'transactions.filters.periods.thisWeek', getRange: () => ({ date_from: getStartOfWeek(), date_to: new Date().toISOString() }) },
	{ labelKey: 'transactions.filters.periods.thisMonth', getRange: () => ({ date_from: getStartOfMonth(), date_to: new Date().toISOString() }) },
	{ labelKey: 'transactions.filters.periods.lastMonth', getRange: () => ({ date_from: getStartOfLastMonth(), date_to: getEndOfLastMonth() }) },
]

const SORT_FIELD_OPTIONS = [
	{ labelKey: 'transactions.filters.sortField.date', value: 'created_at' },
	{ labelKey: 'transactions.filters.sortField.amount', value: 'amount' },
]

const SORT_DIR_OPTIONS = [
	{ labelKey: 'transactions.filters.sortDir.desc', value: 'desc' },
	{ labelKey: 'transactions.filters.sortDir.asc', value: 'asc' },
]

/** Rango ISO que produce un preset de periodo. */
type PeriodRange = { date_from: string, date_to: string }

/**
 * Borrador de filtros del modal: los mismos query params planos de
 * `TransactionsFilters`, pero durante la edición una clave deseleccionada se
 * escribe como `undefined` antes de que el reducer del padre la borre.
 */
type DraftFilters = Partial<Record<string, string | undefined>>

type TransactionFilterModalProps = {
	visible: boolean
	draftFilters: DraftFilters
	/** Índice del preset de periodo seleccionado, o `null` si no hay ninguno. */
	draftPeriod: number | null
	/** `undefined` como valor = deseleccionar ese filtro. */
	onUpdateDraft: (key: string, value: string | undefined) => void
	onSetPeriod: (idx: number, range: PeriodRange) => void
	onClearPeriod: () => void
	onClear: () => void
	onApply: () => void
	onClose: () => void
	theme: Theme
	textStyles: TextStyles
	windowHeight: number
}

// Transaction filter modal — fully controlled by the parent's draft state.
const TransactionFilterModal = ({ visible, draftFilters, draftPeriod, onUpdateDraft, onSetPeriod, onClearPeriod, onClear, onApply, onClose, theme, textStyles, windowHeight }: TransactionFilterModalProps) => {

	const { t } = useTranslation()

	// "Limpiar" solo existe cuando hay algo que limpiar — el slot se abre y
	// cierra animado (mismo split-button del onboarding/registro).
	// Al deseleccionar, onUpdateDraft escribe `undefined`, así que no basta con
	// contar claves: hay que mirar los valores
	const hasActiveFilters = !!draftPeriod ||
		Object.values(draftFilters || {}).some((v) => v !== undefined && v !== null && v !== '')

	return (
	<QPDialog
		visible={visible}
		onClose={onClose}
		title={t('transactions.filters.title')}
		align="left"
		showClose
		style={{ maxHeight: windowHeight * 0.75 }}
		actions={
			// "Limpiar" aparece animado con el primer filtro
			<QPSplitButton
				title={t('transactions.filters.apply')}
				onPress={onApply}
				showBack={hasActiveFilters}
				onBack={onClear}
				backLabel={t('transactions.filters.clear')}
				backRatio={0.5}
				backColor={theme.colors.elevation}
				backTextColor={theme.colors.primaryText}
			/>
		}
	>
				<ScrollView showsVerticalScrollIndicator={false} bounces={false}>

					{/* Status */}
					<Text style={[textStyles.h6, styles.sectionLabel]}>{t('transactions.filters.sectionStatus')}</Text>
					<View style={styles.chipRow}>
						{STATUS_OPTIONS.map(opt => (
							<QPChip size="md"
								key={opt.value}
								label={t(opt.labelKey)}
								selected={draftFilters.status === opt.value}
								onPress={() => onUpdateDraft('status', draftFilters.status === opt.value ? undefined : opt.value)}
							/>
						))}
					</View>

					{/* Search */}
					<Text style={[textStyles.h6, styles.sectionLabel]}>{t('common.actions.search')}</Text>
					<QPInput
						placeholder={t('transactions.filters.searchPlaceholder')}
						value={draftFilters.search || ''}
						onChangeText={v => onUpdateDraft('search', v)}
						autoCapitalize="none"
						autoCorrect={false}
						prefixIconName="magnifying-glass"
						style={{ marginVertical: 0 }}
					/>

					{/* Period */}
					<Text style={[textStyles.h6, styles.sectionLabel]}>{t('transactions.filters.sectionPeriod')}</Text>
					<View style={styles.chipRow}>
						{PERIOD_OPTIONS.map((opt, idx) => (
							<QPChip size="md"
								key={opt.labelKey}
								label={t(opt.labelKey)}
								selected={draftPeriod === idx}
								onPress={() => {
									if (draftPeriod === idx) { onClearPeriod() }
									else { onSetPeriod(idx, opt.getRange()) }
								}}
							/>
						))}
					</View>

					{/* Amount Range */}
					<Text style={[textStyles.h6, styles.sectionLabel]}>{t('transactions.filters.sectionAmount')}</Text>
					<View style={styles.amountRow}>
						<View style={{ flex: 1 }}>
							<QPInput
								placeholder={t('transactions.filters.min')}
								value={draftFilters.min_amount || ''}
								onChangeText={v => onUpdateDraft('min_amount', sanitizeAmountInput(v))}
								keyboardType="decimal-pad"
								style={{ marginVertical: 0 }}
							/>
						</View>
						<Text style={[textStyles.caption, { marginHorizontal: 8 }]}>—</Text>
						<View style={{ flex: 1 }}>
							<QPInput
								placeholder={t('transactions.filters.max')}
								value={draftFilters.max_amount || ''}
								onChangeText={v => onUpdateDraft('max_amount', sanitizeAmountInput(v))}
								keyboardType="decimal-pad"
								style={{ marginVertical: 0 }}
							/>
						</View>
					</View>

					{/* Sort */}
					<Text style={[textStyles.h6, styles.sectionLabel]}>{t('transactions.filters.sectionSortBy')}</Text>
					<View style={styles.chipRow}>
						{SORT_FIELD_OPTIONS.map(opt => (
							<QPChip size="md"
								key={opt.value}
								label={t(opt.labelKey)}
								selected={draftFilters.orderBy === opt.value}
								onPress={() => onUpdateDraft('orderBy', draftFilters.orderBy === opt.value ? undefined : opt.value)}
							/>
						))}
					</View>

					<Text style={[textStyles.h6, styles.sectionLabel]}>{t('transactions.filters.sectionSortDir')}</Text>
					<View style={styles.chipRow}>
						{SORT_DIR_OPTIONS.map(opt => (
							<QPChip size="md"
								key={opt.value}
								label={t(opt.labelKey)}
								selected={draftFilters.order === opt.value}
								onPress={() => onUpdateDraft('order', draftFilters.order === opt.value ? undefined : opt.value)}
							/>
						))}
					</View>

				</ScrollView>
	</QPDialog>
	)
}

const styles = StyleSheet.create({
	sectionLabel: {
		marginTop: 16,
		marginBottom: 8,
	},
	chipRow: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		gap: 8,
	},
	amountRow: {
		flexDirection: 'row',
		alignItems: 'center',
	},
})

export default TransactionFilterModal
