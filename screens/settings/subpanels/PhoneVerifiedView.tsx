import { Text, View, ScrollView } from 'react-native'
import type { ReactElement } from 'react'
import type { RefreshControlProps } from 'react-native'
import { useTranslation } from 'react-i18next'

import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPResultHero from '../../../ui/particles/QPResultHero'
import { QPBulletList } from '../../../ui/particles/QPList'

// Tipos
import type { Theme } from '../../../theme/ThemeContext'
import type { TextStyles, ContainerStyles } from '../../../theme/themeUtils'

type PhoneVerifiedViewProps = {
	/** Tirar para releer el estado (lo arma Phone). */
	refreshControl?: ReactElement<RefreshControlProps>
	userPhone?: string | null
	onRemove: () => void
	isLoading?: boolean
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

// Verified-phone state: shows the number + a remove action.
const PhoneVerifiedView = ({ refreshControl, userPhone, onRemove, isLoading, theme, textStyles, containerStyles }: PhoneVerifiedViewProps) => {
	const { t } = useTranslation()
	return (
	<View style={[containerStyles.subContainer, { justifyContent: 'space-between' }]}>
		<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>

			<Text style={textStyles.h1}>{t('settings.phone.verified.title')}</Text>
			<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
				{t('settings.phone.verified.subtitle')}
			</Text>

			{/* Status icon */}
			<QPResultHero icon="phone" tone="success" title={userPhone ?? ''} style={{ paddingVertical: theme.spacing.xl }} />

			{/* Info card */}
			<QPCard>
				<QPBulletList items={[{ title: t('settings.phone.verified.info'), icon: 'circle-check' }]} />
			</QPCard>

		</ScrollView>

		<View style={containerStyles.bottomButtonContainer}>
			<QPButton
				title={t('settings.phone.verified.removeButton')}
				onPress={onRemove}
				loading={isLoading}
				disabled={isLoading}
				variant="dangerOutline"
			/>
		</View>
	</View>
	)
}

export default PhoneVerifiedView
