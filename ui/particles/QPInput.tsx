import { useState } from 'react'
import type { Ref } from 'react'
import { StyleSheet, View, TextInput, Pressable, Text, type TextInputInstance } from 'react-native'
import type { TextInputProps, TextStyle } from 'react-native'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { useFieldFill } from '../SurfaceContext'

import { splitAddress } from '../../helpers/addressHighlight'
import { AddressSpans } from './QPAddress'

// Icons
import QPIcon from './QPIcon'
import type { IconName } from './QPIcon'


type QPInputProps = TextInputProps & {
	ref?: Ref<TextInputInstance>
	prelabel?: string
	prefixIconName?: IconName
	suffixIconName?: IconName
	/** Texto fijo pegado al final del campo, a la altura del texto tecleado (p. ej. `@qvpay.me`); con `textAlign="right"` el texto se lee seguido. */
	suffixText?: string
	/** Campo de dirección de wallet: resalta sus extremos y apaga autocorrección/mayúsculas. */
	highlightAddress?: boolean
}

/**
 * Themed text input with optional prelabel and prefix/suffix icons.
 * Passing `suffixIconName` as 'eye'/'eye-slash' turns the suffix into a password
 * visibility toggle that flips `secureTextEntry`. The fill comes from the host
 * (`useFieldFill`: surface on a page, background inside a surface card/modal — the
 * sunken-well rule of `ui/SurfaceContext`). The border is a constant 1pt so focusing
 * never shifts layout: primary while focused (both modes), transparent at rest in
 * dark (house style: no borders on dark surfaces), `border` at rest in light.
 * React 19: `ref` arrives as a regular prop and is forwarded straight to the
 * TextInput (no forwardRef). All unrecognized props pass through to the TextInput.
 *
 * @param props
 * @param [props.prelabel] - Small muted label rendered above the field.
 * @param [props.prefixIconName] - Icon on the left.
 * @param [props.suffixIconName] - Icon on the right ('eye' enables the toggle).
 * @param [props.highlightAddress] - Wallet-address field: the first/last 6 chars of a
 *   typed or pasted address render in the primary color (Text children instead of `value`).
 */
const QPInput = ({ ref, highlightAddress, ...props }: QPInputProps) => {

	const { multiline, prelabel } = props
	// Cast al caso objeto: los reads de radios de abajo solo aplican cuando
	// `style` es un objeto plano (con array serían undefined, igual que en runtime)
	const style = props.style as TextStyle | undefined
	const hasPrefix = !!props.prefixIconName
	const hasSuffix = !!props.suffixIconName
	const hasSuffixText = !!props.suffixText

	// Ocultar/mostrar es estado PROPIO del campo: se toma de la prop una sola vez
	const [isSecure, setIsSecure] = useState(props.secureTextEntry)
	// Anillo de foco: el borde SIEMPRE mide 1 (cambiar el ancho al enfocar movería el layout)
	const [focused, setFocused] = useState(false)
	// El icono del ojo se DERIVA de isSecure (antes era un segundo estado que se
	// actualizaba con el isSecure viejo y quedaba un toque desfasado). Cualquier otro
	// sufijo se lee de la prop en cada render, así sigue sus cambios
	// El ojo es SIEMPRE el ojo (Lineicons no trae el tachado): el estado lo dice el color, de
	// marca con la contraseña a la vista
	const isEyeToggle = props.suffixIconName === 'eye' || props.suffixIconName === 'eye-slash'
	const suffixIconName = isEyeToggle ? 'eye' : props.suffixIconName

	// Theme variables, dark and light modes
	const { theme } = useTheme()
	const fill = useFieldFill()
	const borderColor = focused ? theme.colors.primary : theme.isDark ? 'transparent' : theme.colors.lineStrong

	// Dirección resaltada: el TextInput acepta Text anidado en lugar de `value`.
	// Un campo de dirección va SIEMPRE por children (resaltado o no): cambiar de
	// `value` a children a mitad de escribir movía el cursor en iOS
	const addressParts = highlightAddress ? splitAddress(props.value) : null

	// Icon style

	// Change the TextInput between password and text
	const handleSuffixPress = () => {
		if (isEyeToggle) { setIsSecure(secure => !secure) }
	}

	return (
		<View>

			{prelabel && (<Text style={[styles.label, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.sm, fontFamily: theme.typography.fontFamily.regular }]}>{prelabel}</Text>)}

			<View style={[styles.container, { backgroundColor: fill, borderColor }, style]}>

				{hasPrefix && (
					<View style={[
						styles.prefixContainer,
						style?.borderTopLeftRadius !== undefined && { borderTopLeftRadius: style.borderTopLeftRadius },
						style?.borderBottomLeftRadius !== undefined && { borderBottomLeftRadius: style.borderBottomLeftRadius }
					]}>
						<QPIcon size={18} color={theme.colors.secondaryText} name={props.prefixIconName as IconName} style={styles.icon} />
					</View>
				)}

				<TextInput
					ref={ref}
					{...(highlightAddress ? { autoCapitalize: 'none', autoCorrect: false, spellCheck: false } as const : null)}
					{...props}
					// Con el ojo, el MISMO teclado oculto y a la vista: sin corrector ni ortografía, la
					// barra de sugerencias de iOS no aparece al mostrar la contraseña y el teclado no
					// cambia de alto (la pantalla daba un brinco en cada toque del ojo). Quien lo usa
					// pasa además un `textContentType` de contraseña, que mantiene fija la barra de
					// llaves de iOS en los dos estados
					{...(isEyeToggle ? { autoCorrect: false, spellCheck: false } : null)}
					value={highlightAddress ? undefined : props.value}
					secureTextEntry={isSecure}
					onFocus={(e) => { setFocused(true); props.onFocus?.(e) }}
					onBlur={(e) => { setFocused(false); props.onBlur?.(e) }}
					// @ts-expect-error placeholderStyle no existe en TextInputProps (prop no estándar); se conserva tal cual
					placeholderStyle={{ fontFamily: theme.typography.fontFamily.regular }}
					placeholderTextColor={theme.colors.tertiaryText}
					style={[
						styles.input,
						{
							// Campo de dirección: mono desde la primera tecla (cambiar de fuente al cruzar los 12 caracteres saltaría)
							color: theme.colors.primaryText, fontSize: theme.typography.fontSize.md, fontFamily: highlightAddress ? theme.typography.fontFamily.mono : theme.typography.fontFamily.regular,
							// 46 + el borde constante de 1 pt a cada lado = 48 (`controlHeight.lg`)
							height: multiline ? 100 : FIELD_INNER_HEIGHT,
							paddingLeft: hasPrefix ? 0 : 16,
							paddingRight: hasSuffix || hasSuffixText ? 0 : 16,
						}
					]}
				>
					{highlightAddress ? <Text>{addressParts ? <AddressSpans parts={addressParts} color={theme.colors.primaryInk} /> : props.value}</Text> : null}
				</TextInput>

				{hasSuffixText && (
					<Text style={[styles.suffixText, { color: theme.colors.secondaryText, fontSize: theme.typography.fontSize.md, fontFamily: theme.typography.fontFamily.medium }]}>
						{props.suffixText}
					</Text>
				)}

				{hasSuffix && (
					<Pressable
						onPress={handleSuffixPress}
						{...(isEyeToggle ? { accessibilityRole: 'button' as const, accessibilityState: { checked: !isSecure } } : null)}
					>
						<View style={[
							styles.suffixContainer,
							style?.borderTopRightRadius !== undefined && { borderTopRightRadius: style.borderTopRightRadius },
							style?.borderBottomRightRadius !== undefined && { borderBottomRightRadius: style.borderBottomRightRadius }
						]}>
							<QPIcon size={18} color={isEyeToggle && !isSecure ? theme.colors.primaryInk : theme.colors.secondaryText} name={suffixIconName as IconName} style={styles.icon} />
						</View>
					</Pressable>
				)}

			</View>

		</View>
	)
}

/** Alto interior del campo de una línea: con el borde de 1 pt, 48 en total (`controlHeight.lg`). */
const FIELD_INNER_HEIGHT = 46

const styles = StyleSheet.create({
	container: {
		borderRadius: 8,
		marginVertical: 4,
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		borderWidth: 1,
	},
	label: {
		marginBottom: 4,
	},
	prefixContainer: {
		width: 46,
		height: FIELD_INNER_HEIGHT,
		alignItems: 'center',
		justifyContent: 'center',
		borderTopLeftRadius: 8,
		borderBottomLeftRadius: 8,
	},
	suffixContainer: {
		width: 46,
		height: FIELD_INNER_HEIGHT,
		alignItems: 'center',
		justifyContent: 'center',
		borderTopRightRadius: 8,
		borderBottomRightRadius: 8,
	},
	icon: {
		marginHorizontal: 8
	},
	suffixText: {
		paddingRight: 16,
	},
	input: {
		flex: 1,
		paddingVertical: 12,
		// fontSize and fontFamily set inline via theme
	}
})

export default QPInput