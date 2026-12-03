import { StyleSheet, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../theme/ThemeContext'
import { monoFont, rowDivider, toneInk, useTextStyles } from '../../theme/themeUtils'
import type { Tone } from '../../theme/themeUtils'
import QPIcon from './QPIcon'
import type { IconName } from '../icons/map'
import QPPressable from './QPPressable'
import QPAddress from './QPAddress'

type QPKeyValueRowProps = {
	label: string
	/** Icono de línea delante de la etiqueta (datos de pago, red, método). */
	icon?: IconName
	/** El valor como texto; para algo más rico (insignia, avatar), `children`. */
	value?: string | number | null
	children?: ReactNode
	/** Pinta el valor como dirección (mono con extremos resaltados). */
	address?: boolean
	/** Valor en mono (hash, id) sin resaltado. */
	mono?: boolean
	/** Toque en la fila = copia este texto (o el valor si es `true`). */
	copy?: string | boolean
	/** Texto del aviso al copiar («Hash copiado»); por defecto el genérico. */
	copyMessage?: string
	/** Toque en la fila (abrir el explorador, el detalle): se pinta con chevron. Manda sobre `copy`. */
	onPress?: () => void
	/** Tinta del valor (importe en verde, aviso en ámbar…). */
	tone?: Tone
	/** Fila del total: línea encima, valor en seminegrita. */
	total?: boolean
	/** Etiqueta en tinta principal y medium (subtotales, la línea que manda en un resumen) sin la raya del total. */
	strongLabel?: boolean
	/** Última del grupo: sin línea debajo. */
	last?: boolean
	/** Las cifras alinean por columna (importes, comisiones). */
	numeric?: boolean
	style?: StyleProp<ViewStyle>
	testID?: string
}

/**
 * LA fila clave/valor de los detalles (transacción, envío, compra, swap, orden): etiqueta
 * apagada a la izquierda, valor a la derecha, hairline debajo salvo en la última. Sustituye a
 * los `Row`/`DetailRow`/`SummaryRow`/`StatRow` locales y a los separadores a mano.
 */
const QPKeyValueRow = ({ label, icon, value, children, address = false, mono = false, copy, copyMessage, onPress, tone, total = false, strongLabel = false, last = false, numeric = false, style, testID }: QPKeyValueRowProps) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	const valueStyle = [
		textStyles.h6,
		{ color: tone ? toneInk(theme, tone) : theme.colors.primaryText, textAlign: 'right' as const, flexShrink: 1 },
		total && { fontFamily: theme.typography.fontFamily.semiBold },
		(numeric || total) && { fontVariant: ['tabular-nums' as const] },
		mono && monoFont(theme, textStyles.h6),
	]

	const copyText = copy === true ? (value == null ? '' : String(value)) : (typeof copy === 'string' ? copy : '')

	let content: ReactNode = children
	if (content == null) {
		content = address && value != null
			? <QPAddress address={String(value)} style={valueStyle} />
			: <Text style={valueStyle} numberOfLines={mono || address ? 1 : 2} ellipsizeMode={mono ? 'middle' : 'tail'} selectable={!copyText}>{value ?? '—'}</Text>
	}

	const row = [
		styles.row,
		{ paddingVertical: theme.spacing.smd },
		total ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.line, marginTop: theme.spacing.xs } : rowDivider(theme, last),
		style,
	]

	const inner = (
		<>
			{icon ? <QPIcon name={icon} size={16} color={theme.colors.tertiaryText} /> : null}
			<Text style={[textStyles.h6, styles.label, { color: theme.colors.secondaryText }, (total || strongLabel) && { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={2}>{label}</Text>
			<View style={styles.value}>
				{content}
				{onPress ? <QPIcon name="chevron-right" size={12} color={theme.colors.tertiaryText} /> : copyText ? <QPIcon name="copy" size={14} color={theme.colors.tertiaryText} /> : null}
			</View>
		</>
	)

	if (onPress) {
		return <QPPressable variant="opacity" onPress={onPress} style={row} accessibilityRole="button" accessibilityLabel={label} testID={testID}>{inner}</QPPressable>
	}
	if (copyText) {
		return (
			<QPPressable variant="opacity" onPress={() => copy_(copyText, copyMessage)} style={row} accessibilityRole="button" accessibilityLabel={`${label}. ${t('common.actions.copy')}`} testID={testID}>
				{inner}
			</QPPressable>
		)
	}
	return <View style={row} testID={testID}>{inner}</View>
}

/**
 * `helpers.ts` arrastra sonner-native y el portapapeles: se carga al tocar, no al importar la
 * fila (así las suites de node que pintan filas no tienen que simularlo).
 */
const copy_ = (text: string, message?: string) => { require('../../helpers').copyTextToClipboard(text, message ? { message } : {}) }

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
	label: { flexShrink: 0, maxWidth: '45%' },
	value: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, flex: 1 },
})

export default QPKeyValueRow
