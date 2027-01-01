/**
 * Una dApp pide firmar datos tipados (EIP-712): un permiso, una orden, o algo que solo se
 * puede enseñar campo a campo. Los datos se leen UNA vez (`wallet/evm/typedData`) y de esa
 * lectura salen lo que se enseña y el resumen que se firma.
 */
import { useMemo, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

import { useTheme } from '../../../../theme/ThemeContext'
import { monoFont, useTextStyles } from '../../../../theme/themeUtils'
import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import QPNotice from '../../../../ui/particles/QPNotice'
import { classifyTypedData, parseTypedData, signTypedData, type TypedOrderItem } from '../../../../wallet/evm/typedData'
import { queueHead } from '../../../../wallet/walletconnect/queue'
import WalletAuthModal from '../components/WalletAuthModal'
import { withWalletKey } from '../walletSendActions'
import { AddressField, amountText, expiryText, Field, FieldText, OriginNotice, PeerHeader, promptStyles, rejectReasonFor, TokenField, type RequestProps } from './promptParts'
import useDappTokens, { type DappTokens } from './useDappTokens'
import { getWcSnapshot, rejectWcRequest, resolveWcRequest } from './wcStore'

const NATIVE_ITEM = 0

const OrderItems = ({ label, items, tokens, nativeSymbol, owner }: { label: string, items: TypedOrderItem[], tokens: DappTokens, nativeSymbol: string, owner: string }) => {
	const { t } = useTranslation()
	if (items.length === 0) return null
	return (
		<QPCard style={promptStyles.card}>
			{items.map((item, index) => {
				const token = item.itemType === NATIVE_ITEM ? { symbol: nativeSymbol, decimals: 18, verified: true, lookalike: false } : tokens(item.token)
				const nft = item.itemType >= 2
				const mine = item.recipient !== null && item.recipient.toLowerCase() === owner.toLowerCase()
				return (
					<View key={`${item.token}-${item.id}-${index}`} style={promptStyles.card}>
						<Field label={item.recipient === null ? label : t(mine ? 'crypto.walletconnect.review.orderYouGet' : 'crypto.walletconnect.review.orderOtherGets')}>
							<FieldText>{nft ? t('crypto.walletconnect.review.nft', { id: item.id.toString(), count: item.amount.toString() }) : amountText(t, item.amount, token)}</FieldText>
						</Field>
						{item.itemType !== NATIVE_ITEM && <TokenField label={t(nft ? 'crypto.walletconnect.review.collection' : 'crypto.walletconnect.review.token')} address={item.token} token={token} />}
						{item.recipient !== null && !mine && <AddressField label={t('crypto.walletconnect.review.recipient')} address={item.recipient} />}
					</View>
				)
			})}
		</QPCard>
	)
}

const WcTypedDataRequest = ({ item, payload, ctx, footer, peer, origin }: RequestProps) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const [busy, setBusy] = useState(false)
	const [authVisible, setAuthVisible] = useState(false)
	const owner = ctx.addresses.evm ?? ''
	const chain = ctx.registry.chains[payload.chainKey]

	// Se lee UNA vez: lo que se enseña es lo que se firma
	const typed = useMemo(() => {
		const parsed = parseTypedData(payload.params, owner, chain?.chainId ?? 0)
		return parsed.ok ? { ok: true as const, data: parsed.data, view: classifyTypedData(parsed.data, owner) } : { ok: false as const, problem: parsed.problem }
	}, [payload, owner, chain])
	const view = typed.ok ? typed.view : null

	const addresses = useMemo(() => (view ? [
		...view.grants.map(grant => grant.token),
		...[...view.offer, ...view.consideration].filter(entry => entry.itemType !== NATIVE_ITEM).map(entry => entry.token),
	] : []), [view])
	const tokens = useDappTokens(payload.chainKey, chain, addresses)

	const blocked = view?.risk === 'blocked'
	const lookalike = addresses.some(address => tokens(address).lookalike)
	const risky = view?.risk === 'danger' || origin.state === 'mismatch' || lookalike

	const reject = async () => {
		if (busy) return
		setBusy(true)
		await rejectWcRequest(item, rejectReasonFor(typed.ok ? null : typed.problem))
	}

	const onAuthorized = async () => {
		setAuthVisible(false)
		if (!typed.ok || blocked || busy) return
		// La cabeza tiene que seguir siendo ESTA solicitud, y sin caducar
		const head = queueHead(getWcSnapshot().queue)
		if (!head || head.key !== item.key || head.status !== 'pending') return
		setBusy(true)
		try {
			const signature = await withWalletKey('evm', owner, key => signTypedData(typed.data, key, owner))
			await resolveWcRequest(item, signature)
			toast.success(t('crypto.walletconnect.prompt.signed'))
		} catch {
			setBusy(false)
			toast.error(t('crypto.walletconnect.errors.signFailed'))
		}
	}

	const title = !view ? 'signTitle' : view.kind === 'permit' || view.kind === 'permit2' ? 'permitTitle' : view.kind === 'order' ? 'orderTitle' : view.kind === 'transfer' ? 'transferTitle' : 'typedTitle'
	const transfer = view?.kind === 'transfer'

	return (
		<>
			<ScrollView contentContainerStyle={promptStyles.body} showsVerticalScrollIndicator={false} testID="wc-typed">
				<PeerHeader peer={peer} origin={origin} title={t(`crypto.walletconnect.review.${title}`)} />
				<OriginNotice origin={origin} />

				{!typed.ok && <QPNotice tone="warning" testID="wc-request-problem">{t(`crypto.walletconnect.prompt.requestProblems.${typed.problem}`)}</QPNotice>}
				{view?.block && <QPNotice tone="danger" testID="wc-typed-blocked">{t(`crypto.walletconnect.review.blocked.${view.block}`)}</QPNotice>}
				{view && !blocked && view.risk === 'danger' && <QPNotice tone="danger" testID="wc-typed-danger">{t(`crypto.walletconnect.review.danger.${view.kind}`)}</QPNotice>}
				{view && !blocked && view.risk === 'warning' && view.kind === 'unknown' && <QPNotice tone="warning" testID="wc-typed-unknown">{t('crypto.walletconnect.review.unknownTyped')}</QPNotice>}
				{view && !blocked && view.risk === 'warning' && view.kind !== 'unknown' && <QPNotice tone="info">{t('crypto.walletconnect.review.revoke')}</QPNotice>}
				{view && !blocked && view.witness && <QPNotice tone="warning">{t('crypto.walletconnect.review.witness')}</QPNotice>}
				{view && !blocked && view.noChain && <QPNotice tone="warning">{t('crypto.walletconnect.review.noChain')}</QPNotice>}

				{view && !blocked && view.grants.map((grant, index) => (
					<QPCard key={`${grant.token}-${index}`} style={promptStyles.card} testID={`wc-grant-${index}`}>
						<TokenField label={t('crypto.walletconnect.review.token')} address={grant.token} token={tokens(grant.token)} />
						<AddressField label={t(transfer ? 'crypto.walletconnect.review.recipient' : 'crypto.walletconnect.review.spender')} address={grant.spender} />
						<Field label={t('crypto.walletconnect.review.amount')}>
							<FieldText tone={grant.unlimited ? 'danger' : undefined} testID={`wc-grant-amount-${index}`}>{amountText(t, grant.amount, tokens(grant.token), grant.unlimited)}</FieldText>
						</Field>
						{expiryText(t, grant.expiresAt) !== null && (
							<Field label={t('crypto.walletconnect.review.expires')}>
								<FieldText>{expiryText(t, grant.expiresAt)}</FieldText>
							</Field>
						)}
					</QPCard>
				))}

				{view && !blocked && (
					<>
						<OrderItems label={t('crypto.walletconnect.review.orderYouGive')} items={view.offer} tokens={tokens} nativeSymbol={chain?.native.symbol ?? ''} owner={owner} />
						<OrderItems label="" items={view.consideration} tokens={tokens} nativeSymbol={chain?.native.symbol ?? ''} owner={owner} />
					</>
				)}

				{view && (
					<QPCard style={promptStyles.card}>
						<Field label={t('crypto.walletconnect.review.network')}>
							<FieldText>{chain?.name ?? payload.chainKey}</FieldText>
						</Field>
						{!!view.contract && <AddressField label={t(view.permit2 ? 'crypto.walletconnect.review.contractPermit2' : 'crypto.walletconnect.review.contract')} address={view.contract} />}
						<Field label={t('crypto.walletconnect.review.details', { type: view.primaryType })}>
							{view.lines.map((line, index) => (
								<Text key={`${index}-${line.label}`} selectable style={[textStyles.h6, monoFont(theme), { color: theme.colors.secondaryText, paddingLeft: line.depth * 12 }]}>
									{line.label}{line.value === null ? '' : `: ${line.value}`}
								</Text>
							))}
						</Field>
					</QPCard>
				)}
			</ScrollView>
			{footer(
				<>
					{typed.ok && !blocked && <QPButton title={t('crypto.walletconnect.prompt.sign')} onPress={() => setAuthVisible(true)} loading={busy} hold={risky} variant={risky ? 'danger' : undefined} testID="wc-sign" />}
					<QPButton title={t('crypto.walletconnect.prompt.reject')} onPress={reject} variant="secondary" disabled={busy} testID="wc-reject" />
				</>,
			)}
			<WalletAuthModal visible={authVisible} subtitle={t('crypto.walletconnect.prompt.authSubtitle')} onClose={() => setAuthVisible(false)} onAuthorized={onAuthorized} />
		</>
	)
}

export default WcTypedDataRequest
