import { View, Text, StyleSheet, ActivityIndicator } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPCard from '../../../ui/particles/QPCard'
import { QPStatusBadge } from '../../../ui/particles/QPBadge'

import { timeAgo } from '../../../helpers'

import type { Theme } from '../../../theme/ThemeContext'
import type { TextStyles } from '../../../theme/themeUtils'

/** Recarga tal como la sirve `GET /topup/history`. */
export type TopupHistoryItem = {
	id: string | number
	phoneNumber?: string
	amountCUP?: number
	status?: string
	createdAt?: string
}

type TopupHistoryProps = {
	items?: TopupHistoryItem[]
	loading?: boolean
	theme: Theme
	textStyles: TextStyles
}

// Estado backend → clave de etiqueta (resuelta con t() en render); el color lo pone
// `QPStatusBadge` desde `helpers/statusTone`. Cualquier estado desconocido cae en 'pending'.
const STATUS_LABEL_KEYS: Record<string, string> = {
	completed: 'common.status.completed',
	processing: 'topup.history.status.processing',
	pending: 'common.status.pending',
	failed: 'topup.history.status.failed',
}

// Oculta el medio del número: +5355123456 → +53 5•••••56
const maskPhone = (phone?: string) => {
	if (!phone) return ''
	const digits = String(phone).replace(/^\+53/, '')
	if (digits.length < 4) return phone
	return `+53 ${digits[0]}•••••${digits.slice(-2)}`
}

/**
 * Recent store-billed top-ups list: masked phone, CUP amount, relative date and
 * status pill. Rendered with .map (short list inside the screen's ScrollView —
 * a nested VirtualizedList would warn and add nothing here).
 */
const TopupHistory = ({ items = [], loading = false, theme, textStyles }: TopupHistoryProps) => {

	const { t } = useTranslation()

	if (!loading && items.length === 0) return null

	return (
		<View style={styles.section}>
			<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, marginBottom: theme.spacing.smd }]}>
				{t('topup.history.title')}
			</Text>

			{loading && items.length === 0 ? (
				<ActivityIndicator size="small" color={theme.colors.tertiaryText} />
			) : (
				<View style={styles.list}>
					{items.map((item) => {
						const status = STATUS_LABEL_KEYS[item.status as string] ? (item.status as string) : 'pending'
						return (
							<QPCard key={item.id} style={styles.row}>
								<View style={styles.grow}>
									<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
										{maskPhone(item.phoneNumber)}
									</Text>
									<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: theme.spacing.xs }]}>
										{item.createdAt ? timeAgo(item.createdAt) : ''}
									</Text>
								</View>
								<View style={styles.aside}>
									<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, fontVariant: ['tabular-nums'] }]}>
										${item.amountCUP} CUP
									</Text>
									<QPStatusBadge status={status} label={t(STATUS_LABEL_KEYS[status])} size="sm" />
								</View>
							</QPCard>
						)
					})}
				</View>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	section: {
		marginTop: 24,
	},
	list: { gap: 8 },
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
	},
	grow: { flex: 1 },
	aside: { alignItems: 'flex-end', gap: 4 },
})

export default TopupHistory
