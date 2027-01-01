import { useMemo, useRef, useState } from 'react'
import { Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import type { ScrollViewInstance } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'

import { useTheme } from '../../theme/ThemeContext'
import { createTextStyles, rowDivider, tint, toneInk, useContainerStyles } from '../../theme/themeUtils'
import { useWallet } from '../../wallet/WalletContext'
import { useEffectiveRegistry } from '../../wallet/registry/appRpcRouter'
import { wcChains } from '../../wallet/walletconnect/caip'
import { ENABLED_FAMILIES } from '../../wallet/walletconnect/namespaces'
import { isChainDisabled, policyOfRegistry } from '../../wallet/walletconnect/policy'
import { dappCatalogView, dappsOfCategory, type DappCategory, type DappEntry } from '../../wallet/dapp/catalog'
import useWalletConnect from '../crypto/wallet/walletconnect/useWalletConnect'
import GuestHeader from './GuestHeader'
import { DAPP_ICONS } from './dappIcons'
import QPCard from '../../ui/particles/QPCard'
import QPChip from '../../ui/particles/QPChip'
import QPCtaCard from '../../ui/particles/QPCtaCard'
import QPEmptyState from '../../ui/particles/QPEmptyState'
import QPIcon from '../../ui/particles/QPIcon'
import { QPRootBarButton } from '../../ui/QPRootBar'
import QPPressable from '../../ui/particles/QPPressable'
import QPSectionHeader from '../../ui/particles/QPSectionHeader'
import useContentPadding from '../../hooks/useContentPadding'
import useTabBarClearance from '../../hooks/useTabBarClearance'
import useTabScrollToTop from '../../hooks/useTabScrollToTop'
import { ROUTES } from '../../routes'

import type { CompositeScreenProps } from '@react-navigation/native'
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { GuestTabParamList, RootStackParamList } from '../../types/navigation'
import type { Tone } from '../../theme/themeUtils'

type Props = CompositeScreenProps<
	BottomTabScreenProps<GuestTabParamList, 'GuestApps'>,
	NativeStackScreenProps<RootStackParamList>
>

const CATEGORY_TONE: Record<DappCategory, Tone> = { swap: 'primary', lending: 'success', staking: 'warning', nft: 'danger', identity: 'neutral' }

/**
 * Pestaña Apps del modo wallet: un catálogo de dApps a las que la wallet se conecta por
 * WalletConnect. Con wallet, cada una se abre en el navegador de dApps de la app (`DappBrowser`);
 * la conexión entra por el escáner de la cabecera o por el enlace `wc` de la dApp (pegar un
 * enlace queda en Ajustes → Conexiones).
 * El catálogo es `wallet/dapp/catalog.ts` (cerrado y empaquetado).
 */
const GuestApps = ({ navigation }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const insets = useSafeAreaInsets()
	const contentPadding = useContentPadding(24 + useTabBarClearance({ ownHeader: true }))
	const scrollRef = useRef<ScrollViewInstance>(null)
	useTabScrollToTop(scrollRef)

	const { hasWallet, addresses } = useWallet()
	// Las dApps hablan con una cuenta EVM: una clave privada de otra red no tiene con qué conectarse
	const canConnect = hasWallet && !(addresses && !addresses.evm)
	const registry = useEffectiveRegistry()
	const { sessions } = useWalletConnect()
	const [category, setCategory] = useState<DappCategory | null>(null)

	const policy = useMemo(() => policyOfRegistry(registry), [registry])
	const catalog = useMemo(() => {
		const chainKeys = wcChains(registry)
			.filter(chain => ENABLED_FAMILIES.includes(chain.family) && !isChainDisabled(chain.chainKey, policy))
			.map(chain => chain.chainKey)
		return dappCatalogView(policy.enabled ? chainKeys : [], policy)
	}, [registry, policy])
	const shown = dappsOfCategory(catalog.apps, category && catalog.categories.includes(category) ? category : null)

	// Con wallet, dentro de la app (hace de wallet para la página); sin ella, en el navegador del sistema
	const open = (entry: DappEntry) => {
		if (canConnect) navigation.navigate(ROUTES.DAPP_BROWSER, { url: entry.url })
		else Linking.openURL(entry.url).catch(() => toast.error(t('crypto.apps.openFailed')))
	}

	// Conexiones cuelga de los ajustes de la wallet: se apila encima para que «atrás» pase por ahí
	const openConnections = () => navigation.navigate(ROUTES.SETTINGS_STACK, {
		state: { routes: [{ name: ROUTES.WALLET_SETTINGS }, { name: ROUTES.WALLET_CONNECTIONS }] },
	} as never)

	const row = (entry: DappEntry, last: boolean) => {
		const tone = CATEGORY_TONE[entry.category]
		const chains = entry.chains.map(key => registry.chains[key]?.name ?? key).join(' · ')
		return (
			<QPPressable key={entry.id} onPress={() => open(entry)} testID={`apps-item-${entry.id}`} style={[styles.row, rowDivider(theme, last)]} accessibilityRole="link" accessibilityLabel={entry.name}>
				{DAPP_ICONS[entry.id] ? (
					// Fondo blanco: varios logos son transparentes y de tinta oscura
					<Image source={DAPP_ICONS[entry.id]} style={[styles.avatar, styles.logo]} accessibilityIgnoresInvertColors />
				) : (
					<View style={[styles.avatar, { backgroundColor: tint(theme, tone) }]}>
						<Text style={{ color: toneInk(theme, tone), fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.md }}>{entry.name.charAt(0)}</Text>
					</View>
				)}
				<View style={styles.rowTexts}>
					<Text style={[textStyles.h4, { color: theme.colors.primaryText }]} numberOfLines={1}>{entry.name}</Text>
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]} numberOfLines={1}>{t(`crypto.apps.categories.${entry.category}`)} · {chains}</Text>
				</View>
				<QPIcon name={canConnect ? 'chevron-right' : 'arrow-up-right-from-square'} size={canConnect ? 13 : 14} color={theme.colors.tertiaryText} />
			</QPPressable>
		)
	}

	return (
		<View testID="guest-apps" style={[containerStyles.subContainer, { paddingTop: insets.top }]}>
			<GuestHeader
				signIn={!hasWallet}
				signInTestID="guest-apps-signin"
				actions={hasWallet ? (
					<QPRootBarButton icon="qrcode" label={t('crypto.walletconnect.scan')} testID="guest-apps-scan" onPress={() => navigation.navigate(ROUTES.SCAN_SCREEN)} />
				) : undefined}
			/>
			<ScrollView ref={scrollRef} contentContainerStyle={[styles.content, contentPadding]} showsVerticalScrollIndicator={false}>
				{!hasWallet ? (
					<QPCtaCard icon="wallet" title={t('crypto.apps.noWallet.title')} body={t('crypto.apps.noWallet.body')} cta={t('crypto.wallet.guest.empty.cta')} testID="guest-apps-create" onPress={() => navigation.navigate(ROUTES.WALLET_ONBOARDING, { guest: true })} />
				) : sessions.length > 0 && (
					<QPCard icon="link" title={t('crypto.apps.connected', { count: sessions.length })} subtitle={sessions.map(session => session.peer.host || session.peer.name).join(' · ')} onPress={openConnections} testID="guest-apps-connected" aside={<QPIcon name="chevron-right" size={13} color={theme.colors.tertiaryText} />} />
				)}

				{catalog.apps.length + catalog.featured.length === 0 ? (
					<QPEmptyState icon="shapes" title={t('crypto.apps.empty')} variant="card" testID="guest-apps-empty" />
				) : (
					<>
						{catalog.featured.length > 0 && (
							<>
								<QPSectionHeader title={t('crypto.apps.featured')} variant="kicker" />
								<QPCard flush>{catalog.featured.map((entry, index) => row(entry, index === catalog.featured.length - 1))}</QPCard>
							</>
						)}

						<QPSectionHeader title={t('crypto.apps.all')} variant="kicker" hint={t('crypto.apps.howTo')} />
						<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
							<QPChip label={t('crypto.apps.categories.all')} selected={category === null} onPress={() => setCategory(null)} testID="apps-chip-all" />
							{catalog.categories.map(item => (
								<QPChip key={item} label={t(`crypto.apps.categories.${item}`)} selected={category === item} onPress={() => setCategory(item)} testID={`apps-chip-${item}`} />
							))}
						</ScrollView>
						<QPCard flush>{shown.map((entry, index) => row(entry, index === shown.length - 1))}</QPCard>
						<Text style={[textStyles.h6, styles.disclaimer, { color: theme.colors.tertiaryText }]}>{t('crypto.apps.disclaimer')}</Text>
					</>
				)}
			</ScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	content: { gap: 12, paddingTop: 4 },
	chips: { gap: 8, paddingVertical: 2 },
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
	avatar: { width: 40, height: 40, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
	logo: { backgroundColor: '#FFFFFF' },
	rowTexts: { flex: 1, gap: 2 },
	disclaimer: { textAlign: 'center', paddingHorizontal: 12 },
})

export default GuestApps
