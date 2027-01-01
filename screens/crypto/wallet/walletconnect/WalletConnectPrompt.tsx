/**
 * La solicitud de una dApp que encabeza la cola: conectar, o firmar.
 *
 * Es una PANTALLA del stack raíz y no un `<Modal>`: el usuario salta entre la dApp y la
 * wallet, la app pasa a segundo plano con esto delante, y un Modal abierto impediría
 * presentar la cortina del bloqueo. El único `<Modal>` aquí es el del PIN.
 *
 * No recibe params: pinta siempre la cabeza de la cola (`wcStore`). Al contestarla o
 * cerrarla, pasa a la siguiente o se va.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

import { useTheme } from '../../../../theme/ThemeContext'
import { useTextStyles } from '../../../../theme/themeUtils'
import type { RootStackParamList } from '../../../../types/navigation'
import QPAddress from '../../../../ui/particles/QPAddress'
import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import QPIcon from '../../../../ui/particles/QPIcon'
import QPNotice from '../../../../ui/particles/QPNotice'
import { revealInvisible } from '../../../../wallet/dapp/text'
import { classifyPersonalSign, parsePersonalSign, signPersonalMessage } from '../../../../wallet/evm/message'
import { chainKeyOfCaip } from '../../../../wallet/walletconnect/caip'
import type { WcRejectReason } from '../../../../wallet/walletconnect/errors'
import { evaluateProposal, narrowToChains, supportedNamespaces } from '../../../../wallet/walletconnect/namespaces'
import { queueHead } from '../../../../wallet/walletconnect/queue'
import { peerView, type PeerView } from '../../../../wallet/walletconnect/sessions'
import { classifyOrigin, type OriginVerdict } from '../../../../wallet/walletconnect/verify'
import WalletAuthModal from '../components/WalletAuthModal'
import { withWalletKey } from '../walletSendActions'
import { OriginNotice, PeerHeader, type RequestProps } from './promptParts'
import useWalletConnect from './useWalletConnect'
import WcTransactionRequest from './WcTransactionRequest'
import WcTypedDataRequest from './WcTypedDataRequest'
import {
	approveBrowserConnect, approveWcProposal, getWcContext, getWcSnapshot, rejectBrowserConnect, rejectWcProposal, rejectWcRequest, resolveWcRequest, wcSessionView,
	type WcBrowserConnectPayload, type WcContext, type WcProposalPayload, type WcQueueItem,
} from './wcStore'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletConnectPrompt'>

// ---------------------------------------------------------------------------
// Conectar
// ---------------------------------------------------------------------------

const ProposalView = ({ item, payload, ctx, footer }: { item: WcQueueItem, payload: WcProposalPayload, ctx: WcContext, footer: (children: React.ReactNode) => React.ReactNode }) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const [busy, setBusy] = useState(false)

	const peer = useMemo(() => peerView(payload.params.proposer?.metadata), [payload])
	const origin = useMemo(() => classifyOrigin(payload.verifyContext, peer.url, ctx.policy), [payload, peer, ctx.policy])
	const supported = useMemo(() => supportedNamespaces(ctx.registry, ctx.addresses, ctx.policy), [ctx])
	const verdict = useMemo(() => evaluateProposal(payload.params.requiredNamespaces as never, payload.params.optionalNamespaces as never, supported), [payload, supported])
	const blocked = origin.state === 'blocked'

	const reject = async () => {
		if (busy) return
		setBusy(true)
		await rejectWcProposal(item, blocked ? 'blocked' : verdict.ok ? 'user-rejected' : verdict.problem === 'unsupported-methods' ? 'unsupported-methods' : 'unsupported-chains')
	}

	const approve = async () => {
		if (busy || !verdict.ok || blocked) return
		setBusy(true)
		try {
			await approveWcProposal(item, narrowToChains(supported, verdict.chains))
			toast.success(t('crypto.walletconnect.prompt.connected', { name: origin.host ?? peer.name }))
		} catch {
			setBusy(false)
			toast.error(t('crypto.walletconnect.errors.approveFailed'))
		}
	}

	const chainNames = verdict.ok ? verdict.chains.map(caip => {
		const key = chainKeyOfCaip(ctx.registry, caip)
		return (key && ctx.registry.chains[key]?.name) || caip
	}) : []

	return (
		<>
			<ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
				<PeerHeader peer={peer} origin={origin} title={t('crypto.walletconnect.prompt.connectTitle')} />
				<OriginNotice origin={origin} />

				{!blocked && !verdict.ok && (
					<QPNotice tone="warning" testID="wc-proposal-unsupported">
						{t(`crypto.walletconnect.prompt.problems.${verdict.problem}`, { list: 'missing' in verdict ? verdict.missing.join(', ') : '' })}
					</QPNotice>
				)}

				{!blocked && verdict.ok && (
					<QPCard style={styles.card}>
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.walletconnect.prompt.account')}</Text>
						<QPAddress address={ctx.addresses.evm} style={[textStyles.h6, { color: theme.colors.primaryText }]} />
						<Text style={[textStyles.h6, styles.gap, { color: theme.colors.secondaryText }]}>{t('crypto.walletconnect.prompt.networks')}</Text>
						<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>{chainNames.join(' · ')}</Text>
						<Text style={[textStyles.h6, styles.gap, { color: theme.colors.tertiaryText }]}>{t('crypto.walletconnect.prompt.accountHint')}</Text>
					</QPCard>
				)}
			</ScrollView>
			{footer(
				<>
					{verdict.ok && !blocked && <QPButton title={t('crypto.walletconnect.prompt.connect')} onPress={approve} loading={busy} testID="wc-approve" />}
					<QPButton title={t('crypto.walletconnect.prompt.reject')} onPress={reject} variant="secondary" disabled={busy} testID="wc-reject" />
				</>,
			)}
		</>
	)
}

/**
 * Una página del navegador de dApps: su dominio lo vio la app en la barra del navegador,
 * así que cuenta como comprobado (salvo que esté en la lista negra).
 */
const browserPeer = (origin: string, ctx: WcContext): { peer: PeerView, origin: OriginVerdict } => ({
	peer: peerView({ url: origin }),
	origin: classifyOrigin({ verified: { origin, validation: 'VALID' } }, origin, ctx.policy),
})

/** Conectar desde el navegador de dApps: la página pide ver la cuenta. */
const BrowserConnectView = ({ item, payload, ctx, footer }: { item: WcQueueItem, payload: WcBrowserConnectPayload, ctx: WcContext, footer: (children: React.ReactNode) => React.ReactNode }) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const { peer, origin } = useMemo(() => browserPeer(payload.origin, ctx), [payload.origin, ctx])
	const blocked = origin.state === 'blocked'
	const chainNames = payload.chains.map(caip => {
		const key = chainKeyOfCaip(ctx.registry, caip)
		return (key && ctx.registry.chains[key]?.name) || caip
	})

	return (
		<>
			<ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
				<PeerHeader peer={peer} origin={origin} title={t('crypto.walletconnect.prompt.connectTitle')} />
				<OriginNotice origin={origin} />
				{!blocked && (
					<QPCard style={styles.card}>
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.walletconnect.prompt.account')}</Text>
						<QPAddress address={ctx.addresses.evm} style={[textStyles.h6, { color: theme.colors.primaryText }]} />
						<Text style={[textStyles.h6, styles.gap, { color: theme.colors.secondaryText }]}>{t('crypto.walletconnect.prompt.networks')}</Text>
						<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>{chainNames.join(' · ')}</Text>
						<Text style={[textStyles.h6, styles.gap, { color: theme.colors.tertiaryText }]}>{t('crypto.walletconnect.prompt.accountHint')}</Text>
					</QPCard>
				)}
			</ScrollView>
			{footer(
				<>
					{!blocked && <QPButton title={t('crypto.walletconnect.prompt.connect')} onPress={() => approveBrowserConnect(item)} testID="wc-approve" />}
					<QPButton title={t('crypto.walletconnect.prompt.reject')} onPress={() => rejectBrowserConnect(item, blocked ? 'blocked' : 'user-rejected')} variant="secondary" testID="wc-reject" />
				</>,
			)}
		</>
	)
}

// ---------------------------------------------------------------------------
// Firmar
// ---------------------------------------------------------------------------

const MessageRequest = ({ item, payload, ctx, footer, peer, origin }: RequestProps) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const [busy, setBusy] = useState(false)
	const [authVisible, setAuthVisible] = useState(false)
	const owner = ctx.addresses.evm ?? ''

	// Se lee UNA vez: lo que se enseña es lo que se firma
	const message = useMemo(() => {
		if (payload.method !== 'personal_sign') return null
		const parsed = parsePersonalSign(payload.params, owner)
		return parsed.ok ? { ok: true as const, bytes: parsed.bytes, view: classifyPersonalSign(parsed.bytes) } : { ok: false as const, problem: parsed.problem }
	}, [payload, owner])

	const rejectReason: WcRejectReason = !message ? 'unsupported-method' : message.ok ? 'user-rejected' : message.problem === 'unauthorized' ? 'unauthorized' : 'invalid-params'
	const reject = async () => {
		if (busy) return
		setBusy(true)
		await rejectWcRequest(item, rejectReason)
	}

	const onAuthorized = async () => {
		setAuthVisible(false)
		if (!message?.ok || busy) return
		// La cabeza tiene que seguir siendo ESTA solicitud, y sin caducar
		const head = queueHead(getWcSnapshot().queue)
		if (!head || head.key !== item.key || head.status !== 'pending') return
		setBusy(true)
		try {
			const signature = await withWalletKey('evm', owner, key => signPersonalMessage(message.bytes, key, owner))
			await resolveWcRequest(item, signature)
			toast.success(t('crypto.walletconnect.prompt.signed'))
		} catch {
			setBusy(false)
			toast.error(t('crypto.walletconnect.errors.signFailed'))
		}
	}

	const view = message?.ok ? message.view : null
	const risky = origin.state === 'mismatch' || view?.kind === 'hash'

	return (
		<>
			<ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
				<PeerHeader peer={peer} origin={origin} title={t('crypto.walletconnect.prompt.signTitle')} />
				<OriginNotice origin={origin} />

				{!message && <QPNotice tone="warning" testID="wc-request-unsupported">{t('crypto.walletconnect.prompt.notYet')}</QPNotice>}
				{message && !message.ok && <QPNotice tone="warning">{t(`crypto.walletconnect.prompt.requestProblems.${message.problem}`)}</QPNotice>}

				{view?.kind === 'hash' && <QPNotice tone="danger" testID="wc-sign-hash">{t('crypto.walletconnect.prompt.hashWarning')}</QPNotice>}
				{view?.kind === 'bytes' && <QPNotice tone="warning">{t('crypto.walletconnect.prompt.bytesWarning')}</QPNotice>}
				{view?.kind === 'text' && view.invisible && <QPNotice tone="warning">{t('crypto.walletconnect.prompt.invisibleWarning')}</QPNotice>}

				{view && (
					<QPCard style={styles.card}>
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.walletconnect.prompt.message')}</Text>
						<Text selectable testID="wc-sign-message" style={[textStyles.h5, { color: theme.colors.primaryText, fontFamily: view.kind === 'text' ? theme.typography.fontFamily.regular : theme.typography.fontFamily.mono }]}>
							{view.kind === 'text' ? revealInvisible(view.text) : view.hex}
						</Text>
					</QPCard>
				)}
			</ScrollView>
			{footer(
				<>
					{message?.ok && <QPButton title={t('crypto.walletconnect.prompt.sign')} onPress={() => setAuthVisible(true)} loading={busy} hold={risky} variant={risky ? 'danger' : undefined} testID="wc-sign" />}
					<QPButton title={t('crypto.walletconnect.prompt.reject')} onPress={reject} variant="secondary" disabled={busy} testID="wc-reject" />
				</>,
			)}
			<WalletAuthModal visible={authVisible} subtitle={t('crypto.walletconnect.prompt.authSubtitle')} onClose={() => setAuthVisible(false)} onAuthorized={onAuthorized} />
		</>
	)
}

/** Quién pide se decide una vez, aquí; cada tipo de solicitud tiene su vista. */
const RequestView = ({ item, payload, ctx, footer }: Omit<RequestProps, 'peer' | 'origin'>) => {
	const { peer, origin } = useMemo(() => {
		if (payload.browser) return browserPeer(payload.browser.origin, ctx)
		const sessionPeer = wcSessionView(payload.topic)?.peer ?? peerView(null)
		return { peer: sessionPeer, origin: classifyOrigin(payload.verifyContext, sessionPeer.url, ctx.policy) }
	}, [payload, ctx])
	const props = { item, payload, ctx, footer, peer, origin }
	if (payload.method === 'eth_signTypedData_v4') return <WcTypedDataRequest {...props} />
	if (payload.method === 'eth_sendTransaction') return <WcTransactionRequest {...props} />
	return <MessageRequest {...props} />
}

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------

const WalletConnectPrompt = ({ navigation }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const insets = useSafeAreaInsets()
	const { queue } = useWalletConnect()
	const head = queueHead(queue)
	const ctx = getWcContext()

	// Sin nada que enseñar, la pantalla se va
	useEffect(() => {
		if (!head && navigation.canGoBack()) navigation.goBack()
	}, [head, navigation])

	const dismiss = useCallback(() => {
		if (!head) return
		if (head.payload.type === 'proposal') rejectWcProposal(head, 'user-rejected')
		else if (head.payload.type === 'connect') rejectBrowserConnect(head)
		else rejectWcRequest(head, 'user-rejected')
	}, [head])

	// Atrás en Android = rechazar: la dApp no se queda esperando una respuesta que no llegará
	useEffect(() => {
		const subscription = BackHandler.addEventListener('hardwareBackPress', () => { dismiss(); return true })
		return () => subscription.remove()
	}, [dismiss])

	const footer = (children: React.ReactNode) => (
		<View style={[styles.footer, { paddingBottom: insets.bottom + theme.spacing.md }]}>{children}</View>
	)

	return (
		<View style={[styles.screen, { backgroundColor: theme.colors.background, paddingTop: insets.top + theme.spacing.md }]} testID="wc-prompt">
			{!head || !ctx ? null : head.status !== 'pending' ? (
				<>
					<View style={[styles.body, styles.stale]}>
						<QPIcon name="clock" size={28} color={theme.colors.tertiaryText} />
						<Text style={[textStyles.h3, styles.center]} testID="wc-prompt-stale">{t(head.status === 'gone' ? 'crypto.walletconnect.prompt.staleGone' : 'crypto.walletconnect.prompt.staleExpired')}</Text>
					</View>
					{footer(<QPButton title={t('crypto.walletconnect.prompt.close')} onPress={dismiss} variant="secondary" testID="wc-close" />)}
				</>
			) : head.payload.type === 'proposal' ? (
				<ProposalView key={head.key} item={head} payload={head.payload} ctx={ctx} footer={footer} />
			) : head.payload.type === 'connect' ? (
				<BrowserConnectView key={head.key} item={head} payload={head.payload} ctx={ctx} footer={footer} />
			) : (
				<RequestView key={head.key} item={head} payload={head.payload} ctx={ctx} footer={footer} />
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	screen: { flex: 1 },
	body: { flexGrow: 1, paddingHorizontal: 20, gap: 12 },
	header: { alignItems: 'center', gap: 4, paddingVertical: 16 },
	badge: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
	center: { textAlign: 'center' },
	card: { gap: 4 },
	gap: { marginTop: 8 },
	stale: { alignItems: 'center', justifyContent: 'center' },
	footer: { paddingHorizontal: 20, paddingTop: 12, gap: 8 },
})

export default WalletConnectPrompt
