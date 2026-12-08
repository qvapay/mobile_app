/**
 * «Mantén pulsado para confirmar»: las reglas del gesto de los botones que mueven dinero
 * (`QPButton hold`). Módulo PURO: la animación y la vibración viven en el botón.
 *
 * Un toque no basta para mover dinero: hay que mantener el dedo `HOLD_MS` mientras el botón se
 * rellena y vibra cada vez más deprisa y más fuerte. Soltar antes lo deshace sin hacer nada, y un
 * toque corto (menos de `QUICK_TAP_MS`) cambia el título por la pista durante `HINT_MS`, porque
 * quien toca no sabe aún que hay que mantener.
 */

/** Lo que hay que mantener el dedo para confirmar. */
export const HOLD_MS = 1200

/** Un toque más corto que esto no era un intento de mantener: se enseña la pista. */
export const QUICK_TAP_MS = 350

/** Cuánto se ve la pista en el título del botón. */
export const HINT_MS = 1800

/** Lo que tarda el relleno en vaciarse al soltar antes de tiempo. */
export const RELEASE_MS = 260

/** Vibraciones del gesto, de menos a más (nombres de `react-native-haptic-feedback`). */
export type HoldHaptic = 'impactLight' | 'impactMedium' | 'impactHeavy'

/** Pausa entre vibraciones al empezar y al acabar: se acelera según se llena. */
const FIRST_DELAY_MS = 140
const LAST_DELAY_MS = 60

/**
 * La vibración que toca con el botón relleno hasta `fraction` (0-1) y cuánto esperar a la
 * siguiente. `null` cuando ya está lleno (lo cierra la vibración de éxito) o con un valor que no
 * es una fracción.
 */
export const holdTick = (fraction: number): { haptic: HoldHaptic, delay: number } | null => {
	if (!Number.isFinite(fraction) || fraction < 0 || fraction >= 1) return null
	const haptic: HoldHaptic = fraction < 0.35 ? 'impactLight' : fraction < 0.7 ? 'impactMedium' : 'impactHeavy'
	return { haptic, delay: Math.round(FIRST_DELAY_MS - (FIRST_DELAY_MS - LAST_DELAY_MS) * fraction) }
}

/**
 * Cuánto queda de gesto si se vuelve a pulsar con el relleno a medio vaciar: se sigue desde ahí,
 * no desde cero (quien suelta un instante y vuelve no tiene que empezar otra vez).
 */
export const remainingHoldMs = (filled: number): number => {
	const start = Number.isFinite(filled) ? Math.min(Math.max(filled, 0), 1) : 0
	return Math.round(HOLD_MS * (1 - start))
}
