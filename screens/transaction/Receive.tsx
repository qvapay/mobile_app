import { useState } from 'react'
import { View, Text, StyleSheet, Share, ScrollView, Pressable, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import { hexToRgba, useContainerStyles, useTextStyles } from '../../theme/themeUtils'

// Auth Context
import { useAuth } from '../../auth/AuthContext'

// Icons
import QPIcon from '../../ui/particles/QPIcon'

// UI
import ProfileContainer from '../../ui/ProfileContainer'
import QPSwitch from '../../ui/particles/QPSwitch'
import QPButton from '../../ui/particles/QPButton'
import QPCard from '../../ui/particles/QPCard'
import QPQRCode from '../../ui/particles/QPQRCode'
import QPIconButton from '../../ui/particles/QPIconButton'
import LnQrCard, { SATS_COLOR } from '../settings/subpanels/lightning/LnQrCard'

// Lightning Address (compartida con Ajustes: misma clave, una petición)
import { selectLightningAddress, useLightningAddressQuery } from '../../hooks/useLightningAddressQuery'
import { ROUTES } from '../../routes'

// Helpers
import { copyTextToClipboard } from '../../helpers'
import QPFitText from '../../ui/particles/QPFitText'
import useMaxBrightness from '../../hooks/useMaxBrightness'

// Tipos
import type { RootStackParamList } from '../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'Receive'>

const Receive = ({ navigation, route }: Props) => {

	const { receive_amount } = route.params || {}
	const { t } = useTranslation()
	const { user } = useAuth()
	const { theme } = useTheme()
	const { width: screenWidth } = useWindowDimensions()
	const qrSize = Math.min(screenWidth - 80, 240)
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	// El QR se escanea mejor a plena luz; se restaura al salir
	useMaxBrightness()

	// Pestaña: enlace de pago de QvaPay o Lightning Address (`name@qvpay.me`).
	// La query está persistida: con la dirección ya activada pinta al instante
	const [segment, setSegment] = useState<'qvapay' | 'lightning'>('qvapay')
	const lnQuery = useLightningAddressQuery()
	const { state: lnState } = selectLightningAddress(lnQuery.data)
	const lnAddress = lnState?.address ?? null
	// Sin `visible` (función apagada para esta cuenta) no se ofrece la pestaña
	const showLightning = lnState ? lnState.visible : false
	const lightning = segment === 'lightning' && showLightning

	// Build QR URL: https://www.qvapay.com/payme/{username}/{amount}
	const identifier = user?.username || user?.uuid || ''
	// `receive_amount` es opcional: sin él, parseFloat(undefined) da NaN y el `|| 0`
	// lo absorbe — el cast conserva ese camino tal cual
	const amount = parseFloat(receive_amount as string) || 0
	const qrUrl = amount > 0 ? `https://www.qvapay.com/payme/${identifier}/${amount}` : `https://www.qvapay.com/payme/${identifier}`

	// Share link (o la Lightning Address, según la pestaña)
	const handleShare = async () => {
		try {
			if (lightning) {
				if (!lnAddress) return
				await Share.share({ message: t('transactions.receive.lnShare', { address: lnAddress.address }) })
				return
			}
			await Share.share({
				message: amount > 0
					? t('transactions.receive.shareWithAmount', { amount, url: qrUrl })
					: t('transactions.receive.share', { url: qrUrl }),
				url: qrUrl,
			})
		} catch (e) { /* user cancelled */ }
	}

	const openLightningSettings = () => navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.LIGHTNING_ADDRESS, initial: false })

	return (
		<View style={containerStyles.container}>

			<ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
				{/* Profile + Stats (cover extends behind the floating top bar) */}
				<View style={{ paddingHorizontal: theme.spacing.md }}>
					<ProfileContainer user={user || {}} />
				</View>

				{showLightning && (
					<View style={styles.segment}>
						<QPSwitch
							value={segment === 'lightning' ? 'right' : 'left'}
							leftText={t('transactions.receive.segmentQvapay')}
							rightText={t('transactions.receive.segmentLightning')}
							rightIcon="bolt"
							rightColor={SATS_COLOR}
							onChange={(v) => setSegment(v === 'right' ? 'lightning' : 'qvapay')}
						/>
					</View>
				)}

				{lightning ? (
					lnAddress ? (
						<View style={styles.qrSection}>
							<LnQrCard address={lnAddress} hint={t('transactions.receive.lnTapToCopy')} maxSize={qrSize} />
							{lnAddress.status !== 'active' && (
								<Pressable onPress={openLightningSettings}>
									<Text style={[textStyles.caption, { color: theme.colors.warningText, textAlign: 'center', marginTop: theme.spacing.xs }]}>
										{t(lnAddress.status === 'paused' ? 'transactions.receive.lnPaused' : 'transactions.receive.lnBlocked')}
									</Text>
								</Pressable>
							)}
						</View>
					) : (
						<QPCard style={[styles.activateCard, { marginHorizontal: theme.spacing.md, marginTop: theme.spacing.smd, padding: theme.spacing.mdl, gap: theme.spacing.sm }]}>
							<View style={[styles.activateIcon, { backgroundColor: hexToRgba(SATS_COLOR, 0.1), borderRadius: theme.borderRadius.card }]}>
								<QPIcon name="bolt" size={22} color={SATS_COLOR} />
							</View>
							<Text style={[textStyles.h4, { color: theme.colors.primaryText, textAlign: 'center' }]}>{t('transactions.receive.activateTitle')}</Text>
							<Text style={[textStyles.caption, { color: theme.colors.secondaryText, textAlign: 'center' }]}>{t('transactions.receive.activateText')}</Text>
							<QPButton title={t('transactions.receive.activateButton')} icon="bolt" onPress={openLightningSettings} />
						</QPCard>
					)
				) : (
					<>
				{/* Amount */}
				{amount > 0 && (
					<View style={styles.amountSection}>
						<QPFitText style={[textStyles.amount, { color: theme.colors.successText, fontSize: theme.typography.fontSize.display }]}>
							${amount.toFixed(2)}
						</QPFitText>
					</View>
				)}

				{/* QR Code — tap to copy link */}
				<View style={styles.qrSection}>
					<QPQRCode data={qrUrl} size={qrSize} level="H" onPress={() => copyTextToClipboard(qrUrl)} accessibilityLabel={t('transactions.receive.tapToCopy')} />
					<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, textAlign: 'center', marginTop: theme.spacing.smd }]}>
						{t('transactions.receive.tapToCopy')}
					</Text>
				</View>
				</>
			)}
			</ScrollView>

			{/* Floating top bar — back + share, sit over the cover (like the Scan screen) */}
			<View style={styles.topControls}>
				<QPIconButton icon="arrow-left" label={t('common.actions.back')} onPress={() => navigation.goBack()} variant="outline" color={theme.colors.primaryText} style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.line }} />
				<QPIconButton icon="share-nodes" label={t('common.actions.share')} onPress={handleShare} variant="outline" color={theme.colors.primaryText} style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.line }} />
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	scrollContent: {
		paddingBottom: 40,
	},
	amountSection: {
		alignItems: 'center',
		marginTop: 8,
		marginBottom: 8,
	},
	qrSection: {
		alignItems: 'center',
		marginTop: 10,
	},
	segment: {
		paddingHorizontal: 16,
		marginTop: 12,
		marginBottom: 4,
	},
	activateCard: {
		alignItems: 'center',
	},
	activateIcon: {
		width: 48,
		height: 48,
		alignItems: 'center',
		justifyContent: 'center',
		marginBottom: 4,
	},
	topControls: {
		position: 'absolute',
		top: 60,
		left: 16,
		right: 16,
		flexDirection: 'row',
		justifyContent: 'space-between',
		alignItems: 'center',
	},
})

export default Receive
