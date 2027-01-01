import { Modal, Pressable, StyleSheet, View } from 'react-native'
import QPMenuRow from '../../ui/QPMenuRow'

import { useTheme } from '../../theme/ThemeContext'
import { useContainerStyles } from '../../theme/themeUtils'

/** Entradas del menú ⋯ del mercado P2P. Las mismas en el menú propio y en el UIMenu nativo de iOS. */
export type P2PMenuKey = 'create' | 'market' | 'filters'

/** Icono (QPIcon) de cada entrada; el SF Symbol del UIMenu lo pone P2P.tsx. */
export type P2PMenuItem = { key: P2PMenuKey, label: string, icon: 'plus' | 'chart-simple' | 'sliders', active?: boolean }

type P2PHeaderMenuProps = {
	visible: boolean
	items: P2PMenuItem[]
	onSelect: (key: P2PMenuKey) => void
	onClose: () => void
	/** iOS: lo que se abra desde el menú (otro Modal, una pantalla) espera a que este termine de irse. */
	onDismiss?: () => void
}

/**
 * Menú ⋯ del header del mercado P2P fuera de iOS (ahí es un UIMenu nativo): la misma
 * tarjeta centrada de los demás menús, con `QPMenuRow`. Crear oferta, Mercado y Filtros
 * viven aquí para que el header solo lleve el lado del mercado, «Mis ofertas» y el ⋯,
 * como en los P2P de la industria (Binance, OKX y Bybit agrupan el resto bajo ⋯).
 */
const P2PHeaderMenu = ({ visible, items, onSelect, onClose, onDismiss }: P2PHeaderMenuProps) => {
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)

	return (
		<Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose} onDismiss={onDismiss}>
			<Pressable style={containerStyles.modalOverlay} onPress={onClose}>
				<View style={[containerStyles.modalCard, styles.card]} onStartShouldSetResponder={() => true}>
					{items.map(item => (
						<QPMenuRow key={item.key} icon={item.icon} label={item.label} tone={item.active ? 'primary' : 'neutral'} onPress={() => onSelect(item.key)} testID={`p2p-menu-${item.key}`} />
					))}
				</View>
			</Pressable>
		</Modal>
	)
}

const styles = StyleSheet.create({
	card: { paddingVertical: 8 },
})

export default P2PHeaderMenu
