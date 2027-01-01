import { useCallback, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { RefreshControlProps, ScrollViewInstance } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { useContainerStyles } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import WalletHome from './WalletHome'
import WalletSwitcher from './components/WalletSwitcher'
import AccountUpsellCard from './components/AccountUpsellCard'
import XStocksCard from '../stocks/components/XStocksCard'

// UI
import GuestHeader from '../../guest/GuestHeader'
import QPButton from '../../../ui/particles/QPButton'
import { QPRootBarButton } from '../../../ui/QPRootBar'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPLoader from '../../../ui/particles/QPLoader'
import { createHiddenRefreshControl } from '../../../ui/QPRefreshIndicator'
import useContentPadding from '../../../hooks/useContentPadding'
import useTabBarClearance from '../../../hooks/useTabBarClearance'
import useTabScrollToTop from '../../../hooks/useTabScrollToTop'

// Navigation
import { ROUTES } from '../../../routes'
import type { CompositeScreenProps } from '@react-navigation/native'
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { GuestTabParamList, RootStackParamList } from '../../../types/navigation'

type Props = CompositeScreenProps<
	BottomTabScreenProps<GuestTabParamList, 'WalletOnly'>,
	NativeStackScreenProps<RootStackParamList>
>

/** El pull-to-refresh solo da el flanco a WalletHome; la barra se retira sola. */
const REFRESH_PULSE_MS = 800

/**
 * Pestaña Wallet de las pestañas sin sesión (GuestTabs): la wallet self-custody del
 * teléfono, creada desde Welcome o que sobrevivió a un logout. Reutiliza WalletHome tal
 * cual — ella ya oculta lo que exige cuenta — con la cabecera sin sesión y la invitación a
 * registrarse. Sin wallet (nunca se creó, o se acaba de borrar) invita a crearla: la
 * pestaña Tienda sigue sirviendo sin ella. Al iniciar sesión, la reconciliación de
 * useAppNavigation lleva a MainStack y la misma wallet aparece en el tab Crypto.
 */
const WalletOnly = ({ navigation }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)
	const insets = useSafeAreaInsets()
	// La barra inferior emulada flota sobre el contenido: su hueco se suma aquí (0 en iOS 26+)
	const contentPadding = useContentPadding(24 + useTabBarClearance({ ownHeader: true }))

	const scrollRef = useRef<ScrollViewInstance>(null)
	useTabScrollToTop(scrollRef)

	// En `recovery` hay una wallet en el teléfono que no se deja leer: el mismo botón lleva a
	// restaurarla (WalletOnboarding lo decide), pero el texto no invita a crear otra
	const { isReady, hasWallet, recovery, wallets } = useWallet()
	const emptyCopy = recovery ? 'crypto.wallet.guest.restore' : 'crypto.wallet.guest.empty'

	const [refreshing, setRefreshing] = useState(false)
	const onRefresh = useCallback(() => {
		setRefreshing(true)
		setTimeout(() => setRefreshing(false), REFRESH_PULSE_MS)
	}, [])

	return (
		<View testID={hasWallet ? 'wallet-only' : undefined} style={[containerStyles.subContainer, { paddingTop: insets.top }]}>
			{hasWallet ? (
				// Con wallet, el sitio del enlace es del escáner (el QR de una dApp); iniciar
				// sesión baja a la tarjeta de la cuenta, al final de la home
				<GuestHeader
					signIn={false}
					center={<WalletSwitcher />}
					actions={(
						<QPRootBarButton icon="qrcode" label={t('crypto.walletconnect.scan')} testID="wallet-only-scan" onPress={() => navigation.navigate(ROUTES.SCAN_SCREEN)} />
					)}
				/>
			) : (
				// Una wallet ilegible no encierra a las demás: con otra en el teléfono se puede cambiar
				<GuestHeader signInTestID="wallet-only-signin" center={wallets.length > 1 ? <WalletSwitcher /> : undefined} />
			)}

			{!isReady ? (
				<View style={styles.center}><QPLoader /></View>
			) : hasWallet ? (
				<ScrollView
					ref={scrollRef}
					contentContainerStyle={[styles.content, contentPadding]}
					showsVerticalScrollIndicator={false}
					refreshControl={createHiddenRefreshControl(refreshing, onRefresh) as ReactElement<RefreshControlProps>}
				>
					<WalletHome refreshSignal={refreshing} />
					{/* Sin tab Crypto: las acciones (sin cuenta, como el swap) entran desde aquí */}
					<XStocksCard />
					<AccountUpsellCard />
				</ScrollView>
			) : (
				<ScrollView ref={scrollRef} contentContainerStyle={[styles.emptyContent, contentPadding]} showsVerticalScrollIndicator={false}>
					<QPEmptyState
						testID="wallet-only-empty"
						icon="wallet"
						title={t(`${emptyCopy}.title`)}
						body={t(`${emptyCopy}.body`)}
						stretchAction
						action={(
							<QPButton
								title={t(`${emptyCopy}.cta`)}
								icon={recovery ? 'key' : 'plus'}
								testID="wallet-only-create"
								onPress={() => navigation.navigate(ROUTES.WALLET_ONBOARDING, { guest: true })}
							/>
						)}
					/>
				</ScrollView>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	content: { gap: 16, paddingTop: 8 },
	emptyContent: { flexGrow: 1, justifyContent: 'center' },
	center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
})

export default WalletOnly
