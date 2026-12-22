/**
 * Route-name constants for React Navigation. Always reference screens through
 * ROUTES.* — the string values are what navigation.navigate(), linking.js and
 * the push notification routing bind to, so changing a value is a
 * breaking change for deep links and push navigation.
 *
 * Note: TERMS_AND_CONDITIONS is a plain external URL, not a screen name.
 */
export const ROUTES = {

	// Onboard Screens
	ONBOARD_SCREEN: "Onboard",
	WHATS_NEW: "WhatsNew",

	// Initial Screens
	SPLASH_SCREEN: "Splash",
	WELCOME_SCREEN: "Welcome",

	// Stacks
	AUTH_STACK: "AuthStack",
	MAIN_STACK: "MainStack",
	P2P_STACK: "P2PStack",
	SETTINGS_STACK: "SettingsStack",
	TRANSACTION_STACK: "TransactionStack",

	// Shop Stack
	SHOP_STACK: "ShopStack",

	// Auth Screens
	LOGIN_SCREEN: "Login",
	REGISTER_SCREEN: "Register",
	RECOVER_PASSWORD_SCREEN: "RecoverPassword",
	RECOVER_2FA_SCREEN: "Recover2FA",

	// Home Screens
	HOME_SCREEN: "Home",
	CRYPTO_SCREEN: "Crypto",
	KEYPAD_SCREEN: "Keypad",
	STORE_SCREEN: "Store",
	PHONE_TOPUP_INDEX: "PhoneTopupIndex",
	PHONE_TOPUP_BRAND: "PhoneTopupBrand",
	TOPUP_SCREEN: "Topup",
	GIFT_CARDS: "GiftCards",
	GIFT_CARD_BRAND: "GiftCardBrand",
	MY_PURCHASES: "MyPurchases",
	PURCHASE_DETAIL: "PurchaseDetail",
	PIX_CHECKOUT: "PixCheckout",
	ESIM_INDEX: "EsimIndex",
	ESIM_COUNTRY: "EsimCountry",

	// Compra sin cuenta (cripto, sin sesión)
	GUEST_TABS: "GuestTabs",
	GUEST_STORE: "GuestStore",
	GUEST_APPS: "GuestApps",
	GUEST_CHECKOUT: "GuestCheckout",
	GUEST_ORDERS: "GuestOrders",
	CPF_VERIFICATION: "CpfVerification",
	P2P_SCREEN: "P2P",
	P2P_CREATE_SCREEN: "P2PCreate",
	P2P_OFFER_SCREEN: "P2POffer",
	P2P_USER_SCREEN: "P2PUser",
	P2P_PROMOTE: "P2PPromote",

	// InOut Screens
	ADD: "Add",
	WITHDRAW: "Withdraw",

	SCAN_SCREEN: "Scan",

	// Send, Receive and Confirm Screens
	SEND: "Send",
	SEND_CONFIRM: "SendConfirm",
	SEND_SUCCESS: "SendSuccess",
	RECEIVE: "Receive",
	NEARBY_PAY: "NearbyPay",

	// In out Screens
	TRANSACTION: "Transaction",
	TRANSACTIONS: "Transactions",
	PAY_SCREEN: "Pay",

	// Profile & Settings Routes
	SETTINGS_MENU: "SettingsMenu",

	// Settings Subpanels
	GOLD_CHECK: "GoldCheck",
	REFERALS: "Referals",
	THEME: "Theme",
	FONT_SIZE: "FontSize",
	LANGUAGE: "Language",
	USERDATA: "Userdata",
	EMAIL_CHANGE: "EmailChange",
	PHONE: "Phone",
	TELEGRAM: "Telegram",
	PASSWORD: "Password",
	TWO_FACTOR: "TwoFactor",
	BIOMETRICS: "Biometrics",
	KYC: "KYC",
	DELETE_ACCOUNT: "DeleteAccount",
	NOTIFICATIONS: "Notifications",
	PAYMENT_METHODS: "PaymentMethods",
	CONTACTS: "Contacts",
	APP_LOCK: "AppLock",
	PASSKEYS: "Passkeys",
	LIGHTNING_ADDRESS: "LightningAddress",
	RPC_NODES: "RpcNodes",
	WALLET_SETTINGS: "WalletSettings",
	ENTERPRISE: "Enterprise",
	ENTERPRISE_REGISTER: "EnterpriseRegister",
	CONNECTED_MINIAPPS: "ConnectedMiniApps",
	WALLET_CONNECTIONS: "WalletConnections",
	WALLETCONNECT_PROMPT: "WalletConnectPrompt",
	DAPP_BROWSER: "DappBrowser",
	SESSIONS: "Sessions",

	// Invest Screens
	SAVINGS_SCREEN: "Savings",
	COIN_DETAIL_SCREEN: "CoinDetail",
	WALLET_ONLY: "WalletOnly",
	WALLET_ONBOARDING: "WalletOnboarding",
	WALLET_BACKUP: "WalletBackup",
	WALLET_IMPORT: "WalletImport",
	WALLET_ASSET: "WalletAsset",
	WALLET_RECEIVE: "WalletReceive",
	WALLET_MANAGE_ASSETS: "WalletManageAssets",
	WALLET_SEND: "WalletSend",
	WALLET_SEND_CONFIRM: "WalletSendConfirm",
	WALLET_SEND_SUCCESS: "WalletSendSuccess",
	WALLET_TX_DETAIL: "WalletTxDetail",
	WALLET_SWAP: "WalletSwap",
	WALLET_SWAP_STATUS: "WalletSwapStatus",
	WALLET_EXCHANGE_STATUS: "WalletExchangeStatus",
	WALLET_ONCHAIN_SWAP: "WalletOnchainSwap",
	WALLET_EXCHANGES: "WalletExchanges",
	WALLET_ENERGY: "WalletEnergy",
	WALLET_ENERGY_ORDERS: "WalletEnergyOrders",
	WALLET_EARN: "WalletEarn",
	WALLET_STAKE: "WalletStake",
	WALLET_STAKE_ACTION: "WalletStakeAction",
	WALLET_STAKE_SUCCESS: "WalletStakeSuccess",
	WALLET_LIGHTNING: "WalletLightning",
	WALLET_LIGHTNING_RECEIVE: "WalletLightningReceive",
	WALLET_LIGHTNING_SEND: "WalletLightningSend",
	WALLET_LIGHTNING_SETTINGS: "WalletLightningSettings",

	// Acciones tokenizadas (xStocks) de la wallet
	STOCKS_HOME: "StocksHome",
	XSTOCK_DETAIL: "XStockDetail",
	XSTOCK_TRADE: "XStockTrade",

	// Marketplace (tiendas de comercios aprobados) Screens
	MARKET_STORES: "MarketStores",
	MARKET_STORE: "MarketStore",
	MARKET_PRODUCT: "MarketProduct",
	MARKET_CART: "MarketCart",
	MARKET_ORDERS: "MarketOrders",
	MARKET_ORDER_DETAIL: "MarketOrderDetail",

	// Assisted Shopping (Personal Shopper) Screens
	ASSISTED_SHOPPING: "AssistedShopping",
	ASSISTED_PRODUCT: "AssistedProduct",
	ASSISTED_CART: "AssistedCart",
	ASSISTED_CHECKOUT: "AssistedCheckout",
	ASSISTED_ORDERS: "AssistedOrders",
	ASSISTED_ORDER_DETAIL: "AssistedOrderDetail",

	// Mini-apps (webs de terceros dentro de QvaPay)
	MINIAPPS: "MiniApps",
	MINIAPP_HOST: "MiniAppHost",

	// Help Screens
	HELP_SCREEN: "Help",

	// Terms and Conditions
	TERMS_AND_CONDITIONS: "https://www.qvapay.com/terms"
} as const

/** Union of every navigable screen name (excludes the TERMS_AND_CONDITIONS URL). */
export type RouteName = Exclude<(typeof ROUTES)[keyof typeof ROUTES], typeof ROUTES.TERMS_AND_CONDITIONS>

/**
 * Bottom-tab definitions consumed by ui/BottomBar: `key` is the tab's route
 * name inside MainStack, `name` its QPIcon name.
 */
export const navItems = [
	{
		key: 'Home',
		name: 'wallet'
	},
	{
		key: 'Crypto',
		name: 'bitcoin-sign'
	},
	{
		key: 'Keypad',
		name: 'dollar-sign'
	},
	{
		key: 'P2P',
		name: 'users'
	},
	{
		key: 'Store',
		name: 'store'
	},
] as const