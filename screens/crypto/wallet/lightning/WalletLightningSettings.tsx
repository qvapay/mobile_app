import { useEffect, useMemo, useState } from 'react'
import { Keyboard, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { getDateLocale } from '../../../../i18n'
import { toast } from 'sonner-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { rowDivider, useContainerStyles, useTextStyles } from '../../../../theme/themeUtils'

// UI
import QPAssetIcon from '../../../../ui/particles/QPAssetIcon'
import QPButton from '../../../../ui/particles/QPButton'
import QPCard from '../../../../ui/particles/QPCard'
import QPInput from '../../../../ui/particles/QPInput'
import QPKeyValueRow from '../../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../../ui/particles/QPNotice'
import QPPressable from '../../../../ui/particles/QPPressable'
import QPRadio from '../../../../ui/particles/QPRadio'
import QPSegmented from '../../../../ui/particles/QPSegmented'
import QPKeyboardView from '../../../../ui/QPKeyboardView'
import WalletAuthModal from '../components/WalletAuthModal'
import LightningAddressRow from './LightningAddressRow'
import LnRenameSheet from '../../../settings/subpanels/lightning/LnRenameSheet'

// Datos
import { useWallet } from '../../../../wallet/WalletContext'
import { addressForKind } from '../../../../wallet/assets'
import {
	formatPercent, conversionCost, defaultThresholdFor, errorCodeOf, minThresholdFor, modeChanged, parseThreshold, payoutTargets,
} from '../../../../wallet/lightning/lightningModel'
import type { PayoutTarget } from '../../../../wallet/lightning/lightningModel'
import { useAssetCatalog } from '../walletQueries'
import { formatUsd } from '../walletFormat'
import { useLightningOverview } from './lightningQueries'
import { useLightningActions } from './useLightningActions'
import { lightningErrorText } from './lightningErrors'
import type { WalletLnMode } from '../../../../types/domain'
import type { RootStackParamList } from '../../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletLightningSettings'>

/**
 * Qué pasa con lo que llega a la dirección Lightning: quedarse los sats o convertirlo solo a
 * una moneda estable de ESTA wallet. El destino sale de las direcciones de la frase (nunca se
 * teclea) y guardar pide el PIN y una firma: decide adónde va el dinero. La comisión (0,4 %)
 * y la red se enseñan antes de elegir.
 */
const WalletLightningSettings = ({ navigation }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const { addresses } = useWallet()
	const catalog = useAssetCatalog()
	const { state, config } = useLightningOverview()
	const { setMode, rename } = useLightningActions()

	const targets = useMemo(() => (config ? payoutTargets(config.targets, catalog) : []), [config, catalog])
	// Un servidor que aún no convierte manda `targets` vacío: no se ofrece un modo que no existe
	// (salvo que esta dirección ya esté en él, para poder salir)
	const canConvert = !!config?.targets.length || state?.mode === 'stable'

	const [mode, setModeValue] = useState<WalletLnMode>(state?.mode ?? 'sats')
	const [assetId, setAssetId] = useState<string | null>(state?.target?.asset ?? null)
	// null = sin tocar: vale el recomendado para esa red. Vacío es otra cosa (se está escribiendo):
	// si se rellenara solo, borrar «10» para poner 5 dejaba 105
	const [typedThreshold, setThreshold] = useState<string | null>(state?.target ? String(state.target.threshold_usd) : null)
	const [authOpen, setAuthOpen] = useState(false)
	const [saving, setSaving] = useState(false)
	const [renameOpen, setRenameOpen] = useState(false)

	const selected: PayoutTarget | null = targets.find(target => target.asset.id === assetId) ?? null

	const threshold = typedThreshold ?? (config && selected ? String(defaultThresholdFor(config, selected)) : '')

	useEffect(() => {
		if (mode === 'stable' && !selected && targets.length) setAssetId(targets[0].asset.id)
	}, [mode, selected, targets])

	if (!state || !config) return null

	const min = minThresholdFor(config, selected)
	const thresholdValue = mode === 'stable' ? parseThreshold(threshold, min) : null
	const payoutAddress = selected && addresses ? addressForKind(addresses, selected.asset.kind) : null
	const next = { mode, asset: mode === 'stable' ? selected?.asset.id ?? null : null, address: mode === 'stable' ? payoutAddress : null, threshold: thresholdValue }
	const changed = modeChanged(state, next)
	const valid = mode === 'sats' || (!!selected && !!payoutAddress && thresholdValue !== null)
	const example = thresholdValue !== null && selected ? conversionCost(thresholdValue, config.fee_bps, selected.networkFeeUsd) : null

	// Se suelta el campo antes del PIN, o el teclado vuelve al cerrarse el modal (ver WalletLightningSend)
	const askPin = () => {
		Keyboard.dismiss()
		setAuthOpen(true)
	}

	const onAuthorized = async () => {
		setAuthOpen(false)
		setSaving(true)
		const result = await setMode(next)
		setSaving(false)
		if (result.success) {
			toast.success(t('crypto.lightning.settings.saved'))
			navigation.goBack()
		} else {
			toast.error(lightningErrorText(t, result))
		}
	}

	// Renombrar firma con la clave sin pedir el PIN: el nombre nuevo cobra para el MISMO dueño,
	// así que no desvía nada, y la hoja no puede abrir otro Modal encima (iOS)
	const onRename = async (name: string): Promise<string | null> => {
		const result = await rename(name)
		if (result.success) { toast.success(t('crypto.lightning.settings.renamed')); return null }
		const code = errorCodeOf(result)
		if (code === 'LN_NAME_TAKEN' || code === 'LN_NAME_INVALID' || code === 'LN_NAME_RESERVED' || code === 'LN_RENAME_LIMIT') return lightningErrorText(t, result)
		toast.error(lightningErrorText(t, result))
		return null
	}

	const modes = [
		{ value: 'sats' as const, label: t('crypto.lightning.settings.keepSats'), testID: 'ln-mode-sats' },
		{ value: 'stable' as const, label: t('crypto.lightning.settings.convert'), testID: 'ln-mode-stable' },
	]

	return (
		<QPKeyboardView
			scrollViewProps={{ contentContainerStyle: [containerStyles.scrollContainer, styles.content] }}
			actions={canConvert ? <QPButton title={t('crypto.lightning.settings.save')} onPress={askPin} disabled={!changed || !valid} loading={saving} testID="ln-settings-save" /> : undefined}
		>
			<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('crypto.lightning.settings.whenReceiving')}</Text>
			{canConvert && <QPSegmented options={modes} value={mode} onChange={setModeValue} />}

			{mode === 'sats' && (
				<Text style={[textStyles.body, { color: theme.colors.secondaryText }]}>{t('crypto.lightning.settings.keepSatsBody')}</Text>
			)}

			{mode === 'stable' && (
				<>
					<Text style={[textStyles.body, { color: theme.colors.secondaryText }]}>
						{t('crypto.lightning.settings.convertBody', { fee: formatPercent(config.fee_bps, getDateLocale()) })}
					</Text>

					{targets.length === 0
						? <QPNotice tone="warning" title={t('crypto.lightning.settings.noTargets')} />
						: (
							<QPCard flush style={{ paddingHorizontal: theme.spacing.smd }}>
								{targets.map((target, index) => (
									<QPPressable
										key={target.asset.id}
										onPress={() => { setAssetId(target.asset.id); setThreshold(null) }}
										style={[styles.targetRow, rowDivider(theme, index === targets.length - 1)]}
										accessibilityRole="radio"
										accessibilityState={{ selected: target.asset.id === assetId }}
										testID={`ln-target-${target.asset.id}`}
									>
										<QPAssetIcon logoTick={target.asset.logoTick} networkTick={target.asset.networkTick} size={32} />
										<View style={styles.flex}>
											<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>{target.asset.symbol}</Text>
											<Text style={{ color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }}>
												{target.networkFeeUsd !== null
													? t('crypto.lightning.settings.networkFee', { network: target.asset.chainName, fee: formatUsd(target.networkFeeUsd) })
													: target.asset.chainName}
											</Text>
										</View>
										<QPRadio selected={target.asset.id === assetId} />
									</QPPressable>
								))}
							</QPCard>
						)}

					{!!selected && (
						<>
							<QPInput
								prelabel={t('crypto.lightning.settings.thresholdLabel')}
								value={threshold}
								onChangeText={setThreshold}
								keyboardType="decimal-pad"
								prefixIconName="usd"
								maxLength={8}
								testID="ln-threshold"
							/>
							<Text style={{ color: thresholdValue === null && !!threshold ? theme.colors.dangerText : theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.xs }}>
								{t('crypto.lightning.settings.thresholdHint', { min: formatUsd(min) })}
							</Text>

							{!!example && thresholdValue !== null && (
								<QPCard>
									<QPKeyValueRow label={t('crypto.lightning.settings.example')} value={formatUsd(thresholdValue)} numeric />
									<QPKeyValueRow label={t('crypto.lightning.settings.qvapayFee', { fee: formatPercent(config.fee_bps, getDateLocale()) })} value={`−${formatUsd(example.feeUsd)}`} numeric />
									<QPKeyValueRow label={t('crypto.lightning.settings.networkCost')} value={example.networkUsd === null ? t('crypto.lightning.settings.networkUnknown') : `−${formatUsd(example.networkUsd)}`} numeric last />
									<QPKeyValueRow label={t('crypto.lightning.settings.youGet', { symbol: selected.asset.symbol })} value={`≈ ${formatUsd(example.netUsd)}`} numeric total last />
								</QPCard>
							)}

							{!!payoutAddress && (
								<QPKeyValueRow label={t('crypto.lightning.settings.payoutTo')} value={payoutAddress} address last />
							)}
						</>
					)}
				</>
			)}

			<Text style={[textStyles.h4, styles.section, { color: theme.colors.primaryText }]}>{t('crypto.lightning.settings.addressTitle')}</Text>
			<QPCard>
				<LightningAddressRow address={state.address.address} />
				<QPKeyValueRow
					label={t('crypto.lightning.settings.rename')}
					value={t('crypto.lightning.settings.renamesLeft', { count: state.renames_left })}
					onPress={state.renames_left > 0 ? () => setRenameOpen(true) : undefined}
					style={styles.renameRow}
					last
					testID="ln-rename"
				/>
			</QPCard>

			<WalletAuthModal visible={authOpen} subtitle={t('crypto.lightning.settings.authSubtitle')} onClose={() => setAuthOpen(false)} onAuthorized={onAuthorized} />
			<LnRenameSheet
				open={renameOpen}
				onClose={() => setRenameOpen(false)}
				currentName={state.address.name}
				domain={config.domain}
				renamesLeft={state.renames_left}
				onRename={onRename}
			/>
		</QPKeyboardView>
	)
}

const styles = StyleSheet.create({
	content: { gap: 12, paddingTop: 8, paddingBottom: 24 },
	flex: { flex: 1, minWidth: 0 },
	targetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	section: { marginTop: 12 },
	renameRow: { marginTop: 8, paddingBottom: 0 },
})

export default WalletLightningSettings
