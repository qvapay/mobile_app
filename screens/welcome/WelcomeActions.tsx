import { useEffect, useState } from 'react'
import { Text, View, StyleSheet, Linking } from 'react-native'
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated'
import DeviceInfo from 'react-native-device-info'
import { Trans, useTranslation } from 'react-i18next'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import QPIcon from '../../ui/particles/QPIcon'

import { WALLET_ONLY } from '../../edition'

// Theme
import { useTheme } from '../../theme/ThemeContext'
import { hexToRgba, scaleType } from '../../theme/themeUtils'

// Routes
import { ROUTES } from '../../routes'
import type { RootStackParamList } from '../../types/navigation'

// Wallet self-custody (no depende de la cuenta)
import { useWallet } from '../../wallet/WalletContext'

// Registro a medias (la app se cerró en el paso del código del correo)
import { readPendingRegistration } from '../../auth/pendingRegistration'

// Compra sin cuenta: el botón se esconde si el servidor la tiene apagada
import { useGuestConfigQuery } from '../store/guest/guestQueries'
import { guestStoreOpen } from '../store/guest/guestRules'

// UI Particles
import QPButton from '../../ui/particles/QPButton'
import QPPressable from '../../ui/particles/QPPressable'

type WelcomeActionsProps = {
	navigation: NativeStackNavigationProp<RootStackParamList, 'Welcome'>
}

/**
 * Bloque de CTAs compartido por las variantes del WelcomeScreen. Lo primero es lo que se usa
 * sin cuenta (decisión del 2026-12-05): el primario crea (o abre) la wallet self-custody y el
 * secundario entra a la tienda sin cuenta; iniciar sesión y crear cuenta quedan como enlaces
 * debajo. Luego los términos y la versión de la app. Entra con un FadeInDown retrasado para
 * ceder el protagonismo al hero de cada variante.
 *
 * @param props
 * @param props.navigation - Navigation del stack.
 */
const WelcomeActions = ({ navigation }: WelcomeActionsProps) => {

	// Theme
	const { theme } = useTheme()

	// Sin animaciones del sistema no se pide `entering`: ver WelcomeKinetic
	const reducedMotion = useReducedMotion()

	// Idioma activo
	const { t } = useTranslation()

	// Wallet sin cuenta: alta nueva (con PIN) o, si la seed ya está en el
	// teléfono (alta a medias o logout), directo al modo wallet
	const { hasWallet } = useWallet()
	const openWallet = () => {
		if (hasWallet) { navigation.reset({ index: 0, routes: [{ name: ROUTES.GUEST_TABS, params: { screen: ROUTES.WALLET_ONLY } }] }); return }
		navigation.navigate(ROUTES.WALLET_ONBOARDING, { guest: true })
	}

	// Tienda sin cuenta: mientras no se sabe, se ofrece (la pestaña dice si está cerrada)
	const guestConfig = useGuestConfigQuery()
	const showGuestStore = !guestConfig.data || guestStoreOpen(guestConfig.data)
	const openGuestStore = () => navigation.reset({ index: 0, routes: [{ name: ROUTES.GUEST_TABS, params: { screen: ROUTES.GUEST_STORE } }] })

	// Cuenta creada sin confirmar el correo: se ofrece terminarla en vez de
	// registrarse otra vez (chocaría con «el correo ya está en uso»)
	const [pendingEmail, setPendingEmail] = useState<string | null>(null)
	useEffect(() => {
		let cancelled = false
		readPendingRegistration().then(pending => { if (!cancelled) setPendingEmail(pending?.email ?? null) })
		return () => { cancelled = true }
	}, [])

	return (
		<Animated.View entering={reducedMotion ? undefined : FadeInDown.delay(500).duration(700)} style={styles.container}>
			{!WALLET_ONLY && pendingEmail && (
				<QPPressable onPress={() => navigation.navigate(ROUTES.LOGIN_SCREEN, { email: pendingEmail })} testID="welcome-pending-registration" style={styles.pendingLink} accessibilityRole="button">
					<QPIcon name="envelope-open-text" size={14} color={theme.colors.primaryInk} />
					<Text numberOfLines={2} style={{ flexShrink: 1, color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.sm }}>
						{t('welcome.actions.confirmPendingEmail', { email: pendingEmail })}
					</Text>
				</QPPressable>
			)}
			<View style={styles.buttons}>
				<QPButton
					title={t(hasWallet ? 'welcome.actions.openWallet' : 'welcome.actions.createWallet')}
					icon="wallet"
					testID="welcome-wallet-link"
					onPress={openWallet}
					textStyle={{ fontSize: theme.typography.fontSize.lg }}
				/>
				{showGuestStore && (
					<QPButton
						title={t(WALLET_ONLY ? 'crypto.wallet.walletOnly.welcomeStore' : 'welcome.actions.guestStore')}
						icon="store"
						testID="welcome-guest-store"
						onPress={openGuestStore}
						variant="secondary"
						textStyle={{ fontSize: theme.typography.fontSize.lg }}
					/>
				)}
				{/* La cuenta, en segundo plano: dos enlaces en una línea. No van en la edición sin cuenta */}
				{!WALLET_ONLY && (
					<View style={styles.accountLinks}>
						<QPPressable onPress={() => navigation.navigate(ROUTES.LOGIN_SCREEN)} testID="welcome-login" style={styles.accountLink} accessibilityRole="button">
							<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }}>
								{t('welcome.actions.signIn')}
							</Text>
						</QPPressable>
						<Text style={{ color: theme.colors.tertiaryText, fontSize: theme.typography.fontSize.md }}>·</Text>
						<QPPressable onPress={() => navigation.navigate(ROUTES.REGISTER_SCREEN)} testID="welcome-register" style={styles.accountLink} accessibilityRole="button">
							<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.md }}>
								{t('welcome.actions.createAccount')}
							</Text>
						</QPPressable>
					</View>
				)}
			</View>

			{/* La frase de términos vive en UNA sola clave (el enlace va como <0> vía
			    Trans) — nunca partir la oración en claves por el Text anidado */}
			<Text style={[styles.terms, { color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm, lineHeight: scaleType(theme, 18) }]}>
				<Trans
					i18nKey="welcome.actions.terms"
					components={[
						<Text
							style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium }}
							onPress={() => Linking.openURL(ROUTES.TERMS_AND_CONDITIONS)}
						/>,
					]}
				/>
			</Text>

			<Text style={[styles.version, { color: hexToRgba(theme.colors.tertiaryText, 0.25), fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xxs }]}>
				v{DeviceInfo.getVersion()}
			</Text>
		</Animated.View>
	)
}

const styles = StyleSheet.create({
	container: {
		paddingHorizontal: 24,
	},
	buttons: {
		gap: 4,
	},
	// Aspecto de enlace, caja de botón: mismo alto que QPButton, así ocupa un hueco
	// más de la botonera y el área táctil es la de un botón
	accountLinks: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'center',
		gap: 4,
		height: 56,
		marginVertical: 5,
	},
	accountLink: {
		paddingHorizontal: 8,
		height: 44,
		justifyContent: 'center',
	},
	pendingLink: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'center',
		gap: 8,
		paddingVertical: 10,
		marginBottom: 4,
	},
	terms: {
		textAlign: 'center',
		marginTop: 16,
	},
	version: {
		textAlign: 'center',
		paddingVertical: 6,
	},
})

export default WelcomeActions
