// Raíz de la edición sin cuenta (App Store). Sustituye a App.tsx al compilar esa edición
// (scripts/ios-wallet): las pestañas Wallet, Apps y Tienda, sin login, registro ni pushes.
// Los providers y su orden son los de App.tsx, menos los que solo sirven a la cuenta.
import './i18n'
import { useEffect, useMemo, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable } from 'react-native'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { enableFreeze } from 'react-native-screens'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { NativeStackNavigationOptions, NativeStackScreenProps } from '@react-navigation/native-stack'
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native'
import { Toaster } from 'sonner-native'

import { persistOptions, queryClient } from './api/queryClient'
import { registerLoadingCallbacks, unregisterLoadingCallbacks } from './api/client'
import { AuthProvider } from './auth/AuthContext'
import { SettingsProvider, useSettings } from './settings/SettingsContext'
import LanguageSync from './settings/LanguageSync'
import { AppLockProvider } from './lock/AppLockContext'
import LockScreen from './lock/LockScreen'
import { LoadingProvider, useLoading } from './loading/LoadingContext'
import { ThemeProvider, useTheme } from './theme/ThemeContext'
import { WalletProvider, useWallet } from './wallet/WalletContext'
import { glassOverlayHeader, supportsLiquidGlass } from './helpers/liquidGlass'
import ErrorBoundary from './ui/ErrorBoundary'
import GlobalLoadingBar from './ui/GlobalLoadingBar'
import { ROUTES } from './routes'
import { resolveRootRoute } from './hooks/rootRoute'
import type { RootStackParamList } from './types/navigation'

import SplashScreen from './screens/splash/Splash'
import Scan from './screens/scan/Scan'
import SettingsStack from './screens/settings/SettingsStack'
import WelcomeScreen from './screens/welcome/Welcome'
import GuestTabs from './screens/guest/GuestTabs'
import WalletOnboarding from './screens/crypto/wallet/WalletOnboarding'
import WalletBackup from './screens/crypto/wallet/WalletBackup'
import WalletImport from './screens/crypto/wallet/WalletImport'
import WalletList from './screens/crypto/wallet/WalletList'
import WalletAsset from './screens/crypto/wallet/WalletAsset'
import WalletReceive from './screens/crypto/wallet/WalletReceive'
import WalletManageAssets from './screens/crypto/wallet/WalletManageAssets'
import WalletSend from './screens/crypto/wallet/WalletSend'
import WalletSendConfirm from './screens/crypto/wallet/WalletSendConfirm'
import WalletSendSuccess from './screens/crypto/wallet/WalletSendSuccess'
import WalletTxDetail from './screens/crypto/wallet/WalletTxDetail'
import WalletSwap from './screens/crypto/wallet/WalletSwap'
import WalletOnchainSwap from './screens/crypto/wallet/WalletOnchainSwap'
import WalletExchangeStatus from './screens/crypto/wallet/WalletExchangeStatus'
import WalletExchanges from './screens/crypto/wallet/WalletExchanges'
import WalletEarn from './screens/crypto/wallet/WalletEarn'
import WalletStake from './screens/crypto/wallet/WalletStake'
import WalletStakeAction from './screens/crypto/wallet/WalletStakeAction'
import WalletStakeSuccess from './screens/crypto/wallet/WalletStakeSuccess'
import WalletLightning from './screens/crypto/wallet/lightning/WalletLightning'
import WalletLightningReceive from './screens/crypto/wallet/lightning/WalletLightningReceive'
import WalletLightningSend from './screens/crypto/wallet/lightning/WalletLightningSend'
import WalletLightningSettings from './screens/crypto/wallet/lightning/WalletLightningSettings'
import WalletConnectHost from './screens/crypto/wallet/walletconnect/WalletConnectHost'
import WalletConnectPrompt from './screens/crypto/wallet/walletconnect/WalletConnectPrompt'
import DappBrowser from './screens/crypto/wallet/walletconnect/DappBrowser'
import PhoneTopupIndex from './screens/store/PhoneTopupIndex'
import PhoneTopupBrand from './screens/store/PhoneTopupBrand'
import EsimIndex from './screens/store/esim/EsimIndex'
import EsimCountry from './screens/store/esim/EsimCountry'
import GuestCheckout from './screens/store/guest/GuestCheckout'
import GuestOrders from './screens/store/guest/GuestOrders'
import QPIcon from './ui/particles/QPIcon'

enableFreeze(true)

const Stack = createNativeStackNavigator<RootStackParamList>()

/** Lo mínimo que dura el splash, igual que en la app completa. */
const SPLASH_MS = 2000

const header = (title: string): NativeStackNavigationOptions => ({
	headerTitle: title,
	headerTitleAlign: 'center',
	headerShown: true,
	headerShadowVisible: false,
	animation: 'slide_from_right',
})

type ScreenOptions = NativeStackNavigationOptions | ((props: NativeStackScreenProps<RootStackParamList>) => NativeStackNavigationOptions)
type ScreenConfig = { name: keyof RootStackParamList, component: ComponentType<any>, options?: ScreenOptions }

const HistoryButton = ({ label, onPress }: { label: string, onPress: () => void }) => {
	const { theme } = useTheme()
	return (
		<Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}>
			<QPIcon name="clock-rotate-left" size={19} color={theme.colors.primaryText} />
		</Pressable>
	)
}

/** El historial es la única forma de volver a un intercambio que espera su depósito. */
const swapOptions = (t: (key: string) => string): ScreenOptions => ({ navigation }) => {
	const label = t('navigation.headerItems.exchangeHistory')
	const onPress = () => navigation.navigate(ROUTES.WALLET_EXCHANGES)
	return {
		...header(t('navigation.headers.walletSwap')),
		headerRight: () => <HistoryButton label={label} onPress={onPress} />,
		...(supportsLiquidGlass && { unstable_headerRightItems: () => [{ type: 'button' as const, label, icon: { type: 'sfSymbol' as const, name: 'clock.arrow.circlepath' as const }, onPress }] }),
	}
}

/** Memoizada por `t` en AppNavigator: options con identidad cambiante parpadean en iOS 26+. */
const buildScreens = (t: (key: string) => string): ScreenConfig[] => [
	{ name: ROUTES.WELCOME_SCREEN, component: WelcomeScreen, options: { animation: 'none' } },
	// La raíz ocupa GUEST_TABS: es a donde vuelve el alta de la wallet (finishWalletSetup)
	{ name: ROUTES.GUEST_TABS, component: GuestTabs, options: { animation: 'none' } },
	{ name: ROUTES.WALLET_ONBOARDING, component: WalletOnboarding, options: header('') },
	{ name: ROUTES.WALLET_BACKUP, component: WalletBackup, options: header('') },
	{ name: ROUTES.WALLET_IMPORT, component: WalletImport, options: header(t('navigation.headers.walletImport')) },
	{ name: ROUTES.WALLET_LIST, component: WalletList, options: header(t('navigation.headers.walletList')) },
	{ name: ROUTES.WALLET_ASSET, component: WalletAsset, options: header('') },
	{ name: ROUTES.WALLET_RECEIVE, component: WalletReceive, options: header(t('navigation.headers.walletReceive')) },
	{ name: ROUTES.WALLET_MANAGE_ASSETS, component: WalletManageAssets, options: header(t('navigation.headers.walletManageAssets')) },
	{ name: ROUTES.WALLET_SEND, component: WalletSend, options: header(t('navigation.headers.walletSend')) },
	{ name: ROUTES.WALLET_SEND_CONFIRM, component: WalletSendConfirm, options: header(t('navigation.headers.walletSendConfirm')) },
	// Sin volver atrás: la tx ya está en la red
	{ name: ROUTES.WALLET_SEND_SUCCESS, component: WalletSendSuccess, options: { headerShown: false, gestureEnabled: false } },
	{ name: ROUTES.WALLET_TX_DETAIL, component: WalletTxDetail, options: header(t('navigation.headers.walletTxDetail')) },
	{ name: ROUTES.WALLET_SWAP, component: WalletSwap, options: swapOptions(t) },
	{ name: ROUTES.WALLET_ONCHAIN_SWAP, component: WalletOnchainSwap, options: header(t('navigation.headers.walletOnchainSwap')) },
	{ name: ROUTES.WALLET_EXCHANGE_STATUS, component: WalletExchangeStatus, options: { ...header(t('navigation.headers.walletExchangeStatus')), gestureEnabled: false } },
	{ name: ROUTES.WALLET_EXCHANGES, component: WalletExchanges, options: header(t('navigation.headers.walletExchanges')) },
	{ name: ROUTES.WALLET_EARN, component: WalletEarn, options: header(t('navigation.headers.walletEarn')) },
	{ name: ROUTES.WALLET_STAKE, component: WalletStake, options: header('') },
	{ name: ROUTES.WALLET_STAKE_ACTION, component: WalletStakeAction, options: header(t('navigation.headers.walletStakeAction')) },
	{ name: ROUTES.WALLET_STAKE_SUCCESS, component: WalletStakeSuccess, options: { headerShown: false, gestureEnabled: false } },
	// Lightning (saldo custodiado por QvaPay; dueño = la frase): solo se ve si el servidor la ofrece
	{ name: ROUTES.WALLET_LIGHTNING, component: WalletLightning, options: header(t('navigation.headers.walletLightning')) },
	{ name: ROUTES.WALLET_LIGHTNING_RECEIVE, component: WalletLightningReceive, options: header(t('navigation.headers.walletLightningReceive')) },
	{ name: ROUTES.WALLET_LIGHTNING_SEND, component: WalletLightningSend, options: header(t('navigation.headers.walletLightningSend')) },
	{ name: ROUTES.WALLET_LIGHTNING_SETTINGS, component: WalletLightningSettings, options: header(t('navigation.headers.walletLightningSettings')) },
	// dApps: sin gesto (en la solicitud se sale contestando; en el navegador es el de la página)
	{ name: ROUTES.WALLETCONNECT_PROMPT, component: WalletConnectPrompt, options: { headerShown: false, animation: 'slide_from_bottom', gestureEnabled: false } },
	{ name: ROUTES.DAPP_BROWSER, component: DappBrowser, options: { headerShown: false, gestureEnabled: false } },
	// Tienda sin cuenta: recargas y eSIM. Las gift cards no salen en iOS (3.1.1)
	{ name: ROUTES.PHONE_TOPUP_INDEX, component: PhoneTopupIndex, options: header(t('navigation.headers.phoneTopups')) },
	{ name: ROUTES.PHONE_TOPUP_BRAND, component: PhoneTopupBrand, options: header('') },
	{ name: ROUTES.ESIM_INDEX, component: EsimIndex, options: header(t('navigation.headers.esim')) },
	{ name: ROUTES.ESIM_COUNTRY, component: EsimCountry, options: header(t('navigation.headers.esim')) },
	{ name: ROUTES.GUEST_CHECKOUT, component: GuestCheckout, options: header(t('navigation.headers.guestCheckout')) },
	{ name: ROUTES.GUEST_ORDERS, component: GuestOrders, options: header(t('navigation.headers.guestOrders')) },
	{ name: ROUTES.SCAN_SCREEN, component: Scan, options: { animation: 'slide_from_bottom', ...glassOverlayHeader(false) } as NativeStackNavigationOptions },
	{ name: ROUTES.SETTINGS_STACK, component: SettingsStack, options: { animation: 'slide_from_bottom' } },
]

const AppNavigator = () => {

	const { theme } = useTheme()
	const { t } = useTranslation()
	const { isLoading: settingsLoading } = useSettings()
	const { isReady: walletReady, hasWallet } = useWallet()

	const [splashDone, setSplashDone] = useState(false)
	useEffect(() => {
		const timer = setTimeout(() => setSplashDone(true), SPLASH_MS)
		return () => clearTimeout(timer)
	}, [])

	const screenOptions = useMemo((): NativeStackNavigationOptions => ({
		headerShown: false,
		headerStyle: { backgroundColor: theme.colors.background },
		headerShadowVisible: false,
		headerBackButtonDisplayMode: 'minimal',
		headerTintColor: theme.colors.primaryText,
		contentStyle: { backgroundColor: theme.colors.background },
	}), [theme])
	const screens = useMemo(() => buildScreens(t), [t])

	if (settingsLoading || !walletReady || !splashDone) return <SplashScreen />

	return (
		<>
			<Stack.Navigator initialRouteName={resolveRootRoute({ firstTime: false, isAuthenticated: false, hasWallet })} screenOptions={screenOptions}>
				{screens.map(({ name, component, options }) => <Stack.Screen key={name} name={name} component={component} options={options as NativeStackNavigationOptions} />)}
			</Stack.Navigator>
			<WalletConnectHost updatePrompt={false} />
		</>
	)
}

/** Sin GOLD no hay acento propio: siempre el de marca. */
const ThemeProviderWithSettings = ({ children }: { children: ReactNode }) => {
	const { settings, updateSettings } = useSettings()
	return <ThemeProvider settings={settings} updateSettings={updateSettings} accentAllowed={false}>{children}</ThemeProvider>
}

/** Sin `linking`: ningún enlace abre una pantalla. Los de las dApps (qvapay://wc) los lee WalletConnectHost. */
const NavigationWrapper = ({ children }: { children: ReactNode }) => {
	const { theme, isDark } = useTheme()
	const navigationTheme = useMemo(() => {
		const base = isDark ? DarkTheme : DefaultTheme
		return {
			...base,
			dark: isDark,
			colors: {
				...base.colors,
				primary: theme.colors.primary,
				background: theme.colors.background,
				card: theme.colors.background,
				text: theme.colors.primaryText,
				border: theme.colors.surface,
				notification: theme.colors.primary,
			},
		}
	}, [theme, isDark])
	return <NavigationContainer theme={navigationTheme}>{children}</NavigationContainer>
}

const LoadingBridge = ({ children }: { children: ReactNode }) => {
	const { startLoading, stopLoading } = useLoading()
	useEffect(() => {
		registerLoadingCallbacks(startLoading, stopLoading)
		return () => { unregisterLoadingCallbacks() }
	}, [startLoading, stopLoading])
	return <>{children}</>
}

const App = () => (
	<GestureHandlerRootView style={{ flex: 1 }}>
		<ErrorBoundary>
			<PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
				<SafeAreaProvider>
					<LoadingProvider>
						<AuthProvider>
							<SettingsProvider>
								<LanguageSync />
								<ThemeProviderWithSettings>
									<LoadingBridge>
										<WalletProvider>
											<AppLockProvider>
												<NavigationWrapper>
													<GlobalLoadingBar />
													<AppNavigator />
													<Toaster position="top-center" />
												</NavigationWrapper>
												<LockScreen />
											</AppLockProvider>
										</WalletProvider>
									</LoadingBridge>
								</ThemeProviderWithSettings>
							</SettingsProvider>
						</AuthProvider>
					</LoadingProvider>
				</SafeAreaProvider>
			</PersistQueryClientProvider>
		</ErrorBoundary>
	</GestureHandlerRootView>
)

export default App
