import { View, Text, ScrollView } from 'react-native'
import React from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { getDateLocale } from '../../../i18n'

// Lottie
import LottieView from 'lottie-react-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, hexToRgba, scaleType } from '../../../theme/themeUtils'

// UI Components
import GoldUpsell from './gold/GoldUpsell'

// Estado + compras de la suscripción (saldo, hoja nativa IAP y restaurar)
import useGoldSubscription, { plans } from './gold/useGoldSubscription'
import useProfileRefresh from '../../../hooks/useProfileRefresh'
import usePullRefresh from '../../../hooks/usePullRefresh'

// Icons
import QPIcon from '../../../ui/particles/QPIcon'

// Tipos
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { SettingsStackParamList } from '../../../types/navigation'

const GoldCheck = ({ navigation: _navigation }: NativeStackScreenProps<SettingsStackParamList, 'GoldCheck'>) => {

	// Idioma activo
	const { t } = useTranslation()

	// Contexts
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const insets = useSafeAreaInsets()

	// Suscripción GOLD: estado, banderas de compra y los tres flujos de alta
	const {
		selectedPlan,
		setSelectedPlan,
		goldCheckStatus,
		goldCheckExpire,
		isLoading,
		busy,
		connected,
		subscriptions,
		handleSubscribe,
		handleSubscribeIAP,
		handleRestore,
		refreshStatus,
	} = useGoldSubscription()

	// Una compra en la web llega al releer: la suscripción y el perfil, del que salen los
	// badges GOLD del resto de la app
	// Tinta del dorado: el #FFD700 de marca no se lee sobre fondo claro
	const goldInk = theme.colors.goldText

	const refreshProfile = useProfileRefresh()
	const refreshControl = usePullRefresh(() => Promise.all([refreshStatus(), refreshProfile()]))

	return (
		<ScrollView style={[containerStyles.container, { paddingHorizontal: theme.spacing.md }]} refreshControl={refreshControl}>

			<View style={containerStyles.scrollContainer}>

				{goldCheckStatus ? (
					<View style={[containerStyles.center, { paddingVertical: theme.spacing.lg }]}>
						<View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(theme.colors.gold, 0.16) }}>
							<QPIcon name="crown" size={28} color={goldInk} />
						</View>
					</View>
				) : (
					<View style={containerStyles.center}>
						<LottieView source={require('../../../assets/lotties/gold.json')} autoPlay loop={false} style={{ width: 180, height: 180 }} />
					</View>
				)}

				<Text style={[textStyles.h1, { textAlign: 'center', marginBottom: theme.spacing.lg, lineHeight: scaleType(theme, 36) }]}>
					{goldCheckStatus ? t('settings.goldCheck.alreadyGold') : t('settings.goldCheck.unlockTitle')}
				</Text>

				{/* Gold Status Display */}
				{goldCheckStatus && (
					<View style={{
						backgroundColor: hexToRgba(theme.colors.gold, 0.12),
						borderRadius: theme.borderRadius.card,
						padding: theme.spacing.md,
						marginBottom: theme.spacing.lg,
						borderWidth: 1,
						borderColor: hexToRgba(theme.colors.gold, 0.3)
					}}>
						<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
							<QPIcon name="crown" size={18} color={goldInk} style={{ marginRight: theme.spacing.sm }} />
							<Text style={[textStyles.h4, { textAlign: 'center', color: goldInk }]}>
								{t('settings.goldCheck.activeSubscription')}
							</Text>
						</View>

						{goldCheckExpire && (
							<Text style={[textStyles.text, { textAlign: 'center', color: theme.colors.primaryText }]}>
								{t('settings.goldCheck.expires', { date: new Date(goldCheckExpire).toLocaleDateString(getDateLocale()) })}
							</Text>
						)}
					</View>
				)}

				<GoldUpsell
					plans={plans}
					selectedPlan={selectedPlan}
					onSelectPlan={setSelectedPlan}
					subscriptions={subscriptions}
					connected={connected}
					busy={busy}
					isLoading={isLoading}
					onSubscribeBalance={handleSubscribe}
					onSubscribeIAP={handleSubscribeIAP}
					onRestore={handleRestore}
					insets={insets}
					theme={theme}
					textStyles={textStyles}
				/>
			</View>
		</ScrollView>
	)
}

export default GoldCheck
