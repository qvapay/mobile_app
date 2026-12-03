import { useMemo } from 'react'
import { StyleSheet } from 'react-native'
import type { StyleProp, TextStyle, ViewStyle } from 'react-native'
import type { Theme } from './ThemeContext'

/**
 * Converts a `#RRGGBB` hex color into an `rgba()` string. Needed for accent
 * tints (backgrounds/borders at low opacity) now that `theme.colors.primary`
 * is user-selectable and can no longer be hardcoded as rgba literals.
 *
 * @param hex - Color in `#RRGGBB` format.
 * @param alpha - Opacity between 0 and 1.
 * @returns The `rgba(r, g, b, a)` string.
 */
export const hexToRgba = (hex: string, alpha: number = 1) => {
	const h = hex.replace('#', '')
	const r = parseInt(h.slice(0, 2), 16)
	const g = parseInt(h.slice(2, 4), 16)
	const b = parseInt(h.slice(4, 6), 16)
	return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Los tonos semánticos del sistema de diseño (los mismos de la web). */
export type Tone = 'primary' | 'info' | 'success' | 'warning' | 'danger' | 'neutral'

/**
 * El RELLENO sólido de un tono: botón, insignia sólida, punto de estado.
 *
 * @param theme - Tema activo.
 * @param tone - Tono semántico.
 * @returns Color hex.
 */
export const toneFill = (theme: Theme, tone: Tone) => {
	switch (tone) {
		case 'primary': return theme.colors.primary
		case 'info': return theme.colors.info
		case 'success': return theme.colors.successFill
		case 'warning': return theme.colors.warning
		case 'danger': return theme.colors.danger
		default: return theme.colors.secondaryText
	}
}

/**
 * La TINTA de un tono: texto e icono que tienen que leerse (4,5:1) sobre el fondo o sobre
 * su propio tinte. Nunca pintar texto con el relleno (`success`, `danger`, `primary`).
 *
 * @param theme - Tema activo.
 * @param tone - Tono semántico.
 * @returns Color hex.
 */
export const toneInk = (theme: Theme, tone: Tone) => {
	switch (tone) {
		case 'primary': return theme.colors.primaryInk
		case 'info': return theme.colors.infoText
		case 'success': return theme.colors.successText
		case 'warning': return theme.colors.warningText
		case 'danger': return theme.colors.dangerText
		default: return theme.colors.secondaryText
	}
}

/**
 * Tinte translúcido de un tono, con los niveles de la web: `soft` es el fondo de un aviso,
 * de un chip activo o de la caja de un icono (`bg-x/10`, más denso en oscuro); `ring` es el
 * contorno de ese mismo elemento (`ring-x/20`). Sustituye a los `color + '20'` sueltos.
 *
 * @param theme - Tema activo.
 * @param tone - Tono semántico.
 * @param level - `soft` (fondo) o `ring` (contorno).
 * @returns Color `rgba()`.
 */
export const tint = (theme: Theme, tone: Tone, level: 'soft' | 'ring' = 'soft') => {
	const base = tone === 'neutral' ? theme.colors.secondaryText : toneFill(theme, tone)
	const alpha = level === 'ring'
		// En claro, un punto más denso que la web (bg-x/10, ring-x/20): sobre la página gris del
		// teléfono los avisos y chips al 10 % se perdían (QA 2026-12-03)
		? (theme.isDark ? 0.28 : 0.3)
		: (theme.isDark ? 0.16 : 0.13)
	return hexToRgba(base, alpha)
}

/**
 * Separador de fila: hairline `line` abajo, salvo en la última.
 *
 * @param theme - Tema activo.
 * @param last - La fila es la última del grupo (sin línea).
 * @returns Estilo para fundir en la fila.
 */
export const rowDivider = (theme: Theme, last = false): ViewStyle | null => last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.line }

/**
 * La tarjeta apoyada (`QPCard`) como estilo: superficie, radio 12, línea de 1 px SOLO en
 * claro (en oscuro la superficie se distingue sola: regla de PR #89) y ninguna sombra.
 *
 * @param theme - Tema activo.
 * @returns Estilo de la tarjeta (sin relleno: lo pone quien la usa).
 */
export const surfaceCard = (theme: Theme): ViewStyle => ({
	backgroundColor: theme.colors.surface,
	borderRadius: theme.borderRadius.card,
	...(!theme.isDark ? { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: theme.colors.line } : null),
})

/**
 * La mono del MISMO peso que el texto al que sustituye: Medium o más pesado (por familia
 * o por `fontWeight`) → Medium; el resto, Regular. `fontWeight` vuelve a normal para que
 * Android no le sintetice negrita encima a un archivo que ya trae su peso.
 *
 * @param theme - Tema activo.
 * @param style - Estilo del texto de alrededor.
 * @returns `fontFamily` + `fontWeight` para poner DETRÁS de ese estilo.
 */
export const monoFont = (theme: Theme, style?: StyleProp<TextStyle>): TextStyle => {
	const { fontFamily, fontWeight } = StyleSheet.flatten(style) ?? {}
	const heavy = /Medium|SemiBold|Bold|Black/.test(fontFamily ?? '') || fontWeight === 'bold' || Number(fontWeight) >= 500
	return { fontFamily: heavy ? theme.typography.fontFamily.monoMedium : theme.typography.fontFamily.mono, fontWeight: 'normal' }
}

/**
 * Una medida tipográfica de diseño (pensada a ×1.0) llevada al tamaño de fuente
 * elegido: `lineHeight`, la altura de un hueco que contiene texto… Los TAMAÑOS no
 * pasan por aquí: salen de la escala (`theme.typography.fontSize`).
 *
 * @param theme - Tema activo.
 * @param size - Medida a ×1.0, p. ej. el `lineHeight: 20` del diseño.
 * @returns La medida escalada y redondeada.
 */
export const scaleType = (theme: Theme, size: number) => Math.round(size * theme.typography.scale)

/**
 * Builds the shared text StyleSheet for a theme: `text`, `title`, `subtitle`,
 * `amount` (hero numbers), `h1`–`h7`, `body`, `caption`, `error`. Font sizes
 * already carry the user's font scale (baked into `theme.typography`).
 * Prefer the memoized `useTextStyles` inside components.
 *
 * @param theme - Theme object from `createTheme`.
 * @returns StyleSheet of text styles (tipo por inferencia: claves reales).
 */
export const createTextStyles = (theme: Theme) => StyleSheet.create({
	text: {
		color: theme.colors.primaryText,
		fontFamily: theme.typography.fontFamily.regular,
		fontSize: theme.typography.fontSize.md,
	},
	title: {
		fontSize: theme.typography.fontSize.xl,
		fontFamily: theme.typography.fontFamily.semiBold,
		color: theme.colors.primaryText,
	},
	subtitle: {
		fontSize: theme.typography.fontSize.lg,
		fontFamily: theme.typography.fontFamily.medium,
		color: theme.colors.secondaryText,
	},
	amount: {
		fontSize: theme.typography.fontSize.display,
		fontFamily: theme.typography.fontFamily.black,
		color: theme.colors.primaryText,
		textAlign: 'center',
		fontVariant: ['tabular-nums'],
	},
	// La etiqueta sobre un título (la de PageHeader de la web): el ÚNICO texto en mayúsculas
	kicker: {
		fontSize: theme.typography.fontSize.xxs,
		fontFamily: theme.typography.fontFamily.semiBold,
		color: theme.colors.primaryInk,
		textTransform: 'uppercase',
		letterSpacing: 0.6,
	},
	// Cifras en filas y tablas: alineadas por columna
	figure: {
		fontSize: theme.typography.fontSize.sm,
		fontFamily: theme.typography.fontFamily.semiBold,
		color: theme.colors.primaryText,
		fontVariant: ['tabular-nums'],
	},
	h1: {
		fontSize: theme.typography.fontSize.xxxl,
		fontFamily: theme.typography.fontFamily.semiBold,
		color: theme.colors.primaryText,
	},
	h2: {
		fontSize: theme.typography.fontSize.xxl,
		fontFamily: theme.typography.fontFamily.medium,
		color: theme.colors.primaryText,
	},
	h3: {
		fontSize: theme.typography.fontSize.xl,
		fontFamily: theme.typography.fontFamily.medium,
		color: theme.colors.primaryText,
	},
	h4: {
		fontSize: theme.typography.fontSize.lg,
		fontFamily: theme.typography.fontFamily.medium,
		color: theme.colors.primaryText,
	},
	h5: {
		fontSize: theme.typography.fontSize.md,
		fontFamily: theme.typography.fontFamily.medium,
		color: theme.colors.primaryText,
	},
	h6: {
		fontSize: theme.typography.fontSize.sm,
		fontFamily: theme.typography.fontFamily.medium,
		color: theme.colors.primaryText,
	},
	h7: {
		fontSize: theme.typography.fontSize.xs,
		fontFamily: theme.typography.fontFamily.medium,
		color: theme.colors.primaryText,
	},
	body: {
		fontSize: theme.typography.fontSize.sm,
		fontFamily: theme.typography.fontFamily.regular,
		color: theme.colors.primaryText,
	},
	caption: {
		fontSize: theme.typography.fontSize.sm,
		fontFamily: theme.typography.fontFamily.light,
		color: theme.colors.secondaryText,
	},
	error: {
		fontSize: theme.typography.fontSize.sm,
		fontFamily: theme.typography.fontFamily.medium,
		color: theme.colors.danger,
	},
})

/**
 * Builds the shared layout StyleSheet for a theme: screen containers, `card`
 * (border + shadow only in LIGHT mode — dark surfaces must stay borderless),
 * `box`, `row`, `rowBetween`, `fill`, `center`, header slots and the centered
 * modal pattern (`modalOverlay` + `modalCard`). Prefer the memoized
 * `useContainerStyles` inside components.
 *
 * @param theme - Theme object from `createTheme`.
 * @returns StyleSheet of container styles (tipo por inferencia: claves reales).
 */
export const createContainerStyles = (theme: Theme) => StyleSheet.create({
	container: {
		flex: 1,
		backgroundColor: theme.colors.background
	},
	subContainer: {
		flex: 1,
		backgroundColor: theme.colors.background,
		paddingHorizontal: theme.spacing.md,
	},
	scrollContainer: {
		flexGrow: 1
	},
	bottomButtonContainer: {
		paddingTop: theme.spacing.md,
		paddingBottom: theme.spacing.lg,
		gap: theme.spacing.smd,
	},
	// Tarjeta apoyada: línea en claro, nada en oscuro, NINGUNA sombra (lo apoyado no flota)
	card: {
		backgroundColor: theme.colors.surface,
		borderRadius: theme.borderRadius.card,
		padding: theme.spacing.md,
		marginVertical: theme.spacing.sm,
		...(!theme.isDark ? {
			borderWidth: 1,
			borderColor: theme.colors.line,
		} : {}),
	},
	box: {
		flexDirection: 'row',
		alignContent: 'center',
		alignItems: 'center',
		paddingHorizontal: theme.spacing.md,
		paddingVertical: theme.spacing.sm,
		borderRadius: theme.borderRadius.control,
		backgroundColor: theme.colors.elevation,
		gap: theme.spacing.sm,
	},
	row: {
		flexDirection: 'row',
		alignItems: 'center',
	},
	rowBetween: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
	},
	fill: {
		width: '100%',
		height: '100%',
	},
	// Velo de un modal: el `bg-gray-900/50` de la web (`black/70` en oscuro)
	modalOverlay: {
		flex: 1,
		backgroundColor: theme.isDark ? 'rgba(0, 0, 0, 0.7)' : 'rgba(16, 24, 40, 0.5)',
		justifyContent: 'center',
		alignItems: 'center',
		padding: theme.spacing.lg,
	},
	// Lo que flota lleva sombra y no línea
	modalCard: {
		width: '100%',
		borderRadius: theme.borderRadius.modal,
		borderCurve: 'continuous',
		padding: theme.spacing.lg,
		backgroundColor: theme.colors.surface,
		boxShadow: theme.shadow.modal,
	},
	center: {
		justifyContent: 'center',
		alignItems: 'center',
		gap: theme.spacing.sm,
	},
	headerLeft: {
		marginLeft: 20,
		alignItems: 'center',
		flexDirection: 'row',
		justifyContent: 'space-between',
		paddingBottom: 10,
	},
	headerRight: {
		marginRight: 20,
		alignItems: 'center',
		flexDirection: 'row',
		justifyContent: 'space-between',
		paddingBottom: 10,
	}
})

/**
 * Memoized hook versions (must be called from React components) — the
 * StyleSheets are rebuilt only when the `theme` object identity changes.
 * ThemeProvider calls these once and exposes them as `styles.text` /
 * `styles.container`, so screens rarely need to call them directly.
 *
 * @param theme - Theme object from `createTheme`.
 * @returns Memoized StyleSheet.
 */
export const useTextStyles = (theme: Theme) => { return useMemo(() => createTextStyles(theme), [theme]) }
export const useContainerStyles = (theme: Theme) => { return useMemo(() => createContainerStyles(theme), [theme]) }

/** StyleSheets compartidos, con sus claves reales (para tipar props/casts). */
export type TextStyles = ReturnType<typeof createTextStyles>
export type ContainerStyles = ReturnType<typeof createContainerStyles>