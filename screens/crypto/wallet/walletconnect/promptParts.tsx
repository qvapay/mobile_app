/**
 * Piezas comunes de la pantalla de solicitudes (`WalletConnectPrompt`): quién pide, el aviso
 * de origen y las filas con las que se dice qué token, a quién y cuánto.
 */
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

import { getDateLocale } from '../../../../i18n'
import { useTheme } from '../../../../theme/ThemeContext'
import { useTextStyles } from '../../../../theme/themeUtils'
import QPAddress from '../../../../ui/particles/QPAddress'
import QPIcon from '../../../../ui/particles/QPIcon'
import QPNotice from '../../../../ui/particles/QPNotice'
import { formatDappAmount, type DappToken } from '../../../../wallet/dapp/tokens'
import type { WcRejectReason } from '../../../../wallet/walletconnect/errors'
import type { PeerView } from '../../../../wallet/walletconnect/sessions'
import type { OriginVerdict } from '../../../../wallet/walletconnect/verify'
import type { WcContext, WcQueueItem, WcRequestPayload } from './wcStore'

export type FooterRender = (children: ReactNode) => ReactNode

/** Lo que recibe cada vista de una solicitud de firma. */
export type RequestProps = {
	item: WcQueueItem
	payload: WcRequestPayload
	ctx: WcContext
	footer: FooterRender
	peer: PeerView
	origin: OriginVerdict
}

/** El motivo con el que se rechaza una solicitud que no se pudo leer. */
export const rejectReasonFor = (problem: string | null): WcRejectReason =>
	problem === null ? 'user-rejected' : problem === 'unauthorized' ? 'unauthorized' : problem === 'wrong-chain' ? 'unsupported-chain' : 'invalid-params'

/** Quién pide: el dominio manda; el nombre que la dApp dice de sí misma va en pequeño. */
export const PeerHeader = ({ peer, origin, title }: { peer: PeerView, origin: OriginVerdict, title: string }) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const host = origin.host ?? peer.host
	return (
		<View style={promptStyles.header}>
			<View style={[promptStyles.badge, { backgroundColor: theme.colors.elevation }]}>
				<QPIcon name="globe" size={22} color={theme.colors.secondaryText} />
			</View>
			<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{title}</Text>
			<Text style={[textStyles.h2, promptStyles.center]} numberOfLines={2} testID="wc-prompt-host">{host ?? t('crypto.walletconnect.prompt.unknownApp')}</Text>
			{!!peer.name && <Text style={[textStyles.h6, promptStyles.center, { color: theme.colors.tertiaryText }]} numberOfLines={1}>{peer.name}</Text>}
		</View>
	)
}

export const OriginNotice = ({ origin }: { origin: OriginVerdict }) => {
	const { t } = useTranslation()
	if (origin.state === 'verified') return null
	if (origin.state === 'unverified') return <QPNotice tone="neutral" size="sm">{t('crypto.walletconnect.prompt.unverified')}</QPNotice>
	if (origin.state === 'mismatch') return <QPNotice tone="danger" testID="wc-origin-mismatch">{t('crypto.walletconnect.prompt.mismatch')}</QPNotice>
	return <QPNotice tone="danger" title={t('crypto.walletconnect.prompt.blockedTitle')} testID="wc-origin-blocked">{t('crypto.walletconnect.prompt.blockedBody')}</QPNotice>
}

/** Etiqueta + contenido, apilados: una dirección entera no cabe al lado de su etiqueta. */
export const Field = ({ label, children }: { label: string, children: ReactNode }) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return (
		<View style={promptStyles.field}>
			<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{label}</Text>
			{children}
		</View>
	)
}

export const FieldText = ({ children, tone, testID }: { children: ReactNode, tone?: 'danger', testID?: string }) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return <Text selectable testID={testID} style={[textStyles.h5, { color: tone === 'danger' ? theme.colors.danger : theme.colors.primaryText }]}>{children}</Text>
}

/** Una dirección ENTERA, con la letra del resto de valores (por defecto `QPAddress` no trae color). */
export const AddressText = ({ address, testID }: { address: string, testID?: string }) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return <QPAddress address={address} testID={testID} selectable style={[textStyles.h6, { color: theme.colors.primaryText }]} />
}

export const AddressField = ({ label, address, testID }: { label: string, address: string, testID?: string }) => (
	<Field label={label}>
		<AddressText address={address} testID={testID} />
	</Field>
)

/** El token: su símbolo si se conoce, siempre su contrato, y si es de fiar. */
export const TokenField = ({ label, address, token }: { label: string, address: string, token: DappToken }) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	return (
		<Field label={label}>
			{!!token.symbol && (
				<FieldText tone={token.lookalike ? 'danger' : undefined}>
					{token.symbol}{token.verified ? '' : ` · ${t('crypto.walletconnect.review.unverifiedToken')}`}
				</FieldText>
			)}
			<AddressText address={address} />
			{token.lookalike && <Text style={[textStyles.h6, { color: theme.colors.danger }]}>{t('crypto.walletconnect.review.lookalike', { symbol: token.symbol })}</Text>}
		</Field>
	)
}

/** Importe con su token; sin decimales conocidos, el número tal cual y dicho así. */
export const amountText = (t: (key: string, options?: Record<string, unknown>) => string, amount: bigint, token: DappToken, unlimited = false): string => {
	if (unlimited) return t('crypto.walletconnect.review.unlimited')
	const formatted = formatDappAmount(amount, token)
	if (formatted === null) return t('crypto.walletconnect.review.rawAmount', { amount: amount.toString() })
	return token.symbol ? `${formatted} ${token.symbol}` : formatted
}

/** Fecha de una caducidad en segundos. Más allá de 2100 es «sin caducidad» a efectos prácticos. */
export const expiryText = (t: (key: string) => string, seconds: bigint | null): string | null => {
	if (seconds === null) return null
	if (seconds > 4102444800n) return t('crypto.walletconnect.review.noExpiry')
	return new Date(Number(seconds) * 1000).toLocaleString(getDateLocale(), { dateStyle: 'medium', timeStyle: 'short' })
}

export const promptStyles = StyleSheet.create({
	body: { flexGrow: 1, paddingHorizontal: 20, gap: 12 },
	header: { alignItems: 'center', gap: 4, paddingVertical: 16 },
	badge: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
	center: { textAlign: 'center' },
	card: { gap: 12 },
	field: { gap: 2 },
})
