import { StyleSheet, Text, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import { tint, toneFill, toneInk } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import { statusTone } from '../../helpers/statusTone'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'

type QPBadgeProps = {
	label: string
	tone?: Tone
	/** `soft` = tinte + anillo (estados); `solid` = relleno (contadores, «Nuevo»). */
	variant?: 'soft' | 'solid'
	size?: 'sm' | 'md'
	/** Píldora (estado) en vez de esquina de 6 (etiqueta). */
	pill?: boolean
	icon?: IconName
	style?: StyleProp<ViewStyle>
	testID?: string
	accessibilityLabel?: string
}

/**
 * Insignia de la web: `ring-1 ring-inset font-medium`, tinte del tono, radio 6 (o píldora).
 * Un estado SIEMPRE con `QPStatusBadge` (una sola tabla de colores).
 */
export const QPBadge = ({ label, tone = 'neutral', variant = 'soft', size = 'md', pill = false, icon, style, testID, accessibilityLabel }: QPBadgeProps) => {
	const { theme } = useTheme()
	const solid = variant === 'solid'
	const ink = solid ? (tone === 'success' ? theme.colors.successFillText : tone === 'warning' ? theme.colors.almostBlack : theme.colors.buttonText) : toneInk(theme, tone)
	const fontSize = size === 'sm' ? theme.typography.fontSize.xxs : theme.typography.fontSize.xs
	return (
		<View
			testID={testID}
			accessible={!!accessibilityLabel}
			accessibilityLabel={accessibilityLabel}
			style={[
				styles.badge,
				{
					borderRadius: pill ? theme.borderRadius.full : theme.borderRadius.badge,
					paddingHorizontal: pill ? 10 : theme.spacing.sm,
					paddingVertical: size === 'sm' ? 1 : 3,
					backgroundColor: solid ? toneFill(theme, tone) : tint(theme, tone),
					borderColor: solid ? 'transparent' : tint(theme, tone, 'ring'),
				},
				style,
			]}
		>
			{icon ? <QPIcon name={icon} size={fontSize + 2} color={ink} /> : null}
			<Text style={{ color: ink, fontSize, fontFamily: theme.typography.fontFamily.medium }} numberOfLines={1}>{label}</Text>
		</View>
	)
}

/**
 * Insignia de estado: el tono sale de `helpers/statusTone` (la tabla de la web) y el texto lo
 * pone quien la usa, ya traducido. Un estado nunca se enseña con su nombre técnico.
 */
export const QPStatusBadge = ({ status, label, size = 'md', style, testID }: { status: string | null | undefined, label: string, size?: 'sm' | 'md', style?: StyleProp<ViewStyle>, testID?: string }) => (
	<QPBadge label={label} tone={statusTone(status)} size={size} pill style={style} testID={testID} />
)

const styles = StyleSheet.create({
	badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, borderWidth: 1 },
})

export default QPBadge
