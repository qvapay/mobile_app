import { useMemo } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { scaleType, toneInk, useTextStyles } from '../../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../../wallet/WalletContext'
import { useEffectiveRegistry } from '../../../../wallet/registry/appRpcRouter'
import { explorerAddressUrl } from '../../../../wallet/assets'

// UI
import QPAddress from '../../../../ui/particles/QPAddress'
import QPNotice from '../../../../ui/particles/QPNotice'
import QPPressable from '../../../../ui/particles/QPPressable'

/**
 * Aviso de cuenta TRON cuyo permiso de dueño es de OTRA dirección (ver
 * `wallet/tron/control.ts`): la frase ve el saldo pero no puede moverlo, y lo
 * que entre se lo queda quien la controla. Lleva al explorador, donde se ven
 * los permisos, para que no haya que fiarse solo de la app.
 *
 * @param props.controllers - Direcciones que firman en lugar de la frase.
 * @param [props.variant] - `receive`: el cuerpo habla de no recibir nada aquí.
 */
const TronControlWarning = ({ controllers, variant = 'account' }: { controllers: string[], variant?: 'account' | 'receive' }) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)

	const { addresses } = useWallet()
	const registry = useEffectiveRegistry()
	const explorerUrl = useMemo(() => {
		const chain = Object.values(registry.chains).find(c => c.kind === 'tron')
		return addresses?.tron ? explorerAddressUrl(chain, addresses.tron) : null
	}, [registry, addresses?.tron])

	const openExplorer = () => {
		if (!explorerUrl) return
		Linking.openURL(explorerUrl).catch(() => toast.error(t('crypto.wallet.asset.explorerFailed')))
	}

	const ink = toneInk(theme, 'danger')

	return (
		<QPNotice testID="tron-control-warning" tone="danger" icon="triangle-exclamation" title={t('crypto.wallet.tronControl.title')}>
			<View style={[styles.texts, { marginTop: 2, gap: theme.spacing.sm }]}>
				<Text style={[textStyles.h6, { color: ink, lineHeight: scaleType(theme, 20) }]}>
					{t(variant === 'receive' ? 'crypto.wallet.tronControl.receiveBody' : 'crypto.wallet.tronControl.body')}
				</Text>
				{controllers.length > 0 && (
					<View style={[styles.controllers, { gap: theme.spacing.xs }]}>
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.tronControl.controlledBy')}</Text>
						{controllers.map(address => (
							<QPAddress key={address} address={address} visible={{ head: 8, tail: 8 }} highlight={false} style={[textStyles.h6, { color: theme.colors.secondaryText }]} numberOfLines={1} />
						))}
					</View>
				)}
				{!!explorerUrl && (
					<QPPressable onPress={openExplorer} accessibilityRole="link" hitSlop={8}>
						<Text style={[textStyles.h6, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium }]}>{t('crypto.wallet.tronControl.explorer')}</Text>
					</QPPressable>
				)}
			</View>
		</QPNotice>
	)
}

const styles = StyleSheet.create({
	texts: { alignItems: 'flex-start' },
	controllers: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
})

export default TronControlWarning
