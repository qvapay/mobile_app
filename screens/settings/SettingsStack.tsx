// Navigation
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Tipos
import { glassOverlayHeader } from '../../helpers/liquidGlass'
import type { RootStackParamList, SettingsStackParamList } from '../../types/navigation'

const Stack = createNativeStackNavigator<SettingsStackParamList>()

// Routes
import { ROUTES } from '../../routes'

// Settings Menu
import SettingsMenu from './SettingsMenu'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'

// Gold Check Screens
import GoldCheck from './subpanels/GoldCheck'
import Referals from './subpanels/Referals'
import Theme from './subpanels/Theme'
import FontSize from './subpanels/FontSize'
import Language from './subpanels/Language'
import Userdata from './subpanels/Userdata'
import EmailChange from './subpanels/EmailChange'
import Phone from './subpanels/Phone'
import Telegram from './subpanels/Telegram'
import Password from './subpanels/Password'
import TwoFactor from './subpanels/TwoFactor'
import Biometrics from './subpanels/Biometrics'
import KYC from './subpanels/KYC'
import DeleteAccount from './subpanels/DeleteAccount'
import Notifications from './subpanels/Notifications'
import PaymentMethods from './subpanels/PaymentMethods'
import Contacts from './subpanels/Contacts'
import AppLock from './subpanels/AppLock'
import Passkeys from './subpanels/Passkeys'
import Roundup from './subpanels/Roundup'
import LightningAddress from './subpanels/LightningAddress'
import RpcNodes from './subpanels/RpcNodes'
import WalletSettings from './subpanels/WalletSettings'
import Enterprise from './subpanels/Enterprise'
import EnterpriseRegister from './subpanels/enterprise/EnterpriseRegister'
import ConnectedMiniApps from './subpanels/ConnectedMiniApps'
import WalletConnections from './subpanels/WalletConnections'
import Sessions from './subpanels/Sessions'

// Settings Stack
const SettingsStack = ({ navigation: _navigation }: NativeStackScreenProps<RootStackParamList, 'SettingsStack'>) => {

	// Contexts
	const { theme } = useTheme()

	return (
		<Stack.Navigator
			initialRouteName={ROUTES.SETTINGS_MENU}
			screenOptions={{
				headerTitle: '',
				headerShown: true,
				headerBackButtonDisplayMode: 'minimal',
				headerStyle: {
					backgroundColor: theme.colors.background,
				},
				headerTintColor: theme.colors.primaryText,
				headerShadowVisible: false,
			}}
		>

			<Stack.Screen
				name={ROUTES.SETTINGS_MENU}
				component={SettingsMenu}
				options={glassOverlayHeader(false)}
			/>

			<Stack.Screen name={ROUTES.GOLD_CHECK} component={GoldCheck} />
			<Stack.Screen name={ROUTES.REFERALS} component={Referals} />
			<Stack.Screen name={ROUTES.THEME} component={Theme} />
			<Stack.Screen name={ROUTES.FONT_SIZE} component={FontSize} />
			<Stack.Screen name={ROUTES.LANGUAGE} component={Language} />
			<Stack.Screen name={ROUTES.USERDATA} component={Userdata} />
			<Stack.Screen name={ROUTES.EMAIL_CHANGE} component={EmailChange} />
			<Stack.Screen name={ROUTES.PHONE} component={Phone} />
			<Stack.Screen name={ROUTES.TELEGRAM} component={Telegram} />
			<Stack.Screen name={ROUTES.PASSWORD} component={Password} />
			<Stack.Screen name={ROUTES.TWO_FACTOR} component={TwoFactor} />
			<Stack.Screen name={ROUTES.BIOMETRICS} component={Biometrics} />
			<Stack.Screen name={ROUTES.KYC} component={KYC} />
			<Stack.Screen name={ROUTES.DELETE_ACCOUNT} component={DeleteAccount} />
			<Stack.Screen name={ROUTES.NOTIFICATIONS} component={Notifications} />
			<Stack.Screen name={ROUTES.PAYMENT_METHODS} component={PaymentMethods} />
			<Stack.Screen name={ROUTES.CONTACTS} component={Contacts} />
			<Stack.Screen name={ROUTES.APP_LOCK} component={AppLock} />
			<Stack.Screen name={ROUTES.PASSKEYS} component={Passkeys} />
			<Stack.Screen name={ROUTES.ROUNDUP} component={Roundup} />
			<Stack.Screen name={ROUTES.LIGHTNING_ADDRESS} component={LightningAddress} />
			<Stack.Screen name={ROUTES.RPC_NODES} component={RpcNodes} />
			<Stack.Screen name={ROUTES.WALLET_SETTINGS} component={WalletSettings} />
			<Stack.Screen name={ROUTES.ENTERPRISE} component={Enterprise} />
			<Stack.Screen name={ROUTES.ENTERPRISE_REGISTER} component={EnterpriseRegister} />
			<Stack.Screen name={ROUTES.CONNECTED_MINIAPPS} component={ConnectedMiniApps} />
			<Stack.Screen name={ROUTES.WALLET_CONNECTIONS} component={WalletConnections} />
			<Stack.Screen name={ROUTES.SESSIONS} component={Sessions} />

		</Stack.Navigator>
	)
}

export default SettingsStack
