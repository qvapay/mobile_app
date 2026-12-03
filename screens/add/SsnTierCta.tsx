import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../theme/ThemeContext'

// UI
import QPCtaCard from '../../ui/particles/QPCtaCard'

type Props = { onPress: () => void }

/**
 * Tarjeta «Verifica tu SSN para depositar con tarjeta o PayPal»: sale en Depositar
 * cuando la cuenta no tiene esos rieles pero su ficha dice persona de EE. UU. y la
 * verificación está a su alcance (`ssnCtaVisible`). Lleva a Ajustes → Datos personales,
 * donde vive la ficha CIP y el bloque de verificación.
 */
const SsnTierCta = ({ onPress }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()

	return (
		<QPCtaCard
			icon="id-card-clip"
			title={t('add.index.ssnTier.cta.title')}
			body={t('add.index.ssnTier.cta.body')}
			onPress={onPress}
			style={{ marginVertical: theme.spacing.sm }}
			testID="ssn-tier-cta"
		/>
	)
}

export default SsnTierCta
