/**
 * Contrato ruta → params de React Navigation, reconstruido de la arqueología
 * de todos los navigate()/push()/reset()/replace() y lecturas de route.params
 * del repo (2026-08-25). Las claves son los VALORES de routes.ts.
 *
 * La declaración global de abajo hace que useNavigation() quede tipado en toda
 * la app sin genéricos explícitos.
 *
 * Discrepancias reales detectadas (documentadas aquí, NO arregladas — son
 * runtime pre-existente):
 * - `Transaction`: el tap de una push manda `{ uuid }` pero la pantalla
 *   solo lee `transaction` — ese camino llega con transaction undefined.
 * - `SendSuccess`: se mandan `amount`/`recipient` pero solo se lee `description`.
 * - `P2PUser.initialTab` y `MarketStores.category`: se leen, nadie los manda.
 * - `MarketProduct.slug`: llega por deep link, nunca se lee.
 */
import type { StakeAction } from '../wallet/staking/types'
import type { NavigatorScreenParams } from '@react-navigation/native'
import type { WalletTx } from './domain'
import type { Coin, EnergyDuration, EnrichedCoin, GuestOrderCreated, PixCharge, Transaction } from './domain'

/** Metadatos de país que viajan a las pantallas de marca (forma variable: catálogo completo o `{ code, ...country_meta }`). */
export type CountryParam = { code?: string } & Record<string, unknown>

/** Tabs dentro de MainStack (screens/MainStack.jsx). */
export type MainTabParamList = {
	Home: undefined
	Crypto: undefined
	Keypad: undefined
	/**
	 * Preselección al saltar desde Crypto/CoinDetail o desde el depósito «Vía P2P»:
	 * moneda, lado (`offer_type` es el nombre de la web, tal cual llega en un universal
	 * link en frío), comerciante (`peer`, p. ej. `skymind`) y orden. `key` cambia en cada
	 * enlace para que repetirlo con los mismos params vuelva a aplicarlos.
	 */
	P2P: { coin?: string, coinName?: string, type?: 'buy' | 'sell', offer_type?: 'buy' | 'sell', peer?: string, sort?: 'best_rate', key?: number } | undefined
	Store: undefined
}

/** Pestañas sin sesión (screens/guest/GuestTabs): la wallet self-custody, las dApps y la tienda sin cuenta. */
export type GuestTabParamList = {
	/** Modo wallet: la wallet del teléfono, o la invitación a crearla. */
	WalletOnly: undefined
	GuestStore: undefined
	/** Catálogo de dApps (WalletConnect). */
	GuestApps: undefined
}

/** Subpanels de Ajustes (screens/settings/SettingsStack.jsx) — ninguna lee params. */
export type SettingsStackParamList = {
	SettingsMenu: undefined
	GoldCheck: undefined
	Referals: undefined
	Theme: undefined
	FontSize: undefined
	Language: undefined
	/** `focus: 'cip'` abre desplazada a «Datos de tu cuenta» y resalta lo que falta de la ficha. */
	Userdata: { focus?: 'cip' } | undefined
	EmailChange: undefined
	Phone: undefined
	Telegram: undefined
	Password: undefined
	TwoFactor: undefined
	Biometrics: undefined
	KYC: undefined
	DeleteAccount: undefined
	Notifications: undefined
	PaymentMethods: undefined
	Contacts: undefined
	AppLock: undefined
	Passkeys: undefined
	/** Lightning Address (`name@qvpay.me`): activar, QR, USD/sats, pausar, renombrar y cobros. */
	LightningAddress: undefined
	/** Oculta: solo con flag self-custody o en dev (plan crypto). */
	RpcNodes: undefined
	/** Oculta como RpcNodes: direcciones, ver frase y eliminar wallet (gate PIN). */
	WalletSettings: undefined
	Enterprise: undefined
	EnterpriseRegister: undefined
	ConnectedMiniApps: undefined
	/** Oculta como RpcNodes: dApps conectadas por WalletConnect. */
	WalletConnections: undefined
	/** Sesiones abiertas de la cuenta (app y web), como la pestaña Seguridad de la web. */
	Sessions: undefined
}

export type RootStackParamList = {

	// ── Arranque / onboarding ──────────────────────────────────────────────
	Onboard: undefined
	/** Novedades de una versión (manifiesto en `whatsnew/releases.ts`); la presenta la reconciliación tras actualizar. */
	WhatsNew: { version: string }
	Welcome: undefined
	MainStack: NavigatorScreenParams<MainTabParamList> | undefined

	// ── Auth ───────────────────────────────────────────────────────────────
	/** `email`: precarga el correo (retomar un registro sin confirmar). */
	Login: { email?: string } | undefined
	Register: undefined
	/** OBLIGATORIO: RecoverPassword.jsx lee route.params.email sin guard. */
	RecoverPassword: { email: string }
	Recover2FA: undefined

	// ── Dinero: enviar / recibir / pagar ──────────────────────────────────
	/** `user_uuid` admite uuid O username (Scan manda username en QR de perfil). */
	/** `description`: nota inicial (al repetir una transferencia desde su detalle). */
	Send: { user_uuid?: string, send_amount?: string, description?: string } | undefined
	SendConfirm: { user_uuid: string, send_amount: string, description?: string }
	/** `amount`/`recipient` se mandan pero la pantalla solo lee `description` y `duplicate` (el servidor devolvió un envío ya hecho). */
	SendSuccess: { amount?: string, recipient?: Record<string, unknown>, description?: string, duplicate?: boolean } | undefined
	Receive: { receive_amount?: string } | undefined
	Pay: { uuid: string }
	MiniApps: undefined
	/** `name`/`icon` del directorio: pintan la cabecera mientras llega la ficha fresca. */
	MiniAppHost: { slug: string, name?: string, icon?: string | null }
	/** `returnTo`: una dirección escaneada vuelve a esa pantalla por params (WalletSend). */
	Scan: { view?: 'scan' | 'show', returnTo?: 'WalletSend' | 'WalletLightningSend', assetId?: string } | undefined

	// ── Transacciones ─────────────────────────────────────────────────────
	Transactions: { showSearch?: boolean } | undefined
	/** La lista manda `transaction`; el toque de una push (o un cobro Lightning) solo `uuid`, y la pantalla lo carga. */
	Transaction: { transaction?: Transaction, uuid?: string }

	// ── Depósito / retiro ─────────────────────────────────────────────────
	/**
	 * `preselectedCoin`: tick del catálogo, para llegar con la moneda ya elegida.
	 * `amount`: importe EN USD, para llegar con el cálculo hecho (lo manda el intercambio).
	 * `coin`: lo mismo que `preselectedCoin`, con el nombre del deep link (`qvapay://add?coin=`).
	 */
	Add: { preselectedCoin?: string, amount?: string, coin?: string } | undefined
	/** `prefillAddress`: destino ya escrito (retiro hacia la propia wallet self-custody, destino 'personal'). */
	Withdraw: { preselectedCoin?: string, lnInvoice?: string, lnAmountSats?: number | string, prefillAddress?: string, amount?: string } | undefined

	// ── P2P ───────────────────────────────────────────────────────────────
	/** `order`: orden de una oferta por rango (filas de la lista, push, `?order=` de la web). */
	/** `order`: una orden de una oferta por rango. `rate`: viene de una push de trato cerrado → abre la hoja de valoración. */
	P2POffer: { p2p_uuid: string, order?: string, rate?: boolean }
	/**
	 * Por uuid (lo normal) o por @usuario: `/p2p/u/<username>` de la web y los enlaces de
	 * las mini-apps, que la pantalla traduce a uuid (`usePeerUuid`).
	 * `initialTab` está implementado en la pantalla pero ningún call site lo manda aún.
	 * `gift` llega en la URL a la que vuelve un regalo de GOLD pagado en la web (Stripe: `?gift=success|cancel`).
	 */
	P2PUser: ({ uuid: string, username?: undefined } | { username: string, uuid?: undefined }) & { initialTab?: 'offers' | 'reviews' | 'stats', gift?: string }
	P2PCreate: undefined
	/** Puesto promocionado: moneda y lado con los que abre (mercado, push `p2p_promo_*`, /p2p/promote?coin=&type=). */
	P2PPromote: { coin?: string, type?: 'sell' | 'buy' } | undefined

	// ── Crypto ────────────────────────────────────────────────────────────
	CoinDetail: { tick: string, name?: string, initialData?: Coin | EnrichedCoin }

	// ── Wallet self-custody (branch crypto) ───────────────────────────────
	/** Raíz sin sesión: pestañas Wallet y Tienda. */
	GuestTabs: NavigatorScreenParams<GuestTabParamList> | undefined
	/** `guest`: alta sin cuenta desde Welcome (pide crear el PIN antes de la seed). */
	/** `add`: ya hay wallet y se añade otra (la nueva queda en uso). */
	WalletOnboarding: { guest?: boolean, add?: boolean } | undefined
	/** El mnemonic NUNCA viaja por params: Backup lo crea/lee él mismo (quiz interno). */
	/** `resume` = al terminar vuelve a la pantalla que lo pidió, en vez de a la home de la wallet. */
	/** `add` = crea otra wallet además de las que hay. */
	WalletBackup: { resume?: boolean, add?: boolean } | undefined
	WalletImport: { add?: boolean } | undefined
	/** Las wallets del teléfono: cambiar de una a otra y añadir. */
	WalletList: undefined
	/** `assetId` = `${chainKey}:native` | `${chainKey}:${contract}` (wallet/assets.ts). */
	WalletAsset: { assetId: string }
	/** Sin assetId abre el selector de activo. */
	WalletReceive: { assetId?: string } | undefined
	WalletManageAssets: undefined
	/**
	 * Sin assetId abre el selector. Del escáner: `address`, el importe que pida el QR (`amount`,
	 * decimal humano) y, si encajan varios activos, `assetIds` (el selector solo ofrece esos).
	 */
	WalletSend: { assetId?: string, address?: string, amount?: string, assetIds?: string[] } | undefined
	/** `amount` en decimal humano ya validado por WalletSend. */
	/**
	 * `exchangeUuid`: el envío es el depósito de un intercambio, así que al confirmarse
	 * vuelve a su seguimiento y no a la pantalla de éxito genérica — el envío no es el final
	 * de nada, es el principio del cambio.
	 */
	/**
	 * `guestOrderCode`: el envío paga un pedido de la compra sin cuenta (importe exacto, a la
	 * dirección del pedido) y al confirmarse vuelve a su seguimiento.
	 */
	/** La solicitud de una dApp (WalletConnect) que encabeza la cola. Sin params: lee la cola. */
	WalletConnectPrompt: undefined
	/** Navegador de dApps: la app hace de wallet para la página. */
	DappBrowser: { url: string }
	WalletSendConfirm: { assetId: string, to: string, amount: string, exchangeUuid?: string, guestOrderCode?: string }
	WalletSendSuccess: { assetId: string, txid: string, amount: string, to: string }
	/** Movimiento ya cargado en la actividad (serializable): no se vuelve a pedir. */
	WalletTxDetail: { assetId: string, tx: WalletTx }
	/** Swap saldo ↔ QUSD; `direction` preselecciona el sentido (out = saldo → wallet). */
	/** `assetId`: se llega desde la pantalla de ese activo, que pasa a ser el lado que entrega. */
	WalletSwap: { direction?: 'out' | 'in', assetId?: string } | undefined
	WalletSwapStatus: { uuid: string }
	/** Seguimiento de un intercambio cripto↔cripto. */
	/** `sentTxid`: el depósito acaba de difundirse; el seguimiento no debe volver a pedirlo. */
	WalletExchangeStatus: { uuid: string, sentTxid?: string }
	/** Acciones tokenizadas (xStocks): portada, detalle por mint y compra/venta por importe. */
	StocksHome: undefined
	XStockDetail: { mint: string }
	XStockTrade: { mint: string, side: 'buy' | 'sell' }
	/** Ruta on-chain (LI.FI/Jupiter): se firma desde la wallet. `expectedOut` = lo que prometía la ruta elegida. */
	WalletOnchainSwap: { quoteId: string, fromAssetId: string, toAssetId: string, amount: number, expectedOut: number | null, providerLabel: string, serviceFeeBps?: number }
	WalletExchanges: undefined
	/** Recursos TRON y alquiler de energía; los params preseleccionan la compra. */
	WalletEnergy: { address?: string, duration?: EnergyDuration } | undefined
	WalletEnergyOrders: undefined
	/** Hub de staking: posiciones de las tres cadenas y entrada por activo. */
	WalletEarn: undefined
	/** Staking de un activo nativo (`${chainKey}:native`). */
	WalletStake: { assetId: string }
	/** Formulario + confirmación de UNA acción; `positionId` = posición sobre la que se actúa. */
	WalletStakeAction: { assetId: string, action: StakeAction, positionId?: string, targetId?: string }
	/** `amount` en decimal humano verificado (ausente en acciones sin importe). */
	/** `note: 'votePending'`: TRON congeló pero el voto no entró (hay que votar después). */
	WalletStakeSuccess: { assetId: string, action: StakeAction, txid: string, amount?: string, note?: 'votePending' }
	/**
	 * Lightning de la wallet (saldo custodiado por QvaPay, dueño = clave de las 12 palabras).
	 * Sin dirección, la misma pantalla ofrece activarla.
	 */
	WalletLightning: undefined
	WalletLightningReceive: undefined
	/** `input`: destino ya leído (escáner); se decodifica al llegar. */
	WalletLightningSend: { input?: string } | undefined
	WalletLightningSettings: undefined

	// ── Store: recargas y gift cards ──────────────────────────────────────
	PhoneTopupIndex: { country?: string } | undefined
	PhoneTopupBrand: { country?: CountryParam, countryCode?: string, brandSlug?: string } | undefined
	Topup: undefined
	GiftCards: { category?: string } | undefined
	GiftCardBrand: { country?: CountryParam, countryCode?: string, brandSlug?: string } | undefined
	MyPurchases: undefined
	PurchaseDetail: { purchaseId: number | string }
	/**
	 * QR de un cobro por PIX. `doneDepth` = pantallas que salen al terminar pagado, contando el QR
	 * (2 = también el wizard de la compra). Las líneas del carrito que paga no viajan aquí: las
	 * apunta `pixCartLines` al crear el cobro.
	 */
	PixCheckout: { charge: PixCharge, holdHours?: number, doneDepth?: number }
	CpfVerification: undefined
	/** Países con eSIM (con cuenta se paga con saldo; sin cuenta, en cripto). */
	EsimIndex: undefined
	/** Planes de un país (`XX` = Global / Regional). */
	EsimCountry: { countryCode: string, country?: CountryParam }

	// ── Compra sin cuenta ─────────────────────────────────────────────────
	/**
	 * Pago y seguimiento de un pedido. `created` = la respuesta de crearlo (dirección y monto a
	 * la vista sin esperar a la primera consulta); solo viaja en memoria, nunca a disco.
	 */
	GuestCheckout: { code: string, created?: GuestOrderCreated }
	/** Pedidos sin cuenta recordados en el teléfono + «Seguir un pedido». `track` abre el formulario. */
	GuestOrders: { track?: boolean } | undefined

	// ── Marketplace (Seller Shops) ────────────────────────────────────────
	/** `category` se lee pero ningún call site lo manda aún. */
	MarketStores: { category?: string } | undefined
	MarketStore: { slug: string }
	/** `slug` llega por el deep link store/:slug/:uuid pero la pantalla solo lee `uuid`. */
	MarketProduct: { uuid: string, slug?: string }
	MarketCart: undefined
	MarketOrders: undefined
	MarketOrderDetail: { order: Record<string, unknown> }

	// ── Assisted Shopping (Personal Shopper) ──────────────────────────────
	/** Dos formas mutuamente excluyentes: producto ya resuelto o uuid a fetchear. */
	AssistedProduct: { product?: Record<string, unknown>, uuid?: string } | undefined
	AssistedShopping: undefined
	AssistedCart: undefined
	AssistedCheckout: undefined
	AssistedOrders: undefined
	/** OJO: AssistedOrders manda un order id; AssistedCheckout (replace) manda un cart_id. */
	AssistedOrderDetail: { id: number | string }

	// ── Settings ──────────────────────────────────────────────────────────
	SettingsStack: NavigatorScreenParams<SettingsStackParamList> | undefined
	/** También registrado dentro de SettingsStack (copia anidada). */
	GoldCheck: undefined
	Contacts: undefined

	// ── Otros ─────────────────────────────────────────────────────────────
	Help: undefined
}

// Tipado global: useNavigation() y linking quedan tipados en toda la app.
declare global {
	// eslint-disable-next-line @typescript-eslint/no-namespace
	namespace ReactNavigation {
		// eslint-disable-next-line @typescript-eslint/no-empty-object-type
		interface RootParamList extends RootStackParamList { }
	}
}
