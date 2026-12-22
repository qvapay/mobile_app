import { StyleSheet, Text, useWindowDimensions } from 'react-native'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'

// UI
import QPPressable from '../../../../ui/particles/QPPressable'
import QPQRCode from '../../../../ui/particles/QPQRCode'

// Helpers
import { copyTextToClipboard } from '../../../../helpers'

// Tipos
import type { LightningAddress } from '../../../../types/domain'

import { SATS_COLOR } from './satsColor'

export { SATS_COLOR }

type Props = {
	/** De la cuenta o de la wallet: solo hacen falta `address` (`name@dominio`) y `qr`. */
	address: Pick<LightningAddress, 'address' | 'qr'>
	/** Texto bajo la dirección (p. ej. «Toca para copiar»). */
	hint?: string
	/** Ancho máximo del QR (por defecto, el ancho de pantalla menos márgenes, tope 240). */
	maxSize?: number
}

/**
 * QR de la Lightning Address (`address.qr` = `lightning:LNURL…`, lo que entienden
 * todas las wallets) con la dirección en grande debajo. Tocar el QR o la
 * dirección copia `name@dominio`, que es lo que se comparte de persona a persona;
 * la LNURL solo viaja dentro del QR.
 */
const LnQrCard = ({ address, hint, maxSize }: Props) => {

	const { theme } = useTheme()
	const { width } = useWindowDimensions()
	const qrSize = Math.min(width - 120, maxSize ?? 240)

	const copy = () => copyTextToClipboard(address.address)

	return (
		<QPPressable onPress={copy} style={styles.wrap} accessibilityRole="button" accessibilityLabel={address.address}>
			{/* Ojos en el naranja de sats: es el QR de Lightning */}
			<QPQRCode data={address.qr} size={qrSize} eyeColor={SATS_COLOR} />
			<Text
				selectable
				numberOfLines={1}
				adjustsFontSizeToFit
				style={[styles.address, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.monoMedium, fontSize: theme.typography.fontSize.lg }]}
			>
				{address.address}
			</Text>
			{!!hint && (
				<Text style={{ color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs, textAlign: 'center' }}>
					{hint}
				</Text>
			)}
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	wrap: { alignItems: 'center', gap: 12 },
	address: { textAlign: 'center', paddingHorizontal: 12, letterSpacing: 0.2 },
})

export default LnQrCard
