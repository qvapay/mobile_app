import { useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

import { useTheme } from '../../../theme/ThemeContext'
import { useTextStyles } from '../../../theme/themeUtils'
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPInput from '../../../ui/particles/QPInput'
import QPNotice from '../../../ui/particles/QPNotice'

import { guestApi } from '../../../api/guestApi'
import { useWallet } from '../../../wallet/WalletContext'
import { classifyGuestError, guestErrorText, ownRefundAddress, refundAddressProblem } from './guestRules'

type Props = {
	code: string
	email: string
	/** Familia de la red con la que se pagó (`tron`, `evm`, `lightning`…). */
	network: string | null
	/** Nombre de la red para una persona. */
	networkLabel: string
	/** El servidor ya tiene una dirección (se puede corregir mientras siga `refund_due`). */
	addressSet: boolean
	onSaved: () => void
}

/**
 * Dónde devolver el dinero de un pedido que no se pudo entregar. Se valida con las reglas del
 * servidor antes de mandarla y, si hay wallet en el teléfono con esa red, se sugiere la propia.
 */
const GuestRefundForm = ({ code, email, network, networkLabel, addressSet, onSaved }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const { hasWallet, addresses } = useWallet()

	const [editing, setEditing] = useState(!addressSet)
	const [address, setAddress] = useState('')
	const [submitted, setSubmitted] = useState(false)
	const [saving, setSaving] = useState(false)
	const inFlight = useRef(false)

	const lightning = network === 'lightning'
	const mine = hasWallet ? ownRefundAddress(network, addresses) : null
	const problem = refundAddressProblem(network, address)
	const shownProblem = submitted || address.length > 0 ? problem : null

	const save = async () => {
		setSubmitted(true)
		if (problem || inFlight.current) { return }
		inFlight.current = true
		setSaving(true)
		const result = await guestApi.setRefundAddress(code, email, address.trim())
		inFlight.current = false
		setSaving(false)
		if (result.success) {
			toast.success(t('store.guest.refund.saved'))
			setEditing(false)
			setAddress('')
			setSubmitted(false)
			onSaved()
			return
		}
		toast.error(guestErrorText(classifyGuestError(result), t))
	}

	if (!editing) {
		return (
			<QPNotice
				tone="success"
				action={<QPButton title={t('store.guest.refund.change')} size="sm" variant="secondary" onPress={() => setEditing(true)} testID="guest-refund-change" />}
				testID="guest-refund-set"
			>
				{t('store.guest.refund.addressSet')}
			</QPNotice>
		)
	}

	return (
		<QPCard title={t('store.guest.refund.title')} testID="guest-refund-form">
			<View style={styles.stack}>
				<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('store.guest.refund.body', { network: networkLabel })}</Text>
				<QPInput
					prelabel={lightning ? t('store.guest.refund.lightningLabel') : t('store.guest.refund.addressLabel', { network: networkLabel })}
					value={address}
					onChangeText={setAddress}
					autoCapitalize="none"
					autoCorrect={false}
					maxLength={191}
					editable={!saving}
					highlightAddress={!lightning}
					testID="guest-refund-address"
				/>
				{lightning && <Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>{t('store.guest.refund.lightningHint')}</Text>}
				{shownProblem && (
					<Text style={[textStyles.caption, { color: theme.colors.dangerText }]} testID="guest-refund-problem">
						{t(`store.guest.refund.problems.${shownProblem}`, { network: networkLabel })}
					</Text>
				)}
				{!!mine && address.trim() !== mine && (
					<QPButton title={t('store.guest.refund.useMine')} icon="wallet" variant="secondary" size="sm" onPress={() => setAddress(mine)} disabled={saving} testID="guest-refund-mine" />
				)}
				<QPButton title={t('store.guest.refund.save')} onPress={save} loading={saving} disabled={saving} testID="guest-refund-save" />
			</View>
		</QPCard>
	)
}

const styles = StyleSheet.create({
	stack: { gap: 12 },
})

export default GuestRefundForm
