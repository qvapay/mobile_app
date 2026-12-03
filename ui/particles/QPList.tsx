import { StyleSheet, Text, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import { scaleType, tint, toneInk, useTextStyles } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'

export type ListItem = string | { title: string, body?: string, icon?: IconName }

const normalize = (item: ListItem) => typeof item === 'string' ? { title: item } : item

/**
 * Lista de beneficios o de puntos: icono de línea del tono (un check por defecto) y el texto.
 * Sin viñetas «•» a mano ni emojis.
 */
export const QPBulletList = ({ items, icon = 'check', tone = 'success', color, textColor, style }: { items: readonly ListItem[], icon?: IconName, tone?: Tone, /** Color de marca en lugar del tono (sats). */ color?: string, /** Tinta del texto (dentro de un `QPNotice`, la del aviso). */ textColor?: string, style?: StyleProp<ViewStyle> }) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return (
		<View style={[{ gap: theme.spacing.smd }, style]}>
			{items.map((raw, index) => {
				const item = normalize(raw)
				return (
					<View key={index} style={styles.row}>
						<QPIcon name={item.icon ?? icon} size={16} color={color ?? toneInk(theme, tone)} style={styles.bulletIcon} />
						<View style={styles.texts}>
							<Text style={[textStyles.h6, { color: textColor ?? theme.colors.primaryText, lineHeight: scaleType(theme, 20) }, item.body ? { fontFamily: theme.typography.fontFamily.medium } : null]}>{item.title}</Text>
							{item.body ? <Text style={[textStyles.caption, { lineHeight: scaleType(theme, 18), marginTop: 2 }]}>{item.body}</Text> : null}
						</View>
					</View>
				)
			})}
		</View>
	)
}

/** Pasos numerados («cómo funciona»): número en un círculo tintado de 24 y el texto. */
export const QPStepList = ({ steps, tone = 'primary', style }: { steps: readonly ListItem[], tone?: Tone, style?: StyleProp<ViewStyle> }) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return (
		<View style={[{ gap: theme.spacing.md }, style]}>
			{steps.map((raw, index) => {
				const step = normalize(raw)
				return (
					<View key={index} style={styles.row}>
						<View style={[styles.number, { backgroundColor: tint(theme, tone) }]}>
							<Text style={{ color: toneInk(theme, tone), fontSize: theme.typography.fontSize.xs, fontFamily: theme.typography.fontFamily.semiBold, fontVariant: ['tabular-nums'] }}>{index + 1}</Text>
						</View>
						<View style={styles.texts}>
							<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, lineHeight: scaleType(theme, 20) }]}>{step.title}</Text>
							{step.body ? <Text style={[textStyles.caption, { lineHeight: scaleType(theme, 18), marginTop: 2 }]}>{step.body}</Text> : null}
						</View>
					</View>
				)
			})}
		</View>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
	bulletIcon: { marginTop: 2 },
	texts: { flex: 1 },
	number: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
})
