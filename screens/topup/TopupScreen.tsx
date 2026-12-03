import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { View, Text, ScrollView, Platform, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import useContentPadding from '../../hooks/useContentPadding'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, scaleType } from '../../theme/themeUtils'

// User AuthContext
import { useAuth } from '../../auth/AuthContext'

// UI Components
import QPButton from '../../ui/particles/QPButton'
import TopupCard from './components/TopupCard'
import TopupHistory from './components/TopupHistory'
import TopupPhoneInput from './components/TopupPhoneInput'

// API
import { topupApi } from '../../api/topupApi'
import { unwrap } from '../../api/unwrap'
import { useQuery } from '@tanstack/react-query'

// IAP
import { useIAP } from 'react-native-iap'
import type { Product, Purchase } from 'react-native-iap'
import { TOPUP_SKUS, TOPUP_CATALOG, getIAPErrorMessage, isAlreadyOwnedError } from '../../helpers/iap'

// Tipos
import type { ApiFailure, ApiSuccess } from '../../types/api'
import type { TopupHistoryItem } from './components/TopupHistory'

/** Respuesta de `GET /topup/products` (el módulo la declara `unknown`). */
type TopupProductsResponse = { products?: { productId: string, available?: boolean }[] }

/** Respuesta de `GET /topup/history`: lista suelta o envuelta en `topups`. */
type TopupHistoryResponse = { topups?: TopupHistoryItem[] } | TopupHistoryItem[]

/** Cuerpo de `POST /topup/validate-receipt` que la pantalla inspecciona. */
type ValidateReceiptBody = { success?: boolean, pending?: boolean, error?: string }

/**
 * `Purchase` de react-native-iap 15 (OpenIAP) ya NO declara
 * `transactionReceipt`: el recibo unificado viaja en `purchaseToken` (JWS en
 * iOS). La lectura de abajo se conserva EXACTAMENTE como estaba y solo se tipa
 * con este cast local — cambiarla sería tocar el flujo de consumo.
 */
type PurchaseWithLegacyReceipt = Purchase & { transactionReceipt?: string | null }

// Números móviles cubanos: empiezan con 5, 8 dígitos locales
const CUBAN_MOBILE = /^5\d{7}$/
const RECENT_NUMBERS_KEY = '@topup_recent_numbers'
const MAX_RECENT_NUMBERS = 5
// Teléfono de la compra en vuelo — persiste por si la app muere entre la compra
// y la validación con backend (la compra sin consumir se recupera al reabrir)
const PENDING_PHONE_KEY = '@topup_pending_phone'

/**
 * Mobile top-ups paid through the native store (Google Play Billing / StoreKit)
 * as consumable one-time products: recipient phone + amount cards priced by the
 * store, then the native purchase sheet. The receipt goes to the backend, which
 * verifies it and executes the real top-up; only after the backend confirms is
 * the purchase consumed (finishTransaction isConsumable) so the SKU can be
 * bought again. Pending settlements (carrier billing) are NOT consumed
 * client-side — the backend consumes them server-side once the top-up settles.
 * Unconsumed purchases found on mount (app killed mid-flow) are re-validated
 * against the backend, which is idempotent by transactionId.
 */
const TopupScreen = () => {

	const { user } = useAuth()
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const contentPadding = useContentPadding(30)

	const [phoneNumber, setPhoneNumber] = useState('')
	const [selectedSku, setSelectedSku] = useState<string | null>(TOPUP_SKUS?.[0] || null)
	const [recentNumbers, setRecentNumbers] = useState<string[]>([])
	// Lecturas en React Query (la mecánica IAP de compra/consumo no se toca):
	// disponibilidad por SKU (null = backend aún no respondió → todo disponible)
	// e historial de recargas, que se refetchea tras cada compra confirmada
	const availabilityQuery = useQuery({
		queryKey: ['topup', 'availability'],
		queryFn: async () => {
			const data = unwrap(await topupApi.getTopupProducts()) as TopupProductsResponse | null
			if (!Array.isArray(data?.products)) return null
			return Object.fromEntries(data.products.map((p) => [p.productId, p.available !== false]))
		},
		meta: { noPersist: true },
	})
	const availability = availabilityQuery.data ?? null

	const historyQuery = useQuery({
		queryKey: ['topup', 'history'],
		queryFn: async () => {
			const data = unwrap(await topupApi.getTopupHistory()) as TopupHistoryResponse | null
			return (data as { topups?: TopupHistoryItem[] })?.topups || (data as TopupHistoryItem[]) || []
		},
		placeholderData: previous => previous,
	})
	const history = historyQuery.data || []
	const historyLoading = historyQuery.isPending
	const { refetch: loadHistory } = historyQuery
	const [isPurchasing, setIsPurchasing] = useState(false)

	// Teléfono E.164 de la compra en vuelo (el estado puede cambiar durante el sheet nativo)
	const pendingPhoneRef = useRef<string | null>(null)
	// La recuperación de compras sin consumir corre una sola vez por montaje
	const recoveredRef = useRef(false)
	// Evita recuperaciones concurrentes (mount + already-owned a la vez)
	const recoveringRef = useRef(false)

	const phoneDigits = phoneNumber.replace(/\D/g, '')
	const phoneValid = CUBAN_MOBILE.test(phoneDigits)

	// Espejo de `recentNumbers`: el callback de compra de useIAP puede llegar con
	// un cierre viejo, y el updater de estado no puede persistir (debe ser puro)
	const recentNumbersRef = useRef<string[]>([])
	const saveRecentNumber = useCallback((phone: string) => {
		const next = [phone, ...recentNumbersRef.current.filter((p) => p !== phone)].slice(0, MAX_RECENT_NUMBERS)
		recentNumbersRef.current = next
		setRecentNumbers(next)
		AsyncStorage.setItem(RECENT_NUMBERS_KEY, JSON.stringify(next)).catch(() => { })
	}, [])

	// Valida el receipt con backend y, solo si la recarga se confirma, consume la compra
	const handleValidatedPurchase = useCallback(async (purchase: Purchase, phoneE164: string | null) => {
		// Ver PurchaseWithLegacyReceipt: `transactionReceipt` salió del tipo en
		// react-native-iap 15; la lectura se conserva igual y solo se tipa
		const receipt = Platform.OS === 'ios' ? (purchase as PurchaseWithLegacyReceipt).transactionReceipt : purchase.purchaseToken
		if (!receipt) return

		const result = await topupApi.validateTopupReceipt({
			receipt,
			platform: Platform.OS as 'ios' | 'android',
			productId: purchase.productId || purchase.id,
			transactionId: (purchase.transactionId || purchase.id || purchase.purchaseToken) as string,
			phoneNumber: phoneE164 as string,
		})

		// El contrato de api/ es una unión discriminada (éxito trae `data`, fallo
		// trae `error`) y esta pantalla lee ambos lados sin estrechar, igual que
		// antes: casts locales sobre el MISMO objeto
		if (result.success && (result.data as ValidateReceiptBody | undefined)?.success) {
			const { finishTransaction } = require('react-native-iap')
			await finishTransaction({ purchase, isConsumable: true })
			await AsyncStorage.removeItem(PENDING_PHONE_KEY).catch(() => { })
			const info = TOPUP_CATALOG?.[purchase.productId || purchase.id]
			toast.success(t('topup.index.toasts.sent.title'), {
				description: t('topup.index.toasts.sent.description', {
					label: info?.label || t('topup.index.toasts.sentFallbackLabel'),
					phone: phoneE164 || t('topup.index.toasts.sentFallbackPhone'),
				}),
			})
			if (phoneE164) saveRecentNumber(phoneE164)
			loadHistory()
		} else if ((result as ApiSuccess<ValidateReceiptBody>).data?.pending || result.status === 202) {
			// NO consumir: el backend consume server-side cuando la recarga se confirme
			toast.info(t('topup.index.toasts.pending.title'), {
				description: t('topup.index.toasts.pending.description'),
			})
			loadHistory()
		} else {
			toast.error((result as ApiFailure).error || (result as ApiSuccess<ValidateReceiptBody>).data?.error || t('topup.index.toasts.validateFailed'))
		}
	}, [saveRecentNumber, loadHistory, t])

	// Reintenta entregar y consumir compras huérfanas (compradas pero nunca
	// consumidas): mientras exista una, Play Billing bloquea el SKU con
	// "already owned". Re-validarlas es seguro — el backend es idempotente por
	// transactionId. Devuelve cuántas encontró.
	const recoverOrphanedPurchases = useCallback(async () => {
		if (recoveringRef.current) return 0
		recoveringRef.current = true
		try {
			const { getAvailablePurchases } = require('react-native-iap')
			const purchases = await getAvailablePurchases()
			const topupSkus = new Set(TOPUP_SKUS || [])
			const orphaned: Purchase[] = (purchases || []).filter((p: Purchase) => topupSkus.has(p.productId || p.id))
			if (!orphaned.length) return 0
			const phone = pendingPhoneRef.current || await AsyncStorage.getItem(PENDING_PHONE_KEY)
			// Secuencial: validate-receipt tiene rate limit de 1 req/10s por usuario
			for (const purchase of orphaned) { await handleValidatedPurchase(purchase, phone) }
			return orphaned.length
		} finally {
			recoveringRef.current = false
		}
	}, [handleValidatedPurchase])

	const { connected, products, fetchProducts, requestPurchase } = useIAP({
		onPurchaseSuccess: async (purchase) => {
			try {
				const phone = pendingPhoneRef.current || await AsyncStorage.getItem(PENDING_PHONE_KEY)
				await handleValidatedPurchase(purchase, phone)
			} catch (error) {
				toast.error(t('topup.index.toasts.validateError'))
			} finally {
				setIsPurchasing(false)
			}
		},
		onPurchaseError: async (error) => {
			setIsPurchasing(false)
			if (isAlreadyOwnedError(error)) {
				// Una compra anterior sin consumir bloquea el SKU: reintentar su entrega ya
				toast.info(t('topup.index.toasts.orphanFound.title'), { description: t('topup.index.toasts.orphanFound.description') })
				try {
					const found = await recoverOrphanedPurchases()
					if (!found) {
						toast.error(t('topup.index.toasts.playPending.title'), {
							description: t('topup.index.toasts.playPending.description'),
						})
					}
				} catch (recoveryError) {
					toast.error(t('topup.index.toasts.recoverFailed'))
				}
				return
			}
			const message = getIAPErrorMessage(error as Parameters<typeof getIAPErrorMessage>[0])
			if (message) toast.error(message)
		},
	})

	// Precios localizados de la tienda ('in-app', no 'subs')
	useEffect(() => {
		if (connected && TOPUP_SKUS?.length) {
			fetchProducts({ skus: TOPUP_SKUS, type: 'in-app' })
		}
	}, [connected, fetchProducts])

	// Números recientes (las lecturas de red ya viven en las queries de arriba)
	useEffect(() => {
		AsyncStorage.getItem(RECENT_NUMBERS_KEY)
			.then((raw) => {
				if (!raw) return
				const list = JSON.parse(raw) as string[]
				recentNumbersRef.current = list
				setRecentNumbers(list)
			})
			.catch(() => { })
	}, [])

	// Compras consumibles huérfanas (app cerrada entre compra y validación):
	// re-validarlas al entrar; también corre bajo demanda desde onPurchaseError
	useEffect(() => {
		if (!connected || recoveredRef.current) return
		recoveredRef.current = true
		recoverOrphanedPurchases().catch(() => { /* best-effort; el backend consume via RTDN */ })
	}, [connected, recoverOrphanedPurchases])

	// Precio localizado por SKU desde la tienda
	const priceForSku = useCallback((sku: string) => {
		// `productId` es el alias legacy de `id` en el tipo Product de OpenIAP
		const product = products?.find((p) => ((p as Product & { productId?: string }).id || (p as Product & { productId?: string }).productId) === sku)
		return product?.displayPrice
	}, [products])

	const selectedPrice = selectedSku ? priceForSku(selectedSku) : null

	const skuUnavailable = useCallback((sku: string) => availability != null && availability[sku] === false, [availability])

	const canBuy = useMemo(
		() => phoneValid && !!selectedSku && connected && !isPurchasing && !skuUnavailable(selectedSku),
		[phoneValid, selectedSku, connected, isPurchasing, skuUnavailable],
	)

	const handleBuy = useCallback(async () => {
		if (!phoneValid) { toast.error(t('topup.index.toasts.invalidPhone')); return }
		if (!selectedSku) { toast.error(t('topup.index.toasts.selectAmount')); return }

		const phoneE164 = `+53${phoneDigits}`
		pendingPhoneRef.current = phoneE164
		await AsyncStorage.setItem(PENDING_PHONE_KEY, phoneE164).catch(() => { })

		setIsPurchasing(true)
		try {
			// Vincula la compra al usuario QvaPay para que RTDN pueda mapearla si
			// el webhook de la tienda llega antes que nuestra validación
			const accountId = user?.uuid
			await requestPurchase({
				type: 'in-app',
				request: Platform.OS === 'ios'
					? { apple: { sku: selectedSku, ...(accountId && { appAccountToken: accountId }) } }
					: { google: { skus: [selectedSku], ...(accountId && { obfuscatedAccountId: accountId }) } },
			})
		} catch (error) {
			setIsPurchasing(false)
			const message = getIAPErrorMessage(error as Parameters<typeof getIAPErrorMessage>[0])
			if (message) toast.error(message)
		}
	}, [phoneValid, selectedSku, phoneDigits, user?.uuid, requestPurchase, t])

	const handlePickRecent = useCallback((phone: string) => {
		setPhoneNumber(String(phone).replace(/^\+53/, ''))
	}, [])

	return (
		<ScrollView
			style={[containerStyles.container, { paddingHorizontal: theme.spacing.md }]}
			contentContainerStyle={contentPadding}
			showsVerticalScrollIndicator={false}
			keyboardShouldPersistTaps="handled"
		>
			<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: theme.spacing.sm, marginBottom: theme.spacing.mdl, lineHeight: scaleType(theme, 18) }]}>
				{t('topup.index.intro', { store: Platform.OS === 'ios' ? 'App Store' : 'Google Play' })}
			</Text>

			<TopupPhoneInput
				phoneNumber={phoneNumber}
				phoneValid={phoneValid}
				onChangePhone={setPhoneNumber}
				recentNumbers={recentNumbers}
				onPickRecent={handlePickRecent}
				theme={theme}
				textStyles={textStyles}
			/>

			<View style={styles.section}>
				<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold, marginBottom: theme.spacing.smd }]}>
					{t('topup.index.selectAmount')}
				</Text>
				<View style={styles.cardsGrid}>
					{(TOPUP_SKUS || []).map((sku) => (
						<TopupCard
							key={sku}
							label={TOPUP_CATALOG?.[sku]?.label || sku}
							price={priceForSku(sku)}
							selected={selectedSku === sku}
							unavailable={skuUnavailable(sku)}
							onPress={() => setSelectedSku(sku)}
							theme={theme}
							textStyles={textStyles}
						/>
					))}
				</View>
			</View>

			<QPButton
				icon={Platform.OS === 'ios' ? 'apple' : 'google-play'}
				iconColor={theme.colors.buttonText}
				title={isPurchasing ? t('topup.index.processing') : (selectedPrice ? t('topup.index.buyButtonWithPrice', { price: selectedPrice }) : t('topup.index.buyButton'))}
				onPress={handleBuy}
				disabled={!canBuy}
				loading={isPurchasing}
			/>

			<Text style={[textStyles.caption, { textAlign: 'center', marginTop: theme.spacing.sm, color: theme.colors.tertiaryText, lineHeight: scaleType(theme, 18) }]}>
				{t('topup.index.securePayment', { provider: Platform.OS === 'ios' ? 'Apple' : 'Google' })}
			</Text>

			<TopupHistory
				items={history}
				loading={historyLoading}
				theme={theme}
				textStyles={textStyles}
			/>
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	section: {
		marginBottom: 20,
	},
	cardsGrid: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		gap: 12,
	},
})

export default TopupScreen
