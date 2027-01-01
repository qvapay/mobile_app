import type { ReactNode } from 'react'
import { StyleSheet, Text } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'

import { useTheme } from '../../theme/ThemeContext'
import QPPressable from '../../ui/particles/QPPressable'
import QPRootBar from '../../ui/QPRootBar'
import { ROUTES } from '../../routes'

type Props = {
	/** Acciones propias de la pestaña, a la izquierda de «Iniciar sesión». */
	actions?: ReactNode
	/** Elemento centrado (el selector de wallet). */
	center?: ReactNode
	/** testID del enlace de inicio de sesión (Maestro). */
	signInTestID?: string
	/** false = sin el enlace de inicio de sesión (la wallet pone ahí su escáner; el enlace baja a la tarjeta de la cuenta). */
	signIn?: boolean
}

/**
 * Cabecera de las pestañas sin sesión: el logo (que abre el menú de la wallet y la cuenta)
 * y un enlace discreto para iniciar sesión.
 * La cuenta pasa a segundo plano: la wallet y la tienda se usan sin ella.
 *
 * @param props
 * @param props.actions - Botones de la pestaña.
 * @param props.center - Elemento centrado en la barra.
 * @param props.signInTestID - testID del enlace.
 * @param props.signIn - Si se pinta el enlace.
 */
const GuestHeader = ({ actions, center, signInTestID, signIn = true }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const navigation = useNavigation()

	return (
		// El logo es el menú: ajustes de la wallet (direcciones, frase, PIN, nodos, conexiones) y la cuenta
		<QPRootBar
			onLogoPress={() => navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.WALLET_SETTINGS, initial: true })}
			logoTestID="guest-header-menu"
			logoLabel={t('crypto.wallet.settings.title')}
			center={center}
		>
			{actions}
			{signIn && (
				<QPPressable onPress={() => navigation.navigate(ROUTES.LOGIN_SCREEN)} testID={signInTestID} style={styles.signIn} accessibilityRole="button">
					<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }}>
						{t('crypto.wallet.guest.signIn')}
					</Text>
				</QPPressable>
			)}
		</QPRootBar>
	)
}

const styles = StyleSheet.create({
	signIn: { paddingVertical: 8, paddingLeft: 12 },
})

export default GuestHeader
