import { StyleSheet, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import { scaleType, tint, toneInk, useTextStyles } from '../../theme/themeUtils'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'
import QPPressable from './QPPressable'

/** `neutral` = nota gris que no alarma (irreversible, destinatario nuevo, no custodial). */
export type NoticeTone = 'info' | 'neutral' | 'success' | 'warning' | 'danger'

type QPNoticeProps = {
	tone?: NoticeTone
	/** Frase corta en seminegrita (opcional). */
	title?: string
	/** El detalle: texto o nodos (un enlace, una dirección en línea). */
	children?: ReactNode
	/** Otro icono, o `null` para ninguno. Por defecto, el de su tono (como la web). */
	icon?: IconName | null
	/** Botón o enlace a la derecha. */
	action?: ReactNode
	/** Toda la caja tocable (abre el detalle del aviso). */
	onPress?: () => void
	/** `sm` = compacto, dentro de un formulario o una hoja. */
	size?: 'sm' | 'md'
	style?: StyleProp<ViewStyle>
	testID?: string
}

const TONE_ICON: Record<NoticeTone, IconName> = {
	info: 'circle-info',
	neutral: 'circle-info',
	success: 'circle-check',
	warning: 'triangle-exclamation',
	danger: 'circle-xmark',
}

/**
 * Aviso dentro de una pantalla (Notice de `/brand/design`): un mensaje que hay que leer antes
 * de seguir. Tinte del tono de fondo, anillo suave, radio 8, icono de línea del tono. Info va
 * en el morado de marca (como la web), no en azul.
 */
const QPNotice = ({ tone = 'info', title, children, icon, action, onPress, size = 'md', style, testID }: QPNoticeProps) => {

	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const key = tone === 'info' ? 'primary' : tone
	const ink = tone === 'neutral' ? theme.colors.secondaryText : toneInk(theme, key)
	const glyph = icon === undefined ? TONE_ICON[tone] : icon
	const sm = size === 'sm'
	const fontSize = sm ? theme.typography.fontSize.xs : theme.typography.fontSize.sm

	const box = [
		styles.box,
		{
			gap: sm ? theme.spacing.sm : theme.spacing.smd,
			paddingHorizontal: sm ? theme.spacing.smd : theme.spacing.md,
			paddingVertical: sm ? theme.spacing.sm : theme.spacing.smd,
			borderRadius: theme.borderRadius.control,
			backgroundColor: tone === 'neutral' ? theme.colors.elevation : tint(theme, key),
			borderColor: tone === 'neutral' ? 'transparent' : tint(theme, key, 'ring'),
		},
		style,
	]

	const inner = (
		<>
			{glyph ? <QPIcon name={glyph} size={sm ? 16 : 18} color={ink} style={!sm && styles.iconOffset} /> : null}
			<View style={styles.texts}>
				{title ? <Text style={[textStyles.h6, { color: ink, fontSize, fontFamily: theme.typography.fontFamily.semiBold }]}>{title}</Text> : null}
				{typeof children === 'string'
					? <Text style={[textStyles.body, { color: ink, fontSize, lineHeight: scaleType(theme, sm ? 17 : 20) }, title ? styles.afterTitle : null]}>{children}</Text>
					: children}
			</View>
			{action ? <View style={styles.action}>{action}</View> : null}
		</>
	)

	if (onPress) {
		return <QPPressable variant="opacity" onPress={onPress} style={box} accessibilityRole="button" testID={testID}>{inner}</QPPressable>
	}
	return <View style={box} accessibilityRole={tone === 'danger' ? 'alert' : undefined} testID={testID}>{inner}</View>
}

const styles = StyleSheet.create({
	box: { flexDirection: 'row', alignItems: 'flex-start', borderWidth: 1 },
	iconOffset: { marginTop: 1 },
	texts: { flex: 1, minWidth: 0 },
	afterTitle: { marginTop: 2 },
	action: { alignSelf: 'center' },
})

export default QPNotice
