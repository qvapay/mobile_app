import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../theme/ThemeContext'
import { scaleType, tint, toneInk, useContainerStyles, useTextStyles } from '../theme/themeUtils'
import type { Tone } from '../theme/themeUtils'
import QPIcon from './particles/QPIcon'
import QPIconButton from './particles/QPIconButton'
import { useTranslation } from 'react-i18next'
import type { IconName } from './icons/map'
import QPModalCard from './QPModalCard'
import { useModalGate } from './useModalGate'

export type QPDialogProps = {
	visible: boolean
	onClose: () => void
	/** Icono de línea en un círculo de 48 con el tinte de `tone`. */
	icon?: IconName
	/** Un nodo propio en el círculo del icono (FaceIDIcon, el logo de una moneda). */
	iconNode?: ReactNode
	tone?: Tone
	title?: string
	/** Una o dos frases bajo el título. Para algo más, `children`. */
	body?: string
	children?: ReactNode
	/** Pie: los botones, el principal ancho. Van en columna salvo que `actionsRow`. */
	actions?: ReactNode
	actionsRow?: boolean
	/** Aspa arriba a la derecha (diálogos de elegir, sin acción al pie). */
	showClose?: boolean
	/**
	 * Cuando el modal TERMINÓ de irse (en iOS, `onDismiss` nativo). Para presentar otra cosa nativa
	 * justo después (hoja de compartir, otro modal) sin el «already presenting» de iOS.
	 */
	onDismissed?: () => void
	/** Mientras algo está en vuelo, ni el fondo ni el atrás cierran. */
	dismissable?: boolean
	/** Alineación del título y el cuerpo (centrado por defecto, como la web). */
	align?: 'center' | 'left'
	style?: StyleProp<ViewStyle>
	testID?: string
}

/**
 * EL modal centrado de la app (Dialog de `/brand/design`): velo, tarjeta de radio 16 con
 * `shadow.modal`, icono opcional, título h4, cuerpo y acciones al pie. Pasa SIEMPRE por
 * `useModalGate`: cerrar por código a los pocos ms de abrir (Face ID, un 2xx rápido) no deja
 * el modal zombi de iOS. El contenido se monta de nuevo en cada apertura (`key`).
 */
const QPDialog = ({ visible, onClose, onDismissed, icon, iconNode, tone = 'primary', title, body, children, actions, actionsRow = false, showClose = false, dismissable = true, align = 'center', style, testID }: QPDialogProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const gate = useModalGate(visible)
	const close = () => { if (dismissable) { onClose() } }

	const onDismissedRef = useRef(onDismissed)
	useEffect(() => { onDismissedRef.current = onDismissed })
	// Android no tiene `onDismiss`: el Dialog se va en el mismo render que `visible` pasa a false
	const wasMounted = useRef(gate.mounted)
	useEffect(() => {
		if (wasMounted.current && !gate.mounted) { onDismissedRef.current?.() }
		wasMounted.current = gate.mounted
	}, [gate.mounted])

	if (!gate.mounted) { return null }

	const textAlign = align === 'center' ? 'center' as const : 'left' as const

	return (
		<Modal visible={gate.visible} onShow={gate.onShow} onDismiss={gate.onDismiss} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
			<Pressable style={containerStyles.modalOverlay} onPress={close} testID={testID ? `${testID}-backdrop` : undefined}>
				<QPModalCard style={style} testID={testID}>
					<View key={gate.generation} style={styles.content}>
						{showClose ? <QPIconButton icon="xmark" label={t('common.actions.close')} onPress={onClose} size={32} style={styles.close} /> : null}
						{(icon || iconNode) ? (
							<View style={[styles.icon, { backgroundColor: tint(theme, tone), alignSelf: align === 'center' ? 'center' : 'flex-start' }]}>
								{iconNode ?? (icon ? <QPIcon name={icon} size={22} color={toneInk(theme, tone)} /> : null)}
							</View>
						) : null}
						{title ? <Text style={[textStyles.h4, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, textAlign }]}>{title}</Text> : null}
						{body ? <Text style={[textStyles.body, { color: theme.colors.secondaryText, textAlign, lineHeight: scaleType(theme, 21), marginTop: title ? theme.spacing.sm : 0 }]}>{body}</Text> : null}
						{children ? <View style={{ marginTop: (title || body) ? theme.spacing.md : 0 }}>{children}</View> : null}
						{actions ? <View style={[actionsRow ? styles.row : styles.column, { marginTop: theme.spacing.lg }]}>{actions}</View> : null}
					</View>
				</QPModalCard>
			</Pressable>
		</Modal>
	)
}

const styles = StyleSheet.create({
	// Encoge dentro de una tarjeta con maxHeight: así un ScrollView de dentro hace scroll
	content: { flexShrink: 1 },
	close: { position: 'absolute', top: -8, right: -8, zIndex: 1 },
	icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
	column: { gap: 4 },
	row: { flexDirection: 'row', gap: 8 },
})

export default QPDialog
