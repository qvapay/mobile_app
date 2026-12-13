import type { LinkingOptions } from '@react-navigation/native'
import { ROUTES } from './routes'
import type { RootStackParamList } from './types/navigation'
import { isWalletConnectLink } from './wallet/walletconnect/links'

/**
 * React Navigation linking config, wired into NavigationContainer in App.tsx.
 *
 * Handles https://qvapay.com, https://www.qvapay.com and the qvapay:// custom
 * scheme:
 *   /p2p/:p2p_uuid → P2POffer (offer detail)
 *   /p2p/promote?coin=&type= → P2PPromote (puesto promocionado; segmento fijo, gana a :p2p_uuid)
 *   /p2p/user/:uuid · /p2p/u/:username → P2PUser (perfil público; el segundo es el atajo por @usuario)
 *   /pay/:uuid     → Pay (merchant invoice)
 *   /store/:slug   → MarketStore (marketplace storefront)
 *   /store/:slug/:uuid → MarketProduct (public product sheet)
 *   /apps/:slug    → MiniAppHost (mini-app publicada; la URL que se comparte)
 *   /apps          → MiniApps (catálogo)
 *   /home, /crypto, /p2p → tabs inside MainStack
 *   /add, /withdraw, /send, /savings → accesos directos de los widgets
 *
 * Links that arrive while unauthenticated are NOT resolved here — App.tsx's
 * `pendingDeepLinkRef` stashes the URL (see hooks/useAppNavigation) and
 * replays it with navigation.reset() right after login. With a session, a cold
 * start mounts the target as the ONLY root route; useAppNavigation puts
 * MainStack underneath (see hooks/deepLinkRoutes).
 */
const linking: LinkingOptions<RootStackParamList> = {
	prefixes: [
		'https://qvapay.com',
		'https://www.qvapay.com',
		'qvapay://',
	],
	// Los enlaces de WalletConnect (qvapay://wc?uri=…) no son una pantalla: los trata
	// WalletConnectHost, con sesión y sin ella
	filter: url => !isWalletConnectLink(url),
	config: {
		screens: {
			// Las pushes del puesto promocionado llevan https://www.qvapay.com/p2p/promote?coin=&type=
			[ROUTES.P2P_PROMOTE]: 'p2p/promote',
			[ROUTES.P2P_OFFER_SCREEN]: 'p2p/:p2p_uuid',
			// Perfil: /p2p/user/<uuid> es la URL canónica de qpweb (la que comparte la app) y
			// /p2p/u/<username> su atajo por @usuario. Tres segmentos: no choca con p2p/:p2p_uuid
			[ROUTES.P2P_USER_SCREEN]: { path: 'p2p/user/:uuid', alias: ['p2p/u/:username'] },
			[ROUTES.PAY_SCREEN]: 'pay/:uuid',
			[ROUTES.TOPUP_SCREEN]: 'topup',
			// Accesos directos de los widgets de pantalla de inicio: los botones
			// mandan qvapay://add|withdraw|send|savings y sin estas entradas la app
			// abria en el Home sin navegar a ningun sitio
			[ROUTES.ADD]: 'add',
			[ROUTES.WITHDRAW]: 'withdraw',
			[ROUTES.SEND]: 'send',
			[ROUTES.SAVINGS_SCREEN]: 'savings',
			// El patrón de producto (2 segmentos) va antes que el de tienda (1)
			[ROUTES.MARKET_PRODUCT]: 'store/:slug/:uuid',
			[ROUTES.MARKET_STORE]: 'store/:slug',
			// Mini-apps: la página pública de qpweb (/apps/<slug>) abre la mini-app
			[ROUTES.MINIAPP_HOST]: 'apps/:slug',
			[ROUTES.MINIAPPS]: 'apps',
			[ROUTES.MAIN_STACK]: {
				screens: {
					[ROUTES.HOME_SCREEN]: 'home',
					[ROUTES.CRYPTO_SCREEN]: 'crypto',
					[ROUTES.P2P_SCREEN]: 'p2p',
				},
			},
		},
	},
}

export default linking
