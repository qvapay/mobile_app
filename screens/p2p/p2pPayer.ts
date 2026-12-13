import { normalizeMethodDetails } from '../withdraw/paymentMethodDetails'
import type { SavedPaymentMethod } from '../withdraw/paymentMethodDetails'
import type { P2PPayerConfig, P2PPayerPayload, P2PPayerRelationship } from '../../types/domain'

export type { P2PPayerConfig, P2PPayerPayload }

/**
 * «¿Desde qué cuenta vas a pagar?» (Build 1 de fund flows, F5 lado de compra; qpweb 4.112.0,
 * PR #577). Lógica PURA, espejo de `scripts/compliance/p2p-payer-rules.ts` y del `payerPayload`
 * de `components/p2p/PayerPicker.tsx` de qpweb. Contrato en `content/docs/p2p/apply.mdx` y
 * `create.mdx`, sección «Quién paga».
 *
 * Es SOLO registro: el servidor nunca rechaza por esto (un `payer` mal formado se ignora y
 * queda en el log). Lo único que frena es la app, que apaga el botón hasta elegir.
 *
 * Quién decide si se pregunta es el servidor: `p2p_payer` de `/user/extended` combina la clase
 * de la cuenta (Cuba) con el ajuste del panel (`P2P_PAYER_RECORD`), y trae la lista de métodos
 * de EE. UU. La app NO guarda copia de esa lista: puede cambiar.
 */

/** Parentesco con el titular de la cuenta que paga. Los textos viven en i18n (`p2p.payer.relationships.*`). */
export const PAYER_RELATIONSHIPS: readonly P2PPayerRelationship[] = [
	'self', 'parent', 'child', 'sibling', 'grandparent', 'grandchild', 'uncle', 'cousin', 'spouse', 'relative', 'friend',
]
export type PayerRelationship = P2PPayerRelationship

export const PAYER_NAME_MIN = 3
export const PAYER_NAME_MAX = 120
/** País de la cuenta que paga cuando se escribe a mano. */
export const PAYER_DEFAULT_COUNTRY = 'US'

/** Elección en pantalla. */
export type PayerChoice = {
	source: 'saved' | 'typed' | null
	payment_method_id: string | null
	name: string
	country: string
	relationship: PayerRelationship | ''
}

export const EMPTY_PAYER: PayerChoice = { source: null, payment_method_id: null, name: '', country: PAYER_DEFAULT_COUNTRY, relationship: '' }

/**
 * ¿Esta operación lleva la pregunta? Quien paga el fiat es el que TOMA una venta o PUBLICA
 * una compra. Sin `p2p_payer` (qpweb anterior) o con `ask: false`, nunca.
 */
export const payerApplies = (
	user: { p2p_payer?: unknown } | null | undefined,
	{ action, offerType, tick }: { action: 'apply' | 'create', offerType: string | null | undefined, tick: string | null | undefined },
): boolean => {
	const config = user?.p2p_payer as P2PPayerConfig | null | undefined
	if (!config || config.ask !== true || !Array.isArray(config.ticks)) return false
	const paysFiat = action === 'apply' ? offerType === 'sell' : offerType === 'buy'
	if (!paysFiat) return false
	const wanted = String(tick || '').toUpperCase()
	return !!wanted && config.ticks.some(t => String(t).toUpperCase() === wanted)
}

// Nombre de una persona: solo letras, espacios, apóstrofo, punto y guion; espacios juntos colapsados
const cleanName = (raw: unknown): string => String(raw ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
const NAME_OK = /^[\p{L}][\p{L} .'’-]*$/u

/** ¿Vale el nombre escrito a mano? Mismas reglas que el servidor. */
export const payerNameValid = (raw: unknown): boolean => {
	const name = cleanName(raw)
	return name.length >= PAYER_NAME_MIN && name.length <= PAYER_NAME_MAX && NAME_OK.test(name)
}

// Campo del método con el nombre del titular («Nombre y Apellidos») y el que identifica la cuenta
const NAME_FIELD = /nombre/i
const HANDLE_FIELD = /correo|celular|tel[eé]fono|usuario|email|enlace|cuenta/i

/** Id del método guardado tal como lo espera el servidor (solo cifras), o null. */
export const savedMethodId = (method: SavedPaymentMethod | null | undefined): string | null => {
	const id = String(method?.id ?? '').trim()
	return /^\d{1,19}$/.test(id) ? id : null
}

/**
 * Fila de un método guardado: el nombre del titular de título y, debajo, el nombre del método
 * y el correo, teléfono, usuario o enlace («Mi Zelle · ana@correo.com»). Sin nombre de
 * titular, el título es el nombre del método.
 */
export const savedMethodLabel = (method: SavedPaymentMethod, fallbackTitle: string): { title: string, subtitle: string | null } => {
	let holder = ''
	let handle: string | null = null
	for (const { name, value } of normalizeMethodDetails(method?.details ?? method?.Details)) {
		const v = value.trim()
		if (!v) continue
		if (!holder && NAME_FIELD.test(name)) holder = cleanName(v)
		else if (!handle && HANDLE_FIELD.test(name)) handle = v
	}
	const methodName = String(method?.name || '').trim()
	const title = holder || methodName || fallbackTitle
	const subtitle = [holder ? methodName : null, handle].filter(Boolean).join(' · ') || null
	return { title, subtitle }
}

/** ¿Se puede enviar? Un método guardado basta; escrito a mano, un nombre válido. El parentesco es opcional. */
export const payerChoiceComplete = (choice: PayerChoice | null | undefined): boolean => {
	if (!choice?.source) return false
	if (choice.source === 'saved') return !!choice.payment_method_id
	return payerNameValid(choice.name)
}

/** Cuerpo de `payer`, o null sin elección completa. Con `saved` el nombre lo saca el servidor: no se manda. */
export const payerPayload = (choice: PayerChoice | null | undefined): P2PPayerPayload | null => {
	if (!choice || !payerChoiceComplete(choice)) return null
	const relationship = (PAYER_RELATIONSHIPS as readonly string[]).includes(choice.relationship) ? choice.relationship as PayerRelationship : null
	if (choice.source === 'saved') return { source: 'saved', payment_method_id: choice.payment_method_id!, relationship }
	const country = /^[A-Za-z]{2}$/.test(choice.country) ? choice.country.toUpperCase() : null
	return { source: 'typed', name: cleanName(choice.name), country, relationship }
}

/** Nombre de quien paga para el resumen del modal de aplicar (null si no se sabe). */
export const payerDisplayName = (choice: PayerChoice | null | undefined, methods: SavedPaymentMethod[], fallbackTitle: string): string | null => {
	if (!choice || !payerChoiceComplete(choice)) return null
	if (choice.source === 'typed') return cleanName(choice.name)
	const method = methods.find(m => savedMethodId(m) === choice.payment_method_id)
	return method ? savedMethodLabel(method, fallbackTitle).title : null
}
