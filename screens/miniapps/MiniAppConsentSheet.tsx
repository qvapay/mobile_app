import { useState } from 'react'
import { View, Text, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import QPIcon from '../../ui/particles/QPIcon'
import type { IconName } from '../../ui/icons/map'
import { useQueryClient } from '@tanstack/react-query'

import QPSheet from '../../ui/QPSheet'
import QPCard from '../../ui/particles/QPCard'
import QPButton from '../../ui/particles/QPButton'
import { useTheme } from '../../theme/ThemeContext'
import { useTextStyles } from '../../theme/themeUtils'

import { miniappsApi } from '../../api/miniappsApi'
import type { BridgeError } from '../../miniapps/protocol'
import { authorizeFailureError, bridgeErrors } from './bridgeErrors'
import MiniAppIcon from './MiniAppIcon'
import { MINIAPPS_ROOT } from './miniappsQueries'
import type { MiniApp, MiniAppAuthorization, MiniAppScope } from '../../types/domain'

/** Qué comparte cada scope: el icono y la clave del texto que lo explica. */
const SCOPE_ROWS: Record<MiniAppScope, { icon: IconName, key: string }> = {
	profile: { icon: 'user', key: 'miniapps.consent.scopes.profile' },
	kyc: { icon: 'shield-halved', key: 'miniapps.consent.scopes.kyc' },
}

type Props = {
	app: MiniApp
	scopes: MiniAppScope[]
	onAllow: (result: MiniAppAuthorization) => void
	onDeny: (error?: BridgeError) => void
}

/**
 * Hoja nativa de consentimiento de identidad ("Iniciar sesión con QvaPay").
 * Lista exactamente lo que la mini-app recibirá y recuerda lo que NUNCA
 * recibe (contraseña, sesión, saldo). Al permitir, qpweb guarda el permiso y
 * devuelve el payload firmado que se entrega a la mini-app.
 */
const MiniAppConsentSheet = ({ app, scopes, onAllow, onDeny }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const queryClient = useQueryClient()
	const [loading, setLoading] = useState(false)

	const allow = async () => {
		if (loading) return
		setLoading(true)
		const result = await miniappsApi.authorize(app.slug, scopes)
		setLoading(false)
		if (result.success) {
			if (result.data) {
				queryClient.invalidateQueries({ queryKey: MINIAPPS_ROOT })
				onAllow(result.data)
			} else {
				onDeny(bridgeErrors.authorizeFailed())
			}
		} else {
			toast.error(t('miniapps.consent.failed'), { description: result.error })
			onDeny(authorizeFailureError(result.status))
		}
	}

	return (
		<QPSheet visible onClose={() => onDeny()} dismissable={!loading}>
			<View style={styles.header}>
				<MiniAppIcon app={app} size={64} />
				<Text style={[textStyles.h3, styles.center, { marginTop: 12 }]}>{t('miniapps.consent.title', { name: app.name })}</Text>
				<Text style={[textStyles.h6, styles.center, { color: theme.colors.secondaryText, marginTop: 4 }]}>{t('miniapps.consent.subtitle')}</Text>
			</View>

			<QPCard style={styles.card}>
				{scopes.map(scope => (
					<View key={scope} style={styles.row}>
						<QPIcon name={SCOPE_ROWS[scope].icon} size={16} color={theme.colors.primaryInk} style={styles.rowIcon} />
						<Text style={[textStyles.h6, { color: theme.colors.primaryText, flex: 1 }]}>{t(SCOPE_ROWS[scope].key)}</Text>
					</View>
				))}
			</QPCard>

			<View style={styles.notice}>
				<QPIcon name="lock" size={12} color={theme.colors.secondaryText} />
				<Text style={[textStyles.h7, { color: theme.colors.secondaryText, flex: 1, marginLeft: 8 }]}>{t('miniapps.consent.never')}</Text>
			</View>

			<View style={styles.actions}>
				<QPButton title={t('miniapps.consent.allow')} onPress={allow} loading={loading} disabled={loading} textStyle={{ color: theme.colors.buttonText }} />
				<QPButton title={t('miniapps.consent.deny')} onPress={() => onDeny()} disabled={loading} variant="ghost" />
			</View>
		</QPSheet>
	)
}

const styles = StyleSheet.create({
	header: { alignItems: 'center', paddingTop: 8 },
	center: { textAlign: 'center' },
	card: { paddingVertical: 4, marginTop: 20 },
	row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
	rowIcon: { width: 28 },
	notice: { flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingHorizontal: 4 },
	actions: { marginTop: 16, gap: 4 },
})

export default MiniAppConsentSheet
