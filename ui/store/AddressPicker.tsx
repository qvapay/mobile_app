import { View, Text, StyleSheet, Pressable } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../particles/QPIcon'
import QPRadio from '../particles/QPRadio'

import type { TextStyle } from 'react-native'
import type { Theme } from '../../theme/ThemeContext'
import { surfaceCard, tint } from '../../theme/themeUtils'

import { formatAddress } from './shippingAddress'
import type { ShippingAddress } from './shippingAddress'

type Props = {
	/** Saved addresses from `shopApi.getShippingAddresses`. */
	addresses: ShippingAddress[]
	/** Whether the "new address" row is selected. */
	useNewAddress: boolean
	/** Selected saved-address uuid. */
	selectedUuid: string | null
	/** `(uuid) => void`. */
	onSelectAddress: (uuid: string) => void
	/** Selects the "new address" row. */
	onNewAddress: () => void
	/** Why an address can't be used for this purchase (null = usable): dimmed, with the reason. */
	issueFor?: (address: ShippingAddress) => string | null
	/** Whether an unusable address is fixed by completing it (a Cuban one without ID card…). */
	needsCompletion?: (address: ShippingAddress) => boolean
	/** Opens the form to complete that address. */
	onComplete?: (uuid: string) => void
	/** Address being completed right now (its form is open below the list). */
	editingUuid?: string | null
	theme: Theme
	textStyles: Record<string, TextStyle>
}

/**
 * Saved-address radio list + "new address" row, shared by the assisted
 * shopping checkout and the marketplace cart. Presentational: theme and
 * textStyles arrive via props. An address the purchase can't use stays
 * selectable (so the cart can say why per line) but reads dimmed with its
 * reason, and one that only needs data (a Cuban address without the ID card
 * or with a municipality typed by hand) offers «Completar dirección».
 */
const AddressPicker = ({ addresses, useNewAddress, selectedUuid, onSelectAddress, onNewAddress, issueFor, needsCompletion, onComplete, editingUuid = null, theme, textStyles }: Props) => {
	const { t } = useTranslation()
	return (
	<View style={{ marginTop: 12, gap: 8 }}>
		{addresses.map(address => {
			const selected = !useNewAddress && selectedUuid === address.uuid
			const editing = editingUuid === address.uuid
			const issue = editing ? null : issueFor?.(address) || null
			const completable = !editing && !!onComplete && !!needsCompletion?.(address)
			return (
				<Pressable
					key={address.uuid}
					style={[
						surfaceCard(theme),
						styles.addressCard,
						selected && { backgroundColor: tint(theme, 'primary'), borderWidth: 1, borderColor: theme.colors.primary },
					]}
					onPress={() => onSelectAddress(address.uuid)}
					accessibilityRole="radio"
					accessibilityState={{ selected }}
				>
					<QPRadio selected={selected} />
					<View style={{ flex: 1 }}>
						<View style={[issue && !selected && styles.dimmed]}>
							<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold }]}>
								{address.label || t('ui.addressPicker.addressFallback')}{address.is_default ? t('ui.addressPicker.defaultSuffix') : ''}
							</Text>
							<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: theme.spacing.xs }]} numberOfLines={2}>
								{formatAddress(address)}
							</Text>
						</View>
						{editing && (
							<Text style={[textStyles.caption, styles.note, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium }]}>
								{t('ui.addressPicker.completing')}
							</Text>
						)}
						{!!issue && (
							<Text style={[textStyles.caption, styles.note, { color: selected ? theme.colors.warningText : theme.colors.tertiaryText }]}>
								{issue}
							</Text>
						)}
						{completable && (
							<Pressable onPress={() => onComplete!(address.uuid)} hitSlop={8} style={styles.completeLink} accessibilityRole="button">
								<Text style={[textStyles.caption, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('ui.addressPicker.complete')}</Text>
							</Pressable>
						)}
					</View>
				</Pressable>
			)
		})}

		<Pressable
			style={[
				surfaceCard(theme),
				styles.addressCard,
				useNewAddress && { backgroundColor: tint(theme, 'primary'), borderWidth: 1, borderColor: theme.colors.primary },
			]}
			onPress={onNewAddress}
		>
			<QPIcon name="plus" size={14} color={useNewAddress ? theme.colors.primaryInk : theme.colors.secondaryText} />
			<Text style={[textStyles.h6, { fontFamily: theme.typography.fontFamily.semiBold, color: useNewAddress ? theme.colors.primaryInk : theme.colors.primaryText }]}>
				{t('ui.addressPicker.newAddress')}
			</Text>
		</Pressable>
	</View>
	)
}

const styles = StyleSheet.create({
	addressCard: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
		padding: 16,
	},
	dimmed: {
		opacity: 0.55,
	},
	note: {
		marginTop: 4,
	},
	completeLink: {
		alignSelf: 'flex-start',
		marginTop: 8,
	},
})

export default AddressPicker
