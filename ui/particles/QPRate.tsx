import { useState } from 'react'
import { View } from 'react-native'
import QPPressable from './QPPressable'

// Theme
import { useTheme } from '../../theme/ThemeContext'

// Icons
import QPIcon from './QPIcon'

/**
 * Star rating row (QPIcon), used both as display and input (P2P offer rating).
 * Press-and-hold previews the selection: `onPressIn` lights every star up to the
 * touched one before `onRate` commits on release. Active/previewed stars render
 * filled (`star-solid`, the one filled glyph the system allows), the rest as line outlines. `readOnly` freezes it into a pure display.
 *
 * @param props
 * @param props.value - Current rating (0 to maxRating).
 * @param props.onRate - Called with the selected rating (1-based).
 * @param props.readOnly - Display-only; disables interaction.
 * @param props.size - Star size in px.
 * @param props.color - Active star color (default: theme gold).
 * @param props.inactiveColor - Inactive star color (default: theme `lineStrong`).
 * @param props.spacing - Gap between stars in px.
 * @param props.maxRating - Number of stars.
 */
type Props = {
	value?: number
	onRate?: (rating: number) => void
	readOnly?: boolean
	size?: number
	color?: string | null
	inactiveColor?: string | null
	spacing?: number
	maxRating?: number
}

const QPRate = ({
	value = 0,
	onRate = () => { },
	readOnly = false,
	size = 20,
	color = null,
	inactiveColor = null,
	spacing = 4,
	maxRating = 5
}: Props) => {

	const { theme } = useTheme()
	const [hoveredStar, setHoveredStar] = useState<number | null>(null)

	// Colores por defecto del tema
	const activeColor = color || theme.colors.gold
	const inactiveColorFinal = inactiveColor || theme.colors.lineStrong

	// Manejar la selección de estrella
	const handleStarPress = (starIndex: number) => {
		if (!readOnly && onRate) {
			const newRating = starIndex + 1
			onRate(newRating);
		}
	}

	// Renderizar una estrella individual
	const renderStar = (index: number) => {
		const isActive = index < value
		const isHovered = hoveredStar !== null && index <= hoveredStar
		const starColor = (isActive || isHovered) ? activeColor : inactiveColorFinal

		return (
			<QPPressable
				key={index}
				onPress={() => handleStarPress(index)}
				onPressIn={() => !readOnly && setHoveredStar(index)}
				onPressOut={() => !readOnly && setHoveredStar(null)}
				style={{
					marginRight: index < maxRating - 1 ? spacing : 0,
				}}
				disabled={readOnly}
			>
				<View pointerEvents="none">
					<QPIcon name={(isActive || isHovered) ? 'star-solid' : 'star'} size={size} color={starColor} />
				</View>
			</QPPressable>
		);
	};

	return (
		<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start' }}>
			{Array.from({ length: maxRating }, (_, index) => renderStar(index))}
		</View>
	)
}

export default QPRate
