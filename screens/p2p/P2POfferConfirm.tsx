import { useState } from "react"
import { useTranslation } from "react-i18next"

import QPConfirmDialog from "../../ui/QPConfirmDialog"
import type { QPConfirmDialogProps } from "../../ui/QPConfirmDialog"

import type { P2POffer } from "../../types/domain"

/** Acción de trade pendiente de confirmar. */
export type P2PConfirmAction = 'cancel' | 'dispute' | 'markPaid' | 'received'

type P2POfferConfirmProps = {
	/** Acción abierta, o null cuando no hay confirmación en curso. */
	action: P2PConfirmAction | null
	onClose: () => void
	onConfirm: () => void
	p2p: P2POffer | null | undefined
	counterparty?: { username?: string | null } | null
	/** Orden de una oferta por rango: cancelar es renunciar a ESA parte. */
	isOrder?: boolean
	/** Banderas de envío por acción (las expone `useP2POfferDetail`). */
	loading: { cancel?: boolean, markPaid?: boolean, received?: boolean }
}

type ConfirmCopy = Pick<QPConfirmDialogProps, 'icon' | 'tone' | 'title' | 'body' | 'warning' | 'confirmLabel' | 'loading'>

/**
 * Confirmación de las acciones de trade (cancelar / disputar / marcar pagado / liberar) con
 * resumen explícito y aviso de seguridad. El diálogo queda montado y se cierra con su fundido:
 * la última acción se recuerda para que el texto no desaparezca mientras se va.
 */
const P2POfferConfirm = ({ action, onClose, onConfirm, p2p, counterparty, isOrder = false, loading }: P2POfferConfirmProps) => {

	const { t } = useTranslation()
	// Estado derivado de la prop (patrón de React: setState en render con guarda), no un ref
	// escrito en render
	const [lastAction, setLastAction] = useState<P2PConfirmAction>('cancel')
	if (action && action !== lastAction) { setLastAction(action) }
	const shown = action ?? lastAction

	const counterpartyName = counterparty?.username ? `@${counterparty.username}` : t('p2p.offer.counterpartyFallback')
	const railAmount = `${p2p?.receive} ${p2p?.Coin?.name || ""}`.trim()
	const configs: Record<P2PConfirmAction, ConfirmCopy> = {
		cancel: isOrder ? {
			icon: "ban", tone: 'danger',
			title: t('p2p.flexible.confirm.cancel.title'),
			body: t('p2p.flexible.confirm.cancel.body', { amount: p2p?.amount }),
			warning: t('p2p.flexible.confirm.cancel.warning'),
			confirmLabel: t('p2p.offer.confirm.cancel.confirmLabel'),
			loading: loading.cancel,
		} : {
			icon: "ban", tone: 'danger',
			title: t('p2p.offer.confirm.cancel.title'),
			body: t('p2p.offer.confirm.cancel.body'),
			confirmLabel: t('p2p.offer.confirm.cancel.confirmLabel'),
			loading: loading.cancel,
		},
		// Quien recibe el fiat no cancela una orden (el otro pudo pagar ya): la lleva a revisión
		dispute: {
			icon: "scale-balanced", tone: 'warning',
			title: t('p2p.flexible.confirm.dispute.title'),
			body: t('p2p.flexible.confirm.dispute.body', { counterparty: counterpartyName }),
			warning: t('p2p.flexible.confirm.dispute.warning'),
			confirmLabel: t('p2p.flexible.confirm.dispute.confirmLabel'),
			loading: loading.cancel,
		},
		markPaid: {
			icon: "money-bill-wave", tone: 'success',
			title: t('p2p.offer.confirm.markPaid.title'),
			body: t('p2p.offer.confirm.markPaid.body', { amount: railAmount, counterparty: counterpartyName }),
			warning: t('p2p.offer.confirm.markPaid.warning'),
			confirmLabel: t('p2p.offer.confirm.markPaid.confirmLabel'),
			loading: loading.markPaid,
		},
		received: {
			icon: "lock-open", tone: 'warning',
			title: t('p2p.offer.confirm.release.title'),
			body: t('p2p.offer.confirm.release.body', { amount: p2p?.amount, counterparty: counterpartyName }),
			warning: t('p2p.offer.confirm.release.warning', { amount: railAmount }),
			confirmLabel: t('p2p.offer.confirm.release.confirmLabel'),
			loading: loading.received,
		},
	}

	const copy = configs[shown]
	return (
		<QPConfirmDialog
			visible={!!action}
			onClose={onClose}
			onConfirm={onConfirm}
			{...copy}
			title={copy.title ?? ''}
			confirmLabel={copy.confirmLabel ?? ''}
			loading={!!copy.loading}
			// Liberar entrega el dinero a la otra parte; marcar pagado o cancelar no mueven saldo
			hold={shown === 'received'}
			testID="p2p-confirm"
		/>
	)
}

export default P2POfferConfirm
