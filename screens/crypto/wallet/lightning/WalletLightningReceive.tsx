import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Share, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import { useQueryClient } from '@tanstack/react-query'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../../../theme/themeUtils'

// UI
import QPButton from '../../../../ui/particles/QPButton'
import QPInput from '../../../../ui/particles/QPInput'
import QPNotice from '../../../../ui/particles/QPNotice'
import QPQRCode from '../../../../ui/particles/QPQRCode'
import QPResultHero from '../../../../ui/particles/QPResultHero'
import QPSegmented from '../../../../ui/particles/QPSegmented'
import QPKeyboardView from '../../../../ui/QPKeyboardView'
import LnQrCard, { SATS_COLOR } from '../../../settings/subpanels/lightning/LnQrCard'

// Datos
import useMaxBrightness from '../../../../hooks/useMaxBrightness'
import { copyTextToClipboard } from '../../../../helpers'
import { getDateLocale } from '../../../../i18n'
import { formatPercent, formatSat, newestReceive, satsToUsd } from '../../../../wallet/lightning/lightningModel'
import { useAssetCatalog, usePriceMap } from '../walletQueries'
import { formatUsd } from '../walletFormat'
import { useWallet } from '../../../../wallet/WalletContext'
import { lnStateKey, refreshLightningPayments, useLightningOverview, useLightningPayments } from './lightningQueries'
import { useLightningActions } from './useLightningActions'
import { lightningErrorText } from './lightningErrors'
import type { WalletLnInvoice } from '../../../../types/domain'
import type { RootStackParamList } from '../../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletLightningReceive'>
type Tab = 'address' | 'invoice'

/** Con esta pantalla delante se espera un cobro: los movimientos se releen así de a menudo. */
const WATCH_MS = 5_000

const remaining = (expiresAt: string, now: number): number => Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000))
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/**
 * Cobrar por Lightning: la dirección (vale para cualquier importe, para siempre) o una factura
 * con un importe concreto y caducidad. Con la pantalla abierta se vigilan los movimientos y un
 * cobro nuevo se anuncia en cuanto entra.
 */
const WalletLightningReceive = ({ navigation }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const locale = getDateLocale()

	const { state, config } = useLightningOverview()
	const payments = useLightningPayments(!!state)
	const { invoice: createInvoice } = useLightningActions()
	const prices = usePriceMap()
	const catalog = useAssetCatalog()

	const [tab, setTab] = useState<Tab>('address')
	const [amount, setAmount] = useState('')
	const [note, setNote] = useState('')
	const [invoice, setInvoice] = useState<WalletLnInvoice | null>(null)
	const [creating, setCreating] = useState(false)
	const [now, setNow] = useState(Date.now())

	// Vigilar cobros: el primer lote cuenta como visto; lo que llegue después se anuncia
	const queryClient = useQueryClient()
	const evm = useWallet().addresses?.evm ?? ''
	useEffect(() => {
		const timer = setInterval(() => refreshLightningPayments(queryClient, evm), WATCH_MS)
		return () => clearInterval(timer)
	}, [queryClient, evm])
	const seenRef = useRef<Set<string> | null>(null)
	const firstPage = payments.data?.pages[0]?.items
	// La factura que se enseña ya está pagada: el resultado se queda en pantalla hasta cerrarlo
	const paid = invoice ? firstPage?.find(p => p.kind === 'receive' && p.status === 'succeeded' && p.payment_hash === invoice.payment_hash) ?? null : null
	const paidOnScreen = tab === 'invoice' && paid ? paid.id : null
	useMaxBrightness(tab === 'address' || (!!invoice && !paid))
	useEffect(() => {
		if (!firstPage) return
		if (!seenRef.current) { seenRef.current = new Set(firstPage.map(p => p.id)); return }
		const fresh = newestReceive(firstPage, seenRef.current)
		firstPage.forEach(p => { if (p.status === 'succeeded') seenRef.current!.add(p.id) })
		if (fresh) {
			if (fresh.id !== paidOnScreen) toast.success(t('crypto.lightning.receiveScreen.received', { amount: formatSat(fresh.amount_sat, locale) }))
			// El saldo de detrás se relee ya, sin esperar a su sondeo de 30 s
			queryClient.invalidateQueries({ queryKey: lnStateKey(evm) })
		}
	}, [firstPage, paidOnScreen, locale, t, queryClient, evm])

	// Cuenta atrás de la factura
	useEffect(() => {
		if (!invoice || paid) return
		const timer = setInterval(() => setNow(Date.now()), 1000)
		return () => clearInterval(timer)
	}, [invoice, paid])
	const left = invoice?.expires_at ? remaining(invoice.expires_at, now) : null
	const expired = !!invoice && left === 0

	const sats = Number(amount.replace(/\D/g, '')) || 0
	const limits = state?.limits ?? config?.limits
	const outOfRange = !!limits && sats > 0 && (sats < limits.min_sendable_sat || (limits.max_sendable_sat > 0 && sats > limits.max_sendable_sat))
	const usd = satsToUsd(sats, prices.BTC ?? null)

	const create = useCallback(async () => {
		if (creating || outOfRange) return
		setCreating(true)
		const result = await createInvoice(sats || null, note.trim() || null)
		setCreating(false)
		if (result.success && result.data) { setInvoice(result.data); setNow(Date.now()) }
		else toast.error(lightningErrorText(t, result))
	}, [creating, outOfRange, createInvoice, sats, note, t])

	const share = useCallback(async (message: string) => {
		try { await Share.share({ message }) } catch { /* cancelado */ }
	}, [])

	const target = state?.mode === 'stable' && state.target ? catalog.find(a => a.id === state.target!.asset) : null
	const conversionNote = useMemo(() => (target && state
		? t('crypto.lightning.receiveScreen.converts', { asset: `${target.symbol} · ${target.chainName}`, fee: formatPercent(state.fees.bps, getDateLocale()) })
		: null), [target, state, t])

	if (!state) return null

	const tabs = [
		{ value: 'address' as const, label: t('crypto.lightning.receiveScreen.tabAddress'), testID: 'ln-tab-address' },
		{ value: 'invoice' as const, label: t('crypto.lightning.receiveScreen.tabInvoice'), testID: 'ln-tab-invoice' },
	]

	const footer = tab === 'address'
		? (
			<View style={styles.buttons}>
				<View style={styles.flex}><QPButton title={t('crypto.lightning.copyAddress')} icon="copy" onPress={() => copyTextToClipboard(state.address.address, { message: t('crypto.lightning.copied') })} /></View>
				<View style={styles.flex}><QPButton title={t('crypto.lightning.share')} icon="share-nodes" variant="secondary" onPress={() => share(state.address.address)} /></View>
			</View>
		)
		: paid ? (
			<View style={styles.buttons}>
				<View style={styles.flex}><QPButton title={t('crypto.lightning.sendScreen.done')} onPress={() => navigation.goBack()} testID="ln-invoice-done" /></View>
				<View style={styles.flex}><QPButton title={t('crypto.lightning.receiveScreen.newInvoice')} variant="secondary" onPress={() => { setInvoice(null); setAmount(''); setNote('') }} /></View>
			</View>
		) : invoice && !expired
			? (
				<View style={styles.buttons}>
					<View style={styles.flex}><QPButton title={t('crypto.lightning.receiveScreen.copyInvoice')} icon="copy" onPress={() => copyTextToClipboard(invoice.bolt11, { message: t('crypto.lightning.copied') })} testID="ln-copy-invoice" /></View>
					<View style={styles.flex}><QPButton title={t('crypto.lightning.receiveScreen.newInvoice')} variant="secondary" onPress={() => setInvoice(null)} testID="ln-new-invoice" /></View>
				</View>
			)
			: <QPButton title={t(expired ? 'crypto.lightning.receiveScreen.newInvoice' : 'crypto.lightning.receiveScreen.createInvoice')} onPress={expired ? () => setInvoice(null) : create} loading={creating} disabled={!expired && outOfRange} testID="ln-create-invoice" />

	return (
		<QPKeyboardView scrollViewProps={{ contentContainerStyle: [containerStyles.scrollContainer, styles.content] }} actions={footer}>
			<QPSegmented options={tabs} value={tab} onChange={setTab} />

			{!state.receiving && <QPNotice tone="warning" testID="ln-not-receiving" title={t('crypto.lightning.notReceiving.title')}>{t(`crypto.lightning.notReceiving.reasons.${state.reason_code ?? 'OTHER'}`, { defaultValue: t('crypto.lightning.notReceiving.reasons.OTHER') })}</QPNotice>}

			{tab === 'address' && (
				<>
					<LnQrCard address={state.address} hint={t('crypto.lightning.receiveScreen.tapToCopy')} />
					<Text style={[styles.center, { color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }]}>
						{t('crypto.lightning.receiveScreen.addressHint')}
					</Text>
				</>
			)}

			{tab === 'invoice' && !invoice && (
				<>
					<QPInput
						prelabel={t('crypto.lightning.receiveScreen.amountLabel')}
						value={amount}
						onChangeText={value => setAmount(value.replace(/\D/g, ''))}
						placeholder={t('crypto.lightning.receiveScreen.amountPlaceholder')}
						keyboardType="number-pad"
						suffixText="sats"
						maxLength={10}
						testID="ln-invoice-amount"
					/>
					<Text style={{ color: outOfRange ? theme.colors.dangerText : theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>
						{outOfRange && limits
							? t('crypto.lightning.amountRange', { min: formatSat(limits.min_sendable_sat, locale), max: formatSat(limits.max_sendable_sat, locale) })
							: sats > 0 && usd !== null ? `≈ ${formatUsd(usd)}` : t('crypto.lightning.receiveScreen.anyAmount')}
					</Text>
					<QPInput
						prelabel={t('crypto.lightning.receiveScreen.noteLabel')}
						value={note}
						onChangeText={setNote}
						placeholder={t('crypto.lightning.receiveScreen.notePlaceholder')}
						maxLength={100}
					/>
				</>
			)}

			{tab === 'invoice' && !!paid && (
				<QPResultHero
					icon="circle-check"
					title={t('crypto.lightning.receiveScreen.paidTitle')}
					figure={<Text style={[textStyles.amount, { color: theme.colors.primaryText, fontSize: theme.typography.fontSize.displaySm }]}>{t('crypto.lightning.sats', { amount: formatSat(paid.amount_sat, locale) })}</Text>}
					style={styles.paid}
					testID="ln-invoice-paid"
				/>
			)}

			{tab === 'invoice' && !!invoice && !paid && (
				<View style={styles.invoice}>
					{expired
						? <QPNotice tone="warning" title={t('crypto.lightning.receiveScreen.expired')} testID="ln-invoice-expired" />
						: (
							<>
								<QPQRCode data={`lightning:${invoice.bolt11}`} size={240} eyeColor={SATS_COLOR} onPress={() => copyTextToClipboard(invoice.bolt11, { message: t('crypto.lightning.copied') })} accessibilityLabel={t('crypto.lightning.receiveScreen.copyInvoice')} testID="ln-invoice-qr" />
								<Text style={[textStyles.h3, { color: theme.colors.primaryText }]}>
									{invoice.amount_sat ? t('crypto.lightning.sats', { amount: formatSat(invoice.amount_sat, locale) }) : t('crypto.lightning.receiveScreen.anyAmountShort')}
								</Text>
								{left !== null && (
									<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>
										{t('crypto.lightning.receiveScreen.expiresIn', { time: clock(left) })}
									</Text>
								)}
							</>
						)}
				</View>
			)}

			{!!conversionNote && <QPNotice tone="info" size="sm">{conversionNote}</QPNotice>}
		</QPKeyboardView>
	)
}

const styles = StyleSheet.create({
	content: { gap: 16, paddingTop: 8, paddingBottom: 24 },
	center: { textAlign: 'center' },
	buttons: { flexDirection: 'row', gap: 8 },
	flex: { flex: 1 },
	invoice: { alignItems: 'center', gap: 8 },
	paid: { paddingTop: 48 },
})

export default WalletLightningReceive
