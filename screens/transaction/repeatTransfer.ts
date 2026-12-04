/**
 * «Repetir» una transferencia enviada: de la transacción del historial salen
 * los params con los que se abre `Send` relleno (destinatario, importe y nota).
 * No mueve dinero: el usuario revisa en Send y confirma con PIN en SendConfirm.
 *
 * PURO (sin react-native): se testea con `@jest-environment node`.
 */
import { parseTransactionDescription } from '../../helpers/stickers'
import type { Transaction } from '../../types/domain'

/** Lo que `Send` acepta por params para arrancar relleno. */
export type RepeatTransferParams = { user_uuid: string, send_amount: string, description?: string }

/**
 * qpweb (`app/api/transaction/transfer/route.ts`) marca así cada transferencia
 * entre usuarios. Las invitaciones por correo llevan `INVITE_TRANSFER_` (el
 * destinatario es una cuenta sin reclamar que la búsqueda no devuelve).
 */
const TRANSFER_REMOTE_PREFIX = 'TRANSFER_TO_'

/** La nota que pone el servidor cuando la transferencia salió sin nota. */
const SERVER_DEFAULT_DESCRIPTION = /^TRANSFER @\S+ → /

/**
 * Importe a 2 decimales sin ceros sobrantes ("10", "10.5", "10.25").
 * @returns null si no es un importe positivo.
 */
export const repeatAmount = (amount: Transaction['amount']): string | null => {
	const value = Number(amount)
	if (!Number.isFinite(value) || value <= 0) return null
	return String(Number(value.toFixed(2)))
}

/**
 * Params para repetir la transferencia, o null si no es una transferencia que
 * YO envié a otro usuario (recibidas, pagos a comercios, P2P, retiros,
 * depósitos, tienda, invitaciones…). Sin `remote_id` tampoco: mejor no
 * ofrecerlo que ofrecerlo en algo que no es una transferencia.
 * @param tx - Transacción en forma lista (PascalCase) o detalle (minúsculas).
 * @param myUuid - uuid de la cuenta con sesión.
 * @param options.isGold - Con GOLD vigente se conserva un sticker (como el selector de Send).
 */
export const repeatTransferParams = (tx: Transaction | null | undefined, myUuid: string | null | undefined, { isGold = false }: { isGold?: boolean } = {}): RepeatTransferParams | null => {
	if (!tx || !myUuid) return null
	if (typeof tx.remote_id !== 'string' || !tx.remote_id.startsWith(TRANSFER_REMOTE_PREFIX)) return null
	if (tx.app ?? tx.App) return null

	const payer = tx.paid_by ?? tx.PaidBy
	const recipient = tx.user ?? tx.User
	if (!payer || payer.uuid !== myUuid) return null
	if (!recipient?.uuid || recipient.uuid === myUuid) return null

	const send_amount = repeatAmount(tx.amount)
	if (!send_amount) return null

	const params: RepeatTransferParams = { user_uuid: recipient.uuid, send_amount }
	const description = tx.description?.trim()
	if (description && !SERVER_DEFAULT_DESCRIPTION.test(description)) {
		const isSticker = parseTransactionDescription(description).type === 'sticker'
		if (!isSticker || isGold) params.description = description
	}
	return params
}
