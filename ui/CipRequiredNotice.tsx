import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../theme/ThemeContext'

// UI
import QPCtaCard from './particles/QPCtaCard'

import { getDateLocale } from '../i18n'
import { cipNoticeCopy } from '../helpers/cipRequirement'

import type { StyleProp, ViewStyle } from 'react-native'
import type { CipGateAction } from '../helpers/cipRequirement'
import type { CipWithdrawRequirement } from '../types/domain'

type Props = {
	requirement: CipWithdrawRequirement | null
	/** La salida de la pantalla donde sale (decide el texto). */
	action: CipGateAction
	/** Abre Ajustes → Datos personales. */
	onPress: () => void
	style?: StyleProp<ViewStyle>
}

/**
 * Aviso de la ficha CIP en una salida de valor (calco del `CipRequiredNotice` de qpweb):
 * en los días de aviso dice desde cuándo hará falta; con la salida ya frenada, en rojo,
 * qué falta. La tarjeta entera lleva a Datos personales. No se puede cerrar: es un
 * requisito, y desaparece en cuanto la ficha queda completa.
 */
const CipRequiredNotice = ({ requirement, action, onPress, style }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()

	if (!requirement) { return null }

	const blocking = requirement.blocking === true
	const { title, body } = cipNoticeCopy({ action, blocking, missing: requirement.missing, enforceFrom: requirement.enforce_from }, t, getDateLocale())

	return (
		<QPCtaCard
			icon="id-card-clip"
			tone={blocking ? 'danger' : 'primary'}
			title={title}
			body={body}
			cta={t('ui.cipNotice.cta')}
			onPress={onPress}
			style={[{ marginBottom: theme.spacing.smd }, style]}
			testID="cip-required-notice"
		/>
	)
}

export default CipRequiredNotice
