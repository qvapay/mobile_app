import { memo } from 'react'
import { StyleSheet } from 'react-native'
import type { StyleProp, TextStyle, ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { useTheme } from '../../theme/ThemeContext'
import { ICON_MAP } from '../icons/map'
import type { IconName } from '../icons/map'
import { GLYPHS } from '../icons/glyphs'

export type { IconName } from '../icons/map'

type QPIconProps = {
	name: IconName
	/** Lado en puntos. Escala de la web: 16 (en texto), 20 (por defecto), 24 (cabeceras). */
	size?: number
	/** Color del icono; por defecto, el texto principal del tema. */
	color?: string
	/** Estilo de la caja; un `color` aquí vale como `color` (compatibilidad con el FA de antes). */
	style?: StyleProp<ViewStyle | TextStyle>
	testID?: string
	accessibilityLabel?: string
}

/**
 * EL icono de la app: Lineicons de línea (la familia de la web), una sola variante. Pinta los
 * trazados con react-native-svg sin parsear SVG en el teléfono. Los nombres son los de
 * `ui/icons/map.ts`; un nombre que no existe no compila y, si llega por datos, no pinta nada.
 *
 * Decorativo por defecto (oculto a los lectores de pantalla): quien lo usa como único
 * contenido de un botón pone la etiqueta en el botón.
 */
const QPIcon = ({ name, size = 20, color, style, testID, accessibilityLabel }: QPIconProps) => {

	const { theme } = useTheme()
	const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle
	const { color: styleColor, ...boxStyle } = flat
	const ink = color ?? (typeof styleColor === 'string' ? styleColor : undefined) ?? theme.colors.primaryText

	const target = ICON_MAP[name] as string | undefined
	if (!target) {
		if (__DEV__) console.warn(`[QPIcon] icono desconocido: ${String(name)}`)
		return null
	}

	const a11y = accessibilityLabel
		? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
		: { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const }

	const glyph = GLYPHS[target]
	if (!glyph) return null
	return (
		<Svg width={size} height={size} viewBox={glyph.v ?? '0 0 24 24'} style={boxStyle as ViewStyle} testID={testID} {...a11y}>
			{glyph.p.map(([d, even, opacity], i) => (
				<Path key={i} d={d} fill={ink} fillRule={even ? 'evenodd' : 'nonzero'} clipRule={even ? 'evenodd' : 'nonzero'} opacity={opacity} />
			))}
		</Svg>
	)
}

export default memo(QPIcon)
