import { useMemo } from 'react'
import { View, Text, Pressable, TextInput, StyleSheet } from 'react-native'
import QPIcon from '../../ui/particles/QPIcon'
import QPBadge from '../../ui/particles/QPBadge'
import QPSegmented from '../../ui/particles/QPSegmented'
import { surfaceCard, tint } from '../../theme/themeUtils'
import { useTranslation } from 'react-i18next'

import QPPhoneInput from '../../ui/QPPhoneInput'
import { sanitizeAmountInput } from '../../helpers/amountInput'

import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles, Tone } from '../../theme/themeUtils'
import type { StoreCountry, StoreOffer } from './storeQueries'

// Constantes de módulo con CLAVES de i18n (no copy): se resuelven con t() en
// render para que el idioma activo aplique en vivo
const SUB_TYPE_LABEL_KEY: Record<string, string> = {
	MOBILE: 'store.topupStep1.subTypes.MOBILE',
	DATA: 'store.topupStep1.subTypes.DATA',
	BUNDLE: 'store.topupStep1.subTypes.BUNDLE',
	EXTERIOR: 'store.topupStep1.subTypes.EXTERIOR',
	P2P: 'store.topupStep1.subTypes.P2P',
}
const SUB_TYPE_TONE: Record<string, Tone> = {
	MOBILE: 'info',
	DATA: 'success',
	BUNDLE: 'primary',
	EXTERIOR: 'warning',
	P2P: 'info',
}
const SUBTYPE_TABS = [
	{ key: 'ALL', labelKey: 'store.topupStep1.subTypes.ALL' },
	{ key: 'MOBILE', labelKey: 'store.topupStep1.subTypes.MOBILE' },
	{ key: 'DATA', labelKey: 'store.topupStep1.subTypes.DATA' },
	{ key: 'BUNDLE', labelKey: 'store.topupStep1.subTypes.BUNDLE' },
]

const extractBenefits = (text: unknown): string[] => {
	if (!text) return []
	return String(text).split(/[•|·]+/).map(s => s.trim()).filter(Boolean).filter(s => s.length <= 60).slice(0, 3)
}
const extractHeadline = (text: unknown): string => {
	if (!text) return ''
	const first = String(text).split(/[•|·]+/)[0]?.trim()
	return first || String(text).slice(0, 60)
}

type OfferRowProps = {
	offer: StoreOffer
	selected: boolean
	/** `user.golden_check`: boolean o el 0/1 de MySQL. */
	isGold?: boolean | number
	onSelect: () => void
	theme: Theme
	textStyles: TextStyles
}

const OfferRow = ({ offer, selected, isGold, onSelect, theme, textStyles }: OfferRowProps) => {

	const { t } = useTranslation()
	const isPhonePackage = offer.source === 'cuba'
	const subTypeKey = (offer.sub_type || 'MOBILE').toUpperCase()
	const subTypeLabel = SUB_TYPE_LABEL_KEY[subTypeKey] ? t(SUB_TYPE_LABEL_KEY[subTypeKey]) : subTypeKey
	const subTypeTone = SUB_TYPE_TONE[subTypeKey] || SUB_TYPE_TONE.MOBILE

	const headline = isPhonePackage ? offer.name : extractHeadline(offer.notes || offer.name)
	const description = !isPhonePackage && offer.notes && offer.notes !== headline ? offer.notes : null
	const benefits = isPhonePackage
		? (Array.isArray(offer.notes) ? offer.notes : extractBenefits(offer.notes))
		: extractBenefits(offer.sent_benefits)

	let priceMain: string
	let priceSub: string | null = null
	if (isPhonePackage) {
		const golden = isGold && offer.gold_price && Number(offer.gold_price) < Number(offer.price)
		if (golden) {
			priceMain = `$${Number(offer.gold_price).toFixed(2)}`
			priceSub = `$${Number(offer.price).toFixed(2)}`
		} else { priceMain = `$${Number(offer.price).toFixed(2)}` }
	} else if (offer.price_type === 'FIXED') {
		priceMain = `$${Number(offer.price).toFixed(2)}`
	} else {
		priceMain = `$${offer.price_min} – $${offer.price_max}`
		priceSub = t('store.common.variableAmount')
	}

	return (
		<Pressable
			onPress={onSelect}
			style={[
				surfaceCard(theme),
				styles.offerRow,
				selected && { backgroundColor: tint(theme, 'primary'), borderWidth: 1, borderColor: theme.colors.primary },
			]}
		>
			<View style={{ flex: 1 }}>
				<View style={{ flexDirection: 'row', alignItems: 'center' }}>
					<Text numberOfLines={1} style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, flexShrink: 1 }]}>
						{headline || '—'}
					</Text>
					<QPBadge label={subTypeLabel} tone={subTypeTone} size="sm" style={styles.subType} />
				</View>
				{description && (
					<Text numberOfLines={1} style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: 2 }]}>
						{description}
					</Text>
				)}
				{(benefits.length > 0 || offer.period || (isPhonePackage && offer.external)) && (
					<View style={styles.benefits}>
						{offer.period && <Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>{offer.period}</Text>}
						{isPhonePackage && offer.external && <Text style={[textStyles.caption, { color: theme.colors.warningText }]}>{t('store.topupStep1.subTypes.EXTERIOR')}</Text>}
						{benefits.map((b) => (
							<Text key={b} style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>{b}</Text>
						))}
					</View>
				)}
			</View>
			<View style={styles.price}>
				<Text style={[textStyles.h5, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, fontVariant: ['tabular-nums'] }]}>{priceMain}</Text>
				{priceSub && (
					<Text style={[textStyles.caption, {
						color: theme.colors.tertiaryText,
						textDecorationLine: isPhonePackage && isGold ? 'line-through' : 'none',
					}]}>{priceSub}</Text>
				)}
			</View>
		</Pressable>
	)
}

type Props = {
	country: StoreCountry | null
	phoneNumber: string
	phoneValid: boolean
	onChangePhone: (value: string) => void
	offers: StoreOffer[]
	activeTab: string
	onSelectTab: (value: string) => void
	selectedOffer: StoreOffer | null
	rangeAmount: string
	onSelectOffer: (offer: StoreOffer) => void
	onChangeRange: (value: string) => void
	/** `user.golden_check`: boolean o el 0/1 de MySQL. */
	isGold?: boolean | number
	theme: Theme
	textStyles: TextStyles
}

// Step 1 of the top-up wizard: recipient phone, plan-type tabs, plan list + range amount.
const PhoneTopupStep1 = ({ country, phoneNumber, phoneValid, onChangePhone, offers, activeTab, onSelectTab, selectedOffer, rangeAmount, onSelectOffer, onChangeRange, isGold, theme, textStyles }: Props) => {

	const { t } = useTranslation()

	const availableSubTypes = useMemo(() => {
		const set = new Set(offers.map(o => (o.sub_type || 'MOBILE').toUpperCase()))
		return SUBTYPE_TABS.filter(tab => tab.key === 'ALL' || set.has(tab.key))
	}, [offers])

	const visibleOffers = useMemo(() => {
		if (activeTab === 'ALL') return offers
		return offers.filter(o => (o.sub_type || 'MOBILE').toUpperCase() === activeTab)
	}, [offers, activeTab])

	return (
		<>
			{/* Phone input — país bloqueado al del brand, sin selector */}
			<View style={styles.section}>
				<View style={styles.label}>
					<QPIcon name="phone" size={14} color={theme.colors.primaryText} />
					<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>
						{t('store.topupStep1.recipientNumber')}
					</Text>
				</View>

				<QPPhoneInput
					// `flag`/`dial` del catálogo pueden ser null y QPPhoneInput los declara
					// `string`: se preservan tal cual (cast de tipos, sin cambio de runtime)
					lockedCountry={{ flag: country?.flag as string, dial: country?.dial as string }}
					valid={phoneValid}
					value={phoneNumber}
					onChangeText={onChangePhone}
					placeholder={t('store.topupStep1.localNumberPlaceholder')}
				/>

				{!phoneValid && phoneNumber.length > 0 ? (
					<View style={styles.hintRow}>
						<QPIcon name="circle-exclamation" size={12} color={theme.colors.dangerText} />
						<Text style={[textStyles.caption, { color: theme.colors.dangerText, marginLeft: theme.spacing.sm }]}>
							{t('store.topupStep1.invalidNumberFor', { country: country?.name || '' })}
						</Text>
					</View>
				) : (
					<View style={styles.hintRow}>
						<QPIcon name="circle-info" size={12} color={theme.colors.tertiaryText} />
						<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginLeft: theme.spacing.sm }]}>
							{t('store.topupStep1.onlyNumbersFrom', { flag: country?.flag || '', country: country?.name || '' })}
						</Text>
					</View>
				)}
			</View>

			{/* SubType tabs */}
			{availableSubTypes.length > 2 && (
				<QPSegmented
					variant="underline"
					value={activeTab}
					onChange={onSelectTab}
					style={styles.tabs}
					options={availableSubTypes.map(tab => {
						const cnt = tab.key === 'ALL'
							? offers.length
							: offers.filter(o => (o.sub_type || 'MOBILE').toUpperCase() === tab.key).length
						return { value: tab.key, label: `${t(tab.labelKey)} ${cnt}` }
					})}
				/>
			)}

			{/* Offer list */}
			<View style={styles.section}>
				<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, marginBottom: theme.spacing.smd }]}>
					{t('store.topupStep1.selectPlan')}
				</Text>
				<View style={{ gap: theme.spacing.sm }}>
					{visibleOffers.map((offer: StoreOffer, idx: number) => (
						<OfferRow
							key={offer.offer_id || offer.phone_package_id || idx}
							offer={offer}
							selected={selectedOffer === offer}
							isGold={isGold}
							theme={theme}
							textStyles={textStyles}
							onSelect={() => onSelectOffer(offer)}
						/>
					))}
				</View>

				{selectedOffer?.price_type === 'RANGE' && (
					<View style={[styles.rangeBox, { borderWidth: 1, borderColor: tint(theme, 'primary', 'ring'), backgroundColor: tint(theme, 'primary') }]}>
						<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginBottom: theme.spacing.sm }]}>
							{t('store.common.amountUsdBetween', { min: `$${selectedOffer.price_min}`, max: `$${selectedOffer.price_max}` })}
						</Text>
						<TextInput
							value={rangeAmount}
							onChangeText={(v) => onChangeRange(sanitizeAmountInput(v))}
							keyboardType="decimal-pad"
							placeholder={`${selectedOffer.price_min}`}
							placeholderTextColor={theme.colors.placeholder}
							style={[styles.rangeInput, { color: theme.colors.primaryText, backgroundColor: theme.colors.surface, fontSize: theme.typography.fontSize.md, fontFamily: theme.typography.fontFamily.semiBold, borderRadius: theme.borderRadius.control }, !theme.isDark && { borderWidth: 1, borderColor: theme.colors.lineStrong }]}
						/>
					</View>
				)}
			</View>
		</>
	)
}

const styles = StyleSheet.create({
	section: { marginBottom: 16 },
	label: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		marginBottom: 8,
	},
	hintRow: {
		flexDirection: 'row',
		alignItems: 'center',
		marginTop: 8,
		paddingHorizontal: 4,
	},
	tabs: {
		marginBottom: 16,
	},
	offerRow: {
		flexDirection: 'row',
		alignItems: 'center',
		padding: 16,
	},
	subType: { marginLeft: 8, alignSelf: 'center' },
	benefits: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, gap: 8 },
	price: { alignItems: 'flex-end', marginLeft: 12 },
	rangeBox: {
		marginTop: 12,
		padding: 12,
		borderRadius: 8,
	},
	rangeInput: {
		padding: 12,
	},
})

export default PhoneTopupStep1
