import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { View, Text, StyleSheet, useWindowDimensions, Animated, Linking, Pressable } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../types/navigation'

// camera
import { useBarcodeScannerOutput } from 'react-native-vision-camera-barcode-scanner'
import { Camera, useCameraDevice, useCameraPermission } from 'react-native-vision-camera'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../theme/themeUtils'

// Icons
import QPIcon from '../../ui/particles/QPIcon'

// UI Components
import QPButton from '../../ui/particles/QPButton'
import { ROOT_BAR_SLOT } from '../../ui/QPRootBar'
import QPSwitch from '../../ui/particles/QPSwitch'
import QPQRCode from '../../ui/particles/QPQRCode'
import ProfileContainer from '../../ui/ProfileContainer'

// Auth Context
import { useAuth } from '../../auth/AuthContext'
import useMaxBrightness from '../../hooks/useMaxBrightness'
import useGlassHeaderButtons from '../../hooks/useGlassHeaderButtons'
import { supportsLiquidGlass } from '../../helpers/liquidGlass'

// Helpers
import { parseQRData } from '../../helpers'
import { wcConnectErrorKey } from '../crypto/wallet/walletconnect/WalletConnectHost'
import { connectWcUri } from '../crypto/wallet/walletconnect/wcStore'
import { scanErrorText, useScanDecision } from './useScanDecision'
import { toast } from 'sonner-native'
import { useAnimatedValue } from '../../hooks/useAnimatedValue'

// Routes
import { ROUTES } from '../../routes'

const CUTOUT_R = 22

// SVG path: full-screen rect with a rounded-rect hole (evenodd) — depende del
// tamaño vivo de la ventana (rotación/resize en tablets y plegables)
const buildScanLayout = (screenWidth: number, screenHeight: number) => {
	const scanAreaSize = Math.min(screenWidth * 0.8, 300)
	const cutoutX = (screenWidth - scanAreaSize) / 2
	const cutoutY = (screenHeight - scanAreaSize) / 2
	const overlayPath = [
		// Outer rect (clockwise)
		`M0,0 H${screenWidth} V${screenHeight} H0 Z`,
		// Inner rounded rect (counter-clockwise for evenodd cutout)
		`M${cutoutX + CUTOUT_R},${cutoutY}`,
		`H${cutoutX + scanAreaSize - CUTOUT_R}`,
		`Q${cutoutX + scanAreaSize},${cutoutY} ${cutoutX + scanAreaSize},${cutoutY + CUTOUT_R}`,
		`V${cutoutY + scanAreaSize - CUTOUT_R}`,
		`Q${cutoutX + scanAreaSize},${cutoutY + scanAreaSize} ${cutoutX + scanAreaSize - CUTOUT_R},${cutoutY + scanAreaSize}`,
		`H${cutoutX + CUTOUT_R}`,
		`Q${cutoutX},${cutoutY + scanAreaSize} ${cutoutX},${cutoutY + scanAreaSize - CUTOUT_R}`,
		`V${cutoutY + CUTOUT_R}`,
		`Q${cutoutX},${cutoutY} ${cutoutX + CUTOUT_R},${cutoutY}`,
		'Z',
	].join(' ')
	const qrSize = Math.min(screenWidth - 80, 240)
	return { scanAreaSize, cutoutX, cutoutY, overlayPath, qrSize }
}

// Top bar layout

/**
 * QR scanner and personal payment QR, toggleable in one screen (Vision Camera 5 +
 * vision-camera-barcode-scanner).
 * Accepts `route.params.view` ("scan" | "show") to choose the initial mode.
 * Scanned codes go first through `scanDecision` (the «smart QR» shared with iOS:
 * WalletConnect, Lightning and on-chain addresses of any wallet network, which open
 * WalletSend with the destination filled). With a session, the rest goes through
 * `parseQRData`: pay invoices replace to the Pay sheet,
 * payme user codes go to Send, and payme codes with an amount jump straight to
 * SendConfirm. Scanning locks via ref after each hit and re-arms after 2s to
 * avoid rapid-fire duplicates. The "show" mode renders qvapay.com/payme/{username}.
 */
const Scan = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'Scan'>) => {

	// User
	const { user, isAuthenticated } = useAuth()
	const decide = useScanDecision({ returnTo: route.params?.returnTo, assetId: route.params?.assetId, account: isAuthenticated })

	// Idioma activo
	const { t } = useTranslation()

	// Layout dependiente del tamaño vivo de la ventana
	const { width: screenWidth, height: screenHeight } = useWindowDimensions()
	const { scanAreaSize, cutoutX, cutoutY, overlayPath, qrSize } = useMemo(
		() => buildScanLayout(screenWidth, screenHeight),
		[screenWidth, screenHeight]
	)

	// Context
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const insets = useSafeAreaInsets()
	const containerStyles = useContainerStyles(theme)

	// Camera
	const device = useCameraDevice('back')
	const { hasPermission, requestPermission } = useCameraPermission()

	// State
	// «Mi QR» es el cobro de la CUENTA QvaPay (payme/<usuario>): sin sesión no hay cuenta que
	// cobrar (salía un payme vacío), y desde Enviar de la wallet non-custodial lo que se busca es
	// un destino (dirección on-chain o factura), no el saldo custodiado. En esos casos la pantalla solo escanea
	const canShowMyQr = isAuthenticated && !!user && !route.params?.returnTo
	const initialMode = canShowMyQr ? route.params?.view || 'scan' : 'scan'
	const [isScanning, setIsScanning] = useState(initialMode === 'scan')
	const [isTorchEnabled, setIsTorchEnabled] = useState(false)
	// La linterna solo se toca si el usuario la ha encendido alguna vez: mandar «apagada» a una
	// cámara que aún no está activa (o que se acaba de parar tras leer un QR) lanza en Android
	const [torchUsed, setTorchUsed] = useState(false)
	const toggleTorch = useCallback(() => {
		setTorchUsed(true)
		setIsTorchEnabled(prev => !prev)
	}, [])
	const [viewMode, setViewMode] = useState(initialMode) // 'scan' | 'show'

	// Brillo al máximo solo mientras se enseña el QR propio (no al escanear)
	useMaxBrightness(viewMode === 'show')


	// Ref to avoid stale closure in onCodeScanned callback
	const isScanningRef = useRef(initialMode === 'scan')

	// Animation
	const scanLineAnimation = useAnimatedValue(0)

	// Start scanning animation (stable identity so the effect below can depend on it)
	const startScanAnimation = useCallback(() => {
		Animated.loop(
			Animated.sequence([
				Animated.timing(scanLineAnimation, { toValue: 1, duration: 2000, useNativeDriver: true }),
				Animated.timing(scanLineAnimation, { toValue: 0, duration: 2000, useNativeDriver: true })
			])
		).start()
	}, [scanLineAnimation])

	// Request permission
	useEffect(() => {
		requestPermission()
	}, [requestPermission])

	// Start scanning animation — runs on mount when opened in scan mode and whenever
	// scanning resumes (after a scan, or via the mode toggle).
	useEffect(() => {
		if (isScanning) { startScanAnimation() }
	}, [isScanning, startScanAnimation])

	// Toggle camera based on mode — all setters at the call site so React batches one render
	const handleViewModeChange = (side: 'left' | 'right' | null) => {
		// Es un modo, no un filtro: volver a tocar el lado activo (QPSwitch responde null) no hace nada
		if (!side) return
		const mode = side === 'left' ? 'scan' : 'show'
		const scanning = mode === 'scan'
		isScanningRef.current = scanning
		setViewMode(mode)
		setIsScanning(scanning)
		if (!scanning) { setIsTorchEnabled(false) }
	}

	// iOS 26+: cerrar y la linterna son botones nativos de la barra (liquid glass) y el
	// selector Escanear / Mi QR va DENTRO de ella, como item `custom` junto a cerrar. Encima
	// de la barra transparente se veía pero no recibía toques. Ancho: lo que deja la barra
	// con cerrar + linterna (margen 20 a cada lado, 44 + 12 por botón y 8 de holgura), o
	// iOS 27 descarta el grupo entero
	const glassSwitchWidth = Math.max(150, Math.min(240, screenWidth - 40 - 2 * 56 - 8))
	useGlassHeaderButtons(navigation, {
		left: [{ label: t('common.actions.close'), sfSymbol: 'xmark', onPress: () => navigation.goBack() }],
		right: [viewMode === 'scan' && {
			label: t('navigation.headerItems.flashlight'),
			sfSymbol: isTorchEnabled ? 'flashlight.on.fill' : 'flashlight.off.fill',
			onPress: toggleTorch,
		}],
		leftCustom: canShowMyQr ? {
			key: `${viewMode}|${glassSwitchWidth}|${t('misc.scan.modeSwitch.scan')}`,
			element: (
				<QPSwitch
					value={viewMode === 'scan' ? 'left' : 'right'}
					onChange={handleViewModeChange}
					leftText={t('misc.scan.modeSwitch.scan')}
					rightText={t('misc.scan.modeSwitch.myQr')}
					leftColor={theme.colors.primary}
					rightColor={theme.colors.primary}
					bare
					style={{ width: glassSwitchWidth, height: 44 }}
				/>
			),
		} : null,
	})

	// Handle barcode scanned
	const handleBarcodeScanned = (data: unknown) => {

		if (!data || !isScanningRef.current) return

		// Lock immediately via ref (sync) to prevent rapid-fire duplicates
		isScanningRef.current = false
		setIsScanning(false)

		const rescanSoon = () => setTimeout(() => {
			isScanningRef.current = true
			setIsScanning(true)
		}, 2000)

		// El «QR inteligente» (`scanDecision`, el mismo que en iOS): WalletConnect, Lightning y las
		// direcciones de cualquier red de la wallet, con o sin sesión. Lo que es de la cuenta (QR de
		// cobro y de pago, facturas pagadas desde el saldo) sigue abajo
		const decision = decide(data)
		switch (decision.kind) {
			case 'walletconnect':
				// Si empareja, se sale del escáner y la pantalla de conectar se abre sola (WalletConnectHost)
				connectWcUri(decision.uri).then(result => {
					if (result === 'ok') { navigation.goBack(); return }
					toast.error(t(wcConnectErrorKey(result)))
					rescanSoon()
				})
				return
			// `popTo` y no `navigate`, que apilaría otra copia de la pantalla. Desde Enviar vuelve a
			// ella fusionando los params; desde la cabecera, la abre en el lugar del escáner
			case 'lightning':
				navigation.popTo(ROUTES.WALLET_LIGHTNING_SEND, { input: decision.input })
				return
			case 'send':
				navigation.popTo(ROUTES.WALLET_SEND, decision.params, { merge: true })
				return
			case 'error':
				toast.error(scanErrorText(t, decision))
				rescanSoon()
				return
			case 'ignore':
				rescanSoon()
				return
			case 'account':
				break
		}

		const parsedData = parseQRData(data)

		if (parsedData?.type === 'pay' && parsedData?.uuid) {
			navigation.replace(ROUTES.PAY_SCREEN, { uuid: parsedData.uuid })
		} else if (parsedData?.type === 'payme') {
			if (parsedData?.username && !parsedData?.amount) {
				navigation.navigate(ROUTES.SEND, { user_uuid: parsedData.username })
			} else if (parsedData?.uuid && !parsedData?.amount) {
				navigation.navigate(ROUTES.SEND, { user_uuid: parsedData.uuid })
			} else if (parsedData?.username && parsedData?.amount) {
				navigation.navigate(ROUTES.SEND_CONFIRM, { user_uuid: parsedData.username, send_amount: parsedData.amount })
			} else if (parsedData?.uuid && parsedData?.amount) {
				navigation.navigate(ROUTES.SEND_CONFIRM, { user_uuid: parsedData.uuid, send_amount: parsedData.amount })
			}
		} else if (parsedData?.type === 'lightning') {
			// Factura/destino Lightning → extracción BTCLN con el destino prellenado
			navigation.replace(ROUTES.WITHDRAW, {
				preselectedCoin: 'BTCLN',
				lnInvoice: parsedData.invoice,
				// `amountSats` es `number | null` (factura sin importe) pero el param de
				// Withdraw solo declara `number | string`: el null se sigue mandando tal
				// cual (runtime intacto), con cast local — mismatch reportado
				lnAmountSats: parsedData.amountSats as number | undefined,
			})
		} else {
			toast.error(t('misc.scan.notRecognized'))
		}

		// Re-enable scanning after a short delay (allows navigation to complete)
		setTimeout(() => {
			isScanningRef.current = true
			setIsScanning(true)
		}, 2000)
	}

	// Barcode scanner output (VisionCamera 5 — scanning moved to the barcode-scanner package)
	// Uses ref to avoid stale closure issues
	const scannerOutput = useBarcodeScannerOutput({
		barcodeFormats: ['qr-code', 'ean-13'],
		onBarcodeScanned: (barcodes) => {
			if (barcodes.length > 0 && isScanningRef.current) {
				handleBarcodeScanned(barcodes[0].rawValue ?? barcodes[0].displayValue)
			}
		},
		onError: () => { /* barcode scan error */ },
	})

	// QR URL
	const qrUrl = user?.username ? `https://www.qvapay.com/payme/${user.username}` : `https://www.qvapay.com/payme/${user?.uuid || ''}`

	// Check if has permission (only when scanning)
	if (viewMode === 'scan' && !hasPermission) {
		return (
			<View style={[containerStyles.container, containerStyles.center]}>
				<Text style={textStyles.h4}>{t('misc.scan.permission.title')}</Text>
				<Text style={[textStyles.caption, { textAlign: 'center', marginTop: 10 }]}>{t('misc.scan.permission.body')}</Text>
				<QPButton
					title={t('misc.scan.permission.settings')}
					onPress={() => Linking.openSettings()}
					style={{ marginTop: 20, backgroundColor: 'transparent' }}
					textStyle={{ color: theme.colors.almostWhite }}
					icon="gear"
					iconColor="white"
				/>
			</View>
		)
	}

	// Unified layout — top bar always in the same position
	return (
		<View style={[containerStyles.container]}>

			{/* === CONTENT LAYER === */}
			{viewMode === 'scan' ? (
				<>
					{/* Camera View */}
					{device && (
						<Camera
							style={StyleSheet.absoluteFill}
							device={device}
							isActive={isScanning}
							outputs={[scannerOutput]}
							// Vision Camera 5 (`torch` de la v4 ya no existe y la linterna no
							// encendía). Sin linterna, `setTorchMode('on')` lanza: no se pide. Con la
							// cámara parada, o sin haberla encendido nunca, no se manda nada
							torchMode={isScanning && torchUsed ? (isTorchEnabled && device.hasTorch ? 'on' : 'off') : undefined}
						/>
					)}

					{/* Dark overlay with rounded cutout */}
					<Svg width={screenWidth} height={screenHeight} style={StyleSheet.absoluteFill}>
						<Path d={overlayPath} fill="rgba(0,0,0,0.8)" fillRule="evenodd" />
					</Svg>

					{/* Corner brackets + scan line */}
					<View style={[styles.scanFrame, { top: cutoutY, left: cutoutX, width: scanAreaSize, height: scanAreaSize }]}>
						<View style={[styles.corner, styles.topLeft]} />
						<View style={[styles.corner, styles.topRight]} />
						<View style={[styles.corner, styles.bottomLeft]} />
						<View style={[styles.corner, styles.bottomRight]} />
						{isScanning && (<Animated.View style={[styles.scanLine, { transform: [{ translateY: scanLineAnimation.interpolate({ inputRange: [0, 1], outputRange: [16, scanAreaSize - 16], }) }] }]} />)}
					</View>

					{/* Instructions */}
					<View style={styles.instructionsContainer}>
						<Text style={[textStyles.h5, { color: 'white', textAlign: 'center' }]}>{t('misc.scan.instructions.title')}</Text>
						<Text style={[textStyles.caption, { color: 'rgba(255,255,255,0.7)', textAlign: 'center', marginTop: 5 }]}>{t('misc.scan.instructions.subtitle')}</Text>
					</View>
				</>
			) : (
				<View style={[styles.scrollView, { paddingHorizontal: theme.spacing.md }]}>
					{/* Profile + Stats (cover extends behind top controls) */}
					<ProfileContainer user={user || {}} />

					{/* QR Code — centered in remaining space */}
					<View style={styles.qrSection}>
						<QPQRCode data={qrUrl} size={qrSize} level="H" />
						<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, textAlign: 'center', marginTop: 12 }]}>
							{user?.username ? `qvapay.com/payme/${user.username}` : `qvapay.com/payme/${user?.uuid}`}
						</Text>
					</View>
				</View>
			)}

			{/* === TOP BAR (fuera de iOS 26+; ahí la ponen los items nativos de arriba) === */}
			{supportsLiquidGlass ? null : <View style={[styles.topControls, { top: insets.top }]}>
				<Pressable
					onPress={() => navigation.goBack()}
					style={[styles.topButton, viewMode === 'show' && { backgroundColor: theme.colors.surface, borderColor: theme.colors.line }]}
					hitSlop={10}
				>
					<QPIcon name="arrow-left" size={20} color={viewMode === 'scan' ? 'white' : theme.colors.primaryText} />
				</Pressable>
				<View style={styles.topSwitchWrapper}>
					{canShowMyQr && <QPSwitch
						value={viewMode === 'scan' ? 'left' : 'right'}
						onChange={handleViewModeChange}
						leftText={t('misc.scan.modeSwitch.scan')}
						rightText={t('misc.scan.modeSwitch.myQr')}
						leftColor={theme.colors.primary}
						rightColor={theme.colors.primary}
					/>}
				</View>
				{viewMode === 'scan' ? (
					<Pressable onPress={toggleTorch} style={styles.topButton} hitSlop={10}>
						<QPIcon name="lightbulb" size={20} color={'white'} />
					</Pressable>
				) : (<View style={{ width: ROOT_BAR_SLOT }} />)}
			</View>}

		</View>
	)
}

const styles = StyleSheet.create({
	scrollView: {
		flex: 1,
	},
	// Scan mode
	topControls: {
		position: 'absolute',
		left: 16,
		right: 16,
		flexDirection: 'row',
		justifyContent: 'space-between',
		alignItems: 'center',
	},
	topButton: {
		width: ROOT_BAR_SLOT,
		height: ROOT_BAR_SLOT,
		borderRadius: 12,
		borderCurve: 'continuous',
		backgroundColor: 'rgba(0,0,0,0.4)',
		justifyContent: 'center',
		alignItems: 'center',
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.2)',
	},
	topSwitchWrapper: {
		flex: 1,
		marginHorizontal: 12,
	},
	scanFrame: {
		position: 'absolute',
	},
	corner: {
		position: 'absolute',
		width: 56,
		height: 56,
		borderColor: '#6759EF',
		borderWidth: 4,
	},
	topLeft: {
		top: -2,
		left: -2,
		borderRightWidth: 0,
		borderBottomWidth: 0,
		borderTopLeftRadius: 22,
	},
	topRight: {
		top: -2,
		right: -2,
		borderLeftWidth: 0,
		borderBottomWidth: 0,
		borderTopRightRadius: 22,
	},
	bottomLeft: {
		bottom: -2,
		left: -2,
		borderRightWidth: 0,
		borderTopWidth: 0,
		borderBottomLeftRadius: 22,
	},
	bottomRight: {
		bottom: -2,
		right: -2,
		borderLeftWidth: 0,
		borderTopWidth: 0,
		borderBottomRightRadius: 22,
	},
	scanLine: {
		position: 'absolute',
		left: 10,
		right: 10,
		height: 2,
		backgroundColor: '#6759EF',
		opacity: 0.6,
	},
	instructionsContainer: {
		position: 'absolute',
		bottom: 100,
		left: 20,
		right: 20,
	},
	// Show QR mode
	qrSection: {
		flex: 1,
		alignItems: 'center',
		justifyContent: 'center',
	},
})

export default Scan
