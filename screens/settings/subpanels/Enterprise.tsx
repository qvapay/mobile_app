import { useCallback, useEffect, useRef } from 'react'
import { View, Text, StyleSheet, ScrollView, Linking, AppState } from 'react-native'
import { useTranslation } from 'react-i18next'

// React Query
import { useQuery } from '@tanstack/react-query'
import usePullRefresh from '../../../hooks/usePullRefresh'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, tint, toneInk } from '../../../theme/themeUtils'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPLoader from '../../../ui/particles/QPLoader'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import { QPStatusBadge } from '../../../ui/particles/QPBadge'
import { QPBulletList } from '../../../ui/particles/QPList'

// API
import { userApi } from '../../../api/userApi'
import { unwrap } from '../../../api/unwrap'

// Helpers
import { getShortDateTime } from '../../../helpers'
import { statutesRowKey } from './enterprise/enterpriseForm'

// Icons
import QPIcon from '../../../ui/particles/QPIcon'

// Routes
import { ROUTES } from '../../../routes'

// Tipos
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { SettingsStackParamList } from '../../../types/navigation'

/** Estados del registro empresarial (espejo de /settings/company de la web). */
type CompanyStatus = 'pending' | 'reviewing' | 'contacted' | 'approved' | 'rejected'

/** Solicitud de registro empresarial (`GET /user/company`). */
type Company = {
	uuid: string
	company_name: string
	status: CompanyStatus
	director_name?: string
	email?: string
	activity?: string
	employee_count?: string
	statutes_sent?: boolean
	/** `TCP` en un trabajador por cuenta propia. El backend aún no lo devuelve. */
	entity_type?: string
	created_at?: string
}

// El registro es NATIVO (wizard EnterpriseRegister → POST /user/company); la
// gestión de tiendas del vendedor sigue siendo web-only y abre el navegador
const SELLER_URL = 'https://www.qvapay.com/seller'

// Mismos textos de estado que /settings/company de la web — claves de i18n
// resueltas en render (constante de módulo)
const STATUS_LABEL: Record<CompanyStatus, string> = {
	pending: 'settings.enterprise.status.pending',
	reviewing: 'settings.enterprise.status.reviewing',
	contacted: 'settings.enterprise.status.contacted',
	approved: 'settings.enterprise.status.approved',
	rejected: 'settings.enterprise.status.rejected',
}

const STATUS_EXPLAINER: Record<CompanyStatus, string> = {
	pending: 'settings.enterprise.statusExplainer.pending',
	reviewing: 'settings.enterprise.statusExplainer.reviewing',
	contacted: 'settings.enterprise.statusExplainer.contacted',
	approved: 'settings.enterprise.statusExplainer.approved',
	rejected: 'settings.enterprise.statusExplainer.rejected',
}

/**
 * Empresa — estado del registro empresarial de la cuenta (espejo móvil de
 * Ajustes → Empresa de la web). Lee `GET /user/company` vía React Query
 * (`['user','company']`) y muestra:
 *
 * - Sin empresas: beneficios + CTA al wizard nativo (EnterpriseRegister).
 * - Con empresas: tarjeta por solicitud con badge de estado (pending/reviewing/
 *   contacted/approved/rejected), datos enviados y fecha; las rechazadas
 *   ofrecen re-aplicar (mismo wizard) y las aprobadas enlazan a la gestión de
 *   tiendas del vendedor (web).
 *
 * El wizard invalida `['user','company']` al enviar; el re-check por AppState
 * cubre además cambios hechos en la web del vendedor u otro dispositivo.
 */
const Enterprise = ({ navigation }: NativeStackScreenProps<SettingsStackParamList, 'Enterprise'>) => {

	// Idioma activo
	const { t } = useTranslation()

	// Theme
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)

	// Empresas del usuario
	const { data, isPending, isError, refetch } = useQuery({
		queryKey: ['user', 'company'],
		// userApi.getCompanies declara `ApiResult<unknown>`: forma local del envelope.
		queryFn: async () => unwrap(await userApi.getCompanies()) as { companies?: Company[] } | undefined,
		placeholderData: previous => previous,
	})
	const companies = data?.companies ?? []
	const refreshControl = usePullRefresh(refetch)
	const hasApproved = companies.some((company: Company) => company.status === 'approved')

	// Re-check al volver del navegador (registro o re-aplicación en la web)
	const browserOpenedRef = useRef(false)
	useEffect(() => {
		const sub = AppState.addEventListener('change', (state) => {
			if (state === 'active' && browserOpenedRef.current) {
				browserOpenedRef.current = false
				refetch()
			}
		})
		return () => sub.remove()
	}, [refetch])

	const openInBrowser = useCallback((url: string) => {
		browserOpenedRef.current = true
		Linking.openURL(url)
	}, [])

	if (isPending && !data) return <QPLoader />

	// Error sin caché — con datos previos se pinta la lista y el refetch corre por detrás
	if (isError && !data) {
		return (
			<View style={containerStyles.subContainer}>
				<View style={styles.center}>
					<QPEmptyState
						icon="building-circle-exclamation"
						title={t('settings.enterprise.errorTitle')}
						body={t('settings.enterprise.errorBody')}
						onRetry={() => refetch()}
					/>
				</View>
			</View>
		)
	}

	// Sin empresa registrada: beneficios + CTA al wizard web
	if (companies.length === 0) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'space-between', paddingHorizontal: 20 }]}>

				<View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
					<View style={[styles.heroIcon, { backgroundColor: tint(theme, 'primary') }]}>
						<QPIcon name="building" size={28} color={theme.colors.primaryInk} />
					</View>

					<Text style={[textStyles.h1, { color: theme.colors.primaryText, marginTop: theme.spacing.md }]}>{t('settings.enterprise.emptyTitle')}</Text>
					<Text style={[textStyles.h3, { color: theme.colors.secondaryText, textAlign: 'center', marginTop: 6, marginBottom: 24 }]}>
						{t('settings.enterprise.emptyBody')}
					</Text>

					<QPCard style={styles.fullWidth}>
						<QPBulletList items={[
							{ icon: 'gem', title: t('settings.enterprise.benefits.vipBadge') },
							{ icon: 'store', title: t('settings.enterprise.benefits.marketplaceStore') },
							{ icon: 'credit-card', title: t('settings.enterprise.benefits.morePaymentMethods') },
							{ icon: 'bullhorn', title: t('settings.enterprise.benefits.promotion') },
						]} />
					</QPCard>
				</View>

				<View style={containerStyles.bottomButtonContainer}>
					<QPButton
						title={t('settings.enterprise.registerButton')}
						onPress={() => navigation.navigate(ROUTES.ENTERPRISE_REGISTER)}
					/>
				</View>

			</View>
		)
	}

	// Con solicitudes: tarjeta por empresa + gestión de tiendas si hay aprobada
	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>

				<Text style={textStyles.h1}>{t('settings.enterprise.title')}</Text>
				<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
					{t('settings.enterprise.subtitle')}
				</Text>

				<View style={{ marginTop: theme.spacing.mdl, marginBottom: theme.spacing.lg, gap: theme.spacing.smd }}>
					{companies.map((company: Company) => (
						<QPCard key={company.uuid}>

							<View style={styles.cardHeader}>
								<View style={[styles.companyIcon, { backgroundColor: tint(theme, 'primary') }]}>
									<QPIcon name="building" size={20} color={theme.colors.primaryInk} />
								</View>
								<View style={{ flex: 1 }}>
									<Text style={[textStyles.h4, { color: theme.colors.primaryText }]} numberOfLines={1}>{company.company_name}</Text>
									<QPStatusBadge
										status={company.status}
										label={STATUS_LABEL[company.status] ? t(STATUS_LABEL[company.status]) : company.status}
										style={styles.statusPill}
									/>
								</View>
							</View>

							<Text style={[textStyles.h6, { color: theme.colors.secondaryText, marginTop: theme.spacing.smd }]}>
								{STATUS_EXPLAINER[company.status] ? t(STATUS_EXPLAINER[company.status]) : ''}
							</Text>

							<View style={[styles.divider, { backgroundColor: theme.colors.line }]} />

							<QPKeyValueRow label={t('settings.enterprise.details.director')} value={company.director_name} />
							<QPKeyValueRow label={t('settings.enterprise.details.email')} value={company.email} />
							<QPKeyValueRow label={t('settings.enterprise.details.activity')} value={company.activity} />
							<QPKeyValueRow label={t('settings.enterprise.details.employees')} value={company.employee_count} />
							<QPKeyValueRow label={t('settings.enterprise.details.statutes')} value={t(statutesRowKey(company))} />
							<QPKeyValueRow label={t('settings.enterprise.details.submittedAt')} value={company.created_at ? getShortDateTime(company.created_at) : 'N/A'} last />

							{company.status === 'rejected' && (
								<QPButton
									title={t('settings.enterprise.reapplyButton')}
									onPress={() => navigation.navigate(ROUTES.ENTERPRISE_REGISTER)}
									style={{ marginTop: theme.spacing.smd }}
								/>
							)}
						</QPCard>
					))}

					{hasApproved && (
						<QPCard>
							<View style={styles.cardHeader}>
								<View style={[styles.companyIcon, { backgroundColor: tint(theme, 'success') }]}>
									<QPIcon name="store" size={20} color={toneInk(theme, 'success')} />
								</View>
								<View style={{ flex: 1 }}>
									<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('settings.enterprise.stores.title')}</Text>
									<Text style={[textStyles.h6, { color: theme.colors.secondaryText, marginTop: 2 }]}>
										{t('settings.enterprise.stores.body')}
									</Text>
								</View>
							</View>
							<QPButton
								title={t('settings.enterprise.stores.manageButton')}
								onPress={() => openInBrowser(SELLER_URL)}
								style={{ marginTop: theme.spacing.smd }}
							/>
						</QPCard>
					)}
				</View>

			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	center: {
		flex: 1,
		justifyContent: 'center',
		alignItems: 'center',
		paddingBottom: 80,
		paddingHorizontal: 20,
	},
	heroIcon: {
		width: 64,
		height: 64,
		borderRadius: 32,
		alignItems: 'center',
		justifyContent: 'center',
	},
	fullWidth: {
		width: '100%',
	},
	cardHeader: {
		flexDirection: 'row',
		alignItems: 'flex-start',
		gap: 12,
	},
	companyIcon: {
		width: 40,
		height: 40,
		borderRadius: 8,
		alignItems: 'center',
		justifyContent: 'center',
	},
	statusPill: {
		marginTop: 4,
	},
	divider: {
		height: StyleSheet.hairlineWidth,
		marginVertical: 12,
	},
})

export default Enterprise
