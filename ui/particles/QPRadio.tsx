import { StyleSheet, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import { useTheme } from '../../theme/ThemeContext'

type QPRadioProps = {
	selected: boolean
	/** Lado del círculo en pt (por defecto 20, el de una fila). */
	size?: number
	style?: StyleProp<ViewStyle>
	testID?: string
}

/**
 * Marca de opción única (radio de la web): anillo `lineStrong` en reposo; elegido, anillo de
 * marca con el punto dentro. Presentacional, como `QPCheckbox`: la FILA lleva el toque y
 * `accessibilityRole="radio"` + `accessibilityState={{ checked }}`. No es un icono: Lineicons
 * no trae el círculo vacío y un radio no se dibuja con glifos.
 */
const QPRadio = ({ selected, size = 20, style, testID }: QPRadioProps) => {
	const { theme } = useTheme()
	const dot = Math.round(size / 2)
	return (
		<View
			testID={testID}
			style={[
				styles.ring,
				{ width: size, height: size, borderRadius: size / 2, borderColor: selected ? theme.colors.primary : theme.colors.lineStrong },
				style,
			]}
		>
			{selected ? <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: theme.colors.primary }} /> : null}
		</View>
	)
}

const styles = StyleSheet.create({
	ring: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
})

export default QPRadio
