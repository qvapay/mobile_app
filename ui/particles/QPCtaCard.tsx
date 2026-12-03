import { StyleSheet, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'
import { surfaceCard, tint, toneInk, useTextStyles } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'
import QPPressable from './QPPressable'

type QPCtaCardProps = {
	icon: IconName
	tone?: Tone
	title: string
	body?: string
	/** Texto del enlace bajo el cuerpo («Completar ahora»). */
	cta?: string
	onPress: () => void
	/** Botón de descartar (aspa) a la derecha, en lugar del chevron. */
	onDismiss?: () => void
	dismissLabel?: string
	/** Icono de la derecha en lugar del chevron (p. ej. `arrow-up-right-from-square` si abre fuera). */
	trailingIcon?: IconName
	/** Algo más a la derecha (una insignia). */
	aside?: ReactNode
	style?: StyleProp<ViewStyle>
	testID?: string
}

/**
 * Tarjeta-invitación tocable entera: caja de icono de 40 con el tinte del tono, título,
 * una frase, el enlace y un chevron (o un aspa si se puede descartar). Es la forma de KYC,
 * push, ficha CIP, cupo SSN y similares: una sola.
 */
const QPCtaCard = ({ icon, tone = 'primary', title, body, cta, onPress, onDismiss, dismissLabel, trailingIcon = 'chevron-right', aside, style, testID }: QPCtaCardProps) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return (
		<QPPressable variant="opacity" onPress={onPress} style={[surfaceCard(theme), styles.card, { padding: theme.spacing.md, gap: theme.spacing.smd }, style]} accessibilityRole="button" testID={testID}>
			<View style={[styles.icon, { backgroundColor: tint(theme, tone), borderRadius: theme.borderRadius.control + 2 }]}>
				<QPIcon name={icon} size={20} color={toneInk(theme, tone)} />
			</View>
			<View style={styles.texts}>
				<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{title}</Text>
				{body ? <Text style={[textStyles.caption, styles.body]}>{body}</Text> : null}
				{cta ? <Text style={[textStyles.caption, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, marginTop: theme.spacing.xs }]}>{cta}</Text> : null}
			</View>
			{aside}
			{onDismiss
				? <QPPressable variant="opacity" onPress={onDismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel={dismissLabel} style={styles.dismiss}><QPIcon name="xmark" size={14} color={theme.colors.tertiaryText} /></QPPressable>
				: <QPIcon name={trailingIcon} size={14} color={theme.colors.tertiaryText} />}
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	card: { flexDirection: 'row', alignItems: 'center' },
	icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
	texts: { flex: 1 },
	body: { marginTop: 2 },
	dismiss: { alignSelf: 'flex-start' },
})

export default QPCtaCard
