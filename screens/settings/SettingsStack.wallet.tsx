import { createNativeStackNavigator } from '@react-navigation/native-stack'

import { ROUTES } from '../../routes'
import type { SettingsStackParamList } from '../../types/navigation'
import { useTheme } from '../../theme/ThemeContext'

import WalletSettings from './subpanels/WalletSettings'
import RpcNodes from './subpanels/RpcNodes'
import AppLock from './subpanels/AppLock'
import Theme from './subpanels/Theme'
import FontSize from './subpanels/FontSize'
import Language from './subpanels/Language'
import WalletConnections from './subpanels/WalletConnections'

const Stack = createNativeStackNavigator<SettingsStackParamList>()

/** Ajustes de la edición wallet-only: «Mi wallet» es el menú y de él cuelga el resto. */
const SettingsStack = () => {
	const { theme } = useTheme()
	return (
		<Stack.Navigator
			initialRouteName={ROUTES.WALLET_SETTINGS}
			screenOptions={{
				headerTitle: '',
				headerShown: true,
				headerBackButtonDisplayMode: 'minimal',
				headerStyle: { backgroundColor: theme.colors.background },
				headerTintColor: theme.colors.primaryText,
				headerShadowVisible: false,
			}}
		>
			<Stack.Screen name={ROUTES.WALLET_SETTINGS} component={WalletSettings} />
			<Stack.Screen name={ROUTES.RPC_NODES} component={RpcNodes} />
			<Stack.Screen name={ROUTES.WALLET_CONNECTIONS} component={WalletConnections} />
			<Stack.Screen name={ROUTES.APP_LOCK} component={AppLock} />
			<Stack.Screen name={ROUTES.THEME} component={Theme} />
			<Stack.Screen name={ROUTES.FONT_SIZE} component={FontSize} />
			<Stack.Screen name={ROUTES.LANGUAGE} component={Language} />
		</Stack.Navigator>
	)
}

export default SettingsStack
