import { View, Text, ScrollView } from 'react-native'
import { useTranslation } from 'react-i18next'
import LottieView from 'lottie-react-native'

import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import { QPBulletList } from '../../../../ui/particles/QPList'

// Tipos
import type { ReactNode } from 'react'
import type { Theme } from '../../../../theme/ThemeContext'
import type { TextStyles, ContainerStyles } from '../../../../theme/themeUtils'
import type { Settings } from '../../../../settings/settingsConstants'

type AppLockSetupViewProps = {
	/** Paso visible: solo 'info' | 'setup' | 'confirm' llegan aquí ('changePin' lo pinta otra vista). */
	mode: 'info' | 'setup' | 'confirm' | 'changePin'
	security: Settings['security']
	/** Filas de PIN ya renderizadas por el padre (dueño de los refs y del foco). */
	setupRow: ReactNode
	confirmRow: ReactNode
	onActivate: () => void
	onSubmit: () => void
	onCancel: () => void
	isLoading?: boolean
	pinComplete?: boolean
	confirmComplete?: boolean
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

// Disabled-info / setup / confirm flow. PIN rows are pre-rendered by the parent.
const AppLockSetupView = ({ mode, security, setupRow, confirmRow, onActivate, onSubmit, onCancel, isLoading, pinComplete, confirmComplete, theme, textStyles, containerStyles }: AppLockSetupViewProps) => {

	const { t } = useTranslation()

	return (
	<View style={[containerStyles.subContainer, { justifyContent: 'space-between' }]}>
		<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false}>

			{mode === 'info' && (
				<>
					<Text style={textStyles.h1}>{t('settings.appLock.title')}</Text>
					<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
						{t('settings.appLock.setup.subtitle')}
					</Text>

					{/* Status icon */}
					<View style={{ alignItems: 'center', paddingVertical: theme.spacing.xl }}>
						<LottieView
							style={{ width: 120, height: 120 }}
							source={require('../../../../assets/lotties/security.json')}
							autoPlay
							loop={false}
						/>
					</View>

					{/* Info card */}
					<QPCard style={{ marginBottom: theme.spacing.lg }}>
						<QPBulletList
							tone="primary"
							items={[
								{ title: t('settings.appLock.setup.features.autoLock', { minutes: security.autoLockTimeout || 5 }), icon: 'shield-halved' },
								{ title: t('settings.appLock.setup.features.unlockMethods'), icon: 'fingerprint' },
								{ title: t('settings.appLock.setup.features.localOnly'), icon: 'lock' },
							]}
						/>
					</QPCard>
				</>
			)}

			{mode === 'setup' && (
				<>
					<Text style={textStyles.h1}>{t('settings.appLock.setup.createTitle')}</Text>
					<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
						{t('settings.appLock.setup.createSubtitle')}
					</Text>

					{setupRow}
				</>
			)}

			{mode === 'confirm' && (
				<>
					<Text style={textStyles.h1}>{t('settings.appLock.setup.confirmTitle')}</Text>
					<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
						{t('settings.appLock.setup.confirmSubtitle')}
					</Text>

					{confirmRow}
				</>
			)}

		</ScrollView>

		<View style={containerStyles.bottomButtonContainer}>
			{mode === 'info' && (
				<QPButton title={t('settings.appLock.setup.activateButton')} onPress={onActivate} />
			)}

			{mode === 'setup' && (
				<>
					<QPButton title={t('common.actions.continue')} onPress={onSubmit} disabled={!pinComplete} />
					<QPButton title={t('common.actions.cancel')} onPress={onCancel} style={{ marginTop: theme.spacing.smd }} variant="secondary" />
				</>
			)}

			{mode === 'confirm' && (
				<>
					<QPButton
						title={t('settings.appLock.setup.activateButton')}
						onPress={onSubmit}
						loading={isLoading}
						disabled={!confirmComplete}
					/>
					<QPButton title={t('common.actions.cancel')} onPress={onCancel} style={{ marginTop: theme.spacing.smd }} variant="secondary" />
				</>
			)}
		</View>
	</View>
	)
}

export default AppLockSetupView
