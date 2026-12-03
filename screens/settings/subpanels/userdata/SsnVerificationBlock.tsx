import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Linking, Modal, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'
import { useQueryClient } from '@tanstack/react-query'
import LottieView from 'lottie-react-native'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { tint, useContainerStyles, useTextStyles } from '../../../../theme/themeUtils'

// UI
import QPButton from '../../../../ui/particles/QPButton'
import QPPressable from '../../../../ui/particles/QPPressable'
import QPModalCard from '../../../../ui/QPModalCard'
import QPNotice from '../../../../ui/particles/QPNotice'
import QPSectionHeader from '../../../../ui/particles/QPSectionHeader'
import { QPBadge } from '../../../../ui/particles/QPBadge'
import { useModalGate } from '../../../../ui/useModalGate'

// API / queries
import { userApi } from '../../../../api/userApi'
import { USER_CIP_QUERY } from '../../../../hooks/useOfacQueries'
import { DEPOSIT_ELIGIBILITY_KEY } from '../../../../hooks/useDepositEligibilityQuery'

// i18n (locale de fechas)
import { getDateLocale } from '../../../../i18n'

// Routes
import { ROUTES } from '../../../../routes'

// Toast
import { toast } from 'sonner-native'

// Icons
import QPIcon from '../../../../ui/particles/QPIcon'

// Logic (pure)
import { applyVerified, blockActionFor, classifySsnVerifyError, deriveSsnView } from './ssnVerification'
import type { SsnBlockAction } from './ssnVerification'
import type { UserCip } from '../../../../types/domain'

type Props = {
	cip: UserCip
	/** Un `block_reason` de dato faltante pide resaltar el campo de la ficha. */
	onHighlight: (field: Extract<SsnBlockAction, { kind: 'field' }>['field']) => void
	/** La ficha tiene cambios sin guardar: la consulta usa lo guardado y gastaría un intento con los datos viejos. */
	hasUnsavedChanges?: boolean
}

// Los casos se atienden solo con un ticket en el sitio de soporte, nunca por correo
const SUPPORT_URL = 'https://support.qvapay.com'

/**
 * Bloque «Verificación del SSN» (solo con `us_person` GUARDADO): contrasta SSN + nombre
 * + fecha de nacimiento del documento con registros de crédito (`POST /user/cip/verify-ssn`,
 * síncrono) y abre tarjeta y PayPal con cupo de $500/30 días. Cuatro estados derivados
 * por `deriveSsnView`: verificado · listo · reintento · bloqueado (con la acción por
 * `block_reason`). El éxito se celebra en un modal que espera a que lo cierre el usuario.
 * Nunca nombra al proveedor.
 */
const SsnVerificationBlock = ({ cip, onHighlight, hasUnsavedChanges = false }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const navigation = useNavigation()
	const queryClient = useQueryClient()

	const view = deriveSsnView(cip.ssn_verification)
	const [confirming, setConfirming] = useState(false)
	const [verifying, setVerifying] = useState(false)
	const [celebrating, setCelebrating] = useState(false)
	// En vuelo: el servidor no tiene restricción única y la llamada cobra intento
	const inFlight = useRef(false)
	// Cerrar la confirmación justo al tocar «Verificar» = ocultar un Modal recién presentado:
	// pasa por el gate para no dejar un zombi en iOS
	const confirmGate = useModalGate(confirming)
	// El éxito espera a que la confirmación termine de irse: dos `<Modal>` a la vez fallan en iOS
	const successGate = useModalGate(celebrating && !confirmGate.mounted)

	// Los cambios pueden llegar con la confirmación ya abierta: el buscador de direcciones
	// rellena la ficha cuando responde, no cuando se elige la sugerencia
	useEffect(() => {
		if (hasUnsavedChanges) { setConfirming(false) }
	}, [hasUnsavedChanges])

	const refresh = useCallback(() => {
		queryClient.invalidateQueries({ queryKey: USER_CIP_QUERY.queryKey })
		queryClient.invalidateQueries({ queryKey: DEPOSIT_ELIGIBILITY_KEY })
	}, [queryClient])

	const verify = useCallback(async () => {
		if (inFlight.current || hasUnsavedChanges) { return }
		inFlight.current = true
		setConfirming(false)
		setVerifying(true)
		try {
			const result = await userApi.verifySsn()
			if (result.success) {
				queryClient.setQueryData(USER_CIP_QUERY.queryKey, (current: UserCip | null | undefined) => applyVerified(current ?? cip, result.data))
				setCelebrating(true)
				refresh()
				return
			}
			const failure = classifySsnVerifyError(result.status, result.details)
			switch (failure.kind) {
				case 'no_match': {
					const left = failure.attemptsLeft
					const description = left === null ? undefined : t('settings.userdata.ssn.toasts.attemptsLeft', { count: left })
					toast.error(t('settings.userdata.ssn.toasts.noMatch'), { description })
					break
				}
				case 'rate_limited': toast.info(t('settings.userdata.ssn.toasts.rateLimited')); break
				case 'unavailable': toast.error(t('settings.userdata.ssn.toasts.unavailable')); break
				case 'blocked': {
					// El servidor ya no deja empezar: la ficha refrescada enseña el motivo
					const key = failure.blockReason ? `settings.userdata.ssn.block.${failure.blockReason}` : null
					toast.error(key && t(key) !== key ? t(key) : (result.error || t('settings.userdata.ssn.toasts.failed')))
					break
				}
				default: toast.error(result.error || t('settings.userdata.ssn.toasts.failed'))
			}
			// Intentos y estado (`no_match`) los recuenta el servidor
			refresh()
		} finally {
			inFlight.current = false
			setVerifying(false)
		}
	}, [cip, hasUnsavedChanges, queryClient, refresh, t])

	const runBlockAction = useCallback((action: SsnBlockAction) => {
		switch (action.kind) {
			case 'gold': navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.GOLD_CHECK, initial: false }); break
			case 'kyc': navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.KYC, initial: false }); break
			case 'field': onHighlight(action.field); break
			case 'support': Linking.openURL(SUPPORT_URL); break
			default: break
		}
	}, [navigation, onHighlight])

	const goDeposit = useCallback(() => { navigation.navigate(ROUTES.ADD, { preselectedCoin: 'CARD' }) }, [navigation])
	const closeSuccess = useCallback(() => setCelebrating(false), [])

	const formatDate = (iso: string | null) => {
		if (!iso) { return '' }
		const date = new Date(iso)
		return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(getDateLocale(), { year: 'numeric', month: 'long', day: 'numeric' })
	}

	let content: ReactNode
	if (view.phase === 'verified') {
		// 1. Verificado: fecha, cupo y acceso directo a Depositar
		content = (
			<>
				{!!view.verifiedAt && <Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{t('settings.userdata.ssn.verified.date', { date: formatDate(view.verifiedAt) })}</Text>}
				<Text style={[textStyles.body, { color: theme.colors.primaryText, marginTop: 4 }]}>{t('settings.userdata.ssn.verified.body')}</Text>
				<QPButton title={t('settings.userdata.ssn.verified.deposit')} onPress={goDeposit} icon="plus" style={styles.button} />
			</>
		)
	} else if (view.phase === 'blocked') {
		// 3. Bloqueado: el motivo del servidor y la salida que corresponde
		const action = blockActionFor(view.blockReason)
		const key = `settings.userdata.ssn.block.${view.blockReason ?? 'UNAVAILABLE'}`
		const message = t(key) !== key ? t(key) : (view.message || t('settings.userdata.ssn.block.UNAVAILABLE'))
		content = (
			<>
				<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginBottom: 6 }]}>{t('settings.userdata.ssn.hint')}</Text>
				<View style={styles.blockedRow}>
					<QPIcon name="circle-info" size={14} color={theme.colors.warningText} />
					<Text style={[textStyles.body, { color: theme.colors.primaryText, flex: 1 }]}>{message}</Text>
				</View>
				{action.kind !== 'none' && (
					<QPPressable onPress={() => runBlockAction(action)} style={styles.link} accessibilityRole="button" testID="ssn-block-action">
						<Text style={[textStyles.body, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium }]}>{t(`settings.userdata.ssn.actions.${action.kind}`)}</Text>
						<QPIcon name="chevron-right" size={12} color={theme.colors.primaryInk} />
					</QPPressable>
				)}
			</>
		)
	} else {
		// 2 y 4. Puede verificar (con el aviso de reintento si el último no casó)
		content = (
			<>
				<Text style={[textStyles.body, { color: theme.colors.secondaryText }]}>{t('settings.userdata.ssn.ready.body')}</Text>
				{view.phase === 'retry' && (
					<QPNotice tone="warning" size="sm" style={styles.notice}>{t('settings.userdata.ssn.retry.notice')}</QPNotice>
				)}
				<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, marginTop: 10 }]}>{t('settings.userdata.ssn.attempts', { count: view.attemptsLeft })}</Text>
				{hasUnsavedChanges && (
					<QPNotice tone="warning" size="sm" style={styles.notice} testID="ssn-unsaved-hint">{t('settings.userdata.ssn.unsaved')}</QPNotice>
				)}
				<QPButton
					title={verifying ? t('settings.userdata.ssn.verifying') : t('settings.userdata.ssn.button')}
					onPress={() => setConfirming(true)}
					loading={verifying}
					disabled={verifying || hasUnsavedChanges}
					icon="shield-halved"
					style={styles.button}
				/>
			</>
		)
	}

	return (
		<View style={styles.section} testID={`ssn-block-${view.phase}`}>
			<QPSectionHeader
				icon="shield-halved"
				title={t('settings.userdata.ssn.title')}
				action={view.phase === 'verified' ? <QPBadge label={t('settings.userdata.ssn.verified.pill')} tone="success" variant="solid" size="sm" pill icon="circle-check" testID="ssn-verified-pill" /> : undefined}
				style={styles.header}
			/>
			<View style={containerStyles.card}>{content}</View>

			{/* Los modales no dependen de la fase: verificar la cambia, y desmontar la confirmación a medio cerrar dejaría un zombi en iOS */}

			{/* Confirmación: la consulta cobra uno de los intentos */}
			{confirmGate.mounted && (
				<Modal visible={confirmGate.visible} onShow={confirmGate.onShow} onDismiss={confirmGate.onDismiss} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setConfirming(false)}>
					<QPPressable style={containerStyles.modalOverlay} onPress={() => setConfirming(false)}>
						<QPModalCard key={confirmGate.generation}>
							<View style={[styles.modalIcon, { backgroundColor: tint(theme, 'primary') }]}>
								<QPIcon name="shield-halved" size={28} color={theme.colors.primaryInk} />
							</View>
							<Text style={[textStyles.h4, { textAlign: 'center', marginBottom: 8, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('settings.userdata.ssn.confirm.title')}</Text>
							<Text style={[textStyles.body, { color: theme.colors.secondaryText, textAlign: 'center', marginBottom: 16 }]}>{t('settings.userdata.ssn.confirm.body')}</Text>
							<QPButton title={t('settings.userdata.ssn.confirm.accept')} onPress={verify} style={{ marginBottom: 8 }} testID="ssn-confirm-accept" />
							<QPButton title={t('common.actions.cancel')} onPress={() => setConfirming(false)} variant="ghost" />
						</QPModalCard>
					</QPPressable>
				</Modal>
			)}

			{/* Éxito: la animación termina en el check y ahí se queda hasta que el usuario cierre */}
			{successGate.mounted && (
				<Modal visible={successGate.visible} onShow={successGate.onShow} onDismiss={successGate.onDismiss} transparent animationType="fade" statusBarTranslucent onRequestClose={closeSuccess}>
					<QPPressable style={containerStyles.modalOverlay} onPress={closeSuccess}>
						<QPModalCard key={successGate.generation} testID="ssn-success-modal">
							<LottieView source={require('../../../../assets/lotties/verified.json')} autoPlay loop={false} style={styles.lottie} />
							<Text style={[textStyles.h4, { textAlign: 'center', marginBottom: 8, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('settings.userdata.ssn.success.title')}</Text>
							<Text style={[textStyles.body, { color: theme.colors.secondaryText, textAlign: 'center', marginBottom: 16 }]}>{t('settings.userdata.ssn.success.body')}</Text>
							<QPButton title={t('common.actions.understood')} onPress={closeSuccess} testID="ssn-success-close" />
						</QPModalCard>
					</QPPressable>
				</Modal>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	section: { marginTop: 16 },
	header: { marginBottom: 8 },
	blockedRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
	notice: { marginTop: 12 },
	link: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, alignSelf: 'flex-start' },
	button: { marginTop: 14 },
	lottie: { width: 120, height: 120, alignSelf: 'center', marginBottom: 8 },
	modalIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 16 },
})

export default SsnVerificationBlock
