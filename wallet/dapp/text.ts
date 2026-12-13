/**
 * Texto que llega de una dApp para firmar o para enseñar. Módulo PURO.
 *
 * Dos cosas que no se dejan a `TextDecoder` (que Hermes puede no traer y que, cuando está,
 * sustituye lo inválido en silencio):
 *
 * - Decidir si unos bytes SON texto. Se decodifica UTF-8 de forma estricta: una secuencia
 *   inválida, una codificación más larga de lo necesario o un sustituto suelto hacen que no
 *   lo sea, y entonces se enseña como bytes, no como un texto con huecos.
 * - Encontrar lo que no se ve. Con marcas de dirección de texto un mensaje se lee distinto
 *   de lo que dice; con espacios de ancho cero esconde palabras. Se enseñan escritas.
 */

/** Bytes → texto, o null si no son UTF-8 válido. */
export const decodeUtf8Strict = (bytes: Uint8Array): string | null => {
	let out = ''
	let i = 0
	while (i < bytes.length) {
		const b0 = bytes[i]
		let code: number
		let extra: number
		if (b0 < 0x80) { code = b0; extra = 0 }
		else if (b0 >= 0xC2 && b0 <= 0xDF) { code = b0 & 0x1F; extra = 1 }
		else if (b0 >= 0xE0 && b0 <= 0xEF) { code = b0 & 0x0F; extra = 2 }
		else if (b0 >= 0xF0 && b0 <= 0xF4) { code = b0 & 0x07; extra = 3 }
		else return null
		for (let k = 1; k <= extra; k++) {
			const next = bytes[i + k]
			if (next === undefined || (next & 0xC0) !== 0x80) return null
			code = (code << 6) | (next & 0x3F)
		}
		// Codificación más larga de lo necesario, sustitutos y fuera de rango
		if (extra === 2 && code < 0x800) return null
		if (extra === 3 && (code < 0x10000 || code > 0x10FFFF)) return null
		if (code >= 0xD800 && code <= 0xDFFF) return null
		out += String.fromCodePoint(code)
		i += extra + 1
	}
	return out
}

/** Texto → bytes UTF-8, sin `TextEncoder`. Un sustituto suelto va como U+FFFD, igual que en `TextEncoder`. */
export const encodeUtf8 = (text: string): Uint8Array => {
	const out: number[] = []
	for (const char of text) {
		let code = char.codePointAt(0) as number
		if (code >= 0xD800 && code <= 0xDFFF) code = 0xFFFD
		if (code < 0x80) out.push(code)
		else if (code < 0x800) out.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F))
		else if (code < 0x10000) out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F))
		else out.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F))
	}
	return Uint8Array.from(out)
}

const isControl = (code: number): boolean => (code < 0x20 && code !== 0x0A && code !== 0x0D && code !== 0x09) || (code >= 0x7F && code <= 0x9F)

/** Marcas de dirección, espacios y uniones de ancho cero, BOM, separadores invisibles y etiquetas. */
const isInvisible = (code: number): boolean =>
	(code >= 0x200B && code <= 0x200F)
	|| (code >= 0x202A && code <= 0x202E)
	|| (code >= 0x2060 && code <= 0x206F)
	|| code === 0xFEFF
	|| code === 0x00AD
	|| code === 0x061C
	|| code === 0x180E
	|| (code >= 0xE0000 && code <= 0xE007F)

/** ¿Es texto que se puede enseñar tal cual? Sin controles (salvo salto de línea y tabulador). */
export const isPrintable = (text: string): boolean => {
	for (const char of text) if (isControl(char.codePointAt(0) as number)) return false
	return true
}

/** ¿Lleva caracteres que no se ven y cambian lo que se lee? */
export const hasInvisible = (text: string): boolean => {
	for (const char of text) if (isInvisible(char.codePointAt(0) as number)) return true
	return false
}

/** El texto con lo invisible y los controles ESCRITOS (`\u{202E}`): lo que se enseña es lo que hay. */
export const revealInvisible = (text: string): string => {
	let out = ''
	for (const char of text) {
		const code = char.codePointAt(0) as number
		out += isInvisible(code) || isControl(code) ? `\\u{${code.toString(16).toUpperCase()}}` : char
	}
	return out
}
