import { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { scaleType, toneInk, useTextStyles } from '../../../../theme/themeUtils'

// Wallet
import { useAuth } from '../../../../auth/AuthContext'
import { useSettings } from '../../../../settings/SettingsContext'
import { useRegistry } from '../../../../wallet/registry/useRegistry'
import { customRpcChains } from '../../../../wallet/registry/customRpcs'
import type { CustomRpcMap } from '../../../../wallet/registry/customRpcs'

// UI
import QPNotice from '../../../../ui/particles/QPNotice'
import QPPressable from '../../../../ui/particles/QPPressable'

// Routes
import { ROUTES } from '../../../../routes'

const NO_CUSTOM: CustomRpcMap = {}

/** Cadenas cuyas lecturas pasan primero por un nodo que añadió el usuario. */
export const useCustomNodeChains = (): string[] => {
	const registry = useRegistry()
	const { getSetting } = useSettings()
	const custom = getSetting('crypto', 'customRpcs', NO_CUSTOM) as CustomRpcMap
	return useMemo(() => customRpcChains(registry, custom), [registry, custom])
}

/**
 * Insignia fija junto a los saldos cuando los dice un nodo del USUARIO (R-03).
 *
 * Un nodo propio contesta lo que quiera, también un saldo que no existe. Es la estafa del
 * «cambia el nodo»: a quien vende le hacen añadir uno «para que le aparezca el pago», ve
 * el dinero y entrega lo suyo. El aviso no se puede descartar: dura lo que dure el nodo.
 *
 * @param props.chains - Nombres de las redes de ESTA pantalla que leen de un nodo propio.
 */
const CustomNodeNotice = ({ chains }: { chains: string[] }) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const navigation = useNavigation()
	const { isAuthenticated } = useAuth()

	if (chains.length === 0) { return null }

	const body = [textStyles.h6, { color: toneInk(theme, 'warning'), lineHeight: scaleType(theme, 20) }]

	return (
		<QPNotice testID="custom-node-notice" tone="warning" icon="server" title={t('crypto.wallet.customNode.title')}>
			<View style={[styles.texts, { marginTop: 2, gap: theme.spacing.xs }]}>
				<Text style={body}>{t('crypto.wallet.customNode.body', { chains: chains.join(', ') })}</Text>
				<QPPressable onPress={() => navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.RPC_NODES, initial: !isAuthenticated })} accessibilityRole="link" hitSlop={8}>
					<Text style={[textStyles.h6, { color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium }]}>{t('crypto.wallet.customNode.action')}</Text>
				</QPPressable>
			</View>
		</QPNotice>
	)
}

const styles = StyleSheet.create({
	texts: { alignItems: 'flex-start' },
})

export default CustomNodeNotice
