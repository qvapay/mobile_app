import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../../theme/ThemeContext'
import type { ThemeMode } from '../../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../../theme/themeUtils'
import { useSettings } from '../../../settings/SettingsContext'
import SettingsChoiceCard from './SettingsChoiceCard'
import type { IconName } from '../../../ui/icons/map'

const OPTIONS: { id: ThemeMode, icon: IconName }[] = [
	{ id: 'auto', icon: 'circle-half-stroke' },
	{ id: 'light', icon: 'sun' },
	{ id: 'dark', icon: 'moon' },
]

/** Tema en la edición wallet-only: claro, oscuro o el del sistema (acento e iconos son de GOLD). */
const Theme = () => {
	const { t } = useTranslation()
	const { settings } = useSettings()
	const { theme, setThemeMode } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)

	return (
		<ScrollView style={containerStyles.subContainer} showsVerticalScrollIndicator={false}>
			<View style={styles.header}>
				<Text style={textStyles.h1}>{t('settings.themePanel.title')}</Text>
			</View>
			<View style={styles.options}>
				{OPTIONS.map(option => (
					<SettingsChoiceCard
						key={option.id}
						icon={option.icon}
						title={t(`settings.themePanel.options.${option.id}.title`)}
						description={t(`settings.themePanel.options.${option.id}.description`)}
						isSelected={settings.appearance.theme === option.id}
						onPress={() => { Promise.resolve(setThemeMode(option.id)).catch(() => {}) }}
					/>
				))}
			</View>
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	header: { marginBottom: 24 },
	options: { gap: 12 },
})

export default Theme
