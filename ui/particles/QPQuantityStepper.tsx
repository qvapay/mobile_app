import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../theme/ThemeContext'
import QPIcon from './QPIcon'
import QPPressable from './QPPressable'

type Props = {
	value: number
	onChange: (value: number) => void
	min?: number
	max?: number
	/** Al bajar del mínimo, el «−» se vuelve papelera y llama a esto. */
	onRemove?: () => void
	disabled?: boolean
	size?: 'sm' | 'md'
	testID?: string
}

/** Selector de cantidad: − número +, contorno de control (radio 8), cifras tabulares. */
const QPQuantityStepper = ({ value, onChange, min = 1, max = 99, onRemove, disabled = false, size = 'md', testID }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const height = size === 'sm' ? theme.controlHeight.sm : theme.controlHeight.md
	const atMin = value <= min
	const removes = atMin && !!onRemove
	const canDec = !disabled && (!atMin || removes)
	const canInc = !disabled && value < max
	const button = (enabled: boolean) => [styles.button, { width: height, height, opacity: enabled ? 1 : 0.35 }]
	return (
		<View style={[styles.row, { height, borderRadius: theme.borderRadius.control, borderColor: theme.colors.lineStrong }]} testID={testID}>
			<QPPressable variant="opacity" disabled={!canDec} onPress={() => (removes ? onRemove?.() : onChange(value - 1))} style={button(canDec)} accessibilityRole="button" accessibilityLabel={removes ? t('common.actions.delete') : '−'} testID={testID ? `${testID}-dec` : undefined}>
				<QPIcon name={removes ? 'trash' : 'minus'} size={14} color={removes ? theme.colors.dangerText : theme.colors.primaryText} />
			</QPPressable>
			<Text style={[styles.value, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.semiBold }]}>{value}</Text>
			<QPPressable variant="opacity" disabled={!canInc} onPress={() => onChange(value + 1)} style={button(canInc)} accessibilityRole="button" accessibilityLabel="+" testID={testID ? `${testID}-inc` : undefined}>
				<QPIcon name="plus" size={14} color={theme.colors.primaryText} />
			</QPPressable>
		</View>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, alignSelf: 'flex-start' },
	button: { alignItems: 'center', justifyContent: 'center' },
	value: { minWidth: 28, textAlign: 'center', fontVariant: ['tabular-nums'] },
})

export default QPQuantityStepper
