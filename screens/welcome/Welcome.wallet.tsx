import type { NativeStackScreenProps } from '@react-navigation/native-stack'

import type { RootStackParamList } from '../../types/navigation'
import WelcomeActions from './WelcomeActions'
import WelcomePoster from './WelcomePoster'

/** Bienvenida de la edición sin cuenta: el cartel, sin el gesto que reabre el onboarding (esta edición no lo lleva). */
const WelcomeScreen = ({ navigation }: NativeStackScreenProps<RootStackParamList, 'Welcome'>) => (
	<WelcomePoster actions={<WelcomeActions navigation={navigation} />} />
)

export default WelcomeScreen
