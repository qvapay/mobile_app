import { useTranslation } from 'react-i18next'
import type { StyleProp, ViewStyle } from 'react-native'

import QPCard from '../../ui/particles/QPCard'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import { displayTick } from '../../helpers/displayTick'
import { feeBreakdownText } from './withdrawFees'
import type { FeeParts } from './withdrawFees'
import type { Coin } from '../../types/domain'

type WithdrawSummaryCardProps = {
	/** Bruto que sale del saldo. */
	amount: number
	/** Comisión total que cobra el servidor (con el cargo de entrega del efectivo, si lo hay). */
	fee: number
	/** Desglose de la comisión de la moneda; `null` = solo el total. */
	parts: FeeParts | null
	/** Lo que llega, en dólares. */
	receiveUsd: number
	/** Lo que llega, en la moneda (tal cual lo enseña la tarjeta «Recibir»). */
	amountCoin: string
	coin: Coin
	style?: StyleProp<ViewStyle>
}

/**
 * Lo último que se lee antes de mandar el dinero: qué se retira, cuánto cuesta y cuánto
 * llega. Va encima de los recuadros del PIN, que por sí solos no repiten nada.
 */
const WithdrawSummaryCard = ({ amount, fee, parts, receiveUsd, amountCoin, coin, style }: WithdrawSummaryCardProps) => {

	const { t } = useTranslation()
	const inCoin = [`${amountCoin} ${displayTick(coin.tick)}`, coin.network].filter(Boolean).join(' · ')

	return (
		<QPCard title={t('withdraw.confirm.summary.title')} style={style} testID="withdraw-summary">
			<QPKeyValueRow label={t('withdraw.confirm.summary.amount')} value={`$${amount.toFixed(2)}`} numeric />
			<QPKeyValueRow label={t('withdraw.confirm.summary.fee')} value={feeBreakdownText(t, fee, parts)} numeric />
			<QPKeyValueRow label={t('withdraw.confirm.summary.received')} value={`$${Math.max(0, receiveUsd).toFixed(2)}`} strongLabel numeric />
			<QPKeyValueRow label={t('withdraw.confirm.summary.inCoin')} value={inCoin} numeric last />
		</QPCard>
	)
}

export default WithdrawSummaryCard
