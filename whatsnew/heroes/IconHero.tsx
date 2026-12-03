import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated'
import QPIcon from '../../ui/particles/QPIcon'
import type { IconName } from '../../ui/icons/map'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { hexToRgba } from '../../theme/themeUtils'

type Props = { icon: IconName, tint?: string }

/** Héroe genérico de Novedades: un glifo en un círculo tintado con flotación sutil. */
const IconHero = ({ icon, tint }: Props) => {

	const { theme } = useTheme()
	const reducedMotion = useReducedMotion()
	const color = tint || theme.colors.primary
	const ink = tint || theme.colors.primaryInk

	const floatY = useSharedValue(0)
	useEffect(() => {
		if (reducedMotion) return
		floatY.value = withRepeat(withSequence(
			withTiming(-8, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
			withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
		), -1)
	}, [reducedMotion, floatY])
	const style = useAnimatedStyle(() => ({ transform: [{ translateY: floatY.value }] }))

	return (
		<Animated.View style={[styles.circle, { backgroundColor: hexToRgba(color, 0.1) }, style]}>
			<View style={[styles.inner, { backgroundColor: hexToRgba(color, 0.13) }]}>
				<QPIcon name={icon} size={56} color={ink} />
			</View>
		</Animated.View>
	)
}

const styles = StyleSheet.create({
	circle: { width: 180, height: 180, borderRadius: 90, alignItems: 'center', justifyContent: 'center' },
	inner: { width: 136, height: 136, borderRadius: 68, alignItems: 'center', justifyContent: 'center' },
})

export default IconHero
