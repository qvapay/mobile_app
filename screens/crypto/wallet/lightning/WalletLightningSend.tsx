import { useCallback, useEffect, useRef, useState } from 'react'
import { Keyboard, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native'
import Clipboard from '@react-native-clipboard/clipboard'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../../../theme/themeUtils'

// UI
import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import QPIcon from '../../../../ui/particles/QPIcon'
import QPInput from '../../../../ui/particles/QPInput'
import QPKeyValueRow from '../../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../../ui/particles/QPNotice'
import QPResultHero from '../../../../ui/particles/QPResultHero'
import QPKeyboardView from '../../../../ui/QPKeyboardView'
import WalletAuthModal from '../components/WalletAuthModal'

// Datos
import { duplicateNotice, isNetworkFailure } from '../../../../helpers/idempotency'
import { getDateLocale } from '../../../../i18n'
import { parseLightningInput } from '../../../../wallet/lightning/lnInput'
import { errorCodeOf, formatExpiry, formatSat, maxRouteFeeSat, satsToUsd } from '../../../../wallet/lightning/lightningModel'
import { usePriceMap } from '../walletQueries'
import { formatUsd } from '../walletFormat'
import { useLightningOverview } from './lightningQueries'
import { useLightningActions } from './useLightningActions'
import { lightningErrorText } from './lightningErrors'
import type { WalletLnDecoded, WalletLnPayment } from '../../../../types/domain'

// Navigation
import { ROUTES } from '../../../../routes'
import type { RootStackParamList } from '../../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletLightningSend'>

const DECODE_DEBOUNCE_MS = 400
const COMMENT_MAX = 140
/** Aire bajo el resumen al desplazarlo sobre el teclado. */
const SUMMARY_MARGIN = 16

type Outcome = { payment: WalletLnPayment, duplicate: boolean }

const shortInvoice = (value: string): string => (value.length > 28 ? `${value.slice(0, 14)}…${value.slice(-10)}` : value)

/**
 * Pagar desde el saldo Lightning de la wallet: una factura, una LNURL o una Lightning
 * Address. Lo que se va a pagar lo dice el SERVIDOR (`decode`), no lo que se tecleó. Pagar
 * exige mantener pulsado, el PIN y una firma de la clave de las 12 palabras. El resultado se
 * queda en pantalla hasta que se cierra.
 */
const WalletLightningSend = ({ navigation, route }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const locale = getDateLocale()

	const { state } = useLightningOverview()
	const { decode, pay } = useLightningActions()
	const prices = usePriceMap()

	const [raw, setRaw] = useState(route.params?.input ?? '')
	const [decoded, setDecoded] = useState<WalletLnDecoded | null>(null)
	const [decodeError, setDecodeError] = useState<string | null>(null)
	const [decoding, setDecoding] = useState(false)
	const [amount, setAmount] = useState('')
	const [comment, setComment] = useState('')
	const [authOpen, setAuthOpen] = useState(false)
	const [paying, setPaying] = useState(false)
	const [outcome, setOutcome] = useState<Outcome | null>(null)
	const [unconfirmed, setUnconfirmed] = useState(false)

	// El escáner vuelve con el destino en params. Cuelga del objeto, no del texto: escanear otra
	// vez la MISMA factura tras borrar el campo tiene que volver a escribirla
	const params = route.params
	useEffect(() => { if (params?.input) setRaw(params.input) }, [params])

	const parsed = parseLightningInput(raw)
	const input = parsed?.value ?? null

	// El servidor decodifica: importe, límites, caducidad y si es de QvaPay
	useEffect(() => {
		setDecoded(null)
		setDecodeError(null)
		if (!input) return
		let alive = true
		setDecoding(true)
		const timer = setTimeout(async () => {
			const result = await decode(input)
			if (!alive) return
			setDecoding(false)
			if (!result.success || !result.data) { setDecodeError(lightningErrorText(t, result)); return }
			setDecoded(result.data)
			// Con el importe ya puesto no queda nada que escribir, y el teclado tapaba la comisión
			if (result.data.amount_sat !== null) Keyboard.dismiss()
		}, DECODE_DEBOUNCE_MS)
		return () => { alive = false; clearTimeout(timer); setDecoding(false) }
	}, [input, decode, t])

	const paste = useCallback(async () => {
		const text = (await Clipboard.getString()).trim()
		if (text) setRaw(text)
	}, [])

	const scan = useCallback(() => navigation.navigate(ROUTES.SCAN_SCREEN, { view: 'scan', returnTo: 'WalletLightningSend' }), [navigation])

	// Con el teclado abierto en el importe, el resumen (y su comisión) quedaba debajo de «Pagar»,
	// sobre todo tras una factura larga en el destino. Al encogerse la vista por el teclado se
	// desplaza lo justo para verlo entero, sin sacar el campo del importe por arriba
	const scrollRef = useRef<ScrollViewInstance>(null)
	const layout = useRef({ amountTop: 0, summaryBottom: 0, viewport: 0, amountFocused: false })
	const revealSummary = useCallback(() => {
		const { amountTop, summaryBottom, viewport, amountFocused } = layout.current
		if (!amountFocused || !viewport || !summaryBottom) return
		const y = Math.min(amountTop, summaryBottom + SUMMARY_MARGIN - viewport)
		if (y > 0) scrollRef.current?.scrollTo({ y, animated: true })
	}, [])
	const onViewportLayout = useCallback((event: LayoutChangeEvent) => {
		layout.current.viewport = event.nativeEvent.layout.height
		revealSummary()
	}, [revealSummary])

	if (!state) return null

	const fixed = decoded?.amount_sat ?? null
	const typed = Number(amount.replace(/\D/g, '')) || 0
	const sats = fixed ?? typed
	const min = Math.max(decoded?.min_sat ?? 0, state.limits.min_sendable_sat)
	const max = Math.min(decoded?.max_sat ?? Number.MAX_SAFE_INTEGER, state.limits.max_sendable_sat || Number.MAX_SAFE_INTEGER)
	const outOfRange = sats > 0 && (sats < min || sats > max)
	// El servidor aparta el importe Y la comisión máxima de la ruta: sin ese margen lo rechaza
	const maxFee = decoded ? maxRouteFeeSat(decoded, sats) : 0
	const overBalance = sats + maxFee > state.balance_sat
	const balanceError = !overBalance ? null
		: sats > state.balance_sat ? t('crypto.lightning.errors.insufficientBalance')
			: t('crypto.lightning.sendScreen.needsFee', { amount: formatSat(sats + maxFee, locale) })
	const usd = satsToUsd(sats, prices.BTC ?? null)
	const canComment = !!decoded && decoded.kind !== 'bolt11'
	// Por lo escrito y no por `kind`: el servidor llama `lnaddress` también a una LNURL
	const isAddress = !!input?.includes('@')
	const ready = !!decoded && sats > 0 && !outOfRange && !overBalance && !paying

	const amountError = outOfRange
		? t('crypto.lightning.amountRange', { min: formatSat(min, locale), max: formatSat(max, locale) })
		: balanceError

	const feeText = decoded?.internal ? t('crypto.lightning.sendScreen.feeInternal')
		: sats > 0 ? t('crypto.lightning.sendScreen.feeMax', { amount: formatSat(maxFee, locale) })
			: t('crypto.lightning.sendScreen.feeNetwork')

	// Se suelta el campo ANTES del PIN: al cerrarse ese modal, Android le devuelve el foco y el
	// teclado volvía a salir encima del resultado y tapaba «Listo»
	const askPin = () => {
		Keyboard.dismiss()
		setAuthOpen(true)
	}

	const onAuthorized = async () => {
		setAuthOpen(false)
		if (!input || paying) return
		setPaying(true)
		setUnconfirmed(false)
		const result = await pay({ input, amountSat: fixed ? null : sats, comment: canComment ? comment : null })
		setPaying(false)
		if (result.success && result.data?.payment) {
			setOutcome({ payment: result.data.payment, duplicate: result.data.duplicate === true })
			return
		}
		// Sin respuesta ni tras los reintentos: el pago pudo salir. Nunca «falló»
		if (!result.success && isNetworkFailure(result) && errorCodeOf(result) !== 'LN_NOT_SENT') { setUnconfirmed(true); return }
		toast.error(lightningErrorText(t, result))
	}

	if (outcome) {
		const { payment, duplicate } = outcome
		const pending = payment.status === 'pending'
		return (
			<View style={[containerStyles.subContainer, styles.result]}>
				<QPResultHero
					icon={pending ? 'clock' : 'circle-check'}
					tone={pending ? 'warning' : 'success'}
					testID={`ln-result-${duplicate ? 'duplicate' : pending ? 'pending' : 'sent'}`}
					title={t(duplicate ? 'crypto.lightning.sendScreen.duplicateTitle' : pending ? 'crypto.lightning.sendScreen.pendingTitle' : 'crypto.lightning.sendScreen.sentTitle')}
					body={duplicate ? duplicateNotice() : pending ? t('crypto.lightning.sendScreen.pendingBody') : undefined}
					figure={<Text style={[textStyles.amount, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.displaySm }]}>{t('crypto.lightning.sats', { amount: formatSat(payment.amount_sat, locale) })}</Text>}
				>
					{payment.fee_sat > 0 && (
						<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>
							{t('crypto.lightning.sendScreen.feePaid', { amount: formatSat(payment.fee_sat, locale) })}
						</Text>
					)}
				</QPResultHero>
				<View style={styles.spacer} />
				<QPButton title={t('crypto.lightning.sendScreen.done')} onPress={() => navigation.goBack()} testID="ln-send-done" />
			</View>
		)
	}

	return (
		<QPKeyboardView
			scrollViewRef={scrollRef}
			scrollViewProps={{ contentContainerStyle: [containerStyles.scrollContainer, styles.content], onLayout: onViewportLayout }}
			actions={
				<QPButton
					title={t('crypto.lightning.sendScreen.pay')}
					onPress={askPin}
					disabled={!ready}
					loading={paying || decoding}
					hold
					testID="ln-pay"
				/>
			}
		>
			<View style={styles.field}>
				<QPInput
					prelabel={t('crypto.lightning.sendScreen.toLabel')}
					value={raw}
					onChangeText={setRaw}
					placeholder={t('crypto.lightning.sendScreen.toPlaceholder')}
					autoCapitalize="none"
					autoCorrect={false}
					spellCheck={false}
					multiline
					testID="ln-send-to"
				/>
				<View style={styles.fieldActions}>
					<Pressable onPress={paste} hitSlop={8} style={styles.fieldAction} accessibilityRole="button" accessibilityLabel={t('crypto.lightning.sendScreen.paste')} testID="ln-send-paste">
						<QPIcon name="paste" size={16} color={theme.colors.primaryInk} />
						<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>{t('crypto.lightning.sendScreen.paste')}</Text>
					</Pressable>
					<Pressable onPress={scan} hitSlop={8} style={styles.fieldAction} accessibilityRole="button" accessibilityLabel={t('crypto.lightning.sendScreen.scan')} testID="ln-send-scan">
						<QPIcon name="qrcode" size={16} color={theme.colors.primaryInk} />
						<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>{t('crypto.lightning.sendScreen.scan')}</Text>
					</Pressable>
				</View>
				{!!raw.trim() && !parsed && (
					<Text testID="ln-send-not-lightning" style={{ color: theme.colors.dangerText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{t('crypto.lightning.sendScreen.notLightning')}</Text>
				)}
				{!!decodeError && (
					<Text testID="ln-send-error" style={{ color: theme.colors.dangerText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{decodeError}</Text>
				)}
			</View>

			{/* Lo que impide pagar o hay que rellenar va pegado al destino: debajo de los detalles lo tapaba el teclado */}
			{unconfirmed && (
				<QPNotice tone="warning" title={t('crypto.lightning.sendScreen.unconfirmedTitle')} testID="ln-send-unconfirmed">{t('crypto.lightning.sendScreen.unconfirmedBody')}</QPNotice>
			)}

			{fixed !== null && !!balanceError && <QPNotice tone="danger" title={balanceError} testID="ln-send-over-balance" />}

			{!!decoded && fixed === null && (
				<View style={styles.field} onLayout={event => { layout.current.amountTop = event.nativeEvent.layout.y }}>
					<QPInput
						prelabel={t('crypto.lightning.sendScreen.amountLabel')}
						value={amount}
						onChangeText={value => setAmount(value.replace(/\D/g, ''))}
						placeholder="0"
						keyboardType="number-pad"
						suffixText="sats"
						maxLength={10}
						onFocus={() => { layout.current.amountFocused = true; revealSummary() }}
						onBlur={() => { layout.current.amountFocused = false }}
						testID="ln-send-amount"
					/>
					<Text testID={amountError ? 'ln-send-amount-error' : undefined} style={{ color: amountError ? theme.colors.dangerText : theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>
						{amountError ?? (usd !== null && sats > 0 ? `≈ ${formatUsd(usd)}` : t('crypto.lightning.sendScreen.available', { amount: formatSat(state.balance_sat, locale) }))}
					</Text>
				</View>
			)}

			{!!decoded && !!input && (
				<View onLayout={event => { layout.current.summaryBottom = event.nativeEvent.layout.y + event.nativeEvent.layout.height }}>
					<QPCard>
						<QPKeyValueRow label={t('crypto.lightning.sendScreen.to')} value={isAddress ? input : shortInvoice(input)} mono={!isAddress} />
						{!!decoded.description && <QPKeyValueRow label={t('crypto.lightning.sendScreen.description')} value={decoded.description} />}
						{fixed !== null && <QPKeyValueRow label={t('crypto.lightning.sendScreen.amount')} value={t('crypto.lightning.sats', { amount: formatSat(fixed, locale) })} numeric />}
						{!!decoded.expires_at && (
							<QPKeyValueRow label={t('crypto.lightning.sendScreen.expires')} value={formatExpiry(decoded.expires_at, locale)} />
						)}
						<QPKeyValueRow label={t('crypto.lightning.sendScreen.fee')} value={feeText} last />
					</QPCard>
				</View>
			)}

			{fixed !== null && !overBalance && (
				<Text style={{ color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>
					{t('crypto.lightning.sendScreen.available', { amount: formatSat(state.balance_sat, locale) })}
				</Text>
			)}

			{canComment && (
				<QPInput
					prelabel={t('crypto.lightning.sendScreen.commentLabel')}
					value={comment}
					onChangeText={setComment}
					placeholder={t('crypto.lightning.sendScreen.commentPlaceholder')}
					maxLength={COMMENT_MAX}
					testID="ln-send-comment"
				/>
			)}

			<QPNotice tone="neutral" icon="shield-halved" size="sm">{t('crypto.lightning.sendScreen.irreversible')}</QPNotice>

			<WalletAuthModal
				visible={authOpen}
				subtitle={t('crypto.lightning.sendScreen.authSubtitle', { amount: formatSat(sats, locale) })}
				onClose={() => setAuthOpen(false)}
				onAuthorized={onAuthorized}
			/>
		</QPKeyboardView>
	)
}

const styles = StyleSheet.create({
	content: { gap: 16, paddingTop: 8, paddingBottom: 24 },
	field: { gap: 6 },
	fieldActions: { flexDirection: 'row', gap: 20 },
	fieldAction: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
	result: { paddingTop: 48, paddingBottom: 24 },
	spacer: { flex: 1 },
})

export default WalletLightningSend
