import { useCallback, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

import { useTheme } from '../../../theme/ThemeContext'
import { useTextStyles } from '../../../theme/themeUtils'
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPInput from '../../../ui/particles/QPInput'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../ui/particles/QPNotice'

import { guestApi } from '../../../api/guestApi'
import type { GuestOrderInput } from '../../../api/guestApi'
import { useGuestConfigQuery } from './guestQueries'
import { guestErrorText, guestLangOf, guestPayUnit, guestQuote, isPlausibleEmail } from './guestRules'
import type { GuestError } from './guestRules'
import { guestWebOrderUrl } from './guestCaptcha'
import { runGuestOrder } from './guestOrderFlow'
import { pendingOrderFor } from './guestOrdersModel'
import { saveGuestOrder } from './guestOrdersStore'
import useGuestOrders from './useGuestOrders'
import useGuestCaptcha from './useGuestCaptcha'
import GuestCoinPicker from './GuestCoinPicker'

import { ROUTES } from '../../../routes'
import type { RootStackParamList } from '../../../types/navigation'
import type { GuestCoin, GuestSource } from '../../../types/domain'

/** Lo que identifica el producto ante el servidor (sin correo ni moneda). */
export type GuestProduct = Pick<GuestOrderInput, 'offer_id' | 'phone_package_id' | 'country' | 'brand' | 'amount' | 'phone_number'>

type Props = {
	source: GuestSource
	product: GuestProduct
	/** Precio base en USD (`guestBaseUsd`); null si aún falta algo (monto de rango). */
	baseUsd: number | null
	/** Producto del pedido (`guestOfferKey`): para ofrecer el que ya está sin pagar. */
	offerKey: string
	/** Filas del producto (operador, número, plan…) dentro de la tarjeta del resumen. */
	summary: ReactNode
	onBack: () => void
}

/** Datos del comprador que el servidor puede pedir (`GUEST_FIELDS_REQUIRED`). */
type ExtraField = 'name' | 'lastname' | 'phone'
const EXTRA_FIELDS: readonly ExtraField[] = ['name', 'lastname', 'phone']

type Problem = { tone: 'danger' | 'warning', text: string, action?: { label: string, onPress: () => void } }


const usd = (value: number): string => `$${value.toFixed(2)}`

/**
 * Paso final de una compra sin cuenta (recarga, gift card o eSIM): correo, moneda, y crear el
 * pedido tras el captcha. El pedido se recuerda en el teléfono y se abre su pantalla de pago.
 * El precio de aquí es orientativo: manda el de la respuesta.
 */
const GuestPurchaseSection = ({ source, product, baseUsd, offerKey, summary, onBack }: Props) => {
	const { t, i18n } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()

	const config = useGuestConfigQuery()
	const coins = config.data?.coins ?? []
	const guestOrders = useGuestOrders()

	const [email, setEmail] = useState(guestOrders.lastEmail ?? '')
	const [emailRejected, setEmailRejected] = useState(false)
	const [coin, setCoin] = useState<GuestCoin | null>(null)
	const [needed, setNeeded] = useState<ExtraField[]>([])
	const [extra, setExtra] = useState<Record<ExtraField, string>>({ name: '', lastname: '', phone: '' })
	const [busy, setBusy] = useState(false)
	const [retrying, setRetrying] = useState(false)
	const [problem, setProblem] = useState<Problem | null>(null)
	const inFlightRef = useRef(false)

	const captcha = useGuestCaptcha(guestWebOrderUrl({ source, country: product.country, brand: product.brand }))

	// Con la moneda elegida desaparecida de la configuración, se vuelve a elegir
	const liveCoin = coin && coins.some(c => c.tick === coin.tick) ? coin : null
	const quote = useMemo(() => (liveCoin ? guestQuote({ baseUsd, surchargePct: config.data?.surcharge_pct ?? 0, tick: liveCoin.tick, priceUsd: liveCoin.price }) : null), [liveCoin, baseUsd, config.data?.surcharge_pct])
	const total = quote?.totalUsd ?? (baseUsd != null ? baseUsd * (1 + (config.data?.surcharge_pct ?? 0) / 100) : null)
	const maxUsd = config.data?.max_order_usd ?? null
	const overMax = total != null && maxUsd != null && total > maxUsd

	const emailValid = isPlausibleEmail(email)
	const extrasReady = needed.every(field => extra[field].trim().length > 0)
	const pending = pendingOrderFor(guestOrders, offerKey, Date.now())

	const clearProblem = () => setProblem(null)

	const explain = useCallback((error: GuestError): string => guestErrorText(error, t), [t])

	const handleFailure = useCallback((error: GuestError) => {
		const text = explain(error)
		switch (error.action) {
			case 'showFields':
				if (error.code === 'EMAIL_INVALID') setEmailRejected(true)
				if (error.code === 'GUEST_FIELDS_REQUIRED') setNeeded(EXTRA_FIELDS.filter(f => error.fields.includes(f)))
				setProblem({ tone: 'danger', text })
				return
			case 'changeCoin':
				setCoin(null)
				config.refetch()
				setProblem({ tone: 'danger', text })
				return
			case 'backToCatalog':
				toast.error(text)
				navigation.goBack()
				return
			case 'hide':
				config.refetch()
				toast.error(text)
				navigation.goBack()
				return
			case 'myOrders':
				setProblem({ tone: 'danger', text, action: { label: t('store.guest.orders.title'), onPress: () => navigation.navigate(ROUTES.GUEST_ORDERS) } })
				return
			case 'unknown':
				setProblem({ tone: 'warning', text, action: { label: t('store.guest.orders.track'), onPress: () => navigation.navigate(ROUTES.GUEST_ORDERS, { track: true }) } })
				return
			default:
				setProblem({ tone: 'danger', text })
		}
	}, [explain, config, navigation, t])

	const create = useCallback(async () => {
		if (inFlightRef.current || !liveCoin || !emailValid || !quote || overMax || !extrasReady) return
		inFlightRef.current = true
		setBusy(true)
		setProblem(null)
		const body: GuestOrderInput = {
			source,
			...product,
			email: email.trim().toLowerCase(),
			pay_tick: liveCoin.tick,
			lang: guestLangOf(i18n.language),
			...Object.fromEntries(needed.map(field => [field, extra[field].trim()])),
		}
		const outcome = await runGuestOrder(body, {
			createOrder: guestApi.createOrder,
			requestToken: captcha.requestToken,
			onRetry: () => setRetrying(true),
		})
		inFlightRef.current = false
		setBusy(false)
		setRetrying(false)
		if (outcome.kind === 'cancelled') return
		if (outcome.kind === 'failed') { handleFailure(outcome.error); return }
		const { order } = outcome
		const expiresAt = Date.parse(order.pay.expires_at)
		saveGuestOrder({
			code: order.code,
			email: body.email,
			source,
			country: product.country ?? null,
			brand: product.brand ?? null,
			offerKey,
			description: order.description,
			payTick: order.pay.tick,
			totalUsd: order.total_usd,
			createdAt: Date.now(),
			expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
			lastStatus: 'pending',
		})
		// El asistente ya terminó: atrás desde el pago vuelve al catálogo, no a «Crear pedido»
		navigation.replace(ROUTES.GUEST_CHECKOUT, { code: order.code, created: order })
	}, [liveCoin, emailValid, quote, overMax, extrasReady, source, product, email, i18n.language, needed, extra, captcha.requestToken, handleFailure, offerKey, navigation])

	const extraLabel: Record<ExtraField, string> = {
		name: t('store.guest.purchase.nameLabel'),
		lastname: t('store.guest.purchase.lastnameLabel'),
		phone: t('store.guest.purchase.phoneLabel'),
	}

	return (
		<View style={styles.section} testID="guest-purchase">
			<QPCard title={t('store.guest.purchase.title')}>
				{summary}
				{total != null && <QPKeyValueRow label={t('store.guest.purchase.total')} value={`${quote ? '' : '≈ '}${usd(total)} USD`} numeric total={!quote} last={!quote} testID="guest-total" />}
				{quote && liveCoin && <QPKeyValueRow label={t('store.guest.purchase.youPay')} value={`≈ ${quote.payAmount} ${guestPayUnit(liveCoin.tick)}`} numeric total last testID="guest-pay-amount" />}
			</QPCard>

			{pending && (
				<QPNotice
					tone="warning"
					title={t('store.guest.purchase.pendingExisting.title')}
					action={<QPButton title={t('store.guest.purchase.pendingExisting.cta')} size="sm" variant="secondary" onPress={() => navigation.navigate(ROUTES.GUEST_CHECKOUT, { code: pending.code })} testID="guest-pending-open" />}
				>
					{t('store.guest.purchase.pendingExisting.body')}
				</QPNotice>
			)}

			<View style={styles.field}>
				<QPInput
					prelabel={t('store.guest.purchase.emailLabel')}
					value={email}
					onChangeText={(text) => { setEmail(text); setEmailRejected(false); clearProblem() }}
					placeholder={t('store.guest.purchase.emailPlaceholder')}
					keyboardType="email-address"
					autoCapitalize="none"
					autoCorrect={false}
					autoComplete="email"
					textContentType="emailAddress"
					maxLength={191}
					editable={!busy}
					testID="guest-email"
				/>
				<Text style={[textStyles.caption, { color: (email && !emailValid) || emailRejected ? theme.colors.dangerText : theme.colors.tertiaryText }]}>
					{(email && !emailValid) || emailRejected ? t('store.guest.purchase.emailInvalid') : t('store.guest.purchase.emailHint')}
				</Text>
			</View>

			<GuestCoinPicker coins={coins} selected={liveCoin} onSelect={(c) => { setCoin(c); clearProblem() }} disabled={busy} />

			{needed.length > 0 && (
				<View style={styles.field}>
					<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{t('store.guest.purchase.extraFieldsHint')}</Text>
					{needed.map(field => (
						<QPInput
							key={field}
							prelabel={extraLabel[field]}
							value={extra[field]}
							onChangeText={(text) => { setExtra(prev => ({ ...prev, [field]: text })); clearProblem() }}
							keyboardType={field === 'phone' ? 'phone-pad' : 'default'}
							autoCapitalize={field === 'phone' ? 'none' : 'words'}
							autoCorrect={false}
							textContentType={field === 'phone' ? 'telephoneNumber' : field === 'name' ? 'givenName' : 'familyName'}
							maxLength={field === 'phone' ? 20 : 60}
							editable={!busy}
							testID={`guest-extra-${field}`}
						/>
					))}
				</View>
			)}

			{overMax && maxUsd != null
				? <QPNotice tone="danger" size="sm">{t('store.guest.purchase.overMax', { max: usd(maxUsd) })}</QPNotice>
				: <Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]}>{t('store.guest.purchase.quoteNote', { minutes: config.data?.quote_minutes ?? 30 })}</Text>}

			{problem && (
				<QPNotice
					tone={problem.tone}
					size="sm"
					testID="guest-problem"
					action={problem.action ? <QPButton title={problem.action.label} size="sm" variant="secondary" onPress={problem.action.onPress} /> : undefined}
				>
					{problem.text}
				</QPNotice>
			)}

			{retrying && <Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{t('store.guest.purchase.retrying')}</Text>}

			<View style={styles.buttons}>
				<View style={styles.back}>
					<QPButton title={t('store.common.back')} variant="secondary" onPress={onBack} disabled={busy} />
				</View>
				<View style={styles.cta}>
					<QPButton
						title={busy ? t('store.guest.purchase.creating') : t('store.guest.purchase.cta')}
						onPress={create}
						loading={busy}
						disabled={busy || !liveCoin || !emailValid || !quote || overMax || !extrasReady}
						testID="guest-create-order"
					/>
				</View>
			</View>

			{captcha.sheet}
		</View>
	)
}

const styles = StyleSheet.create({
	section: { gap: 16, marginBottom: 16 },
	field: { gap: 6 },
	buttons: { flexDirection: 'row', gap: 8, marginTop: 4 },
	back: { flex: 1 },
	cta: { flex: 2 },
})

export default GuestPurchaseSection
