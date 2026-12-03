import { StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'

// Particles
import QPEmptyState from './particles/QPEmptyState'
import QPButton from './particles/QPButton'

// Routes
import { ROUTES } from '../routes'

// Tipos
import type { NavigationProp } from '@react-navigation/native'
import type { RootStackParamList } from '../types/navigation'

type EmptyTransactionsProps = {
	navigation: NavigationProp<RootStackParamList>
}

/**
 * First-use empty state for the Home transactions section: educates the new
 * user and CTAs to the action that generates the first transaction (adding
 * balance, via `ROUTES.ADD`). Es un `QPEmptyState` en tarjeta (borde solo en
 * claro, por la regla de superficies en oscuro).
 *
 * @param props
 * @param props.navigation - React Navigation object used for the CTA.
 */
const EmptyTransactions = ({ navigation }: EmptyTransactionsProps) => {

	// Context
	const { t } = useTranslation()

	return (
		<QPEmptyState
			variant="card"
			icon="receipt"
			title={t('ui.emptyTransactions.title')}
			body={t('ui.emptyTransactions.subtitle')}
			action={<QPButton title={t('ui.emptyTransactions.cta')} onPress={() => navigation.navigate(ROUTES.ADD)} size="sm" style={styles.cta} />}
		/>
	)
}

const styles = StyleSheet.create({
	cta: { width: 'auto', alignSelf: 'center', paddingHorizontal: 16 },
})

export default EmptyTransactions
