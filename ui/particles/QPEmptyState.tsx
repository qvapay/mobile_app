import { StyleSheet, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../theme/ThemeContext'
import { scaleType, surfaceCard, useTextStyles } from '../../theme/themeUtils'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'
import QPButton from './QPButton'

type QPEmptyStateProps = {
	/** Icono de línea, atenuado, sin círculo detrás. */
	icon?: IconName
	title: string
	body?: string
	/** Acción bajo el texto (un QPButton pequeño, un enlace). */
	action?: ReactNode
	/** La acción ocupa todo el ancho (un botón principal de pantalla de permiso). */
	stretchAction?: boolean
	/** Error de carga: añade «Reintentar» que llama a esto. */
	onRetry?: () => void
	/** `card` = dentro de una tarjeta propia; `plain` = suelto en la pantalla o en una lista. */
	variant?: 'card' | 'plain'
	style?: StyleProp<ViewStyle>
	testID?: string
}

/**
 * Vacío o error de carga (EmptyState de `/brand/design`): icono de línea de 28 px atenuado,
 * título corto, una frase y, si hay algo que hacer, la acción. Sin ilustraciones, sin emojis y
 * sin círculos de color detrás del icono.
 */
const QPEmptyState = ({ icon = 'inbox', title, body, action, stretchAction = false, onRetry, variant = 'plain', style, testID }: QPEmptyStateProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	return (
		<View style={[styles.box, { paddingVertical: theme.spacing.xl, paddingHorizontal: theme.spacing.md, gap: theme.spacing.sm }, variant === 'card' && surfaceCard(theme), style]} testID={testID}>
			<QPIcon name={icon} size={28} color={theme.colors.tertiaryText} />
			<Text style={[textStyles.h6, styles.center, { color: theme.colors.primaryText }]}>{title}</Text>
			{body ? <Text style={[textStyles.caption, styles.center, styles.body, { lineHeight: scaleType(theme, 20) }]}>{body}</Text> : null}
			{onRetry ? <QPButton title={t('common.actions.retry')} onPress={onRetry} size="sm" style={styles.retry} /> : null}
			{action ? <View style={[{ marginTop: theme.spacing.sm }, stretchAction && styles.stretch]}>{action}</View> : null}
		</View>
	)
}

const styles = StyleSheet.create({
	box: { alignItems: 'center', justifyContent: 'center' },
	center: { textAlign: 'center' },
	body: { maxWidth: 320 },
	stretch: { alignSelf: 'stretch' },
	retry: { width: 'auto', alignSelf: 'center', marginTop: 8, paddingHorizontal: 20 },
})

export default QPEmptyState
