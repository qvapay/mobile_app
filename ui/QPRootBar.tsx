import type { ReactNode } from 'react'
import { Image, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme/ThemeContext'
import QPIcon from './particles/QPIcon'
import type { IconName } from './icons/map'
import QPPressable from './particles/QPPressable'

/** Lado del hueco de cada botón: el de los botones nativos de la barra de iOS 26+. */
export const ROOT_BAR_SLOT = 44

type BarButtonProps = { icon: IconName, label: string, onPress: () => void, testID?: string }

/** Botón de icono de la cabecera, centrado en su hueco de 44 pt. */
export const QPRootBarButton = ({ icon, label, onPress, testID }: BarButtonProps) => {
	const { theme } = useTheme()
	return (
		<QPPressable onPress={onPress} testID={testID} style={styles.slot} accessibilityRole="button" accessibilityLabel={label}>
			<QPIcon name={icon} size={22} color={theme.colors.primaryText} />
		</QPPressable>
	)
}

type Props = {
	/** Con él, el logo es un botón (el menú de la wallet y la cuenta). */
	onLogoPress?: () => void
	logoLabel?: string
	logoTestID?: string
	/** Elemento centrado respecto a la PANTALLA, haya los botones que haya a los lados. */
	center?: ReactNode
	/** Acciones de la derecha (`QPRootBarButton`, un enlace…). */
	children?: ReactNode
}

/**
 * Cabecera de una pantalla raíz sin barra nativa: el logo y sus acciones. Tiene la geometría
 * de la barra nativa (44 pt de alto desde el área segura, botones de 44 centrados a 38 pt del
 * borde), para que nada salte al abrir una pantalla que sí la lleva, como el escáner. Va
 * dentro de un contenedor con `spacing.md` a los lados y el área segura arriba.
 */
const QPRootBar = ({ onLogoPress, logoLabel, logoTestID, center, children }: Props) => {
	const { theme } = useTheme()
	const source = theme.isDark ? require('../assets/images/ui/qvapay-logo-white.png') : require('../assets/images/ui/logo-qvapay.png')
	const logo = <Image source={source} style={styles.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
	return (
		<View style={styles.bar}>
			{/* Antes que los botones: si se tocaran, mandan ellos */}
			{!!center && <View style={styles.center} pointerEvents="box-none">{center}</View>}
			{onLogoPress
				? <QPPressable onPress={onLogoPress} testID={logoTestID} style={styles.slot} accessibilityRole="button" accessibilityLabel={logoLabel}>{logo}</QPPressable>
				: <View style={styles.slot}>{logo}</View>}
			<View style={styles.right}>{children}</View>
		</View>
	)
}

const styles = StyleSheet.create({
	bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: ROOT_BAR_SLOT, marginBottom: 8 },
	center: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
	slot: { width: ROOT_BAR_SLOT, height: ROOT_BAR_SLOT, alignItems: 'center', justifyContent: 'center' },
	logo: { width: 32, height: 32 },
	right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
})

export default QPRootBar
