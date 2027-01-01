/**
 * Una dApp pide enviar una transacción. La wallet toma de ella a quién, cuánto y la calldata;
 * pone el nonce y la comisión, la simula, dice qué hace y, si el usuario la mantiene y pone
 * su PIN, firma EXACTAMENTE esa tx preparada y la difunde.
 *
 * Tras firmar ya no hay marcha atrás: la respuesta a la dApp es el hash aunque la difusión
 * se quede sin respuesta (`recordWcResult`). Un error la invitaría a pedirla otra vez.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import QPNotice from '../../../../ui/particles/QPNotice'
import { jsonRpc } from '../../../../wallet/chains/http'
import { displayAmount, formatUnits } from '../../../../wallet/chains/units'
import { assessDappCall, decodeDappCall, isStaleDappTx, parseDappTransaction, prepareDappTransaction, signDappTransaction, type DappCall, type PreparedDappTx } from '../../../../wallet/evm/dapp'
import { broadcastEvmTransaction, isGasPriceOutOfRange, isInsufficientFunds, type SignedEvmTx } from '../../../../wallet/evm/tx'
import { getAppRpcRouter } from '../../../../wallet/registry/appRpcRouter'
import { queueHead } from '../../../../wallet/walletconnect/queue'
import WalletAuthModal from '../components/WalletAuthModal'
import { withWalletKey } from '../walletSendActions'
import { AddressField, amountText, expiryText, Field, FieldText, OriginNotice, PeerHeader, promptStyles, rejectReasonFor, TokenField, type RequestProps } from './promptParts'
import useDappTokens from './useDappTokens'
import { getWcSnapshot, recordWcResult, rejectWcRequest, resolveWcRequest } from './wcStore'

type Failure = 'revert' | 'funds' | 'gas' | 'nodes'

type Phase =
	| { step: 'preparing' }
	| { step: 'ready', prepared: PreparedDappTx }
	| { step: 'failed', reason: Failure }
	| { step: 'sending' }
	/** Firmada, y la red no confirmó que la recibió. */
	| { step: 'unsure', signed: SignedEvmTx }

const failureOf = (err: unknown): Failure => {
	if (isInsufficientFunds(err)) return 'funds'
	if (isGasPriceOutOfRange(err)) return 'gas'
	return /revert/i.test((err as Error)?.message ?? '') ? 'revert' : 'nodes'
}

const tokenOf = (call: DappCall): string | null =>
	(call.kind === 'approve' || call.kind === 'approve-all' || call.kind === 'transfer' || call.kind === 'transfer-from' || call.kind === 'permit2-approve' ? call.token : null)

const WcTransactionRequest = ({ item, payload, ctx, footer, peer, origin }: RequestProps) => {
	const { t } = useTranslation()
	const [phase, setPhase] = useState<Phase>({ step: 'preparing' })
	const [authVisible, setAuthVisible] = useState(false)
	const owner = ctx.addresses.evm ?? ''
	const chain = ctx.registry.chains[payload.chainKey]
	const chainId = chain?.chainId ?? 0
	const alive = useRef(true)
	useEffect(() => () => { alive.current = false }, [])

	// Se lee UNA vez: de aquí sale todo lo que se enseña y lo que se firma
	const parsed = useMemo(() => parseDappTransaction(payload.params, owner, chainId), [payload, owner, chainId])
	const request = parsed.ok ? parsed.request : null
	const call = useMemo(() => (request ? decodeDappCall(request) : null), [request])
	const tokenAddress = call ? tokenOf(call) : null
	const tokens = useDappTokens(payload.chainKey, chain, useMemo(() => (tokenAddress ? [tokenAddress] : []), [tokenAddress]))
	const token = tokenAddress ? tokens(tokenAddress) : null
	const native = useMemo(() => ({ symbol: chain?.native.symbol ?? '', decimals: chain?.native.decimals ?? 18, verified: true, lookalike: false }), [chain])

	const prepare = useCallback(async () => {
		if (!request) return
		setPhase({ step: 'preparing' })
		try {
			const prepared = await getAppRpcRouter().call(payload.chainKey, (rpc, signal) => prepareDappTransaction(rpc, chainId, request, { signal }))
			if (alive.current) setPhase({ step: 'ready', prepared })
		} catch (err) {
			if (alive.current) setPhase({ step: 'failed', reason: failureOf(err) })
		}
	}, [request, payload.chainKey, chainId])

	useEffect(() => { prepare() }, [prepare])

	const prepared = phase.step === 'ready' ? phase.prepared : null
	const risk = call ? assessDappCall(call, owner, prepared?.toIsContract ?? null) : null
	const danger = !!risk?.danger || origin.state === 'mismatch' || !!token?.lookalike
	const busy = phase.step === 'sending'

	const reject = async () => {
		if (busy) return
		await rejectWcRequest(item, rejectReasonFor(parsed.ok ? null : parsed.problem))
	}

	const confirm = () => {
		if (!prepared) return
		// La comisión enseñada envejece: si pasó el tiempo, se enseña la de ahora antes de firmar
		if (isStaleDappTx(prepared, Date.now())) {
			toast(t('crypto.walletconnect.review.feeRefreshed'))
			prepare()
			return
		}
		setAuthVisible(true)
	}

	const broadcast = async (signed: SignedEvmTx) => {
		setPhase({ step: 'sending' })
		try {
			const sent = await getAppRpcRouter().call(payload.chainKey, (rpc, signal) => broadcastEvmTransaction(rpc, signed, { signal }))
			await resolveWcRequest(item, sent.hash)
			toast.success(t('crypto.walletconnect.review.sent'))
		} catch (err) {
			// ¿La tiene ya algún nodo? Pudo entrar en un intento que no llegó a contestar
			const known = await getAppRpcRouter().call(payload.chainKey, (rpc, signal) => jsonRpc<{ hash?: string } | null>(rpc.url, 'eth_getTransactionByHash', [signed.hash], { signal, headers: rpc.headers }), { idempotent: true }).catch(() => null)
			if (known?.hash) {
				await resolveWcRequest(item, signed.hash).catch(() => {})
				toast.success(t('crypto.walletconnect.review.sent'))
				return
			}
			if (!alive.current) return
			if (isInsufficientFunds(err)) toast.error(t('crypto.walletconnect.review.failed.funds'))
			setPhase({ step: 'unsure', signed })
		}
	}

	const onAuthorized = async () => {
		setAuthVisible(false)
		if (!prepared || busy) return
		// La cabeza tiene que seguir siendo ESTA solicitud, y sin caducar
		const head = queueHead(getWcSnapshot().queue)
		if (!head || head.key !== item.key || head.status !== 'pending') return
		setPhase({ step: 'sending' })
		let signed: SignedEvmTx
		try {
			signed = await withWalletKey('evm', owner, key => signDappTransaction(prepared, key))
		} catch {
			setPhase({ step: 'ready', prepared })
			toast.error(t('crypto.walletconnect.errors.signFailed'))
			return
		}
		// Desde aquí la respuesta es el hash, pase lo que pase con la pantalla
		recordWcResult(item, signed.hash)
		await broadcast(signed)
	}

	const feeText = prepared ? `${displayAmount(formatUnits(prepared.fee.estimatedWei, native.decimals), 6)} ${native.symbol}` : null
	const title = !call ? 'txTitle' : call.kind === 'approve' || call.kind === 'approve-all' || call.kind === 'permit2-approve' ? 'approveTitle' : 'txTitle'

	return (
		<>
			<ScrollView contentContainerStyle={promptStyles.body} showsVerticalScrollIndicator={false} testID="wc-tx">
				<PeerHeader peer={peer} origin={origin} title={t(`crypto.walletconnect.review.${title}`)} />
				<OriginNotice origin={origin} />

				{!parsed.ok && <QPNotice tone="warning" testID="wc-request-problem">{t(`crypto.walletconnect.prompt.requestProblems.${parsed.problem}`)}</QPNotice>}
				{risk?.notes.map(note => (
					<QPNotice key={note} tone={['unreadable', 'foreign-from'].includes(note) ? 'warning' : 'danger'} testID={`wc-tx-note-${note}`}>{t(`crypto.walletconnect.review.notes.${note}`)}</QPNotice>
				))}

				{call && request && (
					<QPCard style={promptStyles.card} testID="wc-tx-summary">
						<Field label={t('crypto.walletconnect.review.action')}>
							<FieldText testID="wc-tx-action">{t(`crypto.walletconnect.review.actions.${call.kind === 'approve' && call.amount === 0n ? 'revoke' : call.kind === 'approve-all' && !call.approved ? 'revoke' : call.kind}`)}</FieldText>
						</Field>
						{tokenAddress && token && <TokenField label={t(call.kind === 'approve-all' ? 'crypto.walletconnect.review.collection' : 'crypto.walletconnect.review.token')} address={tokenAddress} token={token} />}
						{(call.kind === 'approve' || call.kind === 'permit2-approve') && <AddressField label={t('crypto.walletconnect.review.spender')} address={call.spender} />}
						{call.kind === 'approve-all' && <AddressField label={t('crypto.walletconnect.review.spender')} address={call.operator} />}
						{call.kind === 'transfer-from' && <AddressField label={t('crypto.walletconnect.review.from')} address={call.from} />}
						{(call.kind === 'transfer' || call.kind === 'transfer-from' || call.kind === 'native') && <AddressField label={t('crypto.walletconnect.review.recipient')} address={call.to} testID="wc-tx-recipient" />}
						{call.kind === 'call' && <AddressField label={t('crypto.walletconnect.review.contract')} address={call.to} />}
						{(call.kind === 'approve' || call.kind === 'permit2-approve') && token && call.amount > 0n && (
							<Field label={t(call.kind === 'approve' && call.increase ? 'crypto.walletconnect.review.amountAdded' : 'crypto.walletconnect.review.amount')}>
								<FieldText tone={call.unlimited ? 'danger' : undefined} testID="wc-tx-amount">{amountText(t, call.amount, token, call.unlimited)}</FieldText>
							</Field>
						)}
						{(call.kind === 'transfer' || call.kind === 'transfer-from') && token && (
							<Field label={t('crypto.walletconnect.review.amount')}>
								<FieldText testID="wc-tx-amount">{amountText(t, call.amount, token)}</FieldText>
							</Field>
						)}
						{call.kind === 'permit2-approve' && expiryText(t, call.expiresAt) !== null && (
							<Field label={t('crypto.walletconnect.review.expires')}>
								<FieldText>{expiryText(t, call.expiresAt)}</FieldText>
							</Field>
						)}
						{request.value > 0n && (
							<Field label={t('crypto.walletconnect.review.value')}>
								<FieldText testID="wc-tx-value">{amountText(t, request.value, native)}</FieldText>
							</Field>
						)}
					</QPCard>
				)}

				{call && (
					<QPCard style={promptStyles.card}>
						<Field label={t('crypto.walletconnect.review.network')}>
							<FieldText>{chain?.name ?? payload.chainKey}</FieldText>
						</Field>
						<Field label={t('crypto.walletconnect.review.fee')}>
							<FieldText testID="wc-tx-fee">{phase.step === 'preparing' ? t('crypto.walletconnect.review.feeLoading') : feeText ?? '—'}</FieldText>
						</Field>
					</QPCard>
				)}

				{phase.step === 'failed' && <QPNotice tone="danger" testID={`wc-tx-failed-${phase.reason}`}>{t(`crypto.walletconnect.review.failed.${phase.reason}`)}</QPNotice>}
				{phase.step === 'unsure' && <QPNotice tone="warning" testID="wc-tx-unsure">{t('crypto.walletconnect.review.unsure')}</QPNotice>}
			</ScrollView>
			{footer(
				phase.step === 'unsure' ? (
					<>
						<QPButton title={t('crypto.walletconnect.review.resend')} onPress={() => broadcast(phase.signed)} testID="wc-tx-resend" />
						<QPButton title={t('crypto.walletconnect.prompt.close')} onPress={() => rejectWcRequest(item, 'user-rejected')} variant="secondary" testID="wc-close" />
					</>
				) : (
					<>
						{phase.step === 'failed' && <QPButton title={t('common.actions.retry')} onPress={prepare} testID="wc-tx-retry" />}
						{(phase.step === 'ready' || phase.step === 'sending') && <QPButton title={t('crypto.walletconnect.review.confirm')} onPress={confirm} loading={busy} hold variant={danger ? 'danger' : undefined} testID="wc-sign" />}
						<QPButton title={t('crypto.walletconnect.prompt.reject')} onPress={reject} variant="secondary" disabled={busy} testID="wc-reject" />
					</>
				),
			)}
			<WalletAuthModal visible={authVisible} subtitle={t('crypto.walletconnect.review.authSubtitle')} onClose={() => setAuthVisible(false)} onAuthorized={onAuthorized} />
		</>
	)
}

export default WcTransactionRequest
