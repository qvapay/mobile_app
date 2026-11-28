// Nombre VISIBLE de un tick cuando el producto se llama distinto de su identificador.
// Espejo de `scripts/coins/display.ts` de qpweb: cambiar un mapa exige tocar LOS DOS repos.
//
// `BANDECPREPAGO` es la tarjeta prepago en USD de BANDEC, que se vende como TROPICAL
// (rebrand del 2026-11-02). El tick se queda: es el `pay_method` del retiro, el `coin` de
// las ofertas P2P, lo que guardan los métodos de pago y cada fila histórica. Cambia solo lo
// que lee una persona. PURO: sin react-native, se testea con `@jest-environment node`.

const TICK_DISPLAY: Readonly<Record<string, string>> = Object.freeze({
	BANDECPREPAGO: 'TROPICAL',
})

/** Tick → etiqueta visible. Un tick sin alias se devuelve tal cual. */
export const displayTick = (tick: string | null | undefined): string => {
	const raw = String(tick ?? '')
	return TICK_DISPLAY[raw.toUpperCase()] ?? raw
}

const TICK_INPUT_ALIASES: Readonly<Record<string, string>> = Object.freeze({
	TROPICAL: 'BANDECPREPAGO',
})

/**
 * Tick o nombre comercial → tick canónico, para lo que ENTRA (un deep link con
 * `?coin=TROPICAL`). Lo que no es alias se devuelve tal cual.
 */
export const canonicalTick = <T extends string | null | undefined>(tick: T): T | string => {
	if (typeof tick !== 'string') return tick
	return TICK_INPUT_ALIASES[tick.trim().toUpperCase()] ?? tick
}
