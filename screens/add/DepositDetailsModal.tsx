import { Text, View, ScrollView, Modal, StyleSheet, Linking } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'

import QPCoin from '../../ui/particles/QPCoin'
import QPButton from '../../ui/particles/QPButton'
import QPIcon from '../../ui/particles/QPIcon'
import QPCard from '../../ui/particles/QPCard'
import QPQRCode from '../../ui/particles/QPQRCode'
import QPNotice from '../../ui/particles/QPNotice'
import QPIconButton from '../../ui/particles/QPIconButton'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import { QPBadge } from '../../ui/particles/QPBadge'
import { QPBulletList } from '../../ui/particles/QPList'

import { getFirstChunk, formatCryptoAmount } from '../../helpers'

// Tipos
import useMaxBrightness from '../../hooks/useMaxBrightness'
import type { Theme } from '../../theme/ThemeContext'
import { tint, toneInk } from '../../theme/themeUtils'
import type { TextStyles, Tone } from '../../theme/themeUtils'
import type { Coin } from '../../types/domain'
import type { Wallet } from '../../helpers/walletDeeplinks'
import type { IconName } from '../../ui/icons/map'

/**
 * Orden de depósito devuelta por `POST /topup` (`response.data.data`). El
 * endpoint sirve tres flujos con campos distintos — cripto/banco (wallet + QR),
 * PayPal (`redirect_url`) y tarjeta (`client_secret`) — así que todo es opcional.
 */
export type TopupOrder = {
	transaction_uuid?: string
	coin?: string
	network?: string | null
	wallet?: string
	memo?: string
	value?: number | string
	credited?: number | string
	price?: number | string
	redirect_url?: string
	client_secret?: string
	publishable_key?: string
	account_name?: string
	routing_number?: string
	account_number?: string
}

/** Estado del depósito que llega por SSE (`useTransactionSSE`). */
export type DepositStatus = 'pending' | 'processing' | 'paid' | 'expired' | 'failed' | (string & {})

type DepositDetailsModalProps = {
	visible: boolean
	onClose: () => void
	amount: string
	selectedCoin: Coin | null
	topupData: TopupOrder | null
	depositStatus: DepositStatus
	countdown: number
	sseConnected: boolean
	installedWallets: Wallet[]
	onOpenWalletPicker: () => void
	/** Presente solo si la moneda casa con un activo de la wallet self-custody respaldada. */
	onPayFromWallet?: () => void
	onPayWithCard: () => void
	theme: Theme
	textStyles: TextStyles
}

// Format countdown as MM:SS
const formatCountdown = (seconds: number) => {
	const mins = Math.floor(seconds / 60)
	const secs = seconds % 60
	return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

const ImportantWarnings = ({ items, theme }: { items: string[], theme: Theme }) => {
	const { t } = useTranslation()
	return (
		<QPNotice tone="danger" title={t('add.modal.important')} style={{ marginTop: theme.spacing.mdl }}>
			<QPBulletList items={items} icon="minus" tone="danger" textColor={theme.colors.dangerText} style={{ marginTop: theme.spacing.sm, gap: theme.spacing.sm }} />
		</QPNotice>
	)
}

/** Tarjeta de detalles de la orden: filas clave/valor de borde a borde. */
const DetailsCard = ({ children, theme }: { children: ReactNode, theme: Theme }) => (
	<QPCard style={{ marginTop: theme.spacing.sm, paddingVertical: theme.spacing.xs }}>{children}</QPCard>
)

/** Importe héroe con su etiqueta en kicker. */
const AmountHero = ({ label, children, textStyles, theme }: { label: string, children: ReactNode, textStyles: TextStyles, theme: Theme }) => (
	<View style={[styles.amountSection, { marginVertical: theme.spacing.md }]}>
		<Text style={[textStyles.kicker, { textAlign: 'center', marginBottom: theme.spacing.xs }]}>{label}</Text>
		{children}
	</View>
)

// PayPal redirect deposit flow
const PaypalDepositBody = ({ amount, topupData, depositStatus, countdown, theme, textStyles }: Pick<DepositDetailsModalProps, 'amount' | 'topupData' | 'depositStatus' | 'countdown' | 'theme' | 'textStyles'>) => {
	const { t } = useTranslation()
	return (
		<>
			<AmountHero label={t('add.modal.labels.amountToDeposit')} textStyles={textStyles} theme={theme}>
				<Text style={[textStyles.h1, { color: theme.colors.primaryText, textAlign: 'center', fontFamily: theme.typography.fontFamily.semiBold }]}>
					${amount} QUSD
				</Text>
			</AmountHero>

			<QPButton
				title={t('add.modal.paypal.openButton')}
				// `redirect_url` es opcional en el tipo pero este cuerpo solo se pinta
				// cuando existe (la rama la decide DepositDetailsModal): aserción
				onPress={() => Linking.openURL(topupData!.redirect_url!)}
				icon="arrow-up-right-from-square"
				style={{ marginBottom: theme.spacing.mdl }}
			/>

			{depositStatus === 'pending' && countdown > 0 && (
				<QPNotice tone="info" icon="clock" style={{ marginBottom: theme.spacing.md }}>{t('add.modal.paypal.waiting')}</QPNotice>
			)}

			<DetailsCard theme={theme}>
				<QPKeyValueRow label={t('add.modal.labels.amountToDeposit')} value={`$${amount} QUSD`} numeric />
				<QPKeyValueRow label={t('add.modal.labels.transaction')} value={getFirstChunk(topupData?.transaction_uuid)} last />
			</DetailsCard>

			<ImportantWarnings
				items={[t('add.modal.paypal.warnings.complete'), t('add.modal.paypal.warnings.keepOpen')]}
				theme={theme}
			/>
		</>
	)
}

// Card deposit flow (Stripe PaymentSheet): la hoja nativa se presenta desde Add;
// aquí solo el resumen de la orden y el botón para (re)abrirla mientras siga viva.
const CardDepositBody = ({ amount, topupData, depositStatus, countdown, onPayWithCard, theme, textStyles }: Pick<DepositDetailsModalProps, 'amount' | 'topupData' | 'depositStatus' | 'countdown' | 'onPayWithCard' | 'theme' | 'textStyles'>) => {

	const { t } = useTranslation()

	// Desglose desde la respuesta de /topup, sin recalcular: `value` = lo que cobra
	// la tarjeta, `credited` = lo que se acredita (difiere en fee_mode=included)
	const total = Number(topupData?.value || amount || 0)
	const credited = Number(topupData?.credited ?? amount ?? 0)
	const fee = Math.max(0, total - credited)
	const canPay = depositStatus === 'pending' && countdown > 0

	return (
		<>
			<AmountHero label={t('add.modal.labels.totalToPayCard')} textStyles={textStyles} theme={theme}>
				<Text style={[textStyles.h1, { color: theme.colors.primaryText, textAlign: 'center', fontFamily: theme.typography.fontFamily.semiBold }]}>
					${total.toFixed(2)} USD
				</Text>
			</AmountHero>

			{canPay && (
				<QPButton
					title={t('add.modal.card.payButton')}
					onPress={onPayWithCard}
					icon="credit-card"
					style={{ marginBottom: theme.spacing.mdl }}
				/>
			)}

			<DetailsCard theme={theme}>
				<QPKeyValueRow label={t('add.modal.labels.amountToCredit')} value={`$${credited.toFixed(2)} QUSD`} numeric />
				<QPKeyValueRow label={t('add.modal.labels.fee')} value={`$${fee.toFixed(2)}`} numeric />
				<QPKeyValueRow label={t('add.modal.labels.totalToPay')} value={`$${total.toFixed(2)} USD`} total />
				<QPKeyValueRow label={t('add.modal.labels.transaction')} value={getFirstChunk(topupData?.transaction_uuid)} last />
			</DetailsCard>

			<ImportantWarnings
				items={[t('add.modal.card.warnings.stripe'), t('add.modal.card.warnings.statement'), t('add.modal.card.warnings.threeDSecure'), t('add.modal.card.warnings.complete')]}
				theme={theme}
			/>
		</>
	)
}

// Crypto / bank deposit flow
const CryptoDepositBody = ({ amount, topupData, installedWallets, onOpenWalletPicker, onPayFromWallet, theme, textStyles }: Pick<DepositDetailsModalProps, 'amount' | 'topupData' | 'installedWallets' | 'onOpenWalletPicker' | 'onPayFromWallet' | 'theme' | 'textStyles'>) => {
	const { t } = useTranslation()
	return (
	<>
		{/* QR Code */}
		<View style={[styles.qrSection, { marginVertical: theme.spacing.md }]}>
			<QPQRCode data={topupData?.wallet} size={280} level="H" />
		</View>

		{/* Crypto Amount - Prominent */}
		<AmountHero label={t('add.modal.labels.totalToPay')} textStyles={textStyles} theme={theme}>
			<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
				<Text style={[textStyles.h1, { color: theme.colors.primaryText, textAlign: 'center', fontFamily: theme.typography.fontFamily.semiBold }]}>
					{formatCryptoAmount(topupData?.value)}
				</Text>
				<Text style={[textStyles.h3, { color: theme.colors.primaryInk, marginLeft: theme.spacing.sm }]}>
					{topupData?.coin}
				</Text>
			</View>
			<Text style={[textStyles.caption, { color: theme.colors.secondaryText, textAlign: 'center', marginTop: theme.spacing.xs }]}>
				1 {topupData?.coin} ≈ ${formatCryptoAmount(topupData?.price)}
			</Text>
		</AmountHero>

		{/* Pagar desde la wallet self-custody de la app: abre Enviar ya prellenado */}
		{!!onPayFromWallet && (
			<QPButton
				title={t('add.modal.crypto.payFromWalletButton')}
				onPress={onPayFromWallet}
				icon="key"
				style={{ marginBottom: theme.spacing.md }}
			/>
		)}

		{/* Open in installed wallet — solo si NO hay wallet propia para esta moneda: con ella el deep link a Trust & co. es redundante */}
		{!onPayFromWallet && installedWallets.length > 0 && (
			<QPButton
				title={t('add.modal.crypto.openWalletButton')}
				onPress={onOpenWalletPicker}
				icon="wallet"
				style={{ marginBottom: theme.spacing.md }}
			/>
		)}

		{/* Deposit Details Card */}
		<DetailsCard theme={theme}>
			<QPKeyValueRow label={t('add.modal.labels.address')} value={topupData?.wallet || ''} address copy={topupData?.wallet || undefined} />
			<QPKeyValueRow label={t('add.modal.labels.amountToDeposit')} value={`$${amount} QUSD`} numeric />
			{topupData?.account_name && <QPKeyValueRow label={t('add.modal.labels.holderName')} value={topupData.account_name} copy />}
			{topupData?.routing_number && <QPKeyValueRow label={t('add.modal.labels.routingNumber')} value={topupData.routing_number} copy />}
			{topupData?.account_number && <QPKeyValueRow label={t('add.modal.labels.accountNumber')} value={topupData.account_number} copy />}
			{topupData?.memo && <QPKeyValueRow label={t('add.modal.labels.memo')} value={topupData.memo} copy />}
			<QPKeyValueRow label={t('add.modal.labels.exchangeRate')} value={`$${formatCryptoAmount(topupData?.price)}`} numeric />
			<QPKeyValueRow label={t('add.modal.labels.totalToPay')} value={`${formatCryptoAmount(topupData?.value)} ${topupData?.coin}`} copy={formatCryptoAmount(topupData?.value)} numeric />
			<QPKeyValueRow label={t('add.modal.labels.transaction')} value={getFirstChunk(topupData?.transaction_uuid)} last />
		</DetailsCard>

		<ImportantWarnings
			items={[t('add.modal.crypto.warnings.onlyThisAddress'), t('add.modal.crypto.warnings.complete'), t('add.modal.crypto.warnings.exactAmount'), t('add.modal.crypto.warnings.sameNetwork')]}
			theme={theme}
		/>
	</>
	)
}

// El texto vive como CLAVE de i18n y se resuelve en render (constante de módulo)
const STATUS_BANNERS: Record<string, { icon: IconName, tone: 'warning' | 'success' | 'danger', textKey: string }> = {
	processing: { icon: 'spinner', tone: 'warning', textKey: 'add.modal.status.processing' },
	paid: { icon: 'circle-check', tone: 'success', textKey: 'add.modal.status.paid' },
	expired: { icon: 'clock', tone: 'danger', textKey: 'add.modal.status.expired' },
	failed: { icon: 'triangle-exclamation', tone: 'danger', textKey: 'add.modal.status.failed' },
}

// Deposit details bottom sheet: QR / PayPal redirect, address + amount details, warnings.
const DepositDetailsModal = ({ visible, onClose, amount, selectedCoin, topupData, depositStatus, countdown, sseConnected, installedWallets, onOpenWalletPicker, onPayFromWallet, onPayWithCard, theme, textStyles }: DepositDetailsModalProps) => {

	const { t } = useTranslation()
	const isCardDeposit = topupData?.coin === 'CARD'

	// El QR de la dirección de depósito se escanea mejor a plena luz (solo con el modal abierto)
	useMaxBrightness(visible && !isCardDeposit)

	const countdownTone: Tone = countdown < 60 ? 'danger' : countdown < 300 ? 'warning' : 'primary'
	const countdownInk = toneInk(theme, countdownTone)

	const banner = STATUS_BANNERS[depositStatus]

	return (
		<Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
			<SafeAreaView style={[styles.modalContainer, { backgroundColor: theme.colors.background }]}>

				{/* Modal Header */}
				<View style={[styles.modalHeader, { borderBottomColor: theme.colors.line, paddingHorizontal: theme.spacing.mdl, paddingVertical: theme.spacing.smd }]}>
					<View style={{ flex: 1 }}>
						<Text style={textStyles.h4}>{t('add.modal.title', { amount })}</Text>
					</View>
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
						<View style={[styles.sseDot, { backgroundColor: sseConnected ? theme.colors.successText : theme.colors.danger }]} />
						<View style={[styles.countdownBadge, { backgroundColor: tint(theme, countdownTone), borderColor: tint(theme, countdownTone, 'ring'), borderRadius: theme.borderRadius.full }]}>
							<QPIcon name="clock" size={12} color={countdownInk} />
							<Text style={[textStyles.caption, { color: countdownInk, fontFamily: theme.typography.fontFamily.medium, marginLeft: theme.spacing.xs, fontVariant: ['tabular-nums'], minWidth: 42 }]}>
								{countdown > 0 ? formatCountdown(countdown) : t('add.modal.expired')}
							</Text>
						</View>
					</View>
					<QPIconButton icon="xmark" label={t('common.actions.close')} onPress={onClose} size={32} color={theme.colors.primaryText} style={{ marginLeft: theme.spacing.sm }} />
				</View>

				<ScrollView style={styles.modalContent} contentContainerStyle={[{ padding: theme.spacing.mdl, paddingBottom: theme.spacing.xl }]}>

					{/* Deposit Status Banner */}
					{banner && (
						<QPNotice tone={banner.tone} icon={banner.icon} style={{ marginBottom: theme.spacing.md }}>{t(banner.textKey)}</QPNotice>
					)}

					{/* Countdown expiration fallback */}
					{countdown <= 0 && depositStatus === 'pending' && (
						<QPNotice tone="danger" icon="triangle-exclamation" style={{ marginBottom: theme.spacing.md }}>{t('add.modal.expiredNotice')}</QPNotice>
					)}

					{/* Coin + Network Badge */}
					<View style={[styles.coinNetworkBadge, { marginBottom: theme.spacing.sm }]}>
						<View style={[styles.coinNetworkInner, { backgroundColor: tint(theme, 'primary'), borderRadius: theme.borderRadius.full, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm }]}>
							<QPCoin coin={selectedCoin?.logo || topupData?.coin} size={24} />
							<Text style={[textStyles.h5, { color: theme.colors.primaryText, marginLeft: theme.spacing.sm }]}>
								{isCardDeposit ? (selectedCoin?.name || t('add.modal.cardFallbackName')) : topupData?.coin}
							</Text>
							{(topupData?.network || selectedCoin?.network) && (
								<QPBadge label={(topupData?.network || selectedCoin?.network) as string} tone="primary" variant="solid" style={{ marginLeft: theme.spacing.sm, alignSelf: 'center' }} />
							)}
						</View>
					</View>

					{isCardDeposit ? (
						<CardDepositBody amount={amount} topupData={topupData} depositStatus={depositStatus} countdown={countdown} onPayWithCard={onPayWithCard} theme={theme} textStyles={textStyles} />
					) : topupData?.redirect_url ? (
						<PaypalDepositBody amount={amount} topupData={topupData} depositStatus={depositStatus} countdown={countdown} theme={theme} textStyles={textStyles} />
					) : (
						<CryptoDepositBody amount={amount} topupData={topupData} installedWallets={installedWallets} onOpenWalletPicker={onOpenWalletPicker} onPayFromWallet={onPayFromWallet} theme={theme} textStyles={textStyles} />
					)}

				</ScrollView>
			</SafeAreaView>
		</Modal>
	)
}

const styles = StyleSheet.create({
	modalContainer: { flex: 1 },
	modalHeader: {
		flexDirection: 'row',
		justifyContent: 'space-between',
		alignItems: 'center',
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	countdownBadge: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingHorizontal: 10,
		paddingVertical: 4,
		borderWidth: 1,
	},
	sseDot: { width: 8, height: 8, borderRadius: 4 },
	modalContent: { flex: 1 },
	coinNetworkBadge: { alignItems: 'center' },
	coinNetworkInner: {
		flexDirection: 'row',
		alignItems: 'center',
	},
	qrSection: { alignItems: 'center' },
	amountSection: { alignItems: 'center' },
})

export default DepositDetailsModal
