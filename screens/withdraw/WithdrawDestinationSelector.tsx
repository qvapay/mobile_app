import { View, Text, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'

import QPIcon from '../../ui/particles/QPIcon'

import QPButton from '../../ui/particles/QPButton'
import QPPressable from '../../ui/particles/QPPressable'
import QPNotice from '../../ui/particles/QPNotice'
import QPIconButton from '../../ui/particles/QPIconButton'
import { tint } from '../../theme/themeUtils'

import type { WithdrawDestination } from './withdrawDestination'
import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles } from '../../theme/themeUtils'

type WithdrawDestinationSelectorProps = {
	destination: WithdrawDestination | null
	onSelect: (destination: WithdrawDestination | null) => void
	theme: Theme
	textStyles: TextStyles
}

/**
 * Destination gate for crypto withdrawals, mirroring the web wizard's
 * DestinationStep: the user must declare whether the funds go to their own
 * wallet or to a third party before the address fields appear. Picking
 * "Pago a terceros" swaps the cards for a blocking notice (we don't support
 * third-party payouts) with a CTA back to the personal-wallet path; picking
 * the personal wallet also shows the exchanges/third-party-systems warning.
 *
 * @param props
 * @param props.destination - Current selection.
 * @param props.onSelect - Receives 'personal', 'third_party' or null (dismiss the notice).
 * @param props.theme - Theme from useTheme (passed down like the other withdraw cards).
 * @param props.textStyles - Memoized text styles from the parent screen.
 */
const WithdrawDestinationSelector = ({ destination, onSelect, theme, textStyles }: WithdrawDestinationSelectorProps) => {

	const { t } = useTranslation()

	if (destination === 'third_party') {
		return (
			<View style={[styles.blockedCard, { backgroundColor: tint(theme, 'danger'), borderColor: tint(theme, 'danger', 'ring'), borderRadius: theme.borderRadius.card, padding: theme.spacing.mdl }]}>
				<QPIconButton icon="xmark" label={t('withdraw.destination.closeAccessibility')} onPress={() => onSelect(null)} size={32} style={styles.closeButton} />
				<QPIcon name="ban" size={28} color={theme.colors.dangerText} />
				<Text style={[textStyles.h5, { color: theme.colors.primaryText, marginTop: theme.spacing.smd, textAlign: 'center' }]}>{t('withdraw.destination.blockedTitle')}</Text>
				<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: theme.spacing.xs, textAlign: 'center' }]}>{t('withdraw.destination.blockedSubtitle')}</Text>
				<QPButton
					title={t('withdraw.destination.useMyWallet')}
					onPress={() => onSelect('personal')}
					style={{ marginTop: theme.spacing.md, width: '100%' }}
				/>
			</View>
		)
	}

	// `as const` fija `key` a la unión de destinos y `icon` a `IconName`
	// (ambos se pierden si se ensanchan a string)
	const options = [
		{ key: 'personal', icon: 'wallet', title: t('withdraw.destination.personalTitle'), subtitle: t('withdraw.destination.personalSubtitle') },
		{ key: 'third_party', icon: 'users', title: t('withdraw.destination.thirdPartyTitle'), subtitle: t('withdraw.destination.thirdPartySubtitle') },
	] as const

	return (
		<View style={styles.container}>
			<Text style={[textStyles.h5, { color: theme.colors.secondaryText, marginBottom: theme.spacing.sm }]}>{t('withdraw.destination.question')}</Text>
			{options.map(({ key, icon, title, subtitle }) => {
				const selected = destination === key
				return (
					<QPPressable
						key={key}
						onPress={() => onSelect(key)}
						accessibilityRole="radio"
						accessibilityState={{ selected }}
						style={[
							styles.optionCard,
							{ backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.card, padding: theme.spacing.md, marginBottom: theme.spacing.sm },
							selected
								? { borderWidth: 1.5, borderColor: theme.colors.primary }
								: !theme.isDark && { borderWidth: 1, borderColor: theme.colors.line },
						]}
					>
						<View style={[styles.iconCircle, { backgroundColor: tint(theme, 'primary') }]}>
							<QPIcon name={icon} size={16} color={theme.colors.primaryInk} />
						</View>
						<View style={styles.optionTexts}>
							<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>{title}</Text>
							<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: 2 }]}>{subtitle}</Text>
						</View>
					</QPPressable>
				)
			})}

			{destination === 'personal' && (
				<QPNotice tone="warning" size="sm">{t('withdraw.destination.exchangeWarning')}</QPNotice>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	container: {
		marginTop: 20,
	},
	optionCard: {
		flexDirection: 'row',
		alignItems: 'center',
	},
	iconCircle: {
		width: 36,
		height: 36,
		borderRadius: 18,
		justifyContent: 'center',
		alignItems: 'center',
	},
	optionTexts: {
		flex: 1,
		marginLeft: 12,
	},
	blockedCard: {
		marginTop: 20,
		borderWidth: 1,
		alignItems: 'center',
	},
	closeButton: {
		position: 'absolute',
		top: 8,
		right: 8,
		zIndex: 1,
	},
})

export default WithdrawDestinationSelector
