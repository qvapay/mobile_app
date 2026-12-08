import { useState, useEffect, useMemo, useLayoutEffect, useCallback, useReducer, useRef } from 'react'
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import useContentPadding from '../../hooks/useContentPadding'

// Toast
import { toast } from 'sonner-native'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

import { supportsLiquidGlass } from '../../helpers/liquidGlass'

import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles, surfaceCard, tint } from '../../theme/themeUtils'

import QPButton from '../../ui/particles/QPButton'
import QPLoader from '../../ui/particles/QPLoader'
import QPBadge from '../../ui/particles/QPBadge'
import QPCard from '../../ui/particles/QPCard'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import OperatorAvatar from '../../ui/store/OperatorAvatar'
import SatsDiscountRow from '../../ui/store/SatsDiscountRow'
import PixMethodPicker from './pix/PixMethodPicker'
import QPIcon from '../../ui/particles/QPIcon'

import { useAuth } from '../../auth/AuthContext'
import { storeApi } from '../../api/storeApi'
import { duplicateNotice, isDuplicateReplay, isNetworkFailure, safeRetryHint } from '../../helpers/idempotency'
import useProfileRefresh from '../../hooks/useProfileRefresh'
import { useVoucherBrandDetailQuery } from './storeQueries'
import { tinyfiNumber } from '../../helpers'
import { sanitizeAmountInput } from '../../helpers/amountInput'
import useSatsDiscount from './useSatsDiscount'
import type { StorePurchaseResult } from './useSatsDiscount'
import usePixPayment from './pix/usePixPayment'

// Compra sin cuenta (en cripto)
import GuestPurchaseSection from './guest/GuestPurchaseSection'
import type { GuestProduct } from './guest/GuestPurchaseSection'
import { useGuestConfigQuery } from './guest/guestQueries'
import { guestBaseUsd, guestOfferKey, isGuestBrandBlocked, rangeAmountProblem } from './guest/guestRules'
import QPNotice from '../../ui/particles/QPNotice'
import { ROUTES } from '../../routes'

import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles } from '../../theme/themeUtils'
import type { RootStackParamList } from '../../types/navigation'
import type { StoreCountry, StoreOffer } from './storeQueries'
import type { VoucherPurchaseInput } from '../../api/storeApi'

/** Estado del wizard de compra: denominación elegida, importe de rango y paso. */
type PurchaseState = { selectedOffer: StoreOffer | null, rangeAmount: string, step: number }
/** Acciones del wizard: fijar un campo o elegir una denominación. */
type PurchaseAction = { type: 'set', field: string, value: unknown } | { type: 'selectOffer', offer: StoreOffer }

const cleanText = (text: unknown): string => {
	if (!text) return ''
	return String(text).replace(/[•|·]+/g, ' · ').replace(/\s+/g, ' ').trim()
}
const formatSendValue = (send: StoreOffer['send']): string => {
	if (!send || send.value == null) return ''
	return `$${Number(send.value).toFixed(2)} ${send.currency || 'USD'}`
}
const getReceivedValue = (offer: StoreOffer | null | undefined): string => {
	const sb = cleanText(offer?.sent_benefits)
	if (sb) return sb
	const notes = cleanText(offer?.notes)
	if (notes) return notes
	const sendStr = formatSendValue(offer?.send)
	if (sendStr) return sendStr
	return offer?.brand || ''
}

type OfferRowProps = {
	offer: StoreOffer
	selected: boolean
	onSelect: () => void
	theme: Theme
	textStyles: TextStyles
}

const OfferRow = ({ offer, selected, onSelect, theme, textStyles }: OfferRowProps) => {

	const { t } = useTranslation()
	const received = getReceivedValue(offer)
	const sendStr = formatSendValue(offer.send)
	const secondary = sendStr && received !== sendStr ? t('store.giftCardBrand.valueLabel', { value: sendStr }) : null

	let priceMain: string
	let priceSub: string | null = null
	if (offer.price_type === 'FIXED') {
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
						{received || offer.brand || '—'}
					</Text>
					{!!offer.sub_type && (
						<QPBadge label={offer.sub_type} tone={offer.sub_type === 'DIGITAL' ? 'success' : 'info'} size="sm" style={styles.subType} />
					)}
				</View>
				{secondary && (
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: 2 }]}>{secondary}</Text>
				)}
			</View>
			<View style={styles.offerPrice}>
				<Text style={[textStyles.kicker, { color: theme.colors.tertiaryText }]}>{t('store.summary.youPay')}</Text>
				<Text style={[textStyles.h5, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, fontVariant: ['tabular-nums'] }]}>{priceMain}</Text>
				{priceSub && (
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>{priceSub}</Text>
				)}
			</View>
		</Pressable>
	)
}

function purchaseReducer(state: PurchaseState, action: PurchaseAction): PurchaseState {
	switch (action.type) {
		case 'set':
			return { ...state, [action.field]: action.value }
		case 'selectOffer':
			// Picking a non-range offer clears any typed range amount
			return { ...state, selectedOffer: action.offer, rangeAmount: action.offer.price_type !== 'RANGE' ? '' : state.rangeAmount }
		default:
			return state
	}
}

/**
 * Gift-card purchase wizard for one brand: pick a denomination, then confirm.
 * Route params: `countryCode`, `brandSlug` and optionally the `country` object.
 * Offers load from `GET /store/voucher-catalog?country&brand`; the purchase posts to
 * `POST /store/voucher/purchase` (RANGE offers add a user-typed `amount` + service fee).
 * The user's balance renders in the header — iOS 26 liquid-glass via
 * `unstable_headerRightItems`, with a `headerRight` fallback for Android.
 *
 * Sin sesión (solo Android: en iOS no hay gift cards) el paso 2 es la compra en cripto
 * (`GuestPurchaseSection`), y las marcas de `brand_block` dicen que solo se venden con cuenta.
 */
const GiftCardBrand = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'GiftCardBrand'>) => {

	// `country` viaja como `CountryParam` (forma libre): la pantalla lo lee con la
	// forma del catálogo (flag/name), que es lo que mandan todos los call sites
	const { country: initCountry, countryCode, brandSlug } = (route.params || {}) as {
		country?: StoreCountry, countryCode?: string, brandSlug?: string
	}

	const { t } = useTranslation()
	const { user, isAuthenticated } = useAuth()
	const guest = !isAuthenticated
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)
	const contentPadding = useContentPadding()

	// Detalle de la marca en React Query (clave país+marca): volver a una
	// tarjeta ya vista pinta al instante desde caché
	const detailQuery = useVoucherBrandDetailQuery(countryCode, brandSlug)
	const offers = detailQuery.data?.offers || []
	// Ambos lados son opcionales en tipos; en la práctica siempre llega uno de los
	// dos (la ruta exige brandSlug), y el endpoint de compra exige `brand: string`
	const brand = (detailQuery.data?.brand || brandSlug) as string
	const brandLogo = detailQuery.data?.brand_logo_url || null
	// Only fall back to the fetched country when the route didn't supply one
	const country = initCountry || detailQuery.data?.country || null
	const [purchase, dispatchPurchase] = useReducer(purchaseReducer, { selectedOffer: null, rangeAmount: '', step: 1 })
	const { selectedOffer, rangeAmount, step } = purchase
	const loading = detailQuery.isPending
	const [submitting, setSubmitting] = useState(false)

	// Sin cuenta, algunas marcas solo se venden con cuenta (`brand_block` de `/guest/config`)
	const guestConfig = useGuestConfigQuery({ enabled: guest })
	const guestBlocked = guest && isGuestBrandBlocked(brand, guestConfig.data?.brand_block)

	// El toast solo cuando no hay NADA que pintar
	useEffect(() => {
		if (detailQuery.isError && !detailQuery.data) {
			toast.error(i18n.t('store.toasts.card'), { description: detailQuery.error?.message || i18n.t('store.giftCardBrand.toasts.loadError') })
		}
	}, [detailQuery.isError, detailQuery.data, detailQuery.error])

	useLayoutEffect(() => {
		// Sin cuenta no hay saldo que enseñar
		if (guest) { navigation.setOptions({ headerTitle: brand || '' }); return }
		const raw = parseFloat((user?.balance || 0) as string)
		if (Number.isNaN(raw)) return
		const sats = Number(user?.satoshis || 0)

		// Balance USD + sats de cashback (mismo pill bolt que PhoneTopupBrand)
		const balanceNode = (
			<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginRight: theme.spacing.smd }}>
				{sats > 0 && (
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
						<QPIcon name="bolt" size={11} color="#F7931A" />
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{sats.toLocaleString()}</Text>
					</View>
				)}
				<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>
					${tinyfiNumber(raw)}
				</Text>
			</View>
		)

		navigation.setOptions({
			headerTitle: brand || '',
			headerRight: () => balanceNode,
			...(supportsLiquidGlass && {
				unstable_headerRightItems: () => [{
					type: 'custom',
					element: balanceNode,
					hidesSharedBackground: true,
				}],
			}),
		})
	}, [navigation, guest, user?.balance, user?.satoshis, theme, textStyles.h5, textStyles.h6, brand])

	const offerPrice = useMemo(() => {
		if (!selectedOffer) return 0
		if (guest) return guestBaseUsd(selectedOffer, Number(rangeAmount.replace(',', '.'))) ?? 0
		if (selectedOffer.price_type === 'FIXED') return Number(selectedOffer.price)
		const baseUsd = parseFloat(rangeAmount) || 0
		const fee = Number(selectedOffer.service_fee_pct || 0)
		return baseUsd + (baseUsd * fee) / 100
	}, [selectedOffer, rangeAmount, guest])

	// Descuento en sats: estimado client-side, el server recalcula fresh en la compra.
	// cashDue == offerPrice cuando el toggle está apagado.
	const satsDiscount = useSatsDiscount(offerPrice)
	const hasBalance = user?.balance != null ? Number(user.balance) >= satsDiscount.cashDue : false

	const handleContinue = useCallback(() => {
		if (!selectedOffer) { toast.error(i18n.t('store.giftCardBrand.selectDenomination')); return }
		if (guestBlocked) return
		if (guest && selectedOffer.price_type === 'RANGE' && rangeAmountProblem(rangeAmount, selectedOffer)) {
			toast.error(i18n.t('store.toasts.amountBetween', { min: `$${Number(selectedOffer.price_min || 0)}`, max: `$${Number(selectedOffer.price_max || 0)}` }))
			return
		}
		if (selectedOffer.price_type === 'RANGE') {
			const min = Number(selectedOffer.price_min || 0)
			const max = Number(selectedOffer.price_max || 0)
			const amt = parseFloat(rangeAmount)
			if (!amt || amt < min || amt > max) { toast.error(i18n.t('store.toasts.amountBetween', { min: `$${min}`, max: `$${max}` })); return }
		}
		dispatchPurchase({ type: 'set', field: 'step', value: 2 })
	}, [selectedOffer, rangeAmount, guest, guestBlocked])

	// Los campos de la compra: los mismos con saldo y con PIX. `offer_id`/`country`/`brand` son
	// opcionales en los tipos del catálogo pero el endpoint los exige; quien llama garantiza que
	// hay oferta elegida
	const purchaseFields = useCallback((): VoucherPurchaseInput => ({
		offer_id: selectedOffer?.offer_id as string,
		country: countryCode as string,
		brand,
		...(selectedOffer?.price_type === 'RANGE' ? { amount: parseFloat(rangeAmount) } : {}),
	}), [selectedOffer, countryCode, brand, rangeAmount])

	const { setEnabled: setSatsEnabled } = satsDiscount
	const turnSatsOff = useCallback(() => setSatsEnabled(false), [setSatsEnabled])
	const pix = usePixPayment({
		surface: 'voucher',
		base: offerPrice,
		enabled: !guest && step === 2 && !!selectedOffer,
		buildBody: purchaseFields,
		doneDepth: 2,
		onChoose: turnSatsOff,
	})

	// Un solo envío a la vez. La clave de idempotencia la pone `storeApi` atada a estos datos:
	// repetir la MISMA compra tras un corte devuelve la original, no compra otra tarjeta
	const submittingRef = useRef(false)
	const refreshProfile = useProfileRefresh()
	const handleConfirm = useCallback(async () => {
		if (!selectedOffer || submittingRef.current) return
		if (!hasBalance) { toast.error(i18n.t('store.toasts.insufficientBalance')); return }
		submittingRef.current = true
		setSubmitting(true)
		const res = await storeApi.purchaseVoucher({ ...purchaseFields(), ...(satsDiscount.enabled ? { use_satoshis: true } : {}) })
		submittingRef.current = false
		setSubmitting(false)
		if (res.success && isDuplicateReplay(res)) {
			// Ya estaba comprada (su respuesta se perdió): no se cobró otra vez. El saldo local
			// puede llevar o no ese cobro, así que se relee en vez de restarlo
			refreshProfile()
			toast.success(i18n.t('store.giftCardBrand.toasts.purchased'), { description: duplicateNotice() })
			navigation.goBack()
		} else if (res.success) {
			// Reflejar el gasto real (cash_paid) y los sats restantes sin refetch
			satsDiscount.applyPurchaseResult(res.data as StorePurchaseResult, offerPrice)
			toast.success(i18n.t('store.giftCardBrand.toasts.purchased'), { description: i18n.t('store.giftCardBrand.toasts.purchasedDescription') })
			navigation.goBack()
		} else if (isNetworkFailure(res)) {
			// Sin respuesta la compra pudo hacerse igual: reintentar va con la misma clave
			toast.error(i18n.t('store.toasts.error'), { description: `${res.error || i18n.t('errors.network')}. ${safeRetryHint()}` })
		} else {
			toast.error(i18n.t('store.toasts.error'), { description: res.error })
		}
	}, [selectedOffer, hasBalance, purchaseFields, satsDiscount, offerPrice, navigation, refreshProfile])

	// Sin cuenta: lo que identifica la tarjeta ante el servidor
	const guestProduct = useMemo((): GuestProduct | null => (selectedOffer ? {
		offer_id: selectedOffer.offer_id,
		country: String(countryCode || '').toUpperCase(),
		brand,
		...(selectedOffer.price_type === 'RANGE' ? { amount: Number(rangeAmount.replace(',', '.')) } : {}),
	} : null), [selectedOffer, countryCode, brand, rangeAmount])
	const guestKey = guestProduct ? guestOfferKey({ source: 'voucher', country: guestProduct.country, offerId: guestProduct.offer_id }) : ''

	if (loading) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'center', alignItems: 'center' }]}>
				<QPLoader />
			</View>
		)
	}

	if (offers.length === 0) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'center' }]}>
				<QPEmptyState
					icon="gift"
					title={`${brand} · ${country?.name ?? ''}`}
					body={t('store.giftCardBrand.noActiveDenominations')}
				/>
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={contentPadding}>

				<View style={styles.header}>
					<OperatorAvatar brand={brand} logoUrl={brandLogo} size="lg" />
					<View style={styles.headerTexts}>
						<Text style={[textStyles.h3, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={1}>{brand}</Text>
						<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
							{country?.flag} {country?.name} · {t('store.giftCardBrand.denominationCount', { count: offers.length })}
						</Text>
					</View>
				</View>

				{step === 1 && (
					<View style={styles.section}>
						<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, marginBottom: theme.spacing.smd }]}>
							{t('store.giftCardBrand.selectDenomination')}
						</Text>
						<View style={{ gap: theme.spacing.sm }}>
							{offers.map((offer: StoreOffer, idx: number) => (
								<OfferRow
									key={offer.offer_id || idx}
									offer={offer}
									selected={selectedOffer === offer}
									theme={theme}
									textStyles={textStyles}
									onSelect={() => dispatchPurchase({ type: 'selectOffer', offer })}
								/>
							))}
						</View>

						{guestBlocked && (
							<QPNotice
								tone="warning"
								title={t('store.guest.purchase.brandBlocked.title')}
								style={{ marginTop: theme.spacing.md }}
								action={<QPButton title={t('store.guest.purchase.brandBlocked.cta')} size="sm" variant="secondary" onPress={() => navigation.navigate(ROUTES.LOGIN_SCREEN)} />}
								testID="guest-brand-blocked"
							>
								{t('store.guest.purchase.brandBlocked.body')}
							</QPNotice>
						)}

						{selectedOffer?.price_type === 'RANGE' && (
							<View style={[styles.rangeBox, { borderWidth: 1, borderColor: tint(theme, 'primary', 'ring'), backgroundColor: tint(theme, 'primary') }]}>
								<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginBottom: theme.spacing.sm }]}>
									{t('store.common.amountUsdBetween', { min: `$${selectedOffer.price_min}`, max: `$${selectedOffer.price_max}` })}
								</Text>
								<TextInput
									value={rangeAmount}
									onChangeText={(v) => dispatchPurchase({ type: 'set', field: 'rangeAmount', value: sanitizeAmountInput(v) })}
									keyboardType="decimal-pad"
									placeholder={`${selectedOffer.price_min}`}
									placeholderTextColor={theme.colors.placeholder}
									style={[styles.rangeInput, { color: theme.colors.primaryText, backgroundColor: theme.colors.surface, fontSize: theme.typography.fontSize.md, fontFamily: theme.typography.fontFamily.semiBold, borderRadius: theme.borderRadius.control }, !theme.isDark && { borderWidth: 1, borderColor: theme.colors.lineStrong }]}
								/>
							</View>
						)}
					</View>
				)}

				{step === 2 && selectedOffer && guest && guestProduct && (
					<GuestPurchaseSection
						source="voucher"
						product={guestProduct}
						baseUsd={offerPrice > 0 ? offerPrice : null}
						offerKey={guestKey}
						onBack={() => dispatchPurchase({ type: 'set', field: 'step', value: 1 })}
						summary={(
							<>
								<QPKeyValueRow label={t('store.summary.brand')} value={`${brand} (${country?.name})`} />
								<QPKeyValueRow label={t('store.summary.youReceive')} value={getReceivedValue(selectedOffer) || t('store.giftCardBrand.asBrandIndicates')} tone="success" />
							</>
						)}
					/>
				)}

				{step === 2 && selectedOffer && !guest && (
					<View style={styles.section}>
						<QPCard title={t('store.giftCardBrand.confirmTitle')}>
							<QPKeyValueRow label={t('store.summary.brand')} value={`${brand} (${country?.name})`} />
							<QPKeyValueRow label={t('store.summary.youReceive')} value={getReceivedValue(selectedOffer) || t('store.giftCardBrand.asBrandIndicates')} tone="success" />
							{(() => {
								const sendStr = formatSendValue(selectedOffer.send)
								const received = getReceivedValue(selectedOffer)
								return sendStr && received !== sendStr
									? <QPKeyValueRow label={t('store.summary.referenceValue')} value={sendStr} numeric />
									: null
							})()}
							<QPKeyValueRow label={t('store.summary.total')} value={`$${offerPrice.toFixed(2)} USD`} total={!satsDiscount.enabled} numeric />
							{satsDiscount.available && (
								<SatsDiscountRow
									enabled={satsDiscount.enabled}
									onToggle={satsDiscount.setEnabled}
									disabled={pix.selected}
									sats={satsDiscount.sats}
									satsUsd={satsDiscount.satsUsd}
									theme={theme}
									textStyles={textStyles}
								/>
							)}
							{satsDiscount.enabled && (
								<>
									<QPKeyValueRow label={t('store.summary.satsDiscount')} value={`≈ −$${satsDiscount.discountUsd.toFixed(2)}`} tone="success" numeric />
									<QPKeyValueRow label={t('store.summary.youPay')} value={`≈ $${satsDiscount.cashDue.toFixed(2)} USD`} total />
								</>
							)}
							<QPKeyValueRow label={t('store.summary.yourBalance')} value={`$${Number(user?.balance ?? 0).toFixed(2)} USD`} numeric last />
						</QPCard>
						{!hasBalance && !pix.selected && (
							<Text style={[textStyles.caption, { color: theme.colors.dangerText, marginTop: theme.spacing.sm }]}>
								{t('store.common.insufficientBalanceNote')}
							</Text>
						)}

						<PixMethodPicker pix={pix} balance={Number(user?.balance ?? 0)} />
					</View>
				)}

				{/* Sin cuenta, el paso 2 trae sus propios botones */}
				{!(guest && step === 2) && <View style={{ marginTop: theme.spacing.mdl, gap: theme.spacing.smd }}>
					{step === 1 ? (
						<QPButton
							title={selectedOffer ? t('store.common.continueWithAmount', { amount: `$${offerPrice.toFixed(2)}` }) : t('store.giftCardBrand.selectDenomination')}
							onPress={handleContinue}
							disabled={!selectedOffer || guestBlocked || (selectedOffer?.price_type === 'RANGE' && !rangeAmount)}
						/>
					) : (
						<View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
							<View style={{ flex: 1 }}>
								<QPButton title={t('store.common.back')} variant="secondary" onPress={() => dispatchPurchase({ type: 'set', field: 'step', value: 1 })} disabled={submitting || pix.starting} />
							</View>
							<View style={{ flex: 2 }}>
								{pix.selected
									? <QPButton title={pix.payLabel} onPress={pix.pay} loading={pix.starting} disabled={pix.starting} testID="pix-pay" />
									: (
										<QPButton
											title={submitting ? t('store.common.processing') : t('common.actions.confirm')}
											onPress={handleConfirm}
											hold
											disabled={submitting || !hasBalance}
											loading={submitting}
										/>
									)}
							</View>
						</View>
					)}
				</View>}
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	header: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingVertical: 12,
		marginBottom: 8,
	},
	headerTexts: { flex: 1, marginLeft: 12 },
	section: { marginBottom: 16 },
	offerRow: {
		flexDirection: 'row',
		alignItems: 'center',
		padding: 16,
	},
	subType: { marginLeft: 8 },
	offerPrice: { alignItems: 'flex-end', marginLeft: 12 },
	rangeBox: {
		marginTop: 12,
		padding: 12,
		borderRadius: 8,
	},
	rangeInput: {
		padding: 12,
	},
})

export default GiftCardBrand
