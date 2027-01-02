import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native'
// ScrollView de Gesture Handler: coordina su scroll con el pan de las asas de orden
import { ScrollView } from 'react-native-gesture-handler'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { rowDivider, surfaceCard, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { isAssetVisible } from '../../../wallet/assets'
import type { AssetView } from '../../../wallet/assets'
import { DUST_USD_THRESHOLD } from '../../../wallet/dust'
import { useWalletAssets } from './walletQueries'
import { formatUsd } from './walletFormat'

// Settings
import { useSettings } from '../../../settings/SettingsContext'

// UI
import QPAssetIcon from '../../../ui/particles/QPAssetIcon'
import QPCard from '../../../ui/particles/QPCard'
import AssetOrderList from './components/AssetOrderList'

/**
 * "Gestionar activos": un switch por activo de TODO el registry, agrupado por
 * red. Encender/apagar guarda solo lo que el usuario toca
 * (`crypto.visibleAssets`); lo no tocado sigue la regla por defecto (lista
 * base + cualquiera con saldo), así un token nuevo del registry con fondos
 * aparece solo.
 *
 * Arriba, el ORDEN de la home: los activos visibles se arrastran desde su asa
 * (`crypto.assetOrder`), todos, también los QUSD que salen primero de fábrica.
 * "Volver a automático" borra el orden manual.
 */
const WalletManageAssets = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	const { all, visible, prefs, setAssetVisible, order, setAssetOrder, pinned, setPinned } = useWalletAssets()
	// Dos listas: lo fijado se ordena entre sí y siempre queda por encima del resto
	const pinnedVisible = useMemo(() => visible.filter(asset => pinned.includes(asset.id)), [visible, pinned])
	const rest = useMemo(() => visible.filter(asset => !pinned.includes(asset.id)), [visible, pinned])
	// Un fijado que ahora está oculto sigue fijado, detrás
	const reorderPinned = (ids: string[]) => setPinned([...ids, ...pinned.filter(id => !ids.includes(id))])
	// Los fijados también se anotan: al soltar uno se queda arriba y no cae al final
	const reorderRest = (ids: string[]) => setAssetOrder([...pinnedVisible.map(asset => asset.id), ...ids])
	// Mientras se arrastra, el scroll se bloquea para que no compita con el gesto
	const [dragging, setDragging] = useState(false)
	const { getSetting, updateSetting } = useSettings()
	const hideDust = getSetting('crypto', 'hideDust', true) as boolean

	const groups = useMemo(() => {
		const byChain = new Map<string, AssetView[]>()
		all.forEach(asset => byChain.set(asset.chainKey, [...(byChain.get(asset.chainKey) ?? []), asset]))
		return [...byChain.values()]
	}, [all])

	return (
		<ScrollView style={containerStyles.subContainer} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} scrollEnabled={!dragging}>
			<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.manage.subtitle')}</Text>

			{/* Dust: entradas pequeñas (spam / address poisoning) fuera de la actividad */}
			<QPCard style={styles.dustCard}>
				<View style={styles.info}>
					<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('crypto.wallet.manage.hideDust')}</Text>
					<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{t('crypto.wallet.manage.hideDustHint', { amount: formatUsd(getSetting('crypto', 'dustMinUsd', DUST_USD_THRESHOLD) as number) })}</Text>
				</View>
				<Switch value={hideDust} onValueChange={value => { updateSetting('crypto', 'hideDust', value) }} trackColor={{ false: theme.colors.tertiaryText, true: theme.colors.primary }} />
			</QPCard>

			{/* Lo que el usuario fijó manteniendo pulsada la fila en la wallet */}
			{pinnedVisible.length > 0 && (
				<View style={styles.group}>
					<Text style={[textStyles.kicker, styles.groupTitle, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.manage.pinnedTitle')}</Text>
					<View style={surfaceCard(theme)}>
						<AssetOrderList assets={pinnedVisible} onReorder={reorderPinned} onDraggingChange={setDragging} />
					</View>
				</View>
			)}

			{/* Orden de la home de la wallet */}
			{rest.length > 1 && (
				<View style={styles.group}>
					<View style={styles.orderHeader}>
						<Text style={[textStyles.kicker, styles.groupTitle, { color: theme.colors.secondaryText }]}>
							{t('crypto.wallet.manage.orderTitle')}
						</Text>
						{order.length > 0 ? (
							<Pressable onPress={() => setAssetOrder([])} hitSlop={8} accessibilityRole="button" testID="wallet-manage-order-reset">
								<Text style={{ color: theme.colors.primaryInk, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.fontSize.xs }}>{t('crypto.wallet.manage.orderReset')}</Text>
							</Pressable>
						) : (
							<Text style={{ color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>{t('crypto.wallet.manage.orderAuto')}</Text>
						)}
					</View>
					<View style={surfaceCard(theme)}>
						<AssetOrderList assets={rest} onReorder={reorderRest} onDraggingChange={setDragging} />
					</View>
					<Text style={[styles.orderHint, { color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }]}>
						{t('crypto.wallet.manage.orderHint')}
					</Text>
				</View>
			)}

			{groups.map(group => (
				<View key={group[0].chainKey} style={styles.group}>
					<Text style={[textStyles.kicker, styles.groupTitle, { color: theme.colors.secondaryText }]}>
						{group[0].chainName}
					</Text>
					<QPCard flush style={{ paddingHorizontal: theme.spacing.smd }}>
						{group.map((asset, index) => (
							<View key={asset.id} style={[styles.row, rowDivider(theme, index === group.length - 1)]}>
								<QPAssetIcon logoTick={asset.logoTick} networkTick={asset.networkTick} size={34} />
								<View style={styles.info}>
									<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{asset.symbol}</Text>
									{asset.hasBalance && (
										<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>{asset.amountLabel}</Text>
									)}
								</View>
								<Switch
									value={isAssetVisible(asset, prefs)}
									onValueChange={value => setAssetVisible(asset.id, value)}
									trackColor={{ false: theme.colors.tertiaryText, true: theme.colors.primary }}
									accessibilityLabel={`${asset.symbol} ${asset.chainName}`}
								/>
							</View>
						))}
					</QPCard>
				</View>
			))}
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	content: { gap: 16, paddingBottom: 40 },
	group: { gap: 8 },
	groupTitle: { marginLeft: 4 },
	dustCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
	info: { flex: 1 },
	orderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: 4 },
	orderHint: { marginLeft: 4 },
})

export default WalletManageAssets
