/**
 * «Pagar con mi wallet» un pedido sin cuenta: ¿se puede firmar? Se pregunta justo antes del PIN.
 *
 * El pedido espera UN pago a una dirección de un solo uso. Un segundo pago no se entrega dos
 * veces: lo devuelve una persona. Así que, como el depósito de un intercambio, solo se firma
 * si consta que no salió ninguno desde este teléfono (ni «quizá») Y el pedido sigue sin pagar,
 * a ESA dirección y sin memo (la wallet no sabe mandarlo). Lo que no se pueda comprobar es «no».
 *
 * La nota es la de los depósitos (`exchangeDeposit`), con el espacio de nombres `guest:`.
 */
import { guestApi } from '../../../api/guestApi'
import { isSameAddress } from '../../../wallet/assets'
import type { ChainKind } from '../../../wallet/registry/types'
import { readDepositSent } from '../../crypto/wallet/exchangeDeposit'
import type { SentDeposit } from '../../crypto/wallet/exchangeDeposit'
import { settleDepositNote } from '../../crypto/wallet/depositGuard'
import type { GuestOrder } from '../../../types/domain'
import { guestDepositKey } from './guestRules'

export { guestDepositKey } from './guestRules'

export type GuestDepositCheck =
	| { allowed: true }
	/** Ya salió (o pudo salir) un pago desde esta wallet. */
	| { allowed: false, reason: 'sent', txid: string | null }
	/** El pedido ya no espera pago. */
	| { allowed: false, reason: 'closed' }
	/** No se pudo comprobar la nota o el pedido. */
	| { allowed: false, reason: 'unknown' }
	/** El pedido no cobra en esa dirección (o pide un memo). */
	| { allowed: false, reason: 'foreign' }

type Deps = {
	/** Tiene que LANZAR si el disco no se deja leer. */
	readNote: (key: string) => Promise<SentDeposit | null>
	settle: (note: SentDeposit) => Promise<SentDeposit | null>
	fetchOrder: (code: string) => Promise<GuestOrder | null>
}

const DEFAULT_DEPS: Deps = {
	readNote: key => readDepositSent(key, { strict: true }),
	settle: note => settleDepositNote(note),
	fetchOrder: async code => {
		const result = await guestApi.getOrder(code)
		return result.success && result.data ? result.data : null
	},
}

/**
 * @param code - Código del pedido.
 * @param expected - Adónde se va a enviar y en qué familia de cadena (para comparar direcciones).
 * @param deps - Inyectables para tests.
 */
export async function checkGuestDeposit(code: string, expected: { to: string, kind: ChainKind }, deps: Deps = DEFAULT_DEPS): Promise<GuestDepositCheck> {
	let note: SentDeposit | null
	try { note = await deps.readNote(guestDepositKey(code)) } catch { return { allowed: false, reason: 'unknown' } }
	if (note?.pending) {
		try { note = await deps.settle(note) } catch { return { allowed: false, reason: 'unknown' } }
	}
	if (note) return { allowed: false, reason: 'sent', txid: note.txid }

	let order: GuestOrder | null
	try { order = await deps.fetchOrder(code) } catch { return { allowed: false, reason: 'unknown' } }
	if (!order?.status) return { allowed: false, reason: 'unknown' }
	if (order.status !== 'pending' || order.pay.seen) return { allowed: false, reason: 'closed' }
	if (order.pay.memo) return { allowed: false, reason: 'foreign' }
	if (!order.pay.address || !isSameAddress(expected.kind, order.pay.address, expected.to)) return { allowed: false, reason: 'foreign' }
	return { allowed: true }
}
