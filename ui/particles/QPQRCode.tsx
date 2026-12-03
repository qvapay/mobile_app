import { StyleSheet, View } from 'react-native'
import type { ComponentProps, ComponentType } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import QRCodeStyled from 'react-native-qrcode-styled'

import { useTheme } from '../../theme/ThemeContext'
import QPPressable from './QPPressable'

/**
 * `react-native-qrcode-styled` tipa mal dos cosas: `errorCorrectionLevel`/`backgroundColor` vienen
 * de `qrcode` (sin tipos) y `pieceSize` lo deriva él de `size` y `padding`. Se ensancha UNA vez aquí.
 */
const QRCode = QRCodeStyled as ComponentType<ComponentProps<typeof QRCodeStyled> & { errorCorrectionLevel?: string, backgroundColor?: string }>

/** Esquina de los ojos del QR: forma del código, no un radio de la interfaz. */
const EYE_RADIUS = 2

type QPQRCodeProps = {
	data: string | null | undefined
	/** Lado del código en px (sin el marco). */
	size: number
	/** Color de los ojos (por defecto el de marca; Lightning usa el naranja de sats). */
	eyeColor?: string
	/** `H` aguanta un logo encima o una pantalla rayada; `M` da módulos más grandes. */
	level?: 'L' | 'M' | 'Q' | 'H'
	/** Toque en el código (copiar el dato). */
	onPress?: () => void
	accessibilityLabel?: string
	style?: StyleProp<ViewStyle>
	testID?: string
}

/**
 * EL QR de la app: módulos negros pegados con esquinas cortadas, ojos del color de marca, sobre
 * una tarjeta BLANCA de radio 12 en los dos modos (un lector necesita contraste real; en oscuro
 * el blanco es el marco). Sin sombra.
 */
const QPQRCode = ({ data, size, eyeColor, level = 'M', onPress, accessibilityLabel, style, testID }: QPQRCodeProps) => {
	const { theme } = useTheme()
	const card = [styles.card, { borderRadius: theme.borderRadius.card, borderColor: theme.isDark ? 'transparent' : theme.colors.line }, style]
	const code = (
		<QRCode
			data={data ?? ''}
			size={size}
			padding={8}
			isPiecesGlued
			pieceBorderRadius={2}
			pieceCornerType="cut"
			errorCorrectionLevel={level}
			backgroundColor="#FFFFFF"
			color="#000000"
			style={styles.inner}
			outerEyesOptions={{ borderRadius: EYE_RADIUS, color: eyeColor ?? theme.colors.primary }}
		/>
	)
	if (onPress) {
		return <QPPressable variant="opacity" onPress={onPress} style={card} accessibilityRole="button" accessibilityLabel={accessibilityLabel} testID={testID}>{code}</QPPressable>
	}
	return <View style={card} testID={testID} accessibilityLabel={accessibilityLabel}>{code}</View>
}

const styles = StyleSheet.create({
	card: { backgroundColor: '#FFFFFF', padding: 8, borderWidth: 1, alignSelf: 'center', overflow: 'hidden' },
	inner: { backgroundColor: '#FFFFFF' },
})

export default QPQRCode
