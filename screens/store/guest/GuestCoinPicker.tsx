import { useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../../theme/ThemeContext'
import { useTextStyles } from '../../../theme/themeUtils'
import QPAssetPill from '../../../ui/particles/QPAssetPill'
import QPAssetSheet from '../../../ui/QPAssetSheet'
import type { QPAssetOption } from '../../../ui/QPAssetSheet'

import { assetFamilyOf, groupGuestCoins, guestNetworkLabel, LIGHTNING_TICK } from './guestRules'
import type { GuestCoin } from '../../../types/domain'

/** Nombre corto de una moneda: la familia (USDT, USDC), Bitcoin o Lightning. */
export const guestCoinTitle = (coin: GuestCoin): string => {
	if (coin.tick === LIGHTNING_TICK) return 'Lightning'
	if (coin.tick === 'BTC') return 'Bitcoin'
	return assetFamilyOf(coin.tick) ?? coin.tick
}

/** Logo de la moneda. Nunca null: en el selector, null es el isotipo del saldo QvaPay. */
export const guestCoinLogo = (coin: GuestCoin): string => coin.logo || coin.tick.toLowerCase()

const coinOption = (coin: GuestCoin): QPAssetOption => ({
	id: coin.tick,
	title: guestCoinTitle(coin),
	subtitle: guestNetworkLabel(coin),
	logoTick: guestCoinLogo(coin),
	networkTick: coin.network ?? null,
	keywords: `${coin.tick} ${coin.network ?? ''} ${guestNetworkLabel(coin)}`,
})

type Props = {
	coins: GuestCoin[]
	selected: GuestCoin | null
	onSelect: (coin: GuestCoin) => void
	disabled?: boolean
}

/**
 * Con qué se paga un pedido sin cuenta. USDT y USDC salen una vez y luego se elige la red (es
 * lo que evita mandar a la cadena equivocada); BTC y Lightning son filas distintas. Los dos
 * pasos van en la MISMA hoja: encadenar dos `<Modal>` en iOS deja un modal zombi.
 */
const GuestCoinPicker = ({ coins, selected, onSelect, disabled = false }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const [open, setOpen] = useState(false)
	// Familia elegida en el primer paso: la hoja pasa a sus redes
	const [asset, setAsset] = useState<string | null>(null)

	const entries = useMemo(() => groupGuestCoins(coins), [coins])
	const family = asset ? entries.find(e => e.kind === 'asset' && e.asset === asset) : undefined
	const networks = family?.kind === 'asset' ? family.networks : null

	const options: QPAssetOption[] = useMemo(() => {
		if (networks) return networks.map(coin => ({ ...coinOption(coin), title: guestNetworkLabel(coin), subtitle: undefined }))
		return entries.map(entry => (entry.kind === 'coin'
			? coinOption(entry.coin)
			: {
				id: entry.key,
				title: entry.asset,
				subtitle: t('store.guest.purchase.networksCount', { count: entry.networks.length }),
				logoTick: entry.networks[0] ? guestCoinLogo(entry.networks[0]) : entry.asset.toLowerCase(),
				networkTick: null,
				keywords: entry.networks.map(n => `${n.tick} ${n.network ?? ''} ${guestNetworkLabel(n)}`).join(' '),
			}))
	}, [entries, networks, t])

	// La hoja cierra sola tras cada toque (`onSelect` y luego `onClose`): elegir una familia
	// la deja abierta para el paso de la red
	const keepOpenRef = useRef(false)
	const close = () => {
		if (keepOpenRef.current) { keepOpenRef.current = false; return }
		setOpen(false)
		setAsset(null)
	}
	const choose = (id: string) => {
		const entry = entries.find(e => e.key === id)
		if (entry?.kind === 'asset') { keepOpenRef.current = true; setAsset(entry.asset); return }
		const coin = coins.find(c => c.tick === id)
		if (coin) onSelect(coin)
	}

	return (
		<View style={styles.row}>
			<Text style={[textStyles.h6, { color: theme.colors.primaryText }]}>{t('store.guest.purchase.coinLabel')}</Text>
			<View style={styles.pill}>
				<QPAssetPill
					icon={selected ? { kind: 'wallet', logoTick: guestCoinLogo(selected), networkTick: selected.network ?? null } : null}
					symbol={selected ? guestCoinTitle(selected) : undefined}
					placeholder={t('store.guest.purchase.chooseCoin')}
					onPress={() => setOpen(true)}
					disabled={disabled}
					testID="guest-coin"
				/>
				{!!selected && (
					<Text style={[textStyles.caption, { color: theme.colors.secondaryText }]} numberOfLines={1} testID="guest-coin-network">
						{guestNetworkLabel(selected)}
					</Text>
				)}
			</View>
			<QPAssetSheet
				visible={open}
				title={asset ? t('store.guest.purchase.chooseNetwork', { asset }) : t('store.guest.purchase.chooseCoin')}
				options={options}
				selectedId={selected ? (networks ? selected.tick : (entries.find(e => e.kind === 'asset' && e.networks.some(n => n.tick === selected.tick))?.key ?? selected.tick)) : null}
				onSelect={choose}
				onClose={close}
				searchable={false}
			/>
		</View>
	)
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
	pill: { alignItems: 'flex-end', gap: 4, flexShrink: 1 },
})

export default GuestCoinPicker
