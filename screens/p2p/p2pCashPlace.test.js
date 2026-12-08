/**
 * Lugar de una oferta de efectivo al crearla: espejo de `scripts/p2p/offer-place.ts` de qpweb.
 * @jest-environment node
 */
import { CASH_PLACE_TICKS, isCashPlaceTick, cashPlaceKeys, catalogCashPlace, provinceCodeOf, provinceNameOf } from './p2pCashPlace'
import { CU_PROVINCES, CUBA_MUNICIPALITIES } from '../../ui/store/cubaGeo'

// `working_data` reales de producción (GET /coins/v2, 2026-12-07)
const USDCASH_FIELDS = [
	{ name: 'Nombre y Apellidos', type: 'text', required: true },
	{ name: 'Carnet de Identidad', type: 'text', required: true },
	{ name: 'Nro de Celular', type: 'phone', required: true },
	{ name: 'Dirección', type: 'text', required: true },
	{ name: 'Municipio', type: 'text', required: true },
	{ name: 'Provincia', type: 'select', options: [{ value: 'La Habana' }, { value: 'Santa Clara' }], required: true },
]
const EURCASH_FIELDS = [
	{ name: 'Nombre y Apellidos', type: 'text' },
	{ name: 'Municipio', type: 'text' },
	{ name: 'Provincia', type: 'text' },
]

describe('monedas y campos', () => {

	test('las tres monedas de efectivo, sin importar mayúsculas', () => {
		expect(CASH_PLACE_TICKS).toEqual(['USDCASH', 'CUPCASH', 'EURCASH'])
		expect(isCashPlaceTick('usdcash')).toBe(true)
		expect(isCashPlaceTick('CUPCASH')).toBe(true)
		expect(isCashPlaceTick('BANK_CUP')).toBe(false)
		expect(isCashPlaceTick(null)).toBe(false)
	})

	test('los campos se buscan por nombre: select en USD CASH, texto en EUR CASH', () => {
		expect(cashPlaceKeys('USDCASH', USDCASH_FIELDS)).toEqual({ provinceKey: 'provincia', municipalityKey: 'municipio' })
		expect(cashPlaceKeys('EURCASH', EURCASH_FIELDS)).toEqual({ provinceKey: 'provincia', municipalityKey: 'municipio' })
	})

	test('sin moneda de efectivo o sin los dos campos, nada cambia', () => {
		expect(cashPlaceKeys('BANK_CUP', USDCASH_FIELDS)).toBeNull()
		expect(cashPlaceKeys('USDCASH', USDCASH_FIELDS.filter(f => f.name !== 'Municipio'))).toBeNull()
		expect(cashPlaceKeys('USDCASH', [])).toBeNull()
		expect(cashPlaceKeys('USDCASH', null)).toBeNull()
	})
})

describe('catálogo', () => {

	test('16 provincias (con la Isla de la Juventud) y 168 municipios', () => {
		expect(CU_PROVINCES).toHaveLength(16)
		expect(Object.values(CUBA_MUNICIPALITIES).reduce((n, list) => n + list.length, 0)).toBe(168)
		expect(provinceNameOf('IJV')).toBe('Isla de la Juventud')
		expect(provinceNameOf('XXX')).toBeNull()
	})

	test('la provincia por código, nombre o forma corta', () => {
		expect(provinceCodeOf('LHA')).toBe('LHA')
		expect(provinceCodeOf('La habana')).toBe('LHA')
		expect(provinceCodeOf('Habana')).toBe('LHA')
		expect(provinceCodeOf('Ciudad de La Habana.')).toBe('LHA')
		expect(provinceCodeOf('Provincia de Matanzas')).toBe('MTZ')
		expect(provinceCodeOf('camaguey')).toBe('CMG')
		expect(provinceCodeOf('Toda Cuba')).toBeNull()
		expect(provinceCodeOf('')).toBeNull()
	})
})

describe('catalogCashPlace', () => {

	test('lo bien escrito sale con los nombres del catálogo', () => {
		expect(catalogCashPlace({ province: 'La habana', municipality: 'playa' })).toEqual({ province: 'La Habana', municipality: 'Playa' })
		expect(catalogCashPlace({ province: 'LHA', municipality: 'Plaza de la Revolucion' })).toEqual({ province: 'La Habana', municipality: 'Plaza de la Revolución' })
		expect(catalogCashPlace({ province: 'Holguín', municipality: 'Holguin' })).toEqual({ province: 'Holguín', municipality: 'Holguín' })
	})

	test('formas cortas del mismo municipio', () => {
		expect(catalogCashPlace({ province: 'Habana', municipality: '10 de octubre' })).toEqual({ province: 'La Habana', municipality: 'Diez de Octubre' })
		expect(catalogCashPlace({ province: 'La Habana', municipality: 'Arroyo' })).toEqual({ province: 'La Habana', municipality: 'Arroyo Naranjo' })
		expect(catalogCashPlace({ province: 'Villa Clara', municipality: 'Remedios' })).toEqual({ province: 'Villa Clara', municipality: 'San Juan de los Remedios' })
	})

	test('«Santa Clara» del select viejo es una ciudad: su provincia es Villa Clara', () => {
		expect(catalogCashPlace({ province: 'Santa Clara', municipality: 'Santa Clara' })).toEqual({ province: 'Villa Clara', municipality: 'Santa Clara' })
		expect(catalogCashPlace({ province: 'Santa Clara', municipality: 'Placetas' })).toEqual({ province: 'Villa Clara', municipality: 'Placetas' })
	})

	test('un municipio de nombre único decide la provincia que no se reconoce', () => {
		expect(catalogCashPlace({ province: 'Cuba', municipality: 'Playa' })).toEqual({ province: 'La Habana', municipality: 'Playa' })
		expect(catalogCashPlace({ province: '', municipality: 'Habana Vieja' })).toEqual({ province: 'La Habana', municipality: 'La Habana Vieja' })
	})

	test('nunca se adivina: lo que no se reconoce queda vacío', () => {
		// San Luis hay dos (Pinar del Río y Santiago de Cuba)
		expect(catalogCashPlace({ province: '', municipality: 'San Luis' })).toEqual({ province: '', municipality: '' })
		// Un barrio no es un municipio: queda la provincia
		expect(catalogCashPlace({ province: 'La Habana', municipality: 'Vedado' })).toEqual({ province: 'La Habana', municipality: '' })
		expect(catalogCashPlace({ province: 'Toda Cuba', municipality: 'Toda Cuba' })).toEqual({ province: '', municipality: '' })
		expect(catalogCashPlace({ province: '.', municipality: 'X' })).toEqual({ province: '', municipality: '' })
		expect(catalogCashPlace({})).toEqual({ province: '', municipality: '' })
	})

	test('una zona del tarifario que no es municipio del catálogo se vuelve a elegir', () => {
		expect(catalogCashPlace({ province: 'Matanzas', municipality: 'Varadero' })).toEqual({ province: 'Matanzas', municipality: '' })
	})

	test('cada municipio del catálogo se reconoce dentro de su provincia', () => {
		for (const { code, name } of CU_PROVINCES) {
			for (const municipality of CUBA_MUNICIPALITIES[code]) {
				expect(catalogCashPlace({ province: name, municipality })).toEqual({ province: name, municipality })
			}
		}
	})
})
