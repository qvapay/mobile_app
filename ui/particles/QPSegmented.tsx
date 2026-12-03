import { StyleSheet, Text, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'
import QPPressable from './QPPressable'

export type SegmentOption<T extends string> = { value: T, label: string, icon?: IconName, badge?: number, testID?: string }

type QPSegmentedProps<T extends string> = {
	options: readonly SegmentOption<T>[]
	value: T
	onChange: (value: T) => void
	/**
	 * `pill` = conmutador de 2–4 opciones (pozo apagado, la elegida en superficie);
	 * `underline` = pestañas de contenido, con la elegida subrayada en el color de marca.
	 */
	variant?: 'pill' | 'underline'
	size?: 'sm' | 'md'
	style?: StyleProp<ViewStyle>
}

/**
 * Conmutador y pestañas de la web (Segmented / Tabs). En `pill` la opción elegida es una
 * tarjeta blanca (surface) sobre el pozo `elevation`, nunca un relleno de color: el color va
 * en los botones, no en la navegación.
 */
function QPSegmented<T extends string>({ options, value, onChange, variant = 'pill', size = 'md', style }: QPSegmentedProps<T>) {

	const { theme } = useTheme()
	const fontSize = size === 'sm' ? theme.typography.fontSize.xs : theme.typography.fontSize.sm

	if (variant === 'underline') {
		return (
			<View style={[styles.underlineRow, { borderBottomColor: theme.colors.line }, style]} accessibilityRole="tablist">
				{options.map(option => {
					const selected = option.value === value
					const ink = selected ? theme.colors.primaryText : theme.colors.secondaryText
					return (
						<QPPressable key={option.value} variant="opacity" onPress={() => onChange(option.value)} accessibilityRole="tab" accessibilityState={{ selected }} testID={option.testID} style={[styles.underlineTab, { borderBottomColor: selected ? theme.colors.primary : 'transparent' }]}>
							{option.icon ? <QPIcon name={option.icon} size={fontSize + 2} color={ink} /> : null}
							<Text style={{ color: ink, fontSize, fontFamily: selected ? theme.typography.fontFamily.semiBold : theme.typography.fontFamily.medium }} numberOfLines={1}>{option.label}</Text>
							{option.badge ? <Count n={option.badge} /> : null}
						</QPPressable>
					)
				})}
			</View>
		)
	}

	const height = size === 'sm' ? theme.controlHeight.sm : theme.controlHeight.md
	return (
		<View style={[styles.pillRow, { height, backgroundColor: theme.colors.elevation, borderRadius: theme.borderRadius.control + 2 }, style]} accessibilityRole="tablist">
			{options.map(option => {
				const selected = option.value === value
				const ink = selected ? theme.colors.primaryText : theme.colors.secondaryText
				return (
					<QPPressable
						key={option.value}
						variant="opacity"
						onPress={() => onChange(option.value)}
						accessibilityRole="tab"
						accessibilityState={{ selected }}
						testID={option.testID}
						style={[styles.pill, { borderRadius: theme.borderRadius.control }, selected && { backgroundColor: theme.isDark ? theme.colors.surface : '#FFFFFF', boxShadow: theme.isDark ? undefined : '0px 1px 2px rgba(15, 23, 42, 0.08)' }]}
					>
						{option.icon ? <QPIcon name={option.icon} size={fontSize + 2} color={ink} /> : null}
						<Text style={{ color: ink, fontSize, fontFamily: selected ? theme.typography.fontFamily.semiBold : theme.typography.fontFamily.medium }} numberOfLines={1}>{option.label}</Text>
						{option.badge ? <Count n={option.badge} /> : null}
					</QPPressable>
				)
			})}
		</View>
	)
}

const Count = ({ n }: { n: number }) => {
	const { theme } = useTheme()
	return (
		<View style={[styles.count, { backgroundColor: theme.colors.primary, borderRadius: theme.borderRadius.full }]}>
			<Text style={{ color: theme.colors.buttonText, fontSize: theme.typography.fontSize.xxs, fontFamily: theme.typography.fontFamily.medium }}>{n > 99 ? '99+' : n}</Text>
		</View>
	)
}

const styles = StyleSheet.create({
	pillRow: { flexDirection: 'row', padding: 3, gap: 2 },
	pill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
	underlineRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
	underlineTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderBottomWidth: 2, marginBottom: -StyleSheet.hairlineWidth },
	count: { minWidth: 18, height: 18, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
})

export default QPSegmented
