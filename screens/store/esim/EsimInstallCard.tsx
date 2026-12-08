import { Linking, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../../theme/ThemeContext'
import { useTextStyles } from '../../../theme/themeUtils'
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPKeyValueRow from '../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../ui/particles/QPNotice'
import QPQRCode from '../../../ui/particles/QPQRCode'

import { appleEsimInstallUrl, esimLpaOf, esimMatchingIdOf, iosSupportsEsimLink, isHttpUrl } from '../guest/guestRules'
import type { EsimActivation } from '../../../types/domain'

/** La guía con cuenta llega como ruta de qpweb (`/esim/install`); sin cuenta, como texto del proveedor. */
const guideUrlOf = (instructions: string | null | undefined): string | null => {
	const text = String(instructions ?? '').trim()
	if (isHttpUrl(text)) return text
	if (/^\/[\w\-/]*$/.test(text)) return `https://www.qvapay.com${text}`
	return null
}

/**
 * Cómo instalar una eSIM comprada: el QR del perfil (se escanea desde otro teléfono o desde los
 * ajustes de datos móviles), la instalación directa en iPhone (iOS 17.4+) y los códigos para
 * hacerlo a mano. La usan el detalle de una compra con cuenta y la entrega sin cuenta.
 */
const EsimInstallCard = ({ esim, testID }: { esim: EsimActivation, testID?: string }) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const { width } = useWindowDimensions()

	const lpa = esimLpaOf({ lpa: esim.lpa, smdpAddress: esim.smdp_address, activationCode: esim.matching_id })
	const matchingId = lpa ? esimMatchingIdOf(lpa, esim.matching_id) : (esim.matching_id || '')
	const canInstallHere = Platform.OS === 'ios' && !!lpa && iosSupportsEsimLink(Platform.Version)
	const guideUrl = guideUrlOf(esim.instructions)
	const instructionsText = !guideUrl && esim.instructions ? String(esim.instructions).trim() : ''
	const qrSize = Math.min(width - 112, 220)

	const manualRows = [
		esim.smdp_address ? { key: 'smdp', label: t('store.esim.install.smdp'), value: esim.smdp_address } : null,
		matchingId ? { key: 'activation', label: t('store.esim.install.activationCode'), value: matchingId } : null,
		esim.confirmation_code ? { key: 'confirmation', label: t('store.esim.install.confirmationCode'), value: esim.confirmation_code } : null,
		esim.iccid ? { key: 'iccid', label: t('store.esim.install.iccid'), value: esim.iccid } : null,
	].filter((row): row is { key: string, label: string, value: string } => row !== null)

	return (
		<View style={styles.stack} testID={testID}>
			<QPCard icon="qrcode" iconTone="success" title={t('store.esim.install.title')}>
				{!!lpa && (
					<View style={styles.qr}>
						{/* Negro sobre blanco y con margen: lo escanea la cámara de otro teléfono */}
						<QPQRCode data={lpa} size={qrSize} level="M" eyeColor="#000000" testID="esim-qr" />
						<Text style={[textStyles.caption, styles.centered, { color: theme.colors.secondaryText }]}>{t('store.esim.install.scan')}</Text>
					</View>
				)}
				{canInstallHere && (
					<QPButton title={t('store.esim.install.installHere')} icon="mobile-screen-button" size="lg" onPress={() => { Linking.openURL(appleEsimInstallUrl(lpa)).catch(() => {}) }} testID="esim-install-here" />
				)}
			</QPCard>

			{manualRows.length > 0 && (
				<QPCard title={t('store.esim.install.manual')}>
					{manualRows.map((row, index) => (
						<QPKeyValueRow key={row.key} label={row.label} value={row.value} mono copy last={index === manualRows.length - 1} testID={`esim-${row.key}`} />
					))}
				</QPCard>
			)}

			{Platform.OS === 'android' && <Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{t('store.esim.install.androidSteps')}</Text>}
			{!!instructionsText && <Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{instructionsText}</Text>}
			{!!guideUrl && <QPButton title={t('store.esim.install.guide')} variant="ghost" size="md" icon="arrow-up-right-from-square" onPress={() => { Linking.openURL(guideUrl).catch(() => {}) }} />}

			<QPNotice tone="warning" size="sm">{t('store.esim.install.oneTime')}</QPNotice>
		</View>
	)
}

const styles = StyleSheet.create({
	stack: { gap: 12 },
	qr: { alignItems: 'center', gap: 12, paddingVertical: 8 },
	centered: { textAlign: 'center' },
})

export default EsimInstallCard
