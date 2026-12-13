/**
 * Decidir si unos bytes son texto, y enseñar lo que no se ve.
 * @jest-environment node
 */
import { Buffer } from 'buffer'
import { TextEncoder } from 'util'

import { decodeUtf8Strict, encodeUtf8, hasInvisible, isPrintable, revealInvisible } from './text'

const bytes = (...values) => Uint8Array.from(values)

test('UTF-8 válido, ida y vuelta con el de Node', () => {
	for (const text of ['', 'hola', 'Inicia sesión en QvaPay', '日本語', '👍🏽 €', 'a\nb\tc', '\u{10FFFF}']) {
		const encoded = encodeUtf8(text)
		expect(Buffer.from(encoded).equals(Buffer.from(text, 'utf8'))).toBe(true)
		expect(decodeUtf8Strict(encoded)).toBe(text)
	}
})

test.each([
	['continuación suelta', bytes(0x80)],
	['secuencia cortada', bytes(0xE2, 0x82)],
	['cortada al final', bytes(0x61, 0xC3)],
	['más larga de lo necesario (2 bytes)', bytes(0xC0, 0xAF)],
	['más larga de lo necesario (3 bytes)', bytes(0xE0, 0x80, 0xAF)],
	['más larga de lo necesario (4 bytes)', bytes(0xF0, 0x80, 0x80, 0xAF)],
	['sustituto', bytes(0xED, 0xA0, 0x80)],
	['fuera de rango', bytes(0xF4, 0x90, 0x80, 0x80)],
	['byte de 5', bytes(0xF8, 0x88, 0x80, 0x80, 0x80)],
	['0xFF', bytes(0xFF)],
	['segundo byte que no continúa', bytes(0xC3, 0x28)],
])('no es UTF-8: %s', (_, input) => {
	expect(decodeUtf8Strict(input)).toBeNull()
})

test('un sustituto suelto se codifica como U+FFFD, igual que TextEncoder', () => {
	expect([...encodeUtf8('\uD800')]).toEqual([...new TextEncoder().encode('\uD800')])
})

test('imprimible: saltos de línea y tabuladores sí, otros controles no', () => {
	expect(isPrintable('línea 1\nlínea 2\r\n\tfin')).toBe(true)
	expect(isPrintable('a\u0000b')).toBe(false)
	expect(isPrintable('a\u001Bb')).toBe(false)
	expect(isPrintable('a\u0085b')).toBe(false)
})

test('lo invisible se detecta y se enseña escrito', () => {
	const tricky = 'Envía 10‮000 1​ USDT'
	expect(hasInvisible(tricky)).toBe(true)
	expect(revealInvisible(tricky)).toBe('Envía 10\\u{202E}000 1\\u{200B} USDT')
	expect(hasInvisible('texto normal con ñ y 日本')).toBe(false)
	expect(revealInvisible('a\u0007b﻿')).toBe('a\\u{7}b\\u{FEFF}')
	// Etiquetas Unicode: texto que no se pinta
	expect(hasInvisible('hola\u{E0041}')).toBe(true)
})
