import type { Tone } from '../theme/themeUtils'

/**
 * LA tabla de estado → tono (espejo de `lib/status-tone.ts` de qpweb): «Procesando» nunca es
 * azul en una pantalla y naranja en otra. Cubre transacciones, compras, retiros, P2P y facturas.
 *
 *   pendiente / sin pagar           → warning (ámbar)
 *   abierto / procesando / contactado → info (azul)
 *   en revisión                     → primary (morado)
 *   pagado / completado / recibido  → success
 *   fallido / cancelado / rechazado → danger
 *   borrado / desconocido           → neutral
 *
 * @param status - Estado tal como llega de la API (insensible a mayúsculas).
 * @returns El tono semántico.
 */
export const statusTone = (status: string | null | undefined): Tone => {
	switch ((status ?? '').toLowerCase()) {
		case 'pending': case 'unpaid': case 'waiting': case 'awaiting_payment': case 'verifying':
			return 'warning'
		case 'open': case 'processing': case 'contacted': case 'in_progress':
			return 'info'
		case 'revision': case 'reviewing': case 'review': case 'disputed':
			return 'primary'
		case 'paid': case 'completed': case 'received': case 'approved': case 'delivered': case 'success': case 'confirmed':
			return 'success'
		case 'failed': case 'cancelled': case 'canceled': case 'rejected': case 'expired': case 'declined':
			return 'danger'
		default:
			return 'neutral'
	}
}
