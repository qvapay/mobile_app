import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Routes
import { ROUTES } from '../../routes'
import type { RootStackParamList } from '../../types/navigation'

// Settings Context
import { useSettings } from '../../settings/SettingsContext'

// Hero + CTAs compartidos
import WelcomeActions from './WelcomeActions'
import WelcomePoster from './WelcomePoster'

type Props = NativeStackScreenProps<RootStackParamList, 'Welcome'>

/**
 * Unauthenticated landing screen. El hero es el «Cartel» (`WelcomePoster.tsx`), el mismo de
 * iOS; los CTAs (wallet, tienda sin cuenta, login / registro, términos, versión) viven en
 * WelcomeActions. Hidden gesture: mantener 3 s el titular re-arma el onboarding
 * (`appearance.firstTime` + reset a Onboard); la edición sin cuenta no lo lleva.
 */
const WelcomeScreen = ({ navigation }: Props) => {

	// Settings context
	const { updateSetting } = useSettings()

	// Long press en el headline → re-armar el onboarding
	const handleSecretLongPress = async () => {
		try {
			await updateSetting('appearance', 'firstTime', true)
			navigation.reset({ index: 0, routes: [{ name: ROUTES.ONBOARD_SCREEN }] })
		} catch { /* error resetting app */ }
	}

	return (
		<WelcomePoster
			onSecretLongPress={handleSecretLongPress}
			actions={<WelcomeActions navigation={navigation} />}
		/>
	)
}

export default WelcomeScreen
