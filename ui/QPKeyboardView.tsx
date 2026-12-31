import { Keyboard, Platform, ScrollView, TouchableWithoutFeedback, View, type ScrollViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../theme/ThemeContext'
import { createContainerStyles } from '../theme/themeUtils'
import { useKeyboardHeight } from '../hooks/useKeyboardHeight'

// Tipos
import type { ReactNode, Ref } from 'react'
import type { ScrollViewProps, StyleProp, ViewStyle } from 'react-native'

type QPKeyboardViewProps = {
	children: ReactNode
	actions?: ReactNode
	scrollViewProps?: ScrollViewProps
	actionsContainerStyle?: StyleProp<ViewStyle>
	scrollViewRef?: Ref<ScrollViewInstance> | null
}

/**
 * Keyboard-aware screen container used across forms (Login, Register, Send,
 * settings subpanels): a themed ScrollView plus an optional pinned `actions`
 * footer (usually the submit QPButton) that rides above the keyboard.
 * Tracks keyboard height manually via `useKeyboardHeight` instead of
 * KeyboardAvoidingView. Tapping anywhere outside inputs dismisses the
 * keyboard: the ScrollView does it itself (`keyboardShouldPersistTaps="handled"`,
 * which also keeps buttons tappable) and the footer has its own touchable.
 *
 * Nothing that claims touches may WRAP the ScrollView: on Android the view that
 * holds the JS responder intercepts the gesture, so a touchable ancestor froze the
 * scroll whenever the drag started on text or on a gap instead of on a button.
 *
 * @param props
 * @param props.children - Scrollable form content.
 * @param [props.actions] - Footer pinned above the keyboard / safe area.
 * @param [props.scrollViewProps] - Extra props spread onto the ScrollView.
 * @param [props.actionsContainerStyle] - Estilo extra del contenedor del footer.
 * @param [props.scrollViewRef] - Ref forwarded to the ScrollView.
 */
const QPKeyboardView = ({
	children,
	actions = null,
	scrollViewProps = {},
	actionsContainerStyle = {},
	scrollViewRef = null,
}: QPKeyboardViewProps) => {
	const { theme } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const insets = useSafeAreaInsets()
	const { keyboardHeight, keyboardVisible } = useKeyboardHeight()
	// Android da el alto del teclado SIN la barra de navegación (ver QPKeyboardAvoidingView):
	// sin sumarla, el teclado tapaba el borde de abajo del botón
	const lift = keyboardHeight + (Platform.OS === 'android' ? insets.bottom : 0)

	return (
		<View style={[containerStyles.subContainer, keyboardVisible && { paddingBottom: lift }]}>
			<ScrollView
				ref={scrollViewRef}
				contentContainerStyle={containerStyles.scrollContainer}
				showsVerticalScrollIndicator={false}
				keyboardShouldPersistTaps="handled"
				{...scrollViewProps}
			>
				{children}
			</ScrollView>
			{actions && (
				<TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
					<View style={[containerStyles.bottomButtonContainer, { paddingBottom: keyboardVisible ? 8 : (insets.bottom || 16) }, actionsContainerStyle]}>
						{actions}
					</View>
				</TouchableWithoutFeedback>
			)}
		</View>
	)
}

export default QPKeyboardView
