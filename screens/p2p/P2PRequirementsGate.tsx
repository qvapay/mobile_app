import { useCallback } from 'react'
import { View, Text, ScrollView, StyleSheet } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import QPIcon from '../../ui/particles/QPIcon'
import type { IconName } from '../../ui/icons/map'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ROUTES } from '../../routes'
import { supportsLiquidGlass } from '../../helpers/liquidGlass'
import useTabBarClearance from '../../hooks/useTabBarClearance'
import useProfileRefresh from '../../hooks/useProfileRefresh'
import usePullRefresh from '../../hooks/usePullRefresh'
import QPPressable from '../../ui/particles/QPPressable'
import { surfaceCard, tint } from '../../theme/themeUtils'
import { missingP2PRequirements } from './p2pRequirements'

import type { P2PRequirementKey } from './p2pRequirements'

import type { NavigationProp } from '@react-navigation/native'
import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles, ContainerStyles } from '../../theme/themeUtils'
import type { RootStackParamList } from '../../types/navigation'
import type { User } from '../../types/domain'

type P2PRequirementsGateProps = {
	user: User
	navigation: NavigationProp<RootStackParamList>
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
	/**
	 * Requisito que señaló el backend en su 400. Manda sobre el perfil local:
	 * si el servidor dice que falta el KYC, se pinta pendiente aunque la copia
	 * cacheada del usuario diga que está hecho.
	 */
	serverMissing?: P2PRequirementKey | null
	/** Vuelve a preguntar al servidor (el gate de su 400); el perfil se relee aquí. */
	onRecheck?: () => void
}

// Shown when the user hasn't met the P2P requirements (KYC + phone + telegram).
// Shared by the P2P marketplace and the create-offer screens.
const P2PRequirementsGate = ({ user, navigation, theme, textStyles, containerStyles, serverMissing = null, onRecheck }: P2PRequirementsGateProps) => {

	const { t } = useTranslation()

	// Cada paso se completa en otra pantalla, y Telegram incluso fuera de la app: al volver
	// se relee el perfil, que es de donde salen los checks. Sin esto el gate no se iba
	// hasta reiniciar
	const refreshProfile = useProfileRefresh()
	useFocusEffect(useCallback(() => { refreshProfile() }, [refreshProfile]))
	const refreshControl = usePullRefresh(async () => { await refreshProfile(); onRecheck?.() })

	const isPending = (key: P2PRequirementKey, localPassed: boolean) => !localPassed || serverMissing === key

	// `route` acotada a los tres subpaneles que usa: con más de 25 pantallas en SettingsStackParamList
	// TypeScript deja de casar `keyof` contra la unión discriminada de `navigate` (límite de 25)
	const requirements: { key: string, label: string, description: string, icon: IconName, passed: boolean, route: 'KYC' | 'Phone' | 'Telegram' }[] = [
		{ key: 'kyc', label: t('p2p.requirements.kyc.label'), description: t('p2p.requirements.kyc.description'), icon: 'shield-halved', passed: !isPending('kyc', !!user.kyc), route: ROUTES.KYC },
		{ key: 'phone', label: t('p2p.requirements.phone.label'), description: t('p2p.requirements.phone.description'), icon: 'phone', passed: !isPending('phone', !!user.phone_verified), route: ROUTES.PHONE },
		{ key: 'telegram', label: t('p2p.requirements.telegram.label'), description: t('p2p.requirements.telegram.description'), icon: 'telegram', passed: !isPending('telegram', !!user.telegram_id), route: ROUTES.TELEGRAM },
	]

	// El acceso al P2P también puede estar cerrado por la cuenta (p2p_enabled),
	// y eso no lo arregla ningún paso de esta lista: se dice explícitamente en
	// vez de dejar tres checks verdes sin explicación.
	// Vive dentro del tab P2P: fuera de iOS 26+ la barra inferior flota encima
	const insets = useSafeAreaInsets()
	const tabBarClearance = useTabBarClearance()

	const accountBlocked = serverMissing === 'p2p_enabled' || missingP2PRequirements(user).includes('p2p_enabled')
	// Con los tres pasos hechos, lo normal es que el acceso aún no se haya activado:
	// qpweb lo enciende con un cron cada pocos minutos, no al completar el último paso
	const allStepsDone = requirements.every(req => req.passed)

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={[styles.requirementsContainer, !supportsLiquidGlass && { paddingBottom: 32 + insets.bottom + tabBarClearance }]} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
				<QPIcon name="triangle-exclamation" size={32} color={theme.colors.warningText} />
				<Text style={[textStyles.h2, { color: theme.colors.primaryText, marginTop: 16 }]}>{t('p2p.requirements.title')}</Text>
				<Text style={[textStyles.body, { color: theme.colors.secondaryText, textAlign: 'center', marginTop: 8, marginBottom: 24 }]}>
					{t('p2p.requirements.subtitle', { done: requirements.filter(req => req.passed).length })}
				</Text>

				{requirements.map((req) => (
					<QPPressable
						key={req.key}
						style={[
							req.passed
								? { backgroundColor: tint(theme, 'success'), borderRadius: theme.borderRadius.card, ...(!theme.isDark && { borderWidth: 1, borderColor: tint(theme, 'success', 'ring') }) }
								: surfaceCard(theme),
							styles.requirementCard,
						]}
						onPress={() => !req.passed && navigation.navigate(ROUTES.SETTINGS_STACK, { screen: req.route, initial: false })}
						disabled={req.passed}
					>
						<QPIcon
							name={req.passed ? 'circle-check' : req.icon}
							size={20}
							color={req.passed ? theme.colors.successText : theme.colors.secondaryText}
						/>
						<View style={{ flex: 1 }}>
							<Text style={[textStyles.h5, { color: req.passed ? theme.colors.successText : theme.colors.primaryText }]}>{req.label}</Text>
							{!req.passed && (
								<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: 2 }]}>{req.description}</Text>
							)}
						</View>
						{!req.passed && (
							<QPIcon name="chevron-right" size={14} color={theme.colors.secondaryText} />
						)}
					</QPPressable>
				))}

				{accountBlocked && (
					<Text style={[textStyles.caption, { color: theme.colors.secondaryText, textAlign: 'center', marginTop: 16 }]}>
						{t(allStepsDone ? 'p2p.requirements.activating' : 'p2p.requirements.accountBlocked')}
					</Text>
				)}
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	requirementsContainer: {
		alignItems: 'center',
		paddingVertical: 32,
	},
	requirementCard: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
		padding: 16,
		marginBottom: 12,
		width: '100%',
	},
})

export default P2PRequirementsGate
