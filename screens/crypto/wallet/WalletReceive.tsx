import { useCallback, useMemo, useState } from 'react'
import { ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import { copyTextToClipboard } from '../../../helpers'
import QPIcon from '../../../ui/particles/QPIcon'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { rowDivider, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { addressForKind, findCoinForAsset, isDefaultAsset, isHouseToken } from '../../../wallet/assets'
import useCoins from '../../../hooks/useCoins'
import useMaxBrightness from '../../../hooks/useMaxBrightness'
import { ROUTES } from '../../../routes'
import { WALLET_ONLY } from '../../../edition'
import QPAddress from '../../../ui/particles/QPAddress'
import type { WalletAsset } from '../../../wallet/assets'
import { useAssetBalanceWatch, useAssetCatalog, useIncomingBalance, useTronForeignControl } from './walletQueries'
import { formatUnits } from '../../../wallet/chains/units'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPCtaCard from '../../../ui/particles/QPCtaCard'
import QPNotice from '../../../ui/particles/QPNotice'
import QPQRCode from '../../../ui/particles/QPQRCode'
import QPPressable from '../../../ui/particles/QPPressable'
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'
import TronControlWarning from './components/TronControlWarning'

// Navigation
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletReceive'>

/** Nombre del estándar del token por familia, para el aviso de red ("USDT (TRC-20)"). */
const TOKEN_STANDARD: Record<string, string> = { tron: 'TRC-20', bsc: 'BEP-20', ethereum: 'ERC-20', stacks: 'SIP-010', solana: 'SPL' }

/**
 * Recibir en la wallet self-custody. Sin `assetId` lista los activos (qué
 * quieres recibir); con él pinta QR + dirección de ESA red y un aviso claro de
 * red: mandar USDT-BEP20 a la dirección TRON es la pérdida de fondos más común.
 * La dirección EVM es la misma en ETH/BNB Chain/Base/Polygon y se dice.
 */
const WalletReceive = ({ navigation, route }: Props) => {

	const assetId = route.params?.assetId
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const { width } = useWindowDimensions()
	const qrSize = Math.min(width - 120, 240)

	const { addresses } = useWallet()
	const catalog = useAssetCatalog()
	const asset = useMemo(() => catalog.find(a => a.id === assetId), [catalog, assetId])

	// Lista del selector: primero la base (lo que se usa), luego el resto del registry
	const pickerAssets = useMemo(
		() => [...catalog.filter(isDefaultAsset), ...catalog.filter(a => !isDefaultAsset(a))],
		[catalog],
	)

	const address = asset && addresses ? addressForKind(addresses, asset.kind) : null

	// Quien está aquí espera un cobro: su red se relee cada pocos segundos y, como en esta
	// pantalla no hay saldo a la vista, en cuanto sube se dice
	useAssetBalanceWatch(asset)
	useIncomingBalance(asset, units => {
		if (asset) toast.success(t('crypto.wallet.receive.received', { amount: formatUnits(units, asset.decimals), symbol: asset.symbol }))
	})

	// Cuenta TRON con dueño ajeno: lo que llegue aquí se lo queda otro. La dirección no se
	// enseña sin pasar por el aviso, y el puente desde el saldo QvaPay no se ofrece
	const tronControllers = useTronForeignControl()
	const tronBlocked = asset?.kind === 'tron' && !!tronControllers
	const [revealed, setRevealed] = useState(false)
	const hideAddress = tronBlocked && !revealed

	// Brillo al máximo mientras el QR de la dirección esté a la vista
	useMaxBrightness(!!asset && !hideAddress)

	// Puente con el saldo QvaPay: si la moneda existe en el catálogo de retiros,
	// "Desde tu saldo QvaPay" abre el retiro con esta dirección ya escrita
	const { coins: withdrawCoins } = useCoins('out')
	const bridgeCoin = useMemo(() => (asset ? findCoinForAsset(withdrawCoins, catalog, asset) : null), [withdrawCoins, catalog, asset])
	const assetLabel = asset ? (asset.contract && TOKEN_STANDARD[asset.chainKey] ? `${asset.symbol} (${TOKEN_STANDARD[asset.chainKey]})` : asset.symbol) : ''

	const copy = useCallback(() => {
		if (!address) return
		copyTextToClipboard(address, { message: t('crypto.wallet.card.copied') })
	}, [address, t])

	const share = useCallback(async () => {
		if (!address || !asset) return
		try {
			await Share.share({ message: t('crypto.wallet.receive.shareMessage', { asset: assetLabel, network: asset.chainName, address }) })
		} catch { /* cancelado */ }
	}, [address, asset, assetLabel, t])

	if (!asset || !address) {
		return (
			<ScrollView style={containerStyles.subContainer} contentContainerStyle={styles.pickerContent} showsVerticalScrollIndicator={false}>
				<Text style={[textStyles.h2, { color: theme.colors.primaryText }]}>{t('crypto.wallet.receive.pickTitle')}</Text>
				<QPCard flush style={{ paddingHorizontal: theme.spacing.smd }}>
					{pickerAssets.map((item: WalletAsset, index) => (
						<QPPressable
							key={item.id}
							onPress={() => navigation.setParams({ assetId: item.id })}
							style={[styles.pickerRow, { paddingVertical: theme.spacing.smd, gap: theme.spacing.smd }, rowDivider(theme, index === pickerAssets.length - 1)]}
						>
							<QPAssetIcon logoTick={item.logoTick} networkTick={item.networkTick} size={36} />
							<View style={styles.pickerInfo}>
								<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{item.symbol}</Text>
								<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{item.chainName}</Text>
							</View>
							<QPIcon name="chevron-right" size={12} color={theme.colors.tertiaryText} />
						</QPPressable>
					))}
				</QPCard>
			</ScrollView>
		)
	}

	return (
		<ScrollView style={containerStyles.subContainer} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

			<QPPressable onPress={() => navigation.setParams({ assetId: undefined })} style={[styles.assetChip, { backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.full, gap: theme.spacing.sm, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm }]} accessibilityRole="button" accessibilityLabel={t('crypto.wallet.receive.change')}>
				<QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} size={28} />
				<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{assetLabel}</Text>
				<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{asset.chainName}</Text>
				<QPIcon name="chevron-down" size={11} color={theme.colors.secondaryText} />
			</QPPressable>

			{tronBlocked && <TronControlWarning controllers={tronControllers} variant="receive" />}

			{!hideAddress && (
				<>
					<QPQRCode data={address} size={qrSize} onPress={copy} accessibilityLabel={t('crypto.wallet.receive.copy')} />

					<QPAddress selectable address={address} style={[styles.address, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }]} />

					<QPNotice tone="warning" title={t('crypto.wallet.receive.warning', { asset: assetLabel, network: asset.chainName })} style={styles.stretch}>
						{asset.kind === 'evm' ? t('crypto.wallet.receive.evmNote') : undefined}
					</QPNotice>
				</>
			)}

			{!WALLET_ONLY && (!!bridgeCoin || isHouseToken(asset)) && !!address && !tronBlocked && (
				<QPCtaCard
					icon="building-columns"
					title={t('crypto.wallet.receive.fromQvaPay')}
					body={t('crypto.wallet.receive.fromQvaPayHint', { symbol: assetLabel })}
					// QUSD: el swap (1:1, sin comisión, sin teclear direcciones) sustituye al retiro genérico
					onPress={() => (isHouseToken(asset) ? navigation.navigate(ROUTES.WALLET_SWAP, { direction: 'out' }) : navigation.navigate(ROUTES.WITHDRAW, { preselectedCoin: bridgeCoin!.tick, prefillAddress: address }))}
					style={styles.stretch}
				/>
			)}

			<View style={styles.spacer} />

			{hideAddress
				? <QPButton testID="tron-control-reveal" title={t('crypto.wallet.tronControl.reveal')} onPress={() => setRevealed(true)} variant="secondary" />
				: (
					<View style={[styles.buttons, { gap: theme.spacing.sm }]}>
						<View style={styles.button}><QPButton title={t('crypto.wallet.receive.copy')} icon="copy" onPress={copy} /></View>
						<View style={styles.button}><QPButton title={t('crypto.wallet.receive.share')} icon="share-nodes" onPress={share} variant="secondary" /></View>
					</View>
				)}
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	pickerContent: { gap: 16, paddingBottom: 40 },
	pickerRow: { flexDirection: 'row', alignItems: 'center' },
	pickerInfo: { flex: 1 },
	content: { alignItems: 'center', gap: 16, paddingTop: 8, paddingBottom: 24, flexGrow: 1 },
	spacer: { flex: 1 },
	assetChip: { flexDirection: 'row', alignItems: 'center' },
	address: { textAlign: 'center', paddingHorizontal: 12, letterSpacing: 0.3 },
	stretch: { alignSelf: 'stretch' },
	buttons: { flexDirection: 'row', alignSelf: 'stretch' },
	button: { flex: 1 },
})

export default WalletReceive
