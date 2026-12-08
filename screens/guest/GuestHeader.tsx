import type { ReactNode } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'

import { useTheme } from '../../theme/ThemeContext'
import QPPressable from '../../ui/particles/QPPressable'
import { ROUTES } from '../../routes'

type Props = {
	/** Acciones propias de la pestaña, a la izquierda de «Iniciar sesión». */
	actions?: ReactNode
	/** testID del enlace de inicio de sesión (Maestro). */
	signInTestID?: string
}

/**
 * Cabecera de las pestañas sin sesión: el logo y un enlace discreto para iniciar sesión.
 * La cuenta pasa a segundo plano: la wallet y la tienda se usan sin ella.
 *
 * @param props
 * @param props.actions - Botones de la pestaña.
 * @param props.signInTestID - testID del enlace.
 */
const GuestHeader = ({ actions, signInTestID }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const navigation = useNavigation()
	const logo = theme.isDark ? require('../../assets/images/ui/qvapay-logo-white.png') : require('../../assets/images/ui/logo-qvapay.png')

	return (
		<View style={styles.header}>
			<Image source={logo} style={styles.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
			<View style={styles.right}>
				{actions}
				<QPPressable onPress={() => navigation.navigate(ROUTES.LOGIN_SCREEN)} testID={signInTestID} style={styles.signIn} accessibilityRole="button">
					<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }}>
						{t('crypto.wallet.guest.signIn')}
					</Text>
				</QPPressable>
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
	logo: { width: 32, height: 32 },
	right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
	signIn: { paddingVertical: 8, paddingLeft: 12 },
})

export default GuestHeader
