// Qué lleva y qué no lleva la app de iOS: solo la wallet, sin cuenta. Android compila la app
// completa desde el mismo código.
// Lo leen metro.config.js (se niega a empaquetar para iOS lo que no va), react-native.config.js
// (no enlaza en iOS los paquetes nativos que no van), typecheck.mjs y check.mjs.
// CommonJS a propósito: metro.config.js y react-native.config.js lo cargan con require.
const { resolve } = require('node:path')

const ROOT = resolve(__dirname, '../..')

/** Lista blanca del código propio que iOS puede empaquetar. */
const INCLUDE = [
	/^(App|index|edition|polyfills|config|helpers|routes|declarations\.d)(\.wallet)?\.(tsx?|js)$/,
	/^(app|package)\.json$/,
	/^(api|assets|auth|helpers|hooks|i18n|labels|lib|loading|lock|screens|settings|specs|theme|types|ui|wallet)\//,
	// Solo la comparación de orígenes, que usa el captcha de la tienda; las mini-apps no van
	/^miniapps\/(protocol|colors)\.ts$/,
]

/**
 * Código que NO entra en iOS: Metro se niega a resolverlo, así que cualquier import que lo
 * alcance rompe el bundle. Esa es la garantía: no hay funciones escondidas en el binario.
 */
const EXCLUDE = [
	/\.test\.[jt]sx?$/,
	/^auth\/(screens|hooks)\//,
	/^auth\/useAuthState\./,
	/^api\/(authApi|userApi|p2pApi|transferApi|withdrawApi|payApi|savingApi|shopApi|topupApi|pixApi|energyApi|miniappsApi|announcementApi|blogApi|promoApi|pushApi|marketApi|swapApi)\./,
	/^screens\/(MainStack|add|help|home|miniapps|nearby|onboard|p2p|topup|transaction|whatsnew)(\/|\.)/,
	/^screens\/keypad\/(?!keypadAmount\.)/,
	/^screens\/withdraw\/(?!withdrawDestination\.)/,
	// Acciones tokenizadas: fuera de iOS por ahora (guía 3.1.5 de Apple)
	/^screens\/crypto\/stocks\/(StocksHome|XStockDetail|XStockTrade)\.tsx$/,
	/^screens\/crypto\/stocks\/components\/XStocksCard\.tsx$/,
	/^screens\/store\/(assisted|market)\//,
	/^screens\/store\/(GiftCards|GiftCardBrand|MyPurchases|PurchaseDetail|Store)\.tsx$/,
	/^screens\/store\/pix\/(PixCheckout|CpfVerification)\./,
]

/** Paquetes que iOS no lleva: ni se enlazan (react-native.config.js) ni se pueden importar (Metro). */
const REMOVED_PACKAGES = [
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

/** Claves que nombra código compartido en ramas a las que iOS no llega. */
const UNREACHABLE_KEYS = /^$/

const WALLET_FILE = /\.wallet\.[jt]sx?$/
/** Un `X.wallet` entra siempre: existe justo para ocupar el sitio de algo excluido. */
const isExcluded = file => !WALLET_FILE.test(file) && EXCLUDE.some(re => re.test(file))

/** ¿Puede iOS empaquetar este fichero propio (ruta relativa a la raíz)? */
const isBundled = file => INCLUDE.some(re => re.test(file)) && !isExcluded(file)

/** El paquete de `REMOVED_PACKAGES` al que apunta un import, o undefined. */
const removedPackageOf = specifier => REMOVED_PACKAGES.find(name => specifier === name || specifier.startsWith(`${name}/`))

module.exports = { ROOT, INCLUDE, EXCLUDE, REMOVED_PACKAGES, UNREACHABLE_KEYS, isExcluded, isBundled, removedPackageOf }
