import { useTranslation } from 'react-i18next'

// UI
import QPSheet from '../../../../ui/QPSheet'
import QPKeyValueRow from '../../../../ui/particles/QPKeyValueRow'

// Modelo
import { formatSat, paymentTime, paymentTotalSat } from '../../../../wallet/lightning/lightningModel'
import { formatUsd } from '../walletFormat'
import { getDateLocale } from '../../../../i18n'
import type { WalletLnPayment } from '../../../../types/domain'

type Props = {
	payment: WalletLnPayment | null
	payoutLabel: string | null
	onClose: () => void
}

/**
 * Detalle de un movimiento Lightning: importe, comisión, estado, fecha, descripción (la de un
 * cobro la escribió quien pagó y no está verificada) y el hash del pago, copiable.
 */
const LightningPaymentSheet = ({ payment, payoutLabel, onClose }: Props) => {

	const { t } = useTranslation()
	const locale = getDateLocale()
	const sats = (n: number) => t('crypto.lightning.sats', { amount: formatSat(n, locale) })

	return (
		<QPSheet visible={!!payment} onClose={onClose} title={payment ? t(`crypto.lightning.payments.kind.${payment.kind}`) : ''}>
			{!!payment && (
				<>
					<QPKeyValueRow label={t('crypto.lightning.detail.amount')} value={sats(payment.amount_sat)} numeric />
					{payment.usd !== null && <QPKeyValueRow label={t('crypto.lightning.detail.usd')} value={`≈ ${formatUsd(payment.usd)}`} numeric />}
					{payment.fee_sat > 0 && <QPKeyValueRow label={t('crypto.lightning.detail.fee')} value={sats(payment.fee_sat)} numeric />}
					{payment.kind === 'send' && payment.fee_sat > 0 && <QPKeyValueRow label={t('crypto.lightning.detail.total')} value={sats(paymentTotalSat(payment))} numeric />}
					<QPKeyValueRow label={t('crypto.lightning.detail.status')} value={t(`crypto.lightning.payments.status.${payment.status}`)} />
					<QPKeyValueRow label={t('crypto.lightning.detail.date')} value={new Date(paymentTime(payment)).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })} />
					{!!payment.payout && (
						<>
							<QPKeyValueRow label={t('crypto.lightning.detail.payoutTo')} value={payoutLabel ?? payment.payout.asset} />
							<QPKeyValueRow label={t('crypto.lightning.detail.payoutAmount')} value={payment.payout.amount} numeric />
							<QPKeyValueRow label={t('crypto.lightning.detail.address')} value={payment.payout.address} address copy />
							{!!payment.payout.txid && <QPKeyValueRow label={t('crypto.lightning.detail.txid')} value={payment.payout.txid} mono copy />}
						</>
					)}
					{!!payment.description && (
						<QPKeyValueRow label={t(payment.kind === 'receive' ? 'crypto.lightning.detail.payerNote' : 'crypto.lightning.detail.description')} value={payment.description} />
					)}
					{!!payment.payment_hash && <QPKeyValueRow label={t('crypto.lightning.detail.hash')} value={payment.payment_hash} mono copy last />}
				</>
			)}
		</QPSheet>
	)
}

export default LightningPaymentSheet
