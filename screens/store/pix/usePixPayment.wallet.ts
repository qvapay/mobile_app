import type { PixCheckoutInput } from '../../../api/pixApi'
import type { PixOffer } from './pixRules'
import type { PixSurface } from '../../../types/domain'

// Mismos tipos que la app completa (usePixPayment.ts)
export type PixPurchaseFields = Omit<PixCheckoutInput, 'source'>

type Args = {
	surface: PixSurface
	/** Lo que costaría con saldo, en USD. */
	base: number
	/** Solo se pregunta al servidor cuando la compra ya va a pagarse. */
	enabled: boolean
	/** Esta compra concreta nunca se paga con PIX, aunque la superficie esté abierta. */
	excluded?: boolean
	/** El precio no incluye algo que el servidor sí cobra (el envío del carrito). */
	estimate?: boolean
	/** Campos de la compra, o null si aún falta algo (quien la construye ya avisa). */
	buildBody: () => PixPurchaseFields | null | Promise<PixPurchaseFields | null>
	/** Pantallas que salen al terminar pagado, contando el QR (2 = también el wizard). */
	doneDepth?: number
	/**
	 * Solo el carrito: las líneas que se mandan. Se apuntan con el cobro al crearlo, porque al
	 * pagarse salen del carrito esas y no las que haya entonces (ver `pixCartLines`).
	 */
	cartKeys?: string[]
	/** Elegir PIX apaga el descuento en sats: no se aplica a un pago con PIX. */
	onChoose?: () => void
	/** El servidor exige el nombre del destinatario (recarga a Cuba). */
	onRecipientRequired?: () => void
}

export type PixPayment = {
	offer: PixOffer
	/** El usuario eligió pagar con PIX y ahora mismo se puede. */
	selected: boolean
	starting: boolean
	estimate: boolean
	holdHours: number | undefined
	payLabel: string
	choose: (usePix: boolean) => void
	openCpf: () => void
	openGold: () => void
	pay: () => Promise<void>
}

const HIDDEN: PixOffer = { kind: 'hidden' }

const OFF: PixPayment = {
	offer: HIDDEN, selected: false, starting: false, estimate: false, holdHours: undefined, payLabel: '',
	choose: () => {}, openCpf: () => {}, openGold: () => {}, pay: async () => {},
}

/** PIX paga compras de una cuenta: en la edición sin cuenta no existe. */
export default function usePixPayment(_args: Args): PixPayment { return OFF }
