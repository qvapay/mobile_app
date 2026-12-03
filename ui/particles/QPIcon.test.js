/**
 * @jest-environment node
 *
 * El mapa de iconos: cada nombre de la app apunta a un glifo de Lineicons que existe. Sin glifos
 * dibujados a mano: todo valor es un nombre de la librería.
 */
import { ICON_MAP } from '../icons/map'
import { GLYPHS } from '../icons/glyphs'

describe('ICON_MAP', () => {
	test('every name resolves to an existing glyph', () => {
		for (const [name, target] of Object.entries(ICON_MAP)) {
			if (!/^[A-Z][A-Za-z0-9]*$/.test(target)) throw new Error(`${name} → ${target} no es un nombre de Lineicons`)
			if (!GLYPHS[target]) throw new Error(`${name} → ${target} no existe`)
		}
	})

	test('generated glyphs are filled paths with a d attribute', () => {
		for (const [name, glyph] of Object.entries(GLYPHS)) {
			expect(glyph.p.length).toBeGreaterThan(0)
			for (const [d, even] of glyph.p) {
				if (typeof d !== 'string' || !d.startsWith('M')) throw new Error(`${name}: trazado inválido`)
				expect([0, 1]).toContain(even)
			}
		}
	})

	test('no glyph is generated that the map does not ask for', () => {
		const used = new Set(Object.values(ICON_MAP))
		for (const name of Object.keys(GLYPHS)) expect(used.has(name)).toBe(true)
	})
})
