/**
 * Lugar de una oferta P2P de efectivo (USDCASH, CUPCASH, EURCASH) al CREARLA: provincia y
 * municipio se eligen del catálogo del país (`ui/store/cubaGeo.ts`, 16 provincias con la Isla
 * de la Juventud y 168 municipios), no se escriben. Así toda oferta nueva sale con el lugar que
 * el servidor reconoce y enseña en el mercado (`place`, «Playa, La Habana»).
 *
 * Espejo de `scripts/p2p/offer-place.ts` de qpweb: mismas monedas, mismos campos (por nombre)
 * y la misma lectura de lo escrito a mano, para que un método de pago guardado con «Habana» o
 * «10 de octubre» llegue al selector ya traducido. Si qpweb cambia sus alias, se cambian aquí.
 *
 * No es el tarifario de entregas (`screens/withdraw/cashZones.ts`): ese solo cubre donde QvaPay
 * reparte, y en el P2P las partes quedan donde quieran.
 *
 * Sin react-native: se testea con `@jest-environment node`.
 */

import { keyFromFieldName } from '../withdraw/withdrawFees'
import { CU_PROVINCES, CUBA_MUNICIPALITIES } from '../../ui/store/cubaGeo'
import type { CoinWorkingField } from '../../types/domain'

/** Monedas de efectivo: su formulario lleva Municipio y Provincia. */
export const CASH_PLACE_TICKS = ['USDCASH', 'CUPCASH', 'EURCASH'] as const

export const isCashPlaceTick = (tick: unknown): boolean =>
	(CASH_PLACE_TICKS as readonly string[]).includes(String(tick ?? '').toUpperCase())

/** Claves (slug, como las de `workingForm`) de los campos de provincia y municipio. */
export type CashPlaceKeys = { provinceKey: string, municipalityKey: string }

/**
 * Campos del lugar de una moneda de efectivo, o null (el formulario sigue como siempre).
 * Por NOMBRE y no por `type`, como el servidor: en EUR CASH la provincia es un `text` y en
 * USD/CUP CASH un `select` viejo de una o dos opciones.
 */
export function cashPlaceKeys(tick: unknown, workingFields: CoinWorkingField[] | null | undefined): CashPlaceKeys | null {
	if (!isCashPlaceTick(tick)) return null
	const fields = Array.isArray(workingFields) ? workingFields : []
	const municipality = fields.find(f => /municip/i.test(String(f?.name ?? '')))
	const province = fields.find(f => f !== municipality && /provin/i.test(String(f?.name ?? '')))
	if (!municipality?.name || !province?.name) return null
	return { provinceKey: keyFromFieldName(province.name), municipalityKey: keyFromFieldName(municipality.name) }
}

// "  La  Habana. " → "la habana": sin acentos, mayúsculas, puntuación ni dobles espacios (el `norm` del servidor)
const norm = (s: unknown): string => String(s ?? '')
	.normalize('NFD').replace(/[̀-ͯ]/g, '')
	.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// «Provincia de Matanzas», «Municipio Playa»: el prefijo no forma parte del nombre
const keyOf = (raw: unknown): string => norm(raw).replace(/^(provincia|prov|municipio|mun)( de)? /, '')

// Formas de escribir la provincia → código. Solo abreviaturas de la MISMA provincia.
const PROVINCE_ALIASES: Record<string, string> = {
	'habana': 'LHA',
	'ciudad habana': 'LHA',
	'ciudad de la habana': 'LHA',
	'pinar': 'PRI',
	'ciego': 'CAV',
	'santiago': 'SCU',
	'isla': 'IJV',
	'tunas': 'LTU',
}

// Formas abreviadas de un municipio → nombre del catálogo. Nunca un barrio ni un reparto.
const MUNICIPALITY_ALIASES: Record<string, Record<string, string>> = {
	LHA: {
		'10 de octubre': 'Diez de Octubre',
		'habana vieja': 'La Habana Vieja',
		'habana del este': 'La Habana del Este',
		'plaza': 'Plaza de la Revolución',
		'plaza revolucion': 'Plaza de la Revolución',
		'san miguel': 'San Miguel del Padrón',
		'arroyo': 'Arroyo Naranjo',
		'lisa': 'La Lisa',
	},
	LTU: { 'tunas': 'Las Tunas' },
	VCL: { 'remedios': 'San Juan de los Remedios' },
	PRI: { 'pinar': 'Pinar del Río' },
	SCU: { 'santiago': 'Santiago de Cuba' },
	CAV: { 'ciego': 'Ciego de Ávila' },
}

type Entry = { code: string, name: string }

// Índice por provincia (nombre normalizado → nombre del catálogo) y global (para leer el
// municipio cuando la provincia no se reconoce). Se arma una vez al cargar el módulo.
const BY_PROVINCE = new Map<string, Map<string, string>>()
const GLOBAL = new Map<string, Entry[]>()
const addPlace = (code: string, key: string, name: string) => {
	if (!key) return
	if (!BY_PROVINCE.has(code)) BY_PROVINCE.set(code, new Map())
	const local = BY_PROVINCE.get(code)!
	if (local.has(key)) return
	local.set(key, name)
	GLOBAL.set(key, [...(GLOBAL.get(key) ?? []), { code, name }])
}
for (const [code, names] of Object.entries(CUBA_MUNICIPALITIES)) for (const name of names) addPlace(code, norm(name), name)
for (const [code, aliases] of Object.entries(MUNICIPALITY_ALIASES)) for (const [key, name] of Object.entries(aliases)) addPlace(code, key, name)

// Código de tres letras («MTZ», «Ssp»), nombre o alias → código
const PROVINCE_BY_KEY = new Map<string, string>([
	...CU_PROVINCES.map((p): [string, string] => [p.code.toLowerCase(), p.code]),
	...CU_PROVINCES.map((p): [string, string] => [norm(p.name), p.code]),
	...Object.entries(PROVINCE_ALIASES),
])

/** Código de la provincia escrita («La habana», «Habana», «LHA»), o null. */
export const provinceCodeOf = (raw: unknown): string | null => {
	const key = keyOf(raw)
	return key ? PROVINCE_BY_KEY.get(key) ?? null : null
}

/** Nombre del catálogo de una provincia por su código, o null. */
export const provinceNameOf = (code: string | null | undefined): string | null =>
	CU_PROVINCES.find(p => p.code === code)?.name ?? null

// Municipio dentro de una provincia ya reconocida
const municipalityIn = (code: string, raw: unknown): string | null => {
	const key = keyOf(raw)
	return key ? BY_PROVINCE.get(code)?.get(key) ?? null : null
}

// Municipio sin provincia: solo si el nombre es de UN único municipio (San Luis hay dos)
const uniqueMunicipality = (raw: unknown): Entry | null => {
	const key = keyOf(raw)
	const list = key ? GLOBAL.get(key) : null
	return list && list.length === 1 ? list[0] : null
}

/**
 * Provincia (nombre) y municipio (canónico) del catálogo para lo que trae un método de pago
 * guardado o un formulario viejo. Lo que no se reconoce queda en '' y se elige en el selector:
 * nunca se adivina. Si la provincia no se reconoce, decide un municipio de nombre único,
 * también escrito en el hueco de la provincia («Santa Clara» del select viejo → Villa Clara).
 */
export function catalogCashPlace({ province, municipality }: { province?: unknown, municipality?: unknown }): { province: string, municipality: string } {
	let code = provinceCodeOf(province)
	let name: string | null = null
	if (code) {
		name = municipalityIn(code, municipality)
	} else {
		const found = uniqueMunicipality(municipality) ?? uniqueMunicipality(province)
		if (found) {
			code = found.code
			name = municipalityIn(code, municipality) ?? found.name
		}
	}
	const provinceName = provinceNameOf(code)
	if (!provinceName) return { province: '', municipality: '' }
	return { province: provinceName, municipality: name ?? '' }
}
