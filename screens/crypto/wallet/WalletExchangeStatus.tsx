import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import QPIcon from '../../../ui/particles/QPIcon'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { scaleType, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { addressForKind, explorerTxUrl } from '../../../wallet/assets'
import { useWallet } from '../../../wallet/WalletContext'
import { useEffectiveRegistry } from '../../../wallet/registry/appRpcRouter'
import QPAddress from '../../../ui/particles/QPAddress'
import type { AssetView } from '../../../wallet/assets'
import { refreshHistoryAfterSend, useWalletAssets, WALLET_BALANCES_KEY } from './walletQueries'
import { timeAgo } from '../../../helpers'
import { useExchangeOrderQuery } from './exchangeQueries'
import { depositAmountLabel, depositViewFor, deviationBps, isDeviationNotable, isLive, orderAddressesCheck, phaseOf, stepsFor } from './exchangeModel'
import { useFocusEffect } from '@react-navigation/native'
import { clearDepositSent, readDepositSent } from './exchangeDeposit'
import { settleDepositNote } from './depositGuard'
import type { ExchangePhase } from './exchangeModel'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPPressable from '../../../ui/particles/QPPressable'
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../ui/particles/QPNotice'
import QPResultHero from '../../../ui/particles/QPResultHero'

// Navigation
import { ROUTES } from '../../../routes'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletExchangeStatus'>

const ICON: Record<ExchangePhase, { name: 'arrow-up-from-bracket' | 'arrows-rotate' | 'circle-check' | 'rotate-left' | 'triangle-exclamation', tone: 'primary' | 'success' | 'warning' }> = {
	deposit: { name: 'arrow-up-from-bracket', tone: 'primary' },
	working: { name: 'arrows-rotate', tone: 'primary' },
	done: { name: 'circle-check', tone: 'success' },
	returned: { name: 'rotate-left', tone: 'warning' },
	problem: { name: 'triangle-exclamation', tone: 'warning' },
}

/**
 * Seguimiento de un intercambio cripto↔cripto.
 *
 * Es la respuesta a "¿dónde está mi dinero?". Durante unos minutos los fondos no están ni en
 * la wallet del usuario ni en QvaPay, sino en el proveedor, y esta pantalla lo dice con su
 * nombre en vez de disimularlo. El sondeo lo lleva `useExchangeOrderQuery`, que deja de
 * preguntar en cuanto la operación es terminal.
 *
 * Mientras está en `awaiting_deposit` la pantalla es, sobre todo, la dirección de depósito y
 * el IMPORTE EXACTO: enviar de más o de menos dispara recotización o devolución del
 * proveedor, así que el importe se copia de aquí, no se teclea.
 */
const WalletExchangeStatus = ({ navigation, route }: Props) => {

	const { uuid, sentTxid } = route.params
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const queryClient = useQueryClient()
	const registry = useEffectiveRegistry()
	const { all } = useWalletAssets()
	const { addresses } = useWallet()

	const query = useExchangeOrderQuery(uuid)
	const order = query.data ?? null

	const fromAsset = useMemo(() => all.find(a => a.id === order?.from_asset), [all, order?.from_asset])
	const toAsset = useMemo(() => all.find(a => a.id === order?.to_asset), [all, order?.to_asset])

	// Al completarse: los saldos on-chain de AMBOS lados cambiaron, y el historial del activo
	// de destino tiene una entrada nueva que el indexador acaba de ver.
	const settledRef = useRef<string | null>(null)
	useEffect(() => {
		if (!order || isLive(order.status) || settledRef.current === order.uuid) { return }
		settledRef.current = order.uuid
		queryClient.invalidateQueries({ queryKey: WALLET_BALANCES_KEY })
		if (toAsset) { refreshHistoryAfterSend(queryClient, toAsset.id) }
	}, [order, toAsset, queryClient])

	const phase = order ? phaseOf(order.status) : 'working'
	const icon = ICON[phase]

	/**
	 * El hash del depósito que YA se envió. Llega por parámetro al volver del envío y se
	 * rehidrata del disco al entrar de nuevo: la ventana entre difundir y que el proveedor lo
	 * vea sobrevive a salir de la pantalla y a cerrar la app.
	 */
	const [sent, setSent] = useState<string | null>(sentTxid ?? null)
	/** Hay nota en disco de que el depósito salió (o pudo salir), tenga hash o no. */
	const [noted, setNoted] = useState(false)
	// El parámetro puede llegar después de montar: al volver del envío con `popTo` esta
	// pantalla es la MISMA que había, con parámetros nuevos
	useEffect(() => { if (sentTxid) { setSent(sentTxid) } }, [sentTxid])
	// La nota se relee cada vez que la pantalla vuelve a estar delante, no solo al montar: se
	// escribe en OTRA pantalla (la del envío), y una copia que se quedó debajo la tenía
	// vieja y seguía ofreciendo «Enviar ahora» justo después de enviar
	useFocusEffect(useCallback(() => {
		let cancelled = false
		readDepositSent(uuid).then(async found => {
			if (cancelled || !found) { return }
			setNoted(true)
			if (found.txid) { setSent(previous => previous ?? found.txid) }
			// Un «quizá salió» (la difusión no contestó) se aclara con la cadena: si entró,
			// queda con su hash; si consta que ya no entrará, la nota se va y vuelve «Enviar ahora»
			if (!found.pending) { return }
			const settled = await settleDepositNote(found).catch(() => found)
			if (cancelled) { return }
			if (!settled) { setNoted(false); setSent(null); return }
			if (settled.txid) { setSent(settled.txid) }
		})
		return () => { cancelled = true }
	}, [uuid]))

	// En cuanto la orden avanza, la nota sobra: el estado real manda
	useEffect(() => {
		if (order && order.status !== 'awaiting_deposit') { clearDepositSent(uuid); setSent(null); setNoted(false) }
	}, [order, uuid])

	// X-06: ¿la orden paga y devuelve a direcciones de ESTA wallet? Una que no, no se fondea
	// desde aquí (la guarda de antes de firmar lo vuelve a mirar con la orden recién pedida)
	const foreign = useMemo(() => {
		if (!order || !addresses) { return false }
		const own = (id: string) => {
			const found = all.find(candidate => candidate.id === id)
			return found ? { kind: found.kind, address: addressForKind(addresses, found.kind) } : null
		}
		return orderAddressesCheck(order, own) === 'foreign'
	}, [order, addresses, all])

	const deposit = order && !foreign ? depositViewFor({ status: order.status, sentTxid: sent, noted }) : 'none'

	const exactAmount = order && fromAsset ? depositAmountLabel(order, fromAsset.decimals) : order?.amount_in ?? ''
	const deviation = order ? (order.deviation_bps ?? deviationBps(order)) : null

	const openSend = useCallback(async () => {
		if (!order?.deposit_address || !fromAsset) { return }
		// Por si la nota llegó después de pintar el botón (la guarda de antes de firmar lo
		// vuelve a mirar igualmente: esta es solo para no abrir un envío que no va a salir)
		const found = await readDepositSent(order.uuid)
		if (found) { setNoted(true); if (found.txid) { setSent(found.txid) } return }
		navigation.navigate(ROUTES.WALLET_SEND_CONFIRM, {
			assetId: order.from_asset,
			to: order.deposit_address,
			amount: exactAmount,
			exchangeUuid: order.uuid,
		})
	}, [navigation, order, fromAsset, exactAmount])

	const card = styles.card
	const smallText = { fontSize: theme.typography.fontSize.xs, lineHeight: scaleType(theme, 17) }

	// Solo https: es una URL que viene del servidor y se abre fuera de la app
	const supportUrl = order && (order.status === 'needs_review' || order.status === 'failed')
		&& typeof order.provider_support_url === 'string' && order.provider_support_url.startsWith('https://')
		? order.provider_support_url : null

	return (
		<ScrollView style={containerStyles.subContainer} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

			<QPResultHero
				icon={icon.name}
				tone={icon.tone}
				title={order ? t(`crypto.wallet.exchange.status.${order.status}`) : '…'}
				body={order ? t(`crypto.wallet.exchange.hint.${order.status}`) : undefined}
				style={styles.hero}
			/>

			{/* El par, lo primero que se mira: qué sale y qué entra, con sus iconos. Es lo que
			    SafePal y Trust ponen arriba del todo en su seguimiento. */}
			{!!order && (
				<QPCard style={styles.pair}>
					<PairSide asset={fromAsset} amount={exactAmount} theme={theme} />
					<QPIcon name="arrow-right" size={14} color={theme.colors.tertiaryText} />
					<PairSide asset={toAsset} amount={order.actual_out ?? order.expected_out ?? '—'} estimated={!order.actual_out} theme={theme} />
				</QPCard>
			)}

			{!!order && <Steps order={order} theme={theme} />}

			{/* Lo que hay que hacer AHORA: el importe exacto y la dirección */}
			{!!order && foreign && order.status === 'awaiting_deposit' && (
				<QPNotice tone="danger" testID="exchange-foreign-order">{t('crypto.wallet.exchange.foreignOrder')}</QPNotice>
			)}

			{!!order && deposit === 'send' && !!order.deposit_address && (
				<QPCard title={t('crypto.wallet.exchange.depositTitle')} style={card}>
					<QPKeyValueRow
						label={t('crypto.wallet.exchange.depositAmount')}
						value={`${exactAmount} ${fromAsset?.symbol ?? ''}`.trim()}
						copy={exactAmount}
						numeric
					/>
					<QPKeyValueRow
						label={t('crypto.wallet.exchange.depositAddress')}
						value={order.deposit_address as string}
						address
						copy
						last
					/>

					<QPNotice tone="warning" size="sm" style={styles.warning}>
						{t('crypto.wallet.exchange.depositWarning', { chain: fromAsset?.chainName ?? '' })}
					</QPNotice>
				</QPCard>
			)}

			{/* Ya enviado: ni dirección ni botón. Solo la prueba y la instrucción de no repetir */}
			{!!order && deposit === 'sent' && (
				<QPCard title={t('crypto.wallet.exchange.sentTitle')} style={card}>
					{sent ? (
						<QPKeyValueRow label={t('crypto.wallet.exchange.sentTx')} value={sent} mono copy copyMessage={t('crypto.wallet.exchange.copied')} last />
					) : (
						// Patrocinado: el hash lo pone quien paga la comisión y aún no ha llegado
						<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.exchange.depositGuard.pendingHash')}</Text>
					)}
					<QPNotice tone="warning" size="sm" style={styles.warning}>
						{t('crypto.wallet.exchange.sentHint', { provider: order.provider_label })}
					</QPNotice>
				</QPCard>
			)}

			{!!order && (
				<QPCard style={styles.rowsCard}>
					<QPKeyValueRow label={t('crypto.wallet.exchange.providerLabel')} value={order.provider_label} />
					{!!order.provider_order_id && (
						<QPKeyValueRow label={t('crypto.wallet.exchange.orderId')} value={order.provider_order_id} mono copy copyMessage={t('crypto.wallet.exchange.copied')} />
					)}
					<QPKeyValueRow label={t('crypto.wallet.exchange.refundLabel')} value={order.refund_address as string} address last />
				</QPCard>
			)}

			{/* La tasa es flotante: una desviación grande se cuenta, no se esconde */}
			{isDeviationNotable(deviation) && (
				<Text style={[styles.notice, smallText, { color: theme.colors.secondaryText }]}>
					{t(deviation! < 0 ? 'crypto.wallet.exchange.deviationLess' : 'crypto.wallet.exchange.deviationMore', { percent: Math.abs(deviation! / 100).toFixed(1) })}
				</Text>
			)}

			{/* Cuánto lleva y cuánto suele tardar: una espera con referencia se hace corta,
			    y sin ella cualquier minuto parece que algo va mal */}
			{!!order && isLive(order.status) && (
				<Text style={[styles.notice, smallText, { color: theme.colors.tertiaryText }]}>
					{t('crypto.wallet.exchange.started', { time: timeAgo(order.created_at) })} · {t('crypto.wallet.exchange.typicalEta')}
				</Text>
			)}

			{/* Quién tiene el dinero mientras tanto, dicho con su nombre */}
			{!!order && isLive(order.status) && (
				<Text style={[styles.notice, smallText, { color: theme.colors.secondaryText }]}>
					{t('crypto.wallet.exchange.custodyNotice', { provider: order.provider_label })}
				</Text>
			)}

			{/* Las dos pruebas on-chain. El enlace sale del registry, que es donde viven las URLs */}
			{!!order && (!!order.payin_hash || !!order.payout_hash) && (
				<QPCard style={styles.rowsCard}>
					{!!order.payin_hash && <TxRow theme={theme} label={t('crypto.wallet.exchange.payinTx')} hash={order.payin_hash} url={explorerTxUrl(registry.chains[order.from_asset.split(':')[0]], order.payin_hash)} last={!order.payout_hash} />}
					{!!order.payout_hash && <TxRow theme={theme} label={t('crypto.wallet.exchange.payoutTx')} hash={order.payout_hash} url={explorerTxUrl(registry.chains[order.to_asset.split(':')[0]], order.payout_hash)} last />}
				</QPCard>
			)}

			{/* Retenida o fallida: solo el proveedor puede liberarla, y para eso necesita su
			    referencia, que está en la tarjeta de arriba */}
			{supportUrl && (
				<Text style={[styles.notice, smallText, { color: theme.colors.secondaryText }]}>
					{t('crypto.wallet.exchange.contactProviderHint', { provider: order!.provider_label })}
				</Text>
			)}

			<View style={styles.spacer} />

			<View style={styles.actions}>
				{supportUrl && (
					<QPButton
						title={t('crypto.wallet.exchange.contactProvider', { provider: order!.provider_label })}
						onPress={() => { Linking.openURL(supportUrl).catch(() => { }) }}
						variant="secondary"
					/>
				)}
				{deposit === 'send' && !!order?.deposit_address && (
					<QPButton title={t('crypto.wallet.exchange.sendNow')} onPress={openSend} />
				)}
				<QPButton title={t('crypto.wallet.exchange.done')} onPress={() => navigation.popToTop()} variant={deposit === 'send' ? 'secondary' : 'primary'} />
			</View>
		</ScrollView>
	)
}

/**
 * Cuatro pasos, no tres: en cross-chain hay DOS confirmaciones on-chain —la del envío del
 * usuario y la del pago del proveedor— y enseñarlas por separado es lo que hace que la
 * espera se entienda en vez de parecer que no pasa nada.
 */
const Steps = ({ order, theme }: { order: NonNullable<ReturnType<typeof useExchangeOrderQuery>['data']>, theme: ReturnType<typeof useTheme>['theme'] }) => {
	const { t } = useTranslation()
	const steps = stepsFor(order)
	return (
		<QPCard style={styles.steps}>
			{steps.map((step, index) => {
				const color = step.done ? theme.colors.successText : step.current ? theme.colors.primary : theme.colors.secondaryText
				return (
					<View key={step.key} style={styles.step}>
						<View style={[styles.dot, { backgroundColor: step.done || step.current ? color : 'transparent', borderColor: color }]} />
						<Text style={[styles.stepLabel, { color, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.xs }]} numberOfLines={1}>
							{t(`crypto.wallet.exchange.steps.${step.key}`)}
						</Text>
						{index < steps.length - 1 && <View style={[styles.line, { backgroundColor: steps[index + 1].done ? theme.colors.success : theme.colors.line }]} />}
					</View>
				)
			})}
		</QPCard>
	)
}

/** Un lado del par: icono del activo, importe y símbolo. */
const PairSide = ({ asset, amount, estimated, theme }: { asset?: AssetView, amount: string, estimated?: boolean, theme: ReturnType<typeof useTheme>['theme'] }) => {

	const textStyles = useTextStyles(theme)

	return (
		<View style={styles.pairSide}>
			<QPAssetIcon logoTick={asset?.logoTick ?? ''} networkTick={asset?.networkTick ?? null} size={34} ringColor={theme.colors.surface} />
			<Text style={[textStyles.h4, styles.pairAmount, { color: theme.colors.primaryText }]} numberOfLines={1}>
				{estimated ? '≈ ' : ''}{amount}
			</Text>
			<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]} numberOfLines={1}>
				{asset?.symbol ?? ''}
			</Text>
		</View>
	)
}

/** Prueba on-chain: la fila de detalle de siempre, con el hash que abre el explorador. */
const TxRow = ({ theme, label, hash, url, last }: { theme: ReturnType<typeof useTheme>['theme'], label: string, hash: string, url: string | null, last?: boolean }) => (
	<QPKeyValueRow label={label} last={last}>
		<QPPressable onPress={() => { if (url) Linking.openURL(url) }} style={styles.txLink} accessibilityRole="link" disabled={!url}>
			<QPAddress address={hash} visible={{ head: 8, tail: 8 }} highlight={false} style={[styles.rowValue, { color: url ? theme.colors.primaryInk : theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }]} numberOfLines={1} />
		</QPPressable>
	</QPKeyValueRow>
)

const styles = StyleSheet.create({
	content: { paddingTop: 8, paddingBottom: 16, gap: 12, flexGrow: 1 },
	hero: { paddingVertical: 12, paddingHorizontal: 12 },
	card: { paddingBottom: 12 },
	rowsCard: { paddingVertical: 4 },
	pair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 16 },
	pairSide: { flex: 1, alignItems: 'center', gap: 4 },
	pairAmount: { textAlign: 'center' },
	steps: { flexDirection: 'row' },
	step: { flex: 1, alignItems: 'center' },
	stepLabel: { marginTop: 6, textAlign: 'center' },
	dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
	// La línea une este paso con el siguiente: arranca en el centro del punto y va a la mitad del hueco
	line: { position: 'absolute', height: 2, top: 6, left: '50%', right: '-50%', zIndex: -1 },
	txLink: { flex: 1 },
	rowValue: { textAlign: 'right' },
	warning: { marginTop: 12 },
	notice: { textAlign: 'center', paddingHorizontal: 12 },
	spacer: { flex: 1, minHeight: 8 },
	actions: { gap: 8, paddingBottom: 24 },
})

export default WalletExchangeStatus
