import { useEffect, useMemo, useState } from "react"
import { View, Text, ScrollView, StyleSheet } from "react-native"
import AsyncStorage from "@react-native-async-storage/async-storage"
import QPIcon from '../../ui/particles/QPIcon'
import { useTranslation } from "react-i18next"

import QPChip from "../../ui/particles/QPChip"
import QPCoin from "../../ui/particles/QPCoin"
import QPPressable from "../../ui/particles/QPPressable"
import { SORT_OPTIONS } from "./useP2PFilters"
import { composeQuickCoins, RECENT_COINS_KEY } from "./p2pQuickCoins"
import type { FilterCoin, P2PFilterBadge } from "./useP2PFilters"

import type { Theme } from "../../theme/ThemeContext"
import { hexToRgba, tint } from "../../theme/themeUtils"
import type { TextStyles } from "../../theme/themeUtils"

type P2PFilterBarProps = {
	selectedCoin: FilterCoin | null
	sortIndex: number
	showSortMenu: boolean
	activeFilterBadges: P2PFilterBadge[]
	/** Chip de moneda tocado: `null` = «Todas». */
	onSelectCoin: (coin: { tick: string, label: string } | null) => void
	onOpenCoinPicker: () => void
	onToggleSortMenu: () => void
	onSelectSort: (index: number) => void
	onRemoveBadge: (badge: P2PFilterBadge) => void
	theme: Theme
	textStyles: TextStyles
}

/**
 * Barra de filtros del mercado P2P, al estilo de los P2P de la industria (Binance/OKX):
 * una fila de chips de moneda que se desliza —«Todas», la elegida, las recientes del
 * selector y las populares— con «Más» (el selector) siempre a la vista y el orden fijado
 * a la derecha como chip que dice lo que está aplicando. Debajo, los filtros del modal
 * activos como badges teñidos que se quitan de un toque.
 *
 * El lado del mercado (Comprar/Vender) y «Mis ofertas» NO están aquí: viven en el TopBar.
 */
const P2PFilterBar = ({ selectedCoin, sortIndex, showSortMenu, activeFilterBadges, onSelectCoin, onOpenCoinPicker, onToggleSortMenu, onSelectSort, onRemoveBadge, theme, textStyles }: P2PFilterBarProps) => {

	const { t } = useTranslation()

	// Recientes del selector (las escribe QPCoinPicker al elegir): se releen cuando cambia
	// la moneda, que es justo después de que el selector las haya guardado
	const [recents, setRecents] = useState<string[]>([])
	const selectedTick = selectedCoin?.tick ?? null
	useEffect(() => {
		let alive = true
		AsyncStorage.getItem(RECENT_COINS_KEY).then(stored => {
			if (!alive || !stored) { return }
			try {
				const parsed: unknown = JSON.parse(stored)
				if (Array.isArray(parsed)) { setRecents(parsed.filter((x): x is string => typeof x === 'string')) }
			} catch { /* una clave corrupta no deja la barra sin chips */ }
		})
		return () => { alive = false }
	}, [selectedTick])

	const quickCoins = useMemo(() => composeQuickCoins(selectedCoin, recents), [selectedCoin, recents])

	const sortActive = sortIndex > 0 || showSortMenu
	// Los chips con logo de moneda (y los que llevan un icono detrás del texto) no caben en
	// QPChip: se pintan con SU aspecto (contorno en reposo; tinte + anillo + tinta encendido)
	const chipInk = (active: boolean) => active ? theme.colors.primaryInk : theme.colors.secondaryText
	const chipText = (active: boolean) => [textStyles.caption, styles.chipText, { color: chipInk(active), fontFamily: theme.typography.fontFamily.medium }]
	const chipStyle = (active: boolean) => [
		styles.chip,
		{
			height: theme.controlHeight.sm,
			borderRadius: theme.borderRadius.full,
			backgroundColor: active ? tint(theme, "primary") : "transparent",
			borderColor: active ? hexToRgba(theme.colors.primary, 0.4) : theme.colors.lineStrong,
		},
	]

	return (
		<View style={styles.bar}>
			<View style={styles.row}>
				<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" style={styles.coins}>
					{/* «Todas» = sin filtro de moneda */}
					<QPPressable style={chipStyle(!selectedTick)} onPress={() => onSelectCoin(null)} accessibilityRole="button" accessibilityState={{ selected: !selectedTick }} testID="p2p-coin-all">
						<Text style={chipText(!selectedTick)}>{t('p2p.filters.allCoins')}</Text>
					</QPPressable>

					{quickCoins.map(coin => {
						const active = coin.tick === selectedTick
						return (
							<QPPressable key={coin.tick} style={chipStyle(active)} onPress={() => onSelectCoin(coin)} accessibilityRole="button" accessibilityState={{ selected: active }} testID={`p2p-coin-${coin.tick}`}>
								<QPCoin coin={coin.tick} size={18} />
								<Text style={chipText(active)}>{coin.label}</Text>
							</QPPressable>
						)
					})}
				</ScrollView>

				{/* El catálogo entero, con buscador: fuera del scroll para que no se esconda en pantallas estrechas */}
				<QPPressable style={chipStyle(false)} onPress={onOpenCoinPicker} accessibilityRole="button" accessibilityLabel={t('p2p.common.coin')} testID="p2p-coin-more">
					<Text style={chipText(false)}>{t('p2p.filters.moreCoins')}</Text>
					<QPIcon name="chevron-down" size={12} color={theme.colors.secondaryText} />
				</QPPressable>

				{/* Orden, fijo a la derecha: dice lo que aplica en vez de un icono mudo */}
				<QPPressable style={[chipStyle(sortActive), styles.sortChip]} onPress={onToggleSortMenu} accessibilityRole="button" accessibilityState={{ expanded: showSortMenu }} testID="p2p-sort">
					<QPIcon name="arrow-down-short-wide" size={14} color={chipInk(sortActive)} />
					<Text style={chipText(sortActive)}>{t(SORT_OPTIONS[sortIndex]?.labelKey ?? SORT_OPTIONS[0].labelKey)}</Text>
				</QPPressable>
			</View>

			{/* Opciones de orden */}
			{showSortMenu && (
				<View style={styles.wrapRow}>
					{SORT_OPTIONS.map((option, idx) => {
						const active = sortIndex === idx
						// "Mejor tasa" necesita una moneda: se marca con el icono para
						// que abrir el selector al tocarlo no salga de la nada
						const needsCoin = !!option.requiresCoin && !selectedTick
						return (
							<QPPressable key={option.labelKey} style={chipStyle(active)} onPress={() => onSelectSort(idx)} accessibilityRole="button" accessibilityState={{ selected: active }}>
								<Text style={chipText(active)}>{t(option.labelKey)}</Text>
								{needsCoin && <QPIcon name="coins" size={12} color={active ? chipInk(true) : theme.colors.tertiaryText} />}
							</QPPressable>
						)
					})}
				</View>
			)}

			{/* Filtros del modal activos (y «Mis ofertas»): teñidos, se quitan de un toque */}
			{activeFilterBadges.length > 0 && (
				<View style={styles.wrapRow}>
					{activeFilterBadges.map((badge) => (
						<QPChip key={badge.key} selected icon="xmark" label={badge.label} onPress={() => onRemoveBadge(badge)} accessibilityLabel={badge.label} />
					))}
				</View>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	// Abraza sus chips y solo cede ancho (y se desliza) cuando no caben: «Más» va pegado a ellos
	coins: { flexGrow: 0, flexShrink: 1 },
	bar: { paddingVertical: 8, gap: 8 },
	row: { flexDirection: "row", alignItems: "center", gap: 8 },
	scroll: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 2 },
	chip: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingHorizontal: 12,
		borderWidth: 1,
	},
	chipText: { lineHeight: undefined },
	sortChip: { marginLeft: "auto", marginRight: 2 },
	wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 2 },
})

export default P2PFilterBar
