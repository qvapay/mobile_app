import { StyleSheet, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import { scaleType, tint, toneInk, useTextStyles } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'

type QPResultHeroProps = {
	icon: IconName
	/** Un nodo propio en lugar del glifo (FaceIDIcon), dentro del mismo círculo. */
	iconNode?: ReactNode
	tone?: Tone
	title: string
	body?: string
	/** El importe o la cifra (un QPFitText, un QPBalance). */
	figure?: ReactNode
	/** Lo de debajo (hash con copiar, fila de estado). */
	children?: ReactNode
	style?: StyleProp<ViewStyle>
	testID?: string
}

/**
 * Cabecera de un resultado (enviado, cobrado, verificado, activado): icono de línea en un
 * círculo de 64 con el tinte del tono, título h3, cifra y una frase. Un círculo, un tamaño: los
 * de 80–100 px con anillos y halos eran ruido.
 */
const QPResultHero = ({ icon, iconNode, tone = 'success', title, body, figure, children, style, testID }: QPResultHeroProps) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return (
		<View style={[styles.wrap, { gap: theme.spacing.sm }, style]} testID={testID}>
			<View style={[styles.circle, { backgroundColor: tint(theme, tone), marginBottom: theme.spacing.sm }]}>
				{iconNode ?? <QPIcon name={icon} size={28} color={toneInk(theme, tone)} />}
			</View>
			<Text style={[textStyles.h3, styles.center, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{title}</Text>
			{figure}
			{body ? <Text style={[textStyles.body, styles.center, styles.body, { color: theme.colors.secondaryText, lineHeight: scaleType(theme, 21) }]}>{body}</Text> : null}
			{children}
		</View>
	)
}

const styles = StyleSheet.create({
	wrap: { alignItems: 'center' },
	circle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
	center: { textAlign: 'center' },
	body: { maxWidth: 340 },
})

export default QPResultHero
