/**
 * Aviso a quien va a pagar un trato P2P en un método cubano: paga solo a la tarjeta (o al número)
 * del trato. Espejo de `scripts/p2p/pay-target.ts` de qpweb: un cambio va en los dos repos.
 *
 * Nació de la oferta d9e161da (16 dic 2026): un tercero con los teléfonos públicos de dos ofertas
 * escribió a la compradora por WhatsApp haciéndose pasar por el dueño, le dio su propia tarjeta y
 * los 34.434 CUP no se recuperaron.
 */

// Tarjetas cubanas (lista de `CARD_NUMBER_TICKS` de qpweb) y saldo móvil, que se paga a un número.
const CARD_TICKS = new Set(['BANK_CUP', 'BANK_MLC', 'CLASICA', 'BANDECPREPAGO'])
const PHONE_TICKS = new Set(['ETECSA', 'BOLSATM', 'BOLSA_TM'])

export type PayTargetNotice = { titleKey: string, messageKey: string }

/**
 * Claves i18n del aviso, o null si el método no es una tarjeta cubana ni saldo móvil (el
 * efectivo no lo lleva). En una venta los datos están en la oferta; en una compra los da la otra
 * parte por el chat, así que «la que aparece aquí» sería falso.
 */
export const payTargetNotice = ({ tick, type }: { tick?: string | null, type?: string | null }): PayTargetNotice | null => {
	const coin = String(tick || '').trim().toUpperCase()
	const kind = CARD_TICKS.has(coin) ? 'card' : PHONE_TICKS.has(coin) ? 'phone' : null
	if (!kind) return null
	const where = type === 'buy' ? 'Chat' : 'Here'
	return {
		titleKey: `p2p.payTarget.${kind}${where}`,
		messageKey: `p2p.payTarget.${kind}Scam`,
	}
}

/** Solo quien paga, con el trato en curso (antes de marcar pagado y mientras sigue abierto). */
export const showPayTargetNotice = ({ isPayer, status, isFlexibleOverview }: { isPayer: boolean, status?: string | null, isFlexibleOverview?: boolean }) =>
	!!isPayer && status === 'processing' && !isFlexibleOverview
