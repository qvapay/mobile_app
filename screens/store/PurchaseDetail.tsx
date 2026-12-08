import { useEffect } from 'react'
import { View, Text, StyleSheet, ScrollView } from 'react-native'
import FastImage from '@d11/react-native-fast-image'
import type { ReactElement } from 'react'
import type { RefreshControlProps } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import { createContainerStyles, createTextStyles } from '../../theme/themeUtils'

// UI Particles
import QPButton from '../../ui/particles/QPButton'
import QPCard from '../../ui/particles/QPCard'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'
import { QPStatusBadge } from '../../ui/particles/QPBadge'
import ReceiptCard from '../../ui/store/ReceiptCard'
import QPLoader from '../../ui/particles/QPLoader'
import EsimInstallCard from './esim/EsimInstallCard'
import { accountEsimActivation, esimReady } from './esim/esimRules'

// Routes
import { ROUTES } from '../../routes'

// Data (React Query)
import { usePurchaseDetailQuery } from './storeQueries'

// CDN helper
import { mediaUrl } from '../../helpers/mediaUrl'

// Pull-to-refresh
import { createHiddenRefreshControl } from '../../ui/QPRefreshIndicator'

// Helpers
import { getShortDateTime, statusText, getFirstChunk } from '../../helpers'

// Toast
import { toast } from 'sonner-native'
import QPFitText from '../../ui/particles/QPFitText'

// i18n
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

import type { RootStackParamList } from '../../types/navigation'
import type { Transaction } from '../../types/domain'

// Get logo URL (same pattern as QPProduct)
const getLogoUrl = (logo: string | null | undefined) => mediaUrl(logo) || ''

// Localized labels for receipt fields: i18n KEYS resueltas con t() en render
const receiptLabelKeys: Record<string, string> = {
	voucherId: 'store.purchaseDetail.receiptLabels.voucherId',
	epin: 'store.purchaseDetail.receiptLabels.epin',
	confirmationNumber: 'store.purchaseDetail.receiptLabels.confirmationNumber',
	send: 'store.purchaseDetail.receiptLabels.send',
	currency: 'store.purchaseDetail.receiptLabels.currency',
	deliveryType: 'store.purchaseDetail.receiptLabels.deliveryType',
	redemptionUrl: 'store.purchaseDetail.receiptLabels.redemptionUrl',
	expiresAt: 'store.purchaseDetail.receiptLabels.expiresAt',
	instructions: 'store.purchaseDetail.receiptLabels.instructions',
}

// `receipt.extraCode` es el segundo dato de la tarjeta: el Access Number que
// Target pide junto al número de tarjeta, o un número de serie (`reference`).
// Su etiqueta depende de `service_data.extra_code_kind`.
const extraCodeLabelKeys: Record<string, string> = {
	access_number: 'store.purchaseDetail.extraCode.accessNumber',
	security_code: 'store.purchaseDetail.extraCode.securityCode',
	pin: 'store.purchaseDetail.extraCode.pin',
	reference: 'store.purchaseDetail.extraCode.reference',
}

// Valores del recibo que se copian con un toque
const COPIABLE_RECEIPT_KEYS = new Set(['voucherId', 'epin', 'confirmationNumber', 'extraCode'])

/**
 * Receipt view for a single store purchase (top-up or gift card).
 * Expects `route.params.purchaseId` and fetches `GET /store/my/{id}`.
 * Renders provider receipt fields (voucher ID, ePIN, confirmation, redemption URL…)
 * with copy-to-clipboard on sensitive values.
 */
const PurchaseDetail = ({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'PurchaseDetail'>) => {

	const { purchaseId } = route.params

	// Contexts
	const { t } = useTranslation()
	const { theme, styles: themeStyles } = useTheme()
	const containerStyles = createContainerStyles(theme)
	const textStyles = createTextStyles(theme)

	// Data: la query hace el fetch y cachea el recibo por id
	const query = usePurchaseDetailQuery(purchaseId)
	const purchase = query.data || null
	const isLoading = query.isPending
	const { refetch: fetchDetail } = query

	// El toast solo cuando no hay NADA que pintar
	useEffect(() => {
		if (query.isError && !query.data) {
			toast.error(i18n.t('store.toasts.error'), { description: query.error?.message || i18n.t('store.purchaseDetail.toasts.loadError') })
		}
	}, [query.isError, query.data, query.error])

	// Loading state — global loading bar handles the indicator
	if (isLoading) { return <View style={containerStyles.subContainer} /> }

	// Error state
	if (!purchase) {
		return (
			<View style={[containerStyles.subContainer, { justifyContent: 'center' }]}>
				<QPEmptyState
					icon="receipt"
					title={t('store.purchaseDetail.notFound')}
					action={<QPButton title={t('common.actions.back')} onPress={() => navigation.goBack()} size="md" />}
				/>
			</View>
		)
	}

	const logoUrl = getLogoUrl(purchase.service?.logo)
	const serviceData = purchase.service_data || {}
	const receipt = serviceData.receipt || {}
	// Sin vacíos ni campos internos ANTES de pintar, así la última fila visible
	// es la que pierde el borde (antes lo perdía una fila vacía)
	const receiptRows = Object.entries(receipt).filter(([key, val]) => val && key !== 'currencyDivisor' && key !== 'accountId')
	// eSIM: los datos de instalación, o «preparando» mientras el proveedor la emite (la query se relee sola)
	const isEsim = serviceData.esim != null
	const esim = isEsim ? accountEsimActivation(serviceData.esim) : null
	const receiptLabel = (key: string): string => {
		if (key === 'extraCode') {
			const kindKey = extraCodeLabelKeys[serviceData.extra_code_kind || '']
			if (kindKey) return t(kindKey)
			return serviceData.extra_code_label || t(extraCodeLabelKeys.reference)
		}
		return receiptLabelKeys[key] ? t(receiptLabelKeys[key]) : key
	}

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView
				style={styles.scrollView}
				showsVerticalScrollIndicator={false}
				refreshControl={createHiddenRefreshControl(isLoading, fetchDetail) as ReactElement<RefreshControlProps>}
			>

				{/* Service Header */}
				<View style={styles.serviceHeader}>
					{logoUrl ? (
						<View style={[styles.logoContainer, { backgroundColor: theme.colors.elevationLight }]}>
							<FastImage source={{ uri: logoUrl, priority: FastImage.priority.normal, cache: FastImage.cacheControl.immutable }} style={themeStyles.container.fill} resizeMode={FastImage.resizeMode.contain} />
						</View>
					) : null}
					<Text style={[textStyles.h3, { textAlign: 'center' }]}>{purchase.service?.name}</Text>
					<QPStatusBadge status={purchase.status as string} label={statusText(purchase.status as string)} style={styles.centered} />
				</View>

				{/* Amount */}
				<View style={styles.amountSection}>
					<QPFitText style={[textStyles.amount, { color: theme.colors.dangerText, fontSize: theme.typography.fontSize.display }]}>
						-${Number(purchase.amount).toFixed(2)}
					</QPFitText>
				</View>

				{/* Purchase Details Card */}
				<QPCard title={t('store.purchaseDetail.detailsTitle')} style={styles.card}>
					<QPKeyValueRow label={t('store.purchaseDetail.fields.service')} value={purchase.service?.name} />
					<QPKeyValueRow label={t('store.purchaseDetail.fields.amount')} value={`$${Number(purchase.amount).toFixed(2)}`} numeric />
					{serviceData.brand ? <QPKeyValueRow label={t('store.purchaseDetail.fields.brand')} value={serviceData.brand} /> : null}
					{serviceData.country ? <QPKeyValueRow label={t('store.purchaseDetail.fields.country')} value={serviceData.country} /> : null}
					{serviceData.productType ? <QPKeyValueRow label={t('store.purchaseDetail.fields.type')} value={serviceData.productType} /> : null}
					{serviceData.plan ? <QPKeyValueRow label={t('store.esim.buy.plan')} value={serviceData.plan} /> : null}
					{purchase.notes ? (
						<QPKeyValueRow label={t('store.purchaseDetail.fields.notes')}>
							<Text style={[textStyles.h6, styles.notes, { color: theme.colors.primaryText }]}>{purchase.notes}</Text>
						</QPKeyValueRow>
					) : null}
					<QPKeyValueRow label={t('store.purchaseDetail.fields.date')} value={getShortDateTime(purchase.created_at as string)} last />
				</QPCard>

				{esim && (esimReady(esim)
					? <View style={styles.card}><EsimInstallCard esim={esim} testID="purchase-esim" /></View>
					: (
						<QPCard icon="globe" title={t('store.esim.install.preparing')} style={styles.card} testID="purchase-esim-preparing">
							<View style={styles.preparing}>
								<QPLoader />
								<Text style={[textStyles.caption, styles.centeredText, { color: theme.colors.secondaryText }]}>{t('store.esim.install.preparingBody')}</Text>
							</View>
						</QPCard>
					))}

				{/* Recibo: solo con datos; el enlace de canje se abre con un toque */}
				<ReceiptCard
					title={t('store.purchaseDetail.receipt')}
					style={styles.card}
					rows={receiptRows.map(([key, val]) => ({ key, label: receiptLabel(key), value: String(val), copy: COPIABLE_RECEIPT_KEYS.has(key), link: key === 'redemptionUrl' }))}
				/>

				{/* Provider Info Card */}
				{(serviceData.providerTransactionId || serviceData.providerStatus) && (
					<QPCard
						icon="server"
						title={t('store.purchaseDetail.provider')}
						aside={serviceData.providerStatus
							? <QPStatusBadge status={serviceData.providerStatus === 'SUCCESSFUL' ? 'paid' : 'pending'} label={serviceData.providerStatus} size="sm" />
							: null}
						style={styles.card}
					>
						{serviceData.providerTransactionId ? (
							<QPKeyValueRow label={t('store.purchaseDetail.fields.transactionId')} value={getFirstChunk(serviceData.providerTransactionId)} copy last />
						) : null}
					</QPCard>
				)}

				{/* Link to Transaction */}
				{purchase.transaction?.uuid && (
					<View style={[containerStyles.bottomButtonContainer, { marginTop: theme.spacing.md }]}>
						<QPButton
							title={t('store.purchaseDetail.viewTransaction')}
							icon="arrow-up-right-from-square"
							// El detalle solo trae estos cuatro campos del movimiento: la pantalla
							// Transaction espera el objeto completo, así que se castea aquí
							onPress={() => navigation.navigate(ROUTES.TRANSACTION, { transaction: { uuid: purchase.transaction!.uuid, amount: purchase.amount, status: purchase.status, created_at: purchase.created_at } as unknown as Transaction })}
						/>
					</View>
				)}

			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	scrollView: {
		flex: 1,
	},
	serviceHeader: {
		alignItems: 'center',
		paddingTop: 12,
		gap: 12,
	},
	centered: { alignSelf: 'center' },
	logoContainer: {
		width: 72,
		height: 72,
		borderRadius: 16,
		overflow: 'hidden',
		alignItems: 'center',
		justifyContent: 'center',
	},
	amountSection: {
		alignItems: 'center',
		paddingVertical: 20,
	},
	card: {
		marginTop: 16,
		paddingVertical: 12,
	},
	notes: { flexShrink: 1, textAlign: 'right' },
	preparing: { alignItems: 'center', gap: 12, paddingVertical: 8 },
	centeredText: { textAlign: 'center' },
})

export default PurchaseDetail
