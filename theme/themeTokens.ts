export type ThemeMode = 'light' | 'dark' | 'auto'

// Curated accent palette (GOLD-only customization). Every color must hold
// white button text and read as a tint on both #0E0E1C and #FFFFFF, and must
// not collide with the semantic success/danger colors. Data only — the
// localized display names live in i18n under `settings.themePanel.accents.<id>`
// (resolved at render time by screens/settings/subpanels/Theme.jsx).
export const ACCENT_COLORS = [
	{ id: 'default', color: '#6759EF' },
	{ id: 'violet', color: '#9B51E0' },
	{ id: 'ocean', color: '#2F80ED' },
	{ id: 'turquoise', color: '#06B6D4' },
	{ id: 'emerald', color: '#10B981' },
	{ id: 'gold', color: '#E6A817' },
	{ id: 'orange', color: '#EA580C' },
	{ id: 'pink', color: '#E84393' },
	{ id: 'graphite', color: '#64748B' },
]

// Resolve an accent id to its hex color (unknown ids fall back to the brand color)
const resolveAccentColor = (accentId: string) => ACCENT_COLORS.find(a => a.id === accentId)?.color || "#6759EF"

/** Mezcla lineal de dos `#RRGGBB` (t = peso de `b`). */
const mix = (a: string, b: string, t: number) => {
	const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
	const out = [0, 1, 2].map(i => Math.round(ch(a, i) * (1 - t) + ch(b, i) * t).toString(16).padStart(2, '0'))
	return `#${out.join('')}`.toUpperCase()
}

/**
 * La TINTA del acento: el color de marca como texto o icono sobre el fondo (enlaces, chip
 * activo, kicker). El relleno (#6759EF) no llega al 4,5:1 como texto en ninguno de los dos
 * modos; la web usa #4D40DA en claro y #A8A1F8 en oscuro. Los demás acentos (GOLD) se
 * oscurecen o aclaran en la misma proporción.
 */
const accentInk = (accentId: string, isDark: boolean) => {
	if (accentId === 'default' || !ACCENT_COLORS.some(a => a.id === accentId)) return isDark ? '#A8A1F8' : '#4D40DA'
	const base = resolveAccentColor(accentId)
	return isDark ? mix(base, '#FFFFFF', 0.45) : mix(base, '#000000', 0.18)
}

// Define your color palette
const colors = {

	// Primary colors
	primary: "#6759EF",
	success: "#7BFFB1",
	warning: "#ff9f43",
	danger: "#DB253E",
	secondary: "#3D4A63",
	tertiary: "#5C6BC0",
	gold: "#FFD700",

	// Light theme colors — base `app/globals.css` de qpweb (2026-12) con MÁS contraste en el
	// teléfono (2026-12-03, QA en el iPhone: el gray-50 de la web dejaba la tarjeta blanca
	// pegada a la página, 1,05:1, y el texto secundario a 4,6:1). Página gris fría, tarjetas
	// blancas con línea y sin sombra, texto secundario gray-600 (7,5:1)
	light: {
		contrast: "black",
		// Tinta (texto) frente a relleno: `success`/`danger` son FONDOS y badges; sobre el
		// fondo claro como texto no llegan al 4,5:1, así que la tinta es su propio token
		successText: "#066A4E",
		dangerText: "#B3192E",
		warningText: "#964A06",
		// Azul de estado («abierto», «procesando»): el `blue` de la tabla de estados de la web
		info: "#2563EB",
		// Tinta del dorado GOLD: el #FFD700 de relleno es ilegible como texto sobre blanco
		goldText: "#8B6914",
		infoText: "#1D4ED8",
		// Relleno verde de botones/pills: en light el menta (#7BFFB1) es demasiado pálido
		// sobre fondo claro, así que el sólido va oscuro con tinta blanca
		successFill: "#047857",
		successFillText: "#FFFFFF",
		background: "#F2F3F7",
		secondaryBackground: "#F5F5FB",
		surface: "#FFFFFF",
		primaryText: "#101828",
		buttonText: "#FFFFFF",
		secondaryText: "#4A5565",
		tertiaryText: "#5D6573",
		// `line` = la hairline de tarjetas y separadores; `lineStrong` = el contorno de un
		// campo o de un chip en reposo
		line: "#E0E3E9",
		lineStrong: "#C4C9D2",
		placeholder: "#8B93A1",
		// Un paso más lejos del fondo: bloque apagado, cabecera de tabla, pulsado. Distinto de
		// la página Y de la tarjeta (un pozo sobre la página tiene que verse)
		elevation: "#E8EAF0",
		elevationLight: "#E0E3E9",
		almostBlack: "#0E0E1C",
		almostWhite: "#F7F7F7",
	},

	// Dark theme colors — fondo y superficie de marca; líneas teñidas del azul de las
	// superficies (no gris neutro), como la web
	dark: {
		contrast: "white",
		successText: "#7BFFB1",
		dangerText: "#FF7A8C",
		warningText: "#FF9F43",
		info: "#60A5FA",
		goldText: "#FFD700",
		infoText: "#93C5FD",
		successFill: "#7BFFB1",
		successFillText: "#0E0E1C",
		background: "#0E0E1C",
		secondaryBackground: "#21415F",
		surface: "#1E2039",
		primaryText: "#F7F7F7",
		buttonText: "#FFFFFF",
		secondaryText: "#9DA3B4",
		tertiaryText: "#8990A2",
		line: "#2C2F4F",
		lineStrong: "#3B3F66",
		placeholder: "#B4B7BD",
		// Escalón REAL por encima de surface (el tope que deja el terciario en 4,5:1)
		elevation: "#242745",
		elevationLight: "#9DA3B4",
		almostBlack: "#0E0E1C",
		almostWhite: "#F7F7F7",
	}
}

// Multiplicadores de fuente. El Mediano (el de casi todos: el onboarding persiste
// `appearance` entera con 'medium') va a 0.94 y no a 1.0: Rubik es ~7 % más ancha que
// SF Pro, así que la escala base (md 16, sm 14) se veía un punto más grande que iOS y
// Material. A 0.94 queda md 15 · sm 13 · xs 11 · h1 28 — densidad de iOS. Recalibrar
// el multiplicador (y no cambiar la clave por defecto) es lo que llega a los usuarios
// que ya tienen la app. Pequeño baja a 0.88 para seguir siendo un paso distinto (a 0.9
// `sm` también saldría 13); Grande y XL no se tocan: quien pidió letra grande la conserva
export const fontScaleMap = {
	extraSmall: 0.8,
	small: 0.88,
	medium: 0.94,
	large: 1.15,
	extraLarge: 1.3,
}

/**
 * Builds a complete theme object for one mode: brand colors + the light/dark
 * palette, spacing, border radii and Rubik typography with every font size
 * pre-multiplied by the user's font scale. Pure — exported for tests.
 *
 * @param isDark - Whether to use the dark palette.
 * @param fontScale - Multiplier from `fontScaleMap`.
 * @param accentId - Accent id from `ACCENT_COLORS` (becomes `colors.primary`).
 * @returns The theme object: `{ isDark, colors, spacing, borderRadius, typography }`
 *   (type left to inference so TS sees the full literal, colors included).
 */
export const createTheme = (isDark: boolean, fontScale: number = fontScaleMap.medium, accentId: string = 'default') => ({
	isDark,
	colors: {
		primary: resolveAccentColor(accentId),
		primaryInk: accentInk(accentId, isDark),
		success: colors.success,
		warning: colors.warning,
		danger: colors.danger,
		secondary: colors.secondary,
		tertiary: colors.tertiary,
		gold: colors.gold,
		...(isDark ? colors.dark : colors.light),
	},
	// La escala de espacios (la de la web: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 48). Ningún
	// padding, margin ni gap fuera de ella
	spacing: {
		xs: 4,
		sm: 8,
		smd: 12,
		md: 16,
		mdl: 20,
		lg: 24,
		xl: 32,
		xxl: 48,
	},
	// Radios de la web: badge 6 · control 8 (campos, avisos, chips cuadrados) · card 12 ·
	// modal 16 · full (círculos y píldoras). Los BOTONES son la excepción: squircle
	// proporcional a su altura (56 → 16, 40 → 12, 32 → 10) con borderCurve continuous
	borderRadius: {
		badge: 6,
		control: 8,
		card: 12,
		modal: 16,
		full: 999,
	},
	// Alturas de control: un botón y el campo de al lado comparten altura y radio
	controlHeight: {
		xs: 28,
		sm: 32,
		md: 40,
		lg: 48,
		xl: 56,
	},
	// Sombras SOLO para lo que flota (menús, toasts, modales, hojas). Lo apoyado en la página
	// lleva línea y ninguna sombra. Neutras siempre: nunca sombra de color
	shadow: {
		pop: '0px 2px 5px rgba(15, 23, 42, 0.06), 0px 8px 24px -4px rgba(15, 23, 42, 0.12)',
		modal: '0px 12px 32px -8px rgba(15, 23, 42, 0.18), 0px 32px 64px -16px rgba(15, 23, 42, 0.22)',
	},
	typography: {
		fontFamily: {
			regular: 'Rubik-Regular',
			medium: 'Rubik-Medium',
			semiBold: 'Rubik-SemiBold',
			bold: 'Rubik-Bold',
			black: 'Rubik-Black',
			light: 'Rubik-Light',
			// Direcciones y hashes: JetBrains Mono recortada a ASCII + `…·•` (assets/fonts, ~19 KB por peso).
			// Un carácter fuera del recorte cae a la fuente del sistema
			mono: 'JetBrainsMono-Regular',
			monoMedium: 'JetBrainsMono-Medium',
		},
		// LA escala de la app: ningún texto lleva un tamaño en número, todo sale de aquí
		// (y así sigue al ajuste de Fuente). Roles: xxs = micro (badges, versión, hora del
		// chat) · xs = h7 · sm = h6/body/caption · md = h5 · lg = h4 · xl = h3 · xxl = h2 ·
		// xxxl = h1 · displaySm = importe héroe de pantalla · displayMd = héroe grande ·
		// display = saldo principal
		fontSize: {
			xxs: Math.round(11 * fontScale),
			xs: Math.round(12 * fontScale),
			sm: Math.round(14 * fontScale),
			md: Math.round(16 * fontScale),
			lg: Math.round(18 * fontScale),
			xl: Math.round(20 * fontScale),
			xxl: Math.round(24 * fontScale),
			xxxl: Math.round(30 * fontScale),
			displaySm: Math.round(34 * fontScale),
			displayMd: Math.round(44 * fontScale),
			display: Math.round(60 * fontScale),
		},
		// El multiplicador del ajuste, para las medidas tipográficas que no son un tamaño
		// de la escala (lineHeight, altura de un hueco de texto): ver `scaleType`
		scale: fontScale,
	}
})

/** El objeto de tema completo (colores + spacing + radios + tipografía escalada). */
export type Theme = ReturnType<typeof createTheme>
