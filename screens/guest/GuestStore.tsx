import { StyleSheet, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useTheme } from '../../theme/ThemeContext'
import { useContainerStyles } from '../../theme/themeUtils'
import QPIconButton from '../../ui/particles/QPIconButton'
import GuestHeader from './GuestHeader'
import StoreLanding from '../store/StoreLanding'
import { ROUTES } from '../../routes'

import type { CompositeScreenProps } from '@react-navigation/native'
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { GuestTabParamList, RootStackParamList } from '../../types/navigation'

type Props = CompositeScreenProps<
	BottomTabScreenProps<GuestTabParamList, 'GuestStore'>,
	NativeStackScreenProps<RootStackParamList>
>

/**
 * Pestaña Tienda sin sesión: recargas, gift cards (no en iOS) y eSIM pagadas en cripto. Los
 * pedidos se recuerdan en el teléfono (Mis pedidos, en la cabecera).
 */
const GuestStore = ({ navigation }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)
	const insets = useSafeAreaInsets()

	return (
		// Sin margen lateral propio: StoreLanding ya lleva el de `subContainer` y, con los dos,
		// la portada quedaba con el doble. Solo la cabecera lo necesita aquí
		<View style={[containerStyles.subContainer, styles.flex, styles.edge, { paddingTop: insets.top }]}>
			<View style={{ paddingHorizontal: theme.spacing.md }}>
				<GuestHeader
					signInTestID="guest-store-signin"
					actions={(
						<QPIconButton
							icon="receipt"
							label={t('store.guest.orders.title')}
							testID="guest-store-orders-header"
							onPress={() => navigation.navigate(ROUTES.GUEST_ORDERS)}
						/>
					)}
				/>
			</View>
			<View style={styles.flex}>
				<StoreLanding mode="guest" />
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	flex: { flex: 1 },
	edge: { paddingHorizontal: 0 },
})

export default GuestStore
