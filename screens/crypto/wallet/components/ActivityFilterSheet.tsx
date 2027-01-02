import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { useTextStyles } from '../../../../theme/themeUtils'

// Wallet
import { DUST_OPTIONS } from '../../../../wallet/activityFilter'
import type { ActivityType } from '../../../../wallet/activityFilter'
import { formatUsd } from '../walletFormat'

// UI
import QPSheet from '../../../../ui/QPSheet'
import QPButton from '../../../../ui/particles/QPButton'
import QPChip from '../../../../ui/particles/QPChip'

type Props = {
	visible: boolean
	onClose: () => void
	/** Tipos que puede tener este activo; vacío = no se ofrece elegir. */
	types: readonly ActivityType[]
	hiddenTypes: readonly ActivityType[]
	onToggleType: (type: ActivityType) => void
	/** Importe (USD) bajo el que se esconde una entrada; 0 = no se esconde ninguna. */
	minUsd: number
	onMinUsd: (usd: number) => void
	onReset: () => void
	canReset: boolean
}

/** Filtros de la actividad: se aplican al tocarlos y quedan guardados para todas las monedas. */
const ActivityFilterSheet = ({ visible, onClose, types, hiddenTypes, onToggleType, minUsd, onMinUsd, onReset, canReset }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	return (
		<QPSheet visible={visible} title={t('crypto.wallet.asset.filters.title')} onClose={onClose}>
			<View style={styles.body}>
				{types.length > 0 && (
					<View style={styles.group}>
						<Text style={textStyles.h5}>{t('crypto.wallet.asset.filters.types')}</Text>
						<View style={styles.chips}>
							{types.map(type => (
								<QPChip key={type} size="md" label={t(`crypto.wallet.asset.filters.type.${type}`)} selected={!hiddenTypes.includes(type)} onPress={() => onToggleType(type)} testID={`activity-type-${type}`} />
							))}
						</View>
					</View>
				)}
				<View style={styles.group}>
					<Text style={textStyles.h5}>{t('crypto.wallet.manage.hideDust')}</Text>
					<Text style={textStyles.caption}>{t('crypto.wallet.asset.filters.dustHint')}</Text>
					<View style={styles.chips}>
						<QPChip size="md" label={t('crypto.wallet.asset.filters.dustOff')} selected={minUsd === 0} onPress={() => onMinUsd(0)} testID="activity-dust-off" />
						{DUST_OPTIONS.map(usd => (
							<QPChip key={usd} size="md" label={`< ${formatUsd(usd)}`} selected={minUsd === usd} onPress={() => onMinUsd(usd)} testID={`activity-dust-${usd}`} />
						))}
					</View>
				</View>
				<View style={styles.actions}>
					<QPButton title={t('crypto.wallet.asset.filters.done')} onPress={onClose} testID="activity-filters-done" />
					<QPButton variant="ghost" title={t('crypto.wallet.asset.filters.reset')} onPress={onReset} disabled={!canReset} testID="activity-filters-reset" />
				</View>
			</View>
		</QPSheet>
	)
}

const styles = StyleSheet.create({
	body: { gap: 24, paddingTop: 8 },
	group: { gap: 8 },
	chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
	actions: { gap: 4 },
})

export default ActivityFilterSheet
