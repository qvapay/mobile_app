import { useCallback, useEffect, useRef } from 'react'
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Camera, isScannedCode, useCameraDevice, useCameraPermission, useObjectOutput } from 'react-native-vision-camera'
import type { ScannedObject, ScannedObjectType } from 'react-native-vision-camera'
import { useIsFocused } from '@react-navigation/native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { toast } from 'sonner-native'
import { useQueryClient } from '@tanstack/react-query'

import { ROUTES } from '../../routes'
import type { RootStackParamList } from '../../types/navigation'
import { useTheme } from '../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../theme/themeUtils'
import { parseAddressQR } from '../../helpers'
import { parseWalletConnectLink } from '../../wallet/walletconnect/links'
import { parseLightningInput } from '../../wallet/lightning/lnInput'
import { useWallet } from '../../wallet/WalletContext'
import { hasLightningAddress } from '../crypto/wallet/lightning/lightningQueries'
import { wcConnectErrorKey } from '../crypto/wallet/walletconnect/WalletConnectHost'
import { connectWcUri } from '../crypto/wallet/walletconnect/wcStore'
import { supportsLiquidGlass } from '../../helpers/liquidGlass'
import useGlassHeaderButtons from '../../hooks/useGlassHeaderButtons'
import QPButton from '../../ui/particles/QPButton'
import QPIcon from '../../ui/particles/QPIcon'

/** Identidad estable: `useObjectOutput` recrea la salida si cambia. */
const QR: ScannedObjectType[] = ['qr']
/** Tras un QR que no vale, lo que se espera antes de volver a leer (y a avisar). */
const RESCAN_MS = 2000

/**
 * Escáner de la edición sin cuenta: la dirección a la que se va a enviar (abierto desde
 * Enviar), el destino de un pago Lightning (abierto desde Pagar) o, desde la cabecera, el QR
 * de una dApp o una factura Lightning si la wallet tiene su dirección. Usa el lector de QR del
 * propio iOS (AVFoundation), sin el SDK de Google.
 */
const Scan = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'Scan'>) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const insets = useSafeAreaInsets()
	const { width } = useWindowDimensions()
	const frame = Math.min(width * 0.8, 300)

	const isFocused = useIsFocused()
	const device = useCameraDevice('back')
	const { hasPermission, requestPermission } = useCameraPermission()
	useEffect(() => { requestPermission() }, [requestPermission])

	useGlassHeaderButtons(navigation, {
		left: [{ label: t('common.actions.close'), sfSymbol: 'xmark', onPress: () => navigation.goBack() }],
		right: [],
	})

	const lockedRef = useRef(false)
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
	useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current) }, [])

	const { addresses } = useWallet()
	const queryClient = useQueryClient()
	const evm = addresses?.evm
	const assetId = route.params?.assetId
	const fromSend = route.params?.returnTo === 'WalletSend'
	const fromLightning = route.params?.returnTo === 'WalletLightningSend'
	const onObjectsScanned = useCallback((objects: ScannedObject[]) => {
		if (lockedRef.current) return
		const value = objects.filter(isScannedCode).find(code => !!code.value)?.value
		if (!value) return
		lockedRef.current = true
		const rescanSoon = () => { timerRef.current = setTimeout(() => { lockedRef.current = false }, RESCAN_MS) }
		// Desde Pagar de Lightning solo vale un destino Lightning. `popTo` y no `navigate`, que
		// apilaría otra copia de la pantalla
		if (fromLightning) {
			const lightning = parseLightningInput(value, { source: 'scan' })
			if (lightning) { navigation.popTo(ROUTES.WALLET_LIGHTNING_SEND, { input: lightning.value }); return }
			toast.error(t('misc.scan.notLightning'))
			rescanSoon()
			return
		}
		const link = fromSend ? null : parseWalletConnectLink(value.trim())
		if (link) {
			if (link.kind !== 'pair') { rescanSoon(); return }
			// Si empareja, la pantalla de conectar se abre sola (WalletConnectHost)
			connectWcUri(link.uri).then(result => {
				if (result === 'ok') { navigation.goBack(); return }
				toast.error(t(wcConnectErrorKey(result)))
				rescanSoon()
			})
			return
		}
		// Una factura Lightning desde la cabecera: se paga desde el saldo Lightning de la wallet
		const lightning = !fromSend && hasLightningAddress(queryClient, evm) ? parseLightningInput(value, { source: 'scan' }) : null
		if (lightning) { navigation.popTo(ROUTES.WALLET_LIGHTNING_SEND, { input: lightning.value }); return }
		const parsed = parseAddressQR(value.trim())
		if (parsed && fromSend) {
			// Vuelve a WalletSend (ya en el stack) fusionando los params
			navigation.popTo(ROUTES.WALLET_SEND, { assetId, address: parsed.address }, { merge: true })
			return
		}
		toast.error(t(fromSend ? 'misc.scan.notAnAddress' : parsed ? 'misc.scan.addressHint' : 'misc.scan.notRecognized'))
		rescanSoon()
	}, [navigation, assetId, fromSend, fromLightning, queryClient, evm, t])
	const output = useObjectOutput({ types: QR, onObjectsScanned })

	if (!hasPermission) {
		return (
			<View style={[containerStyles.container, containerStyles.center, styles.permission]}>
				<Text style={textStyles.h4}>{t('misc.scan.permission.title')}</Text>
				<Text style={[textStyles.caption, styles.centered]}>{t('misc.scan.permission.body')}</Text>
				<QPButton title={t('misc.scan.permission.settings')} icon="gear" variant="secondary" onPress={() => Linking.openSettings()} />
			</View>
		)
	}

	return (
		<View style={styles.screen}>
			{device && <Camera style={StyleSheet.absoluteFill} device={device} isActive={isFocused} outputs={[output]} />}
			<View style={styles.center} pointerEvents="none">
				<View style={[styles.frame, { width: frame, height: frame, borderColor: theme.colors.primary, borderRadius: theme.borderRadius.modal }]} />
				<Text style={[textStyles.h5, styles.hint]}>{t('misc.scan.instructions.title')}</Text>
			</View>
			{!supportsLiquidGlass && (
				<Pressable onPress={() => navigation.goBack()} style={[styles.close, { top: insets.top }]} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('common.actions.close')}>
					<QPIcon name="xmark" size={22} color="#FFFFFF" />
				</Pressable>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: '#000000' },
	permission: { gap: 16, paddingHorizontal: 24 },
	centered: { textAlign: 'center' },
	center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24 },
	frame: { borderWidth: 3, borderCurve: 'continuous' },
	hint: { color: '#FFFFFF', textAlign: 'center', paddingHorizontal: 32 },
	close: { position: 'absolute', left: 16, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
})

export default Scan
