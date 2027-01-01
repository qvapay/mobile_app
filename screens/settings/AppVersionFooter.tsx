import { useRef, useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { useTranslation } from 'react-i18next'
import DeviceInfo from 'react-native-device-info'
import ReactNativeHapticFeedback from 'react-native-haptic-feedback'

import { useTheme } from '../../theme/ThemeContext'
import { createTextStyles } from '../../theme/themeUtils'
import ContributorsSheet from './ContributorsSheet'
import { isDoubleTap } from './contributors'

const version = DeviceInfo.getVersion()
const buildNumber = DeviceInfo.getBuildNumber()

/**
 * Pie de los ajustes, con cuenta y en el modo wallet: ©, versión con su build y derechos.
 * Easter egg: dos toques seguidos abren la hoja de contribuidores. El toque anterior va en
 * un ref (no re-renderiza) y se consume al abrir, así un tercer toque no la reabre.
 */
const AppVersionFooter = () => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const [contributorsOpen, setContributorsOpen] = useState(false)
	const lastTapRef = useRef<number | null>(null)

	const onPress = () => {
		const now = Date.now()
		if (isDoubleTap(lastTapRef.current, now)) {
			lastTapRef.current = null
			ReactNativeHapticFeedback.trigger('impactLight', { enableVibrateFallback: true, ignoreAndroidSystemSettings: false })
			setContributorsOpen(true)
		} else {
			lastTapRef.current = now
		}
	}

	return (
		<>
			<Pressable testID="app-version-footer" onPress={onPress} hitSlop={12} style={styles.footer}>
				<Text style={[textStyles.h6, styles.text, { color: theme.colors.secondaryText }]}>
					{`QvaPay © ${new Date().getFullYear()} \n`}
					{`v ${version} build ${buildNumber}\n`}
					{t('settings.menu.allRightsReserved')}
				</Text>
			</Pressable>
			<ContributorsSheet visible={contributorsOpen} onClose={() => setContributorsOpen(false)} />
		</>
	)
}

const styles = StyleSheet.create({
	footer: { marginTop: 20 },
	text: { textAlign: 'center' },
})

export default AppVersionFooter
