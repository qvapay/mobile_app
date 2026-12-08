import { useState, useEffect, useMemo, useLayoutEffect, useCallback, useReducer, useRef } from 'react'
import { View, Text, StyleSheet, ScrollView } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import useContentPadding from '../../hooks/useContentPadding'
import QPIcon from '../../ui/particles/QPIcon'
import { toast } from 'sonner-native'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

import { supportsLiquidGlass } from '../../helpers/liquidGlass'

import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../theme/themeUtils'

import QPButton from '../../ui/particles/QPButton'
import QPLoader from '../../ui/particles/QPLoader'
import QPCard from '../../ui/particles/QPCard'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import QPInput from '../../ui/particles/QPInput'
import OperatorAvatar from '../../ui/store/OperatorAvatar'
import SatsDiscountRow from '../../ui/store/SatsDiscountRow'
import PhoneTopupStep1 from './PhoneTopupStep1'
import PixMethodPicker from './pix/PixMethodPicker'

import { useAuth } from '../../auth/AuthContext'
import { storeApi } from '../../api/storeApi'
import { duplicateNotice, isDuplicateReplay, isNetworkFailure, safeRetryHint } from '../../helpers/idempotency'
import useProfileRefresh from '../../hooks/useProfileRefresh'
import { useTopupBrandDetailQuery } from './storeQueries'
import { tinyfiNumber } from '../../helpers'
import useSatsDiscount from './useSatsDiscount'
import type { StorePurchaseResult } from './useSatsDiscount'
import usePixPayment from './pix/usePixPayment'
import type { PixPurchaseFields } from './pix/usePixPayment'

// Destinatario de recargas a Cuba (US persons, requisito del CCO)
import { useOfacChecks } from '../../hooks/useOfacQueries'

// Compra sin cuenta (en cripto)
import GuestPurchaseSection from './guest/GuestPurchaseSection'
import type { GuestProduct } from './guest/GuestPurchaseSection'
import { guestBaseUsd, guestOfferKey, isGuestComboGold, rangeAmountProblem } from './guest/guestRules'
import { isValidRecipientName, normalizeRecipientName, RECIPIENT_NAME_MAX } from '../../helpers/ofacCompliance'

import type { RootStackParamList } from '../../types/navigation'
import type { StoreCountry, StoreOffer } from './storeQueries'
import type { PhonePackagePurchaseInput, TopupPurchaseInput } from '../../api/storeApi'
import type { ApiResult } from '../../types/api'

/** Estado del wizard: número, plan elegido, importe de rango, pestaña y paso. */
type PurchaseState = {
	phoneNumber: string
	selectedOffer: StoreOffer | null
	rangeAmount: string
	activeTab: string
	step: number
}
/** Única acción del reducer: fijar un campo. */
type PurchaseAction = { type: 'set', field: string, value: unknown }

// Fetched brand data + the purchase wizard selection are two cohesive units
function setFieldReducer(state: PurchaseState, action: PurchaseAction): PurchaseState {
	switch (action.type) {
		case 'set':
			return { ...state, [action.field]: action.value }
		default:
			return state
	}
}

/**
 * Top-up purchase wizard for one operator: phone number + plan, then confirm.
 * Route params: `countryCode`, `brandSlug` and optionally the `country` object.
 * Offers load from `GET /store/topup-catalog?country&brand`; Cuba (Cubacel) plans buy
 * via `POST /store/phone_package` (with gold pricing), all others via `POST /store/topup`.
 * The destination country is locked to the brand's — numbers are built as E.164 from the
 * catalog dial code and validated against the catalog regex. Balance (USD + sats) shows
 * in the header: iOS 26 liquid-glass `unstable_headerRightItems`, `headerRight` on Android.
 *
 * Sin sesión el paso 1 es el mismo (sin los combos con GOLD, que sin cuenta no tienen a quién
 * dárselo) y el paso 2 es la compra en cripto (`GuestPurchaseSection`): sin saldo, sats, PIX
 * ni la consulta OFAC de la cuenta.
 */
const PhoneTopupBrand = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'PhoneTopupBrand'>) => {

	// `country` viaja como `CountryParam` (forma libre): la pantalla lo lee con la
	// forma del catálogo (flag/name/dial/pattern), que es lo que mandan los call sites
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
	const isGold = guest ? false : user?.golden_check

	// Fetched brand data (same-named setters keep every call site unchanged)
	// Detalle del operador en React Query (clave país+marca)
	const detailQuery = useTopupBrandDetailQuery(countryCode, brandSlug)
	const allOffers = detailQuery.data?.offers
	const offers = useMemo(() => (guest ? (allOffers || []).filter(o => !isGuestComboGold(o.name)) : allOffers || []), [allOffers, guest])
	const brand = detailQuery.data?.brand || brandSlug
	const brandLogo = detailQuery.data?.brand_logo_url || null
	// Only fall back to the fetched country when the route didn't supply one
	const country = initCountry || detailQuery.data?.country || null

	// Purchase wizard selection
	const [purchase, dispatchPurchase] = useReducer(setFieldReducer, { phoneNumber: '', selectedOffer: null, rangeAmount: '', activeTab: 'ALL', step: 1 })
	const { phoneNumber, selectedOffer, rangeAmount, activeTab, step } = purchase
	const setPhoneNumber = (value: string) => dispatchPurchase({ type: 'set', field: 'phoneNumber', value })
	const setSelectedOffer = (value: StoreOffer | null) => dispatchPurchase({ type: 'set', field: 'selectedOffer', value })
	const setRangeAmount = (value: string) => dispatchPurchase({ type: 'set', field: 'rangeAmount', value })
	const setActiveTab = (value: string) => dispatchPurchase({ type: 'set', field: 'activeTab', value })
	const setStep = (value: number) => dispatchPurchase({ type: 'set', field: 'step', value })

	const loading = detailQuery.isPending
	const [submitting, setSubmitting] = useState(false)

	// Recarga a Cuba de un US person ⇒ nombre y apellidos del destinatario.
	// Se decide al pasar al paso 2 (fail-closed: si no se sabe, se pide).
	const { resolveUsPerson, prefetchUsPerson } = useOfacChecks()
	const [needsRecipient, setNeedsRecipient] = useState(false)
	const [recipientName, setRecipientName] = useState('')
	const [checkingRecipient, setCheckingRecipient] = useState(false)
	const recipientValid = isValidRecipientName(recipientName)
	useEffect(() => { if (!guest) prefetchUsPerson() }, [guest, prefetchUsPerson])

	// El toast solo cuando no hay NADA que pintar
	useEffect(() => {
		if (detailQuery.isError && !detailQuery.data) {
			toast.error(i18n.t('store.toasts.operator'), { description: detailQuery.error?.message || i18n.t('store.topupBrand.toasts.loadError') })
		}
	}, [detailQuery.isError, detailQuery.data, detailQuery.error])

	useLayoutEffect(() => {
		// Sin cuenta no hay saldo que enseñar
		if (guest) { navigation.setOptions({ headerTitle: '' }); return }
		const usd = parseFloat((user?.balance || 0) as string)
		if (Number.isNaN(usd)) return
		const sats = Number(user?.satoshis || 0)

		const balanceNode = (
			<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginRight: theme.spacing.smd }}>
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
					<QPIcon name="bolt" size={12} color="#F7931A" />
					<Text style={[textStyles.h6, { color: theme.colors.primaryText }]}>
						{sats.toLocaleString()}
					</Text>
				</View>
				<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>
					${tinyfiNumber(usd)}
				</Text>
			</View>
		)

		navigation.setOptions({
			headerTitle: '',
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

	// País bloqueado al del brand — el wizard de un operador no debería permitir
	// cambiar el destino (Cubacel = CU, Telcel = MX, etc.). Construimos el E.164
	// uniendo el dial del catálogo + dígitos locales del usuario.
	const fullPhoneNumber = useMemo(() => {
		const dial = country?.dial || ''
		const digits = phoneNumber.replace(/\D/g, '')
		if (!digits) return ''
		return `${dial}${digits.replace(/^0+/, '')}`
	}, [phoneNumber, country?.dial])

	const phoneValid = useMemo(() => {
		if (!fullPhoneNumber) return false
		if (!country?.pattern) return phoneNumber.replace(/\D/g, '').length >= 6
		try { return new RegExp(country.pattern).test(fullPhoneNumber) } catch { return false }
	}, [phoneNumber, country?.pattern, fullPhoneNumber])

	const offerPrice = useMemo(() => {
		if (!selectedOffer) return 0
		// Sin cuenta: precio de lista (nunca el GOLD) y el monto de rango con su cargo
		if (guest) return guestBaseUsd(selectedOffer, Number(rangeAmount.replace(',', '.'))) ?? 0
		if (selectedOffer.source === 'cuba') {
			return isGold && selectedOffer.gold_price ? Number(selectedOffer.gold_price) : Number(selectedOffer.price)
		}
		if (selectedOffer.price_type === 'FIXED') return Number(selectedOffer.price)
		const baseUsd = parseFloat(rangeAmount) || 0
		const feePct = Number(selectedOffer.service_fee_pct || 0)
		return baseUsd + (baseUsd * feePct) / 100
	}, [selectedOffer, rangeAmount, isGold, guest])

	// Descuento en sats: estimado client-side, el server recalcula fresh en la compra.
	// cashDue == offerPrice cuando el toggle está apagado.
	const satsDiscount = useSatsDiscount(offerPrice)
	const hasBalance = user?.balance != null ? Number(user.balance) >= satsDiscount.cashDue : false

	const handleContinue = useCallback(async () => {
		if (!phoneValid || !selectedOffer) { toast.error(i18n.t('store.topupBrand.toasts.selectPlanAndNumber')); return }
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
		if (selectedOffer.source === 'cuba' && !guest) {
			setCheckingRecipient(true)
			setNeedsRecipient(await resolveUsPerson())
			setCheckingRecipient(false)
		} else {
			setNeedsRecipient(false)
		}
		setStep(2)
	}, [phoneValid, selectedOffer, rangeAmount, resolveUsPerson, guest])

	// Los campos de la compra: los mismos con saldo y con PIX
	const withRecipient = selectedOffer?.source === 'cuba' && needsRecipient
	const cubaFields = useCallback((): PhonePackagePurchaseInput => ({
		phone_package_id: Number(selectedOffer?.phone_package_id),
		phone_number: fullPhoneNumber,
		...(withRecipient ? { recipient_name: normalizeRecipientName(recipientName) } : {}),
	}), [selectedOffer, fullPhoneNumber, withRecipient, recipientName])
	// `offer_id`/`country` son opcionales en los tipos del catálogo pero el
	// endpoint los exige; quien llama garantiza que hay plan elegido
	const topupFields = useCallback((): TopupPurchaseInput => ({
		offer_id: selectedOffer?.offer_id as string,
		phone_number: fullPhoneNumber,
		country: countryCode as string,
		...(selectedOffer?.price_type === 'RANGE' ? { amount: parseFloat(rangeAmount) } : {}),
	}), [selectedOffer, fullPhoneNumber, countryCode, rangeAmount])

	const buildPixBody = useCallback((): PixPurchaseFields | null => {
		if (withRecipient && !recipientValid) { toast.error(i18n.t('store.topupBrand.recipient.invalid')); return null }
		return selectedOffer?.source === 'cuba' ? cubaFields() : topupFields()
	}, [selectedOffer, withRecipient, recipientValid, cubaFields, topupFields])

	// Un paquete de Cuba entregado por P2P no se paga con PIX: un peer cobraría saldo retirable
	const { setEnabled: setSatsEnabled } = satsDiscount
	const turnSatsOff = useCallback(() => setSatsEnabled(false), [setSatsEnabled])
	const askRecipient = useCallback(() => setNeedsRecipient(true), [])
	const pix = usePixPayment({
		surface: selectedOffer?.source === 'cuba' ? 'cuba' : 'topup',
		base: offerPrice,
		enabled: !guest && step === 2 && !!selectedOffer,
		excluded: selectedOffer?.source === 'cuba' && !selectedOffer.external,
		buildBody: buildPixBody,
		doneDepth: 2,
		onChoose: turnSatsOff,
		onRecipientRequired: askRecipient,
	})

	// Un solo envío a la vez. La clave de idempotencia la pone `storeApi` atada a estos datos:
	// repetir la MISMA recarga tras un corte devuelve la original, no recarga dos veces
	const submittingRef = useRef(false)
	const refreshProfile = useProfileRefresh()
	const handleConfirm = useCallback(async () => {
		if (!selectedOffer || submittingRef.current) return
		if (!hasBalance) { toast.error(i18n.t('store.toasts.insufficientBalance')); return }
		if (withRecipient && !recipientValid) { toast.error(i18n.t('store.topupBrand.recipient.invalid')); return }
		submittingRef.current = true
		setSubmitting(true)
		const sats = satsDiscount.enabled ? { use_satoshis: true } : {}
		const res: ApiResult<unknown> = selectedOffer.source === 'cuba'
			? await storeApi.purchasePhonePackage({ ...cubaFields(), ...sats })
			: await storeApi.purchaseTopup({ ...topupFields(), ...sats })
		submittingRef.current = false
		setSubmitting(false)
		if (res.success && isDuplicateReplay(res)) {
			// Ya estaba hecha (su respuesta se perdió): no se cobró otra vez. El saldo local
			// puede llevar o no ese cobro, así que se relee en vez de restarlo
			refreshProfile()
			toast.success(i18n.t('store.topupBrand.toasts.sent'), { description: duplicateNotice() })
			navigation.goBack()
		} else if (res.success) {
			// Reflejar el gasto real (cash_paid) y los sats restantes sin refetch
			satsDiscount.applyPurchaseResult(res.data as StorePurchaseResult, offerPrice)
			toast.success(i18n.t('store.topupBrand.toasts.sent'), { description: i18n.t('store.topupBrand.toasts.sentDescription') })
			navigation.goBack()
		} else if ((res.details as { code?: unknown } | undefined)?.code === 'RECIPIENT_NAME_REQUIRED') {
			// El backend lo exige aunque la ficha dijera otra cosa: se muestra el campo
			setNeedsRecipient(true)
			toast.error(i18n.t('store.toasts.error'), { description: res.error || i18n.t('store.topupBrand.recipient.required') })
		} else if (isNetworkFailure(res)) {
			// Sin respuesta la recarga pudo hacerse igual: reintentar va con la misma clave
			toast.error(i18n.t('store.toasts.error'), { description: `${res.error || i18n.t('errors.network')}. ${safeRetryHint()}` })
		} else {
			toast.error(i18n.t('store.toasts.error'), { description: res.error })
		}
	}, [selectedOffer, hasBalance, withRecipient, recipientValid, cubaFields, topupFields, satsDiscount, offerPrice, navigation, refreshProfile])

	// Sin cuenta: lo que identifica la recarga ante el servidor
	const cubaOffer = selectedOffer?.source === 'cuba'
	const guestProduct = useMemo((): GuestProduct | null => (selectedOffer ? {
		...(cubaOffer ? { phone_package_id: String(selectedOffer.phone_package_id) } : { offer_id: selectedOffer.offer_id }),
		country: cubaOffer ? 'CU' : String(countryCode || '').toUpperCase(),
		brand: typeof brand === 'string' ? brand : undefined,
		phone_number: fullPhoneNumber,
		...(selectedOffer.price_type === 'RANGE' ? { amount: Number(rangeAmount.replace(',', '.')) } : {}),
	} : null), [selectedOffer, cubaOffer, countryCode, brand, fullPhoneNumber, rangeAmount])
	const guestKey = guestProduct ? guestOfferKey({ source: 'topup', country: guestProduct.country, offerId: guestProduct.offer_id, phonePackageId: guestProduct.phone_package_id, phoneNumber: fullPhoneNumber }) : ''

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
					icon="mobile-screen"
					title={`${brand ?? ''} · ${country?.name ?? ''}`}
					body={t('store.topupBrand.noActivePlans')}
				/>
			</View>
		)
	}

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={contentPadding}>

				{/* Header */}
				<View style={styles.header}>
					<OperatorAvatar brand={brand} logoUrl={brandLogo} size="lg" />
					<View style={styles.headerTexts}>
						<Text style={[textStyles.h3, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]} numberOfLines={1}>{brand}</Text>
						<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>
							{country?.flag} {country?.name} · {t('store.common.plans', { count: offers.length })}
						</Text>
					</View>
				</View>

				{step === 1 && (
					<PhoneTopupStep1
						country={country}
						phoneNumber={phoneNumber}
						phoneValid={phoneValid}
						onChangePhone={setPhoneNumber}
						offers={offers}
						activeTab={activeTab}
						onSelectTab={setActiveTab}
						selectedOffer={selectedOffer}
						rangeAmount={rangeAmount}
						onSelectOffer={(offer: StoreOffer) => { setSelectedOffer(offer); if (offer.price_type !== 'RANGE') setRangeAmount('') }}
						onChangeRange={setRangeAmount}
						isGold={isGold}
						theme={theme}
						textStyles={textStyles}
					/>
				)}

				{step === 2 && selectedOffer && guest && guestProduct && (
					<GuestPurchaseSection
						source="topup"
						product={guestProduct}
						baseUsd={offerPrice > 0 ? offerPrice : null}
						offerKey={guestKey}
						onBack={() => setStep(1)}
						summary={(
							<>
								<QPKeyValueRow label={t('store.summary.operator')} value={`${brand} (${country?.name})`} />
								<QPKeyValueRow label={t('store.summary.number')} value={fullPhoneNumber} numeric />
								<QPKeyValueRow label={t('store.summary.plan')} value={(selectedOffer.name || selectedOffer.notes || '—') as string} />
								{selectedOffer.sent_benefits && (
									<QPKeyValueRow label={t('store.summary.benefits')} value={selectedOffer.sent_benefits} />
								)}
							</>
						)}
					/>
				)}

				{step === 2 && selectedOffer && !guest && (
					<View style={styles.section}>
						<QPCard title={t('store.topupBrand.confirmTitle')}>
							<QPKeyValueRow label={t('store.summary.operator')} value={`${brand} (${country?.name})`} />
							<QPKeyValueRow label={t('store.summary.number')} value={fullPhoneNumber} numeric />
							<QPKeyValueRow label={t('store.summary.plan')} value={(selectedOffer.name || selectedOffer.notes || '—') as string} />
							{selectedOffer.sent_benefits && (
								<QPKeyValueRow label={t('store.summary.benefits')} value={selectedOffer.sent_benefits} />
							)}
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

						{/* Nombre y apellidos del destinatario (US person → Cuba) */}
						{selectedOffer.source === 'cuba' && needsRecipient && (
							<View style={{ marginTop: theme.spacing.md }}>
								<Text style={[textStyles.h6, { color: theme.colors.primaryText, marginBottom: theme.spacing.sm }]}>{t('store.topupBrand.recipient.label')}</Text>
								<QPInput
									value={recipientName}
									onChangeText={setRecipientName}
									placeholder={t('store.topupBrand.recipient.placeholder')}
									maxLength={RECIPIENT_NAME_MAX}
									autoCapitalize="words"
									autoCorrect={false}
									textContentType="name"
								/>
								<Text style={[textStyles.caption, { color: recipientName && !recipientValid ? theme.colors.dangerText : theme.colors.tertiaryText, marginTop: theme.spacing.sm }]}>
									{recipientName && !recipientValid ? t('store.topupBrand.recipient.invalid') : t('store.topupBrand.recipient.hint')}
								</Text>
							</View>
						)}

						<PixMethodPicker pix={pix} balance={Number(user?.balance ?? 0)} />
					</View>
				)}

				{/* Sin cuenta, el paso 2 trae sus propios botones */}
				{!(guest && step === 2) && <View style={{ marginTop: theme.spacing.mdl, gap: theme.spacing.smd }}>
					{step === 1 ? (
						<QPButton
							title={selectedOffer && phoneValid ? t('store.common.continueWithAmount', { amount: `$${offerPrice.toFixed(2)}` }) : t('store.topupBrand.selectPlanAndNumberCta')}
							onPress={handleContinue}
							loading={checkingRecipient}
							disabled={checkingRecipient || !selectedOffer || !phoneValid || (selectedOffer?.price_type === 'RANGE' && !rangeAmount)}
						/>
					) : (
						<View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
							<View style={{ flex: 1 }}>
								<QPButton title={t('store.common.back')} variant="secondary" onPress={() => setStep(1)} disabled={submitting || pix.starting} />
							</View>
							<View style={{ flex: 2 }}>
								{pix.selected
									? <QPButton title={pix.payLabel} onPress={pix.pay} loading={pix.starting} disabled={pix.starting || (withRecipient && !recipientValid)} testID="pix-pay" />
									: (
										<QPButton
											title={submitting ? t('store.common.processing') : t('common.actions.confirm')}
											onPress={handleConfirm}
											hold
											disabled={submitting || !hasBalance || (withRecipient && !recipientValid)}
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
})

export default PhoneTopupBrand
