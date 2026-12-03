import { useEffect, useRef, useState } from 'react'
import { Dimensions, Keyboard, LayoutAnimation, Platform, View, type KeyboardEvent, type ViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

import { useKeyboardHeight } from '../hooks/useKeyboardHeight'

type Props = { style?: StyleProp<ViewStyle>, children: ReactNode }

/**
 * Reemplazo de KeyboardAvoidingView que deja el footer (el botón de abajo) justo encima
 * del teclado en las dos plataformas.
 *
 * - **iOS**: el `KeyboardAvoidingView` de RN calcula cuánto tapa el teclado con el frame
 *   de `onLayout`, que es RELATIVO AL PADRE. Bajo una cabecera opaca de native-stack la
 *   vista empieza ~110 pt más abajo de lo que cree, así que reservaba el alto del
 *   teclado MENOS la cabecera y el botón quedaba entero debajo del teclado. Aquí se mide
 *   en la ventana (`measureInWindow`) y se anima con la curva del teclado, como el de RN.
 * - **Android**: con edge-to-edge (`edgeToEdgeEnabled`) la ventana ya no se encoge con el
 *   teclado — `adjustResize` no hace nada —, así que se reserva el alto a mano. El evento
 *   de RN lo da SIN la barra de navegación (`ime - systemBars`), y como la pantalla llega
 *   hasta el borde inferior se le suma el inset de abajo.
 *
 * @param props.style - Estilo del contenedor (normalmente `containerStyles.subContainer`).
 */
const QPKeyboardAvoidingView = (props: Props) => (Platform.OS === 'ios' ? <IOSAvoider {...props} /> : <AndroidAvoider {...props} />)

const IOSAvoider = ({ style, children }: Props) => {

	const ref = useRef<ViewInstance>(null)
	const [overlap, setOverlap] = useState(0)
	// Lo último aplicado: un evento que no cambia nada no toca el layout. `LayoutAnimation`
	// es GLOBAL: configurarlo sin cambio de alto animaba el siguiente render de cualquier cosa
	const applied = useRef(0)
	const pendingHide = useRef<ReturnType<typeof setTimeout> | null>(null)

	useEffect(() => {
		// La misma curva y duración que el teclado, como hace el KeyboardAvoidingView de RN
		const followKeyboard = (e: KeyboardEvent) => {
			if (!e.duration || !e.easing) return
			const duration = Math.max(e.duration, 10)
			LayoutAnimation.configureNext({ duration, update: { duration, type: LayoutAnimation.Types[e.easing] || 'keyboard' } })
		}
		const apply = (next: number, e: KeyboardEvent) => {
			if (Math.abs(next - applied.current) < 1) return
			applied.current = next
			followKeyboard(e)
			setOverlap(next)
		}
		// Última medición pedida: una que conteste tarde (de un frame anterior) no pisa a la nueva
		let measureSeq = 0
		const releaseLater = (e: KeyboardEvent) => {
			measureSeq++
			if (pendingHide.current) clearTimeout(pendingHide.current)
			pendingHide.current = setTimeout(() => { pendingHide.current = null; apply(0, e) }, 80)
		}
		const onFrame = (e: KeyboardEvent) => {
			const keyboardTop = e.endCoordinates.screenY
			// Un teclado que se va también llega como cambio de frame (fuera de la pantalla): pasa
			// por la misma pausa que `keyboardWillHide`
			if (!e.endCoordinates.height || keyboardTop >= Dimensions.get('screen').height) { releaseLater(e); return }
			// iOS recarga el teclado (mostrar u ocultar la contraseña, cambiar de campo) con un
			// «se oculta» y un «se muestra» seguidos: el botón de abajo bajaba y volvía a subir
			if (pendingHide.current) { clearTimeout(pendingHide.current); pendingHide.current = null }
			const seq = ++measureSeq
			ref.current?.measureInWindow((_x, y, _width, height) => {
				if (seq !== measureSeq) return
				// El padding va por dentro: no mueve el frame que se acaba de medir
				apply(Math.max(0, Math.round(y + height - keyboardTop)), e)
			})
		}
		const onHide = (e: KeyboardEvent) => releaseLater(e)
		const subs = [Keyboard.addListener('keyboardWillChangeFrame', onFrame), Keyboard.addListener('keyboardWillHide', onHide)]
		return () => {
			subs.forEach(sub => sub.remove())
			if (pendingHide.current) clearTimeout(pendingHide.current)
		}
	}, [])

	return <View ref={ref} style={[style, overlap > 0 && { paddingBottom: overlap }]}>{children}</View>
}

const AndroidAvoider = ({ style, children }: Props) => {

	const insets = useSafeAreaInsets()
	const { keyboardHeight, keyboardVisible } = useKeyboardHeight()

	return <View style={[style, keyboardVisible && { paddingBottom: keyboardHeight + insets.bottom }]}>{children}</View>
}

export default QPKeyboardAvoidingView
