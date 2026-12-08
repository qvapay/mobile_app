import { useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

import { useTheme } from '../../../theme/ThemeContext'
import { useTextStyles } from '../../../theme/themeUtils'
import QPButton from '../../../ui/particles/QPButton'
import ReceiptCard from '../../../ui/store/ReceiptCard'
import type { ReceiptRow } from '../../../ui/store/ReceiptCard'
import EsimInstallCard from '../esim/EsimInstallCard'

import { guestApi } from '../../../api/guestApi'
import { classifyGuestError, guestErrorText } from './guestRules'
import type { GuestDelivery, GuestSource } from '../../../types/domain'

type Props = {
	code: string
	email: string
	source: GuestSource
	phoneLast4: string | null
}

/**
 * Lo entregado de un pedido sin cuenta. Se pide al tocar (con el correo del pedido: el código
 * solo no abre la entrega, que vale dinero) y vive en el estado del componente: NUNCA entra
 * en la caché de React Query ni en el disco, ni en un log.
 */
const GuestDeliveryView = ({ code, email, source, phoneLast4 }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	const [delivery, setDelivery] = useState<GuestDelivery | null>(null)
	const [loading, setLoading] = useState(false)
	const inFlight = useRef(false)

	const open = async () => {
		if (inFlight.current) { return }
		inFlight.current = true
		setLoading(true)
		const result = await guestApi.getDelivery(code, email)
		inFlight.current = false
		setLoading(false)
		if (result.success && result.data) { setDelivery(result.data); return }
		toast.error(guestErrorText(classifyGuestError(result), t))
	}

	const topupLine = source === 'topup'
		? (phoneLast4 ? t('store.guest.delivery.topupDone', { last4: phoneLast4 }) : t('store.guest.delivery.topupDoneNoPhone'))
		: null

	if (!delivery) {
		return (
			<View style={styles.stack}>
				{topupLine && <Text style={[textStyles.h6, styles.centered, { color: theme.colors.secondaryText }]}>{topupLine}</Text>}
				<QPButton title={t('store.guest.checkout.viewDelivery')} icon="receipt" onPress={open} loading={loading} disabled={loading} testID="guest-view-delivery" />
			</View>
		)
	}

	const extraValue = delivery.extra?.value?.trim()
	const candidates: (ReceiptRow | null)[] = [
		delivery.voucher ? { key: 'voucher', label: t('store.guest.delivery.voucher'), value: delivery.voucher, copy: true } : null,
		delivery.epin ? { key: 'epin', label: t('store.guest.delivery.epin'), value: delivery.epin, copy: true } : null,
		extraValue ? { key: 'extra', label: delivery.extra?.label || t('store.purchaseDetail.extraCode.reference'), value: extraValue, copy: true } : null,
		delivery.confirmation ? { key: 'confirmation', label: t('store.guest.delivery.confirmation'), value: delivery.confirmation, copy: true } : null,
		delivery.redemption_url ? { key: 'redemptionUrl', label: t('store.guest.delivery.redeem'), value: delivery.redemption_url, link: true } : null,
	]
	const rows = candidates.filter((row): row is ReceiptRow => row !== null)

	return (
		<View style={styles.stack} testID="guest-delivery">
			{topupLine && <Text style={[textStyles.h6, styles.centered, { color: theme.colors.secondaryText }]}>{topupLine}</Text>}
			<ReceiptCard title={t('store.guest.delivery.title')} rows={rows} testID="guest-delivery-receipt" />
			{!!delivery.extra?.hint && <Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{delivery.extra.hint}</Text>}
			{delivery.esim && <EsimInstallCard esim={delivery.esim} testID="guest-delivery-esim" />}
		</View>
	)
}

const styles = StyleSheet.create({
	stack: { gap: 12, alignSelf: 'stretch' },
	centered: { textAlign: 'center' },
})

export default GuestDeliveryView
