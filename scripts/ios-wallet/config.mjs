// Qué lleva y qué no lleva la edición wallet-only de iOS (la de la App Store).
// Lo leen stage.mjs (prepara la copia), typecheck.mjs y check.mjs.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const ROOT = resolve(import.meta.dirname, '../..')
/** Copia de compilación: FUERA del repo y persistente, para que Xcode compile solo lo que cambia. */
export const STAGE = process.env.QP_WALLET_STAGE || join(homedir(), 'Library/Caches/qvapay-ios-wallet')

/** Lista blanca de lo que se copia (de lo versionado o por versionar; nunca lo ignorado por git). */
export const INCLUDE = [
	/^(App|index|edition|polyfills|config|helpers|routes|declarations\.d)(\.wallet)?\.(tsx?|js)$/,
	/^(app\.json|babel\.config\.js|metro\.config\.js|package\.json|tsconfig\.json|Gemfile|Gemfile\.lock|\.ruby-version)$/,
	/^(api|assets|auth|helpers|hooks|i18n|labels|lib|loading|lock|screens|settings|specs|theme|types|ui|wallet)\//,
	// Solo la comparación de orígenes, que usa el captcha de la tienda; las mini-apps no van
	/^miniapps\/(protocol|colors)\.ts$/,
	/^ios\//,
	/^scripts\/check-ios-min-os-symbols\.sh$/,
]

/**
 * Código que NO entra: no se copia, así que cualquier import que lo alcance rompe el bundle.
 * Esa es la garantía: no hay funciones escondidas en el binario.
 */
export const EXCLUDE = [
	/\.test\.[jt]sx?$/,
	/^auth\/(screens|hooks)\//,
	/^auth\/useAuthState\./,
	/^api\/(authApi|userApi|p2pApi|transferApi|withdrawApi|payApi|savingApi|shopApi|topupApi|pixApi|energyApi|miniappsApi|announcementApi|blogApi|promoApi|pushApi|marketApi|swapApi)\./,
	/^screens\/(MainStack|add|help|home|miniapps|nearby|onboard|p2p|topup|transaction|whatsnew)(\/|\.)/,
	/^screens\/keypad\/(?!keypadAmount\.)/,
	/^screens\/withdraw\/(?!withdrawDestination\.)/,
	// Acciones tokenizadas: fuera del primer envío a Apple (guía 3.1.5)
	/^screens\/crypto\/stocks\/(StocksHome|XStockDetail|XStockTrade)\.tsx$/,
	/^screens\/crypto\/stocks\/components\/XStocksCard\.tsx$/,
	/^screens\/store\/(assisted|market)\//,
	/^screens\/store\/(GiftCards|GiftCardBrand|MyPurchases|PurchaseDetail|Store)\.tsx$/,
	/^screens\/store\/pix\/(PixCheckout|CpfVerification)\./,
	/^ios\/(QvaPayWidgets|QvaPayNotificationService)\//,
	/^ios\/QvaPay\/(QPPush|MiniAppShortcuts|SharedStorageBridge|AppIconChanger)\./,
	/^ios\/QvaPay\/Images\.xcassets\/AppIcon[A-Z]/,
]

/** Paquetes que se borran de la copia: sin ellos no hay autolinking, ni codegen, ni import posible. */
export const REMOVED_PACKAGES = [
	'@didit-protocol/sdk-react-native',
	'@react-native-documents/picker',
	'@react-native-firebase/app',
	'@react-native-firebase/messaging',
	'@stripe/stripe-react-native',
	'munim-bluetooth',
	'react-native-blob-util',
	'react-native-contacts',
	'react-native-iap',
	'react-native-image-picker',
	'react-native-in-app-review',
	'react-native-passkey',
	'react-native-sse',
	'react-native-version-check',
	'react-native-vision-camera-barcode-scanner',
]

/** Claves que nombra código compartido en ramas a las que esta edición no llega. */
export const UNREACHABLE_KEYS = /^$/

const WALLET_FILE = /\.wallet\.[jt]sx?$/
/** Un `X.wallet` entra siempre: existe justo para ocupar el sitio de algo excluido. */
export const isExcluded = file => !WALLET_FILE.test(file) && EXCLUDE.some(re => re.test(file))
