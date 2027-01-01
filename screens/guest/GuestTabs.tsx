import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

import { useTheme } from '../../theme/ThemeContext'
import { useSettings } from '../../settings/SettingsContext'
import { BottomBarProvider } from '../../ui/BottomBarContext'
import ErrorBoundary from '../../ui/ErrorBoundary'
import { createAppTabNavigator, glassTabBarProps, hapticTabListeners, tabIcon, tabScreenDefaults } from '../../ui/tabs/appTabs'

import WalletOnly from '../crypto/wallet/WalletOnly'
import GuestStore from './GuestStore'
import GuestApps from './GuestApps'
import { hasWalletConnect } from '../../wallet/walletconnect/config'

import { ROUTES } from '../../routes'
import type { GuestTabParamList, RootStackParamList } from '../../types/navigation'

const Tab = createAppTabNavigator<GuestTabParamList>()

const WALLET_ICON = tabIcon({ ios: 'wallet.pass.fill', android: 'wallet' })
const APPS_ICON = tabIcon({ ios: 'square.grid.2x2.fill', android: 'shapes' })
const STORE_ICON = tabIcon({ ios: 'storefront.fill', android: 'store' })

type Props = NativeStackScreenProps<RootStackParamList, 'GuestTabs'>

/**
 * Raíz sin sesión: la wallet self-custody, las dApps (Apps) y la tienda sin cuenta, en una barra inferior como
 * la de MainStack (nativa en iOS 26+, `GlassTabBar` en el resto). La cuenta queda en segundo
 * plano, en el enlace «Iniciar sesión» de cada cabecera. Cada pestaña pinta su propia
 * cabecera (logo + iniciar sesión), así que el navigator no lleva header.
 */
const GuestTabs = ({ navigation }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const { appearance } = useSettings()
	const showLabels = appearance.bottomBarLabels

	const screenOptions = useMemo(() => ({
		...tabScreenDefaults,
		headerShown: false,
		tabBarActiveTintColor: theme.colors.primary,
		tabBarInactiveTintColor: theme.colors.secondaryText,
		tabBarShowLabel: showLabels,
	}), [theme, showLabels])

	const walletOptions = useMemo(() => ({
		tabBarLabel: showLabels ? t('navigation.tabs.wallet') : '',
		tabBarAccessibilityLabel: t('navigation.tabs.wallet'),
		tabBarIcon: WALLET_ICON,
		tabBarButtonTestID: 'guest-tab-wallet',
	}), [showLabels, t])

	const appsOptions = useMemo(() => ({
		tabBarLabel: showLabels ? t('navigation.tabs.apps') : '',
		tabBarAccessibilityLabel: t('navigation.tabs.apps'),
		tabBarIcon: APPS_ICON,
		tabBarButtonTestID: 'guest-tab-apps',
	}), [showLabels, t])

	const storeOptions = useMemo(() => ({
		tabBarLabel: showLabels ? t('navigation.tabs.store') : '',
		tabBarAccessibilityLabel: t('navigation.tabs.store'),
		tabBarIcon: STORE_ICON,
		tabBarButtonTestID: 'guest-tab-store',
	}), [showLabels, t])

	return (
		<BottomBarProvider>
			<ErrorBoundary onReset={() => navigation.reset({ index: 0, routes: [{ name: ROUTES.GUEST_TABS }] })}>
				<Tab.Navigator
					initialRouteName={ROUTES.WALLET_ONLY}
					backBehavior="initialRoute"
					screenOptions={screenOptions}
					{...glassTabBarProps}
				>
					<Tab.Screen
						name={ROUTES.WALLET_ONLY}
						component={WalletOnly}
						options={walletOptions as unknown as BottomTabNavigationOptions}
						listeners={hapticTabListeners}
					/>
					{hasWalletConnect() && (
						<Tab.Screen
							name={ROUTES.GUEST_APPS}
							component={GuestApps}
							options={appsOptions as unknown as BottomTabNavigationOptions}
							listeners={hapticTabListeners}
						/>
					)}
					<Tab.Screen
						name={ROUTES.GUEST_STORE}
						component={GuestStore}
						options={storeOptions as unknown as BottomTabNavigationOptions}
						listeners={hapticTabListeners}
					/>
				</Tab.Navigator>
			</ErrorBoundary>
		</BottomBarProvider>
	)
}

export default GuestTabs
