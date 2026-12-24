import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native'
import { useTranslation } from 'react-i18next'
import Clipboard from '@react-native-clipboard/clipboard'
import QPIcon from '../../../ui/particles/QPIcon'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { hexToRgba, monoFont, rowDivider, scaleType, tint, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { addressForKind, isSameAddress } from '../../../wallet/assets'
import type { AssetView } from '../../../wallet/assets'
import { displayAmount, formatUnits, parseUnits } from '../../../wallet/chains/units'
import { useEffectiveRegistry } from '../../../wallet/registry/appRpcRouter'
import { usePriceMap, useTronForeignControl, useWalletAssets } from './walletQueries'
import { canSendAsset, estimateNativeReserve, isValidAddressFor, maxSendableUnits, TRX_MAX_RESERVE_SUN } from './walletSendActions'
import { addressPlaceholder, formatUsd } from './walletFormat'
import { canToggleUsd, unitsToInput, usdToUnits, USD_DECIMALS } from './sendAmountModel'
import type { AmountMode } from './sendAmountModel'
import { splitAddress } from '../../../helpers/addressHighlight'

// Settings
import { useSettings } from '../../../settings/SettingsContext'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyboardAvoidingView from '../../../ui/QPKeyboardAvoidingView'
import QPPressable from '../../../ui/particles/QPPressable'
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'
import TronControlWarning from './components/TronControlWarning'
import QPAddress, { AddressSpans } from '../../../ui/particles/QPAddress'

// Navigation
import { ROUTES } from '../../../routes'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletSend'>

/**
 * Enviar desde la wallet self-custody, paso 1: activo, destino y cantidad.
 * Sin `assetId` lista los activos enviables (TRON y EVM). Valida en local
 * (checksum del destino según la familia, decimales, saldo) y pasa la intención a
 * WalletSendConfirm, que construye/verifica la tx y pide el PIN. El
 * escáner devuelve la dirección por params (`route.params.address`).
 */
const WalletSend = ({ navigation, route }: Props) => {

	const { assetId, address: scannedAddress, amount: scannedAmount, assetIds } = route.params ?? {}
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	const { addresses } = useWallet()
	const registry = useEffectiveRegistry()
	const { all } = useWalletAssets()
	const prices = usePriceMap()
	const { getSetting } = useSettings()
	const showBalance = getSetting('privacy', 'showBalance', true) as boolean

	const sendable = useMemo(() => all.filter(canSendAsset), [all])
	// Una dirección escaneada que vale para varios activos: el selector solo ofrece esos
	const choices = useMemo(() => (assetIds?.length ? sendable.filter(item => assetIds.includes(item.id)) : sendable), [sendable, assetIds])
	const asset = useMemo(() => all.find(a => a.id === assetId), [all, assetId])
	const ownAddress = asset && addresses ? addressForKind(addresses, asset.kind) : null

	const [to, setTo] = useState('')
	const toParts = splitAddress(to)
	const [amount, setAmount] = useState('')
	// Con el teclado abierto, el error del importe (lo único que explica un Continuar apagado)
	// queda debajo del campo, fuera de la vista en un móvil pequeño: escribiendo el importe se
	// baja al final. Solo con el importe enfocado: con la dirección, el final la sacaría por arriba
	const scrollRef = useRef<ScrollViewInstance>(null)
	const amountFocused = useRef(false)
	const revealAmountError = () => { if (amountFocused.current) scrollRef.current?.scrollToEnd({ animated: true }) }
	// Token ⇄ USD (solo activos volátiles con precio). Lo que manda siempre son
	// unidades del token; `exactUnits` fija las exactas tras MÁX o al conmutar,
	// para que el redondeo del texto no las mueva hasta que el usuario teclee
	// Ligado al activo: con otro activo vuelve solo a token y sin unidades fijadas
	// (derivado en render; un efecto de reseteo pintaba un frame con lo anterior)
	const [unitState, setUnitState] = useState<{ assetId: string | undefined, mode: AmountMode, exact: bigint | null }>({ assetId: undefined, mode: 'token', exact: null })
	const currentAssetId = asset?.id
	const sameAsset = unitState.assetId === currentAssetId
	const mode: AmountMode = sameAsset ? unitState.mode : 'token'
	const exactUnits = sameAsset ? unitState.exact : null
	const setExactUnits = useCallback((next: bigint | null) => {
		setUnitState(prev => ({ assetId: currentAssetId, mode: prev.assetId === currentAssetId ? prev.mode : 'token', exact: next }))
	}, [currentAssetId])
	const price = asset?.priceTick ? prices[asset.priceTick] ?? null : null
	const usdToggle = !!asset && canToggleUsd(asset, price)
	const activeMode: AmountMode = usdToggle ? mode : 'token'
	const onChangeAmount = useCallback((value: string) => { setAmount(value); setExactUnits(null) }, [setExactUnits])
	// Reserva de gas para MAX en nativos EVM (fee actual del nodo); TRON usa la fija
	const [nativeReserve, setNativeReserve] = useState<bigint | null>(null)
	useEffect(() => {
		if (!asset || asset.contract !== null || (asset.kind !== 'evm' && asset.kind !== 'solana')) { setNativeReserve(null); return }
		let cancelled = false
		const chain = registry.chains[asset.chainKey]
		estimateNativeReserve(chain, asset.chainKey).then(value => { if (!cancelled) setNativeReserve(value) }).catch(() => { if (!cancelled) setNativeReserve(null) })
		return () => { cancelled = true }
	}, [asset, registry])

	// El escáner vuelve con la dirección en params (navigate a esta pantalla las fusiona), y con el
	// importe si el QR lo pide: una propuesta que el usuario ve y puede cambiar antes de seguir
	useEffect(() => { if (scannedAddress) setTo(scannedAddress.trim()) }, [scannedAddress])
	// El importe del QR va en unidades del token: fuera el modo USD y las unidades fijadas por MÁX
	useEffect(() => {
		if (!scannedAmount) return
		setAmount(scannedAmount)
		setUnitState(prev => ({ ...prev, mode: 'token', exact: null }))
	}, [scannedAmount])

	const paste = useCallback(async () => {
		const text = (await Clipboard.getString()).trim()
		if (text) setTo(text)
	}, [])

	const scan = useCallback(() => {
		if (!asset) return
		navigation.navigate(ROUTES.SCAN_SCREEN, { view: 'scan', returnTo: 'WalletSend', assetId: asset.id })
	}, [navigation, asset])

	// Validación local; los mensajes se calculan una vez por render, no en cada tecla
	const toTrimmed = to.trim()
	const toError = !toTrimmed ? null
		: !asset || !isValidAddressFor(asset.kind, toTrimmed) ? t('crypto.wallet.send.errors.invalidAddress', { network: asset?.chainName ?? '' })
			: ownAddress && isSameAddress(asset.kind, toTrimmed, ownAddress) ? t('crypto.wallet.send.errors.ownAddress')
				: null

	const balanceUnits = asset ? BigInt(asset.amount === '' ? '0' : parseUnitsSafe(asset.amount, asset.decimals)) : 0n
	let amountUnits: bigint | null = null
	let amountError: string | null = null
	if (asset && amount.trim()) {
		try {
			amountUnits = exactUnits ?? (activeMode === 'usd' && price
				? usdToUnits(amount, price, asset.decimals)
				: parseUnits(amount, asset.decimals))
			if (amountUnits <= 0n) amountError = t('crypto.wallet.send.errors.amountZero')
			else if (amountUnits > balanceUnits) amountError = t('crypto.wallet.send.errors.insufficient', { symbol: asset.symbol })
		} catch {
			amountError = t('crypto.wallet.send.errors.amountInvalid', { decimals: activeMode === 'usd' ? USD_DECIMALS : asset.decimals })
		}
	}

	const setMax = useCallback(() => {
		if (!asset) return
		const max = maxSendableUnits({
			balance: balanceUnits,
			isNative: asset.contract === null,
			kind: asset.kind,
			reserve: asset.kind === 'tron' ? TRX_MAX_RESERVE_SUN : (nativeReserve ?? 0n),
		})
		setExactUnits(max)
		setAmount(unitsToInput(max, activeMode, price, asset.decimals))
	}, [asset, balanceUnits, nativeReserve, activeMode, price, setExactUnits])

	// Conmutar convierte lo escrito (no lo borra) y conserva las unidades exactas
	const toggleMode = () => {
		if (!asset || !usdToggle) return
		const next: AmountMode = activeMode === 'token' ? 'usd' : 'token'
		let exact = exactUnits
		if (amountUnits !== null && !amountError) {
			exact = amountUnits
			setAmount(unitsToInput(amountUnits, next, price, asset.decimals))
		} else if (amountError) {
			exact = null
			setAmount('')
		}
		// Una sola actualización: modo y unidades exactas juntos (dos setters se pisarían)
		setUnitState({ assetId: currentAssetId, mode: next, exact })
	}

	// Cuenta TRON con dueño ajeno: la frase no puede firmar, y seguir solo llevaría a pagar
	// (o alquilar energía) para una transacción que el nodo rechazaría
	const tronControllers = useTronForeignControl()
	const tronBlocked = asset?.kind === 'tron' && !!tronControllers

	const canContinue = !!asset && !tronBlocked && !!toTrimmed && !toError && amountUnits !== null && !amountError

	const goConfirm = () => {
		if (!canContinue || !asset || amountUnits === null) return
		navigation.navigate(ROUTES.WALLET_SEND_CONFIRM, { assetId: asset.id, to: toTrimmed, amount: formatUnits(amountUnits, asset.decimals) })
	}

	if (!asset) {
		return (
			<ScrollView style={containerStyles.subContainer} contentContainerStyle={styles.pickerContent} showsVerticalScrollIndicator={false}>
				<View style={styles.pickerHead}>
					<Text style={[textStyles.h2, { color: theme.colors.primaryText }]}>{t(scannedAddress ? 'crypto.wallet.send.pickForAddress' : 'crypto.wallet.send.pickTitle')}</Text>
					{!!scannedAddress && <QPAddress address={scannedAddress} visible={{ head: 10, tail: 8 }} style={[textStyles.caption, { color: theme.colors.secondaryText }]} numberOfLines={1} testID="wallet-send-scanned-address" />}
				</View>
				<QPCard flush style={{ paddingHorizontal: theme.spacing.smd }}>
					{choices.map((item: AssetView, index) => (
						<QPPressable
							key={item.id}
							onPress={() => navigation.setParams({ assetId: item.id })}
							style={[styles.pickerRow, rowDivider(theme, index === choices.length - 1)]}
							testID={`wallet-send-pick-${item.id}`}
						>
							<QPAssetIcon logoTick={item.logoTick} networkTick={item.networkTick} size={36} />
							<View style={styles.pickerInfo}>
								<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{item.symbol}</Text>
								<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{item.chainName}</Text>
							</View>
							<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{showBalance ? item.amountLabel : '••••'}</Text>
						</QPPressable>
					))}
				</QPCard>
			</ScrollView>
		)
	}

	const usd = amountUnits !== null && !amountError && asset.priceTick && prices[asset.priceTick]
		? Number(formatUnits(amountUnits, asset.decimals)) * prices[asset.priceTick]
		: asset.stable && amountUnits !== null && !amountError ? Number(formatUnits(amountUnits, asset.decimals)) : null

	// Campo sobre la página: superficie, radio de control y contorno `lineStrong` en claro
	const fieldBox = [{ backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.card }, !theme.isDark && { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: theme.colors.lineStrong }]
	const amountTextStyle = { fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.xxl }

	return (
		<QPKeyboardAvoidingView style={containerStyles.subContainer}>
			<ScrollView ref={scrollRef} onLayout={revealAmountError} style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

				<QPPressable onPress={() => navigation.setParams({ assetId: undefined })} style={[styles.assetChip, { backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.full }]} accessibilityRole="button">
					<QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} size={28} />
					<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{asset.symbol}</Text>
					<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{asset.chainName}</Text>
					<QPIcon name="chevron-down" size={11} color={theme.colors.secondaryText} />
				</QPPressable>

				{tronBlocked && <TronControlWarning controllers={tronControllers} />}

				{/* Destino */}
				<Text style={[textStyles.h5, styles.label, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.send.toLabel')}</Text>
				<View style={[styles.field, fieldBox]}>
					<TextInput
						style={[styles.input, textStyles.h5, { color: theme.colors.primaryText, lineHeight: scaleType(theme, 22) }, monoFont(theme, textStyles.h5)]}
						// Dirección resaltada (6+6 en primary): SIEMPRE Text anidado, nunca `value`;
						// pasar de uno a otro a mitad de escribir movía el cursor en iOS
						onChangeText={setTo}
						placeholder={addressPlaceholder(asset.kind)}
						// Muy tenue (~40 %): es solo una pista de la forma, no compite con lo que se pega
						placeholderTextColor={hexToRgba(theme.colors.placeholder, 0.4)}
						autoCapitalize="none"
						autoCorrect={false}
						spellCheck={false}
						multiline
						scrollEnabled={false}
						// Una dirección no lleva saltos de línea: Intro cierra el teclado
						submitBehavior="blurAndSubmit"
						returnKeyType="done"
						testID="wallet-send-to"
					>
						<Text>{toParts ? <AddressSpans parts={toParts} color={theme.colors.primaryInk} /> : to}</Text>
					</TextInput>
					<View style={styles.fieldActions}>
						<Pressable onPress={paste} hitSlop={8} style={styles.fieldAction} accessibilityRole="button" accessibilityLabel={t('crypto.wallet.send.paste')}>
							<QPIcon name="paste" size={16} color={theme.colors.primaryInk} />
						</Pressable>
						<Pressable onPress={scan} hitSlop={8} style={styles.fieldAction} accessibilityRole="button" accessibilityLabel={t('crypto.wallet.send.scan')} testID="wallet-send-scan">
							<QPIcon name="qrcode" size={16} color={theme.colors.primaryInk} />
						</Pressable>
					</View>
				</View>
				<Text style={[textStyles.h6, styles.fieldError, { color: theme.colors.dangerText }]} testID="wallet-send-to-error">{toError ?? ' '}</Text>

				{/* Cantidad */}
				<View style={styles.amountHeader}>
					<Text style={[textStyles.h5, styles.label, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.send.amountLabel')}</Text>
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>
						{t('crypto.wallet.send.available', { amount: showBalance ? asset.amountLabel : '••••', symbol: asset.symbol })}
					</Text>
				</View>
				<View style={[styles.field, styles.amountField, fieldBox]}>
					<View style={styles.amountInput}>
						{/* Placeholder propio (no el nativo): iOS recorta `attributedPlaceholder` por
						    arriba con fuentes grandes. Mismo arreglo que QPAmountCard */}
						{!amount && <Text style={[styles.amountPlaceholder, amountTextStyle, { color: theme.colors.placeholder }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no">0</Text>}
						<TextInput
							style={[amountTextStyle, { color: theme.colors.primaryText, height: Math.ceil(theme.typography.fontSize.xxl * 1.5), paddingVertical: 0 }]}
							value={amount}
							onChangeText={onChangeAmount}
							onFocus={() => { amountFocused.current = true; revealAmountError() }}
							onBlur={() => { amountFocused.current = false }}
							keyboardType="decimal-pad"
							accessibilityLabel={t('crypto.wallet.send.amountLabel')}
							testID="wallet-send-amount"
						/>
					</View>
					{usdToggle ? (
						// La unidad ES el conmutador: tocar el tick alterna token ⇄ USD
						<Pressable onPress={toggleMode} hitSlop={8} style={[styles.unitToggle, { backgroundColor: tint(theme, 'primary'), borderRadius: theme.borderRadius.control }]} accessibilityRole="button" accessibilityLabel={t('crypto.wallet.send.switchUnit', { symbol: asset.symbol })} testID="wallet-send-toggle-unit">
							<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>{activeMode === 'usd' ? 'USD' : asset.symbol}</Text>
							<QPIcon name="arrows-up-down" size={12} color={theme.colors.primaryInk} />
						</Pressable>
					) : (
						<Text style={[textStyles.h4, { color: theme.colors.secondaryText }]}>{asset.symbol}</Text>
					)}
					<Pressable onPress={setMax} hitSlop={8} style={[styles.max, { backgroundColor: tint(theme, 'primary'), borderRadius: theme.borderRadius.control }]} accessibilityRole="button" testID="wallet-send-max">
						<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.xs }}>{t('crypto.wallet.send.max')}</Text>
					</Pressable>
				</View>
				<View style={styles.amountFooter}>
					<Text style={[textStyles.h6, { color: theme.colors.dangerText }]} testID="wallet-send-amount-error">{amountError ?? ' '}</Text>
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>
						{activeMode === 'usd'
							? `≈ ${amountUnits !== null && !amountError ? displayAmount(formatUnits(amountUnits, asset.decimals)) : '0'} ${asset.symbol}`
							: usd !== null ? `≈ ${formatUsd(usd)}` : ' '}
					</Text>
				</View>

			</ScrollView>

			{/* Fuera del scroll: siempre abajo, y sube con el teclado (KAV) */}
			<View style={styles.footer}>
				<QPButton title={tronBlocked ? t('crypto.wallet.tronControl.blocked') : t('crypto.wallet.send.continue')} onPress={goConfirm} disabled={!canContinue} testID="wallet-send-continue" />
			</View>
		</QPKeyboardAvoidingView>
	)
}

/** `AssetView.amount` ya viene normalizado por formatUnits: nunca lanza, pero el tipo de parseUnits sí. */
const parseUnitsSafe = (decimal: string, decimals: number): bigint => {
	try { return parseUnits(decimal, decimals) } catch { return 0n }
}

const styles = StyleSheet.create({
	pickerContent: { gap: 16, paddingBottom: 40 },
	pickerHead: { gap: 4 },
	pickerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	pickerInfo: { flex: 1 },
	scroll: { flex: 1 },
	content: { paddingTop: 4, paddingBottom: 16 },
	footer: { paddingTop: 8, paddingBottom: 24 },
	assetChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 16, alignSelf: 'center', marginBottom: 20 },
	label: { marginBottom: 8 },
	// Fila centrada: con una línea el texto queda a la altura de los iconos, y si la
	// dirección parte en dos los iconos siguen al centro del bloque
	field: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, minHeight: 52, gap: 6 },
	// Padding explícito: el TextInput multiline de iOS mete su propio inset arriba y
	// descuadra la primera línea; lineHeight fijo para que una o dos líneas midan lo esperado
	input: { flex: 1, paddingTop: 14, paddingBottom: 14, textAlignVertical: 'center' },
	fieldActions: { flexDirection: 'row', alignItems: 'center' },
	fieldAction: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
	fieldError: { minHeight: 18, marginTop: 4, marginBottom: 10 },
	amountHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
	amountField: { alignItems: 'center', paddingVertical: 10, paddingRight: 10 },
	amountInput: { flex: 1, minWidth: 60, justifyContent: 'center' },
	amountPlaceholder: { position: 'absolute', left: 0, right: 0 },
	max: { paddingHorizontal: 12, paddingVertical: 6, marginLeft: 4 },
	unitToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6 },
	amountFooter: { flexDirection: 'row', justifyContent: 'space-between', minHeight: 18, marginTop: 6 },
})

export default WalletSend
