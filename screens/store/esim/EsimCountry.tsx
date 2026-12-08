import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { rowDivider, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPChip from '../../../ui/particles/QPChip'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPLoader from '../../../ui/particles/QPLoader'
import QPNotice from '../../../ui/particles/QPNotice'
import QPPressable from '../../../ui/particles/QPPressable'
import QPRadio from '../../../ui/particles/QPRadio'
import QPConfirmDialog from '../../../ui/QPConfirmDialog'
import GuestPurchaseSection from '../guest/GuestPurchaseSection'

// Data
import { useAuth } from '../../../auth/AuthContext'
import { storeApi } from '../../../api/storeApi'
import { duplicateNotice, isDuplicateReplay, isNetworkFailure, safeRetryHint } from '../../../helpers/idempotency'
import useContentPadding from '../../../hooks/useContentPadding'
import useProfileRefresh from '../../../hooks/useProfileRefresh'
import { useEsimOffersQuery } from '../storeQueries'
import type { EsimOffer } from '../storeQueries'
import { guestOfferKey } from '../guest/guestRules'
import { ROUTES } from '../../../routes'
import type { RootStackParamList } from '../../../types/navigation'

const usd = (value: number): string => `$${value.toFixed(2)}`
const priceOf = (offer: EsimOffer | null): number => (offer ? Number(offer.price) || 0 : 0)

/**
 * Planes de eSIM de un país (o Global / Regional). Se elige un plan y, en el paso 2, se compra:
 * con cuenta, con el saldo (`POST /store/esim/purchase`, que exige KYC como el resto de la
 * tienda); sin cuenta, en cripto (`GuestPurchaseSection`). Con cuenta, la compra abre su
 * detalle, que espera a que el proveedor emita la eSIM.
 */
const EsimCountry = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'EsimCountry'>) => {

	const { countryCode } = route.params
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const contentPadding = useContentPadding(24)
	// El paso 1 lleva el botón en un pie fijo: con veinte planes quedaba debajo de toda la lista
	const footerPadding = useContentPadding(16)

	const { user, isAuthenticated } = useAuth()
	const guest = !isAuthenticated
	const refreshProfile = useProfileRefresh()

	const query = useEsimOffersQuery(countryCode)
	const offers = useMemo(() => query.data?.offers || [], [query.data])
	const countryName = query.data?.country?.name || (route.params.country?.name as string | undefined) || countryCode
	const countryFlag = query.data?.country?.flag || (route.params.country?.flag as string | undefined) || ''

	useLayoutEffect(() => {
		navigation.setOptions({ headerTitle: `${countryFlag} ${countryName}`.trim() })
	}, [navigation, countryFlag, countryName])

	// Con muchas zonas (Global / Regional), chips para filtrar
	const regions = useMemo(() => [...new Set(offers.map(o => o.region).filter((r): r is string => !!r))], [offers])
	const [region, setRegion] = useState<string | null>(null)
	const shown = useMemo(() => (region ? offers.filter(o => o.region === region) : offers), [offers, region])

	const [selected, setSelected] = useState<EsimOffer | null>(null)
	const [step, setStep] = useState<1 | 2>(1)
	const price = priceOf(selected)

	// Con cuenta: saldo y confirmación
	const balance = Number(user?.balance ?? 0)
	const hasBalance = balance >= price
	const [confirming, setConfirming] = useState(false)
	const [buying, setBuying] = useState(false)
	const inFlight = useRef(false)

	const buy = useCallback(async () => {
		if (!selected || inFlight.current) { return }
		inFlight.current = true
		setBuying(true)
		const res = await storeApi.purchaseEsim({ offer_id: selected.offer_id, country: countryCode })
		inFlight.current = false
		setBuying(false)
		setConfirming(false)
		if (res.success) {
			// El saldo se relee: un reintento con la misma clave pudo cobrar o no en esta sesión
			refreshProfile()
			const purchaseId = (res.data as { buyedService_id?: number | string } | null)?.buyedService_id
			toast.success(t('store.esim.buy.success'), isDuplicateReplay(res) ? { description: duplicateNotice() } : undefined)
			if (purchaseId != null) { navigation.replace(ROUTES.PURCHASE_DETAIL, { purchaseId }) } else { navigation.navigate(ROUTES.MY_PURCHASES) }
			return
		}
		if (isNetworkFailure(res)) {
			// Sin respuesta la compra pudo hacerse: reintentar va con la misma clave
			toast.error(t('store.toasts.error'), { description: `${res.error || t('errors.network')}. ${safeRetryHint()}` })
			return
		}
		toast.error(t('store.toasts.error'), { description: res.error })
	}, [selected, countryCode, navigation, refreshProfile, t])

	if (query.isPending) {
		return <View style={[containerStyles.subContainer, styles.center]}><QPLoader /></View>
	}

	if (offers.length === 0) {
		return (
			<View style={[containerStyles.subContainer, styles.center]}>
				<QPEmptyState icon="globe" title={t('store.esim.country.empty')} onRetry={query.isError ? () => query.refetch() : undefined} />
			</View>
		)
	}

	const summaryRows = selected ? (
		<>
			<QPKeyValueRow label={t('store.esim.buy.plan')} value={selected.name || selected.offer_id} />
			<QPKeyValueRow label={t('store.esim.buy.country')} value={`${countryFlag} ${countryName}`.trim()} />
			{!!selected.region && <QPKeyValueRow label={t('store.esim.buy.region')} value={selected.region} />}
		</>
	) : null

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} contentContainerStyle={step === 1 ? styles.listContent : contentPadding} keyboardShouldPersistTaps="handled" testID="esim-country">

				{step === 1 && (
					<>
						<Text style={[textStyles.h6, styles.title, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('store.esim.country.choosePlan')}</Text>
						{regions.length > 1 && (
							<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
								<QPChip label={t('store.esim.country.allRegions')} selected={region === null} onPress={() => setRegion(null)} size="sm" />
								{regions.map(r => <QPChip key={r} label={r} selected={region === r} onPress={() => setRegion(r)} size="sm" />)}
							</ScrollView>
						)}
						<QPCard flush>
							{shown.map((offer, index) => {
								const isSelected = selected?.offer_id === offer.offer_id
								return (
									<QPPressable
										key={offer.offer_id}
										onPress={() => setSelected(offer)}
										style={[styles.offer, index < shown.length - 1 && rowDivider(theme)]}
										testID={`esim-offer-${index}`}
									>
										<QPRadio selected={isSelected} />
										<View style={styles.offerTexts}>
											<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium }]}>{offer.name}</Text>
											<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]} numberOfLines={1}>
												{[offer.sub_type, offer.region].filter(Boolean).join(' · ')}
											</Text>
										</View>
										<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{usd(priceOf(offer))}</Text>
									</QPPressable>
								)
							})}
						</QPCard>
						<QPNotice tone="info" size="sm" style={styles.notice}>{t('store.esim.country.compatible')}</QPNotice>
					</>
				)}

				{step === 2 && selected && guest && (
					<GuestPurchaseSection
						source="esim"
						product={{ offer_id: selected.offer_id, country: countryCode }}
						baseUsd={price > 0 ? price : null}
						offerKey={guestOfferKey({ source: 'esim', country: countryCode, offerId: selected.offer_id })}
						onBack={() => setStep(1)}
						summary={summaryRows}
					/>
				)}

				{step === 2 && selected && !guest && (
					<View style={styles.stack}>
						<QPCard title={t('store.esim.buy.summary')}>
							{summaryRows}
							<QPKeyValueRow label={t('store.esim.buy.price')} value={usd(price)} numeric total />
							<QPKeyValueRow label={t('store.esim.buy.balance')} value={usd(balance)} numeric tone={hasBalance ? undefined : 'danger'} last />
						</QPCard>
						{!hasBalance && <QPNotice tone="danger" size="sm">{t('store.esim.buy.insufficient')}</QPNotice>}
						<QPButton title={t('store.esim.buy.cta')} onPress={() => setConfirming(true)} disabled={!hasBalance || buying} loading={buying} testID="esim-buy" />
						<QPButton title={t('common.actions.back')} variant="ghost" onPress={() => setStep(1)} disabled={buying} />
					</View>
				)}
			</ScrollView>

			{step === 1 && (
				<View style={[styles.footer, footerPadding]}>
					<QPButton
						title={selected ? t('store.common.continueWithAmount', { amount: usd(price) }) : t('store.esim.country.choosePlan')}
						onPress={() => setStep(2)}
						disabled={!selected}
						testID="esim-continue"
					/>
				</View>
			)}

			<QPConfirmDialog
				visible={confirming}
				onClose={() => { if (!buying) { setConfirming(false) } }}
				onConfirm={buy}
				title={t('store.esim.buy.confirmTitle')}
				body={t('store.esim.buy.confirmBody', { price: usd(price) })}
				icon="globe"
				confirmLabel={t('store.esim.buy.cta')}
				loading={buying}
				hold
				testID="esim-confirm"
			/>
		</View>
	)
}

const styles = StyleSheet.create({
	center: { alignItems: 'center', justifyContent: 'center' },
	title: { marginBottom: 12 },
	chips: { gap: 8, paddingBottom: 12 },
	offer: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
	offerTexts: { flex: 1, gap: 2 },
	notice: { marginTop: 12 },
	scroll: { flex: 1 },
	listContent: { paddingBottom: 16 },
	footer: { paddingTop: 8 },
	stack: { gap: 12 },
})

export default EsimCountry
