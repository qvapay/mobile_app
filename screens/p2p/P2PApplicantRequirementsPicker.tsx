import { View, Text, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

import QPPressable from '../../ui/particles/QPPressable'
import QPChip from '../../ui/particles/QPChip'
import QPNotice from '../../ui/particles/QPNotice'
import { REQUIREMENT_KEYS, REQUIREMENT_OPTIONS, EMPTY_REQUIREMENTS, activeRequirementsCount } from './p2pApplicantRequirements'
import type { ApplicantRequirements, ApplicantRequirementKey } from './p2pApplicantRequirements'
import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles } from '../../theme/themeUtils'

type Props = {
	value: ApplicantRequirements
	onChange: (next: ApplicantRequirements) => void
	theme: Theme
	textStyles: TextStyles
}

/** Etiqueta de cada valor en su chip (i18n con el número interpolado). */
const formatValue = (t: TFunction, key: ApplicantRequirementKey, v: number) =>
	t(`p2p.create.requirements.values.${key}`, { value: key === 'min_rating' ? v.toFixed(1) : v })

/**
 * Requisitos para quien aplique, dentro del acordeón de opciones avanzadas del wizard de
 * crear oferta. Un selector de chips por requisito (valores cerrados, espejo del
 * `RequirementsPicker` de qpweb): "Sin requisito" + los valores permitidos.
 */
const P2PApplicantRequirementsPicker = ({ value, onChange, theme, textStyles }: Props) => {

	const { t } = useTranslation()
	const active = activeRequirementsCount(value)

	return (
		<View style={{ gap: 12 }}>
			<View>
				<Text style={textStyles.h6}>{t('p2p.create.requirements.title')}</Text>
				<Text style={[textStyles.h7, { color: theme.colors.secondaryText, marginTop: 2 }]}>{t('p2p.create.requirements.hint')}</Text>
			</View>

			{REQUIREMENT_KEYS.map((key) => {
				const current = value[key]
				const options: (number | null)[] = [null, ...REQUIREMENT_OPTIONS[key]]
				return (
					<View key={key}>
						<Text style={[textStyles.h7, { color: theme.colors.secondaryText, marginBottom: 8 }]}>{t(`p2p.create.requirements.labels.${key}`)}</Text>
						{/* Los chips SALTAN de línea, sin carrusel: un scroll horizontal dentro del
						    formulario se quedaba con los arrastres en diagonal (cuatro filas seguidas
						    cortaban el scroll de la pantalla) y escondía opciones fuera del borde */}
						<View style={styles.chips}>
							{options.map((option) => {
								const selected = current === option
								return (
									<QPChip
										key={option ?? 'none'}
										size="md"
										selected={selected}
										onPress={() => onChange({ ...value, [key]: option })}
										label={option === null ? t('p2p.create.requirements.none') : formatValue(t, key, option)}
									/>
								)
							})}
						</View>
					</View>
				)
			})}

			{value.min_trustscore != null && (
				<QPNotice tone="warning" size="sm">{t('p2p.create.requirements.trustscoreWarning')}</QPNotice>
			)}

			{active > 0 && (
				<QPPressable onPress={() => onChange(EMPTY_REQUIREMENTS)} style={{ alignSelf: 'flex-start' }}>
					<Text style={[textStyles.h7, { color: theme.colors.secondaryText, textDecorationLine: 'underline' }]}>{t('p2p.create.requirements.clear')}</Text>
				</QPPressable>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})

export default P2PApplicantRequirementsPicker
