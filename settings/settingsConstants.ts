/**
 * AsyncStorage keys — one per settings category, so each category is read,
 * written and reset independently (granular persistence). `SETTINGS` is the
 * generic fallback key used when a category has no dedicated constant.
 * These hold non-secret preferences only; secrets live in the Keychain.
 */
export const STORAGE_KEYS = {
	SETTINGS: 'app_settings',
	NOTIFICATIONS: 'notification_settings',
	SECURITY: 'security_settings',
	PRIVACY: 'privacy_settings',
	APPEARANCE: 'appearance_settings',
	LANGUAGE: 'language_settings',
	CURRENCY: 'currency_settings',
	BIOMETRICS: 'biometrics_settings',
	SOUNDS: 'sound_settings',
	VIBRATION: 'vibration_settings',
	AUTO_LOCK: 'auto_lock_settings',
	TRANSACTION_HISTORY: 'transaction_history_settings',
	P2P_SETTINGS: 'p2p_settings',
	INVESTMENT_SETTINGS: 'investment_settings',
	STORE_SETTINGS: 'store_settings',
	CRYPTO: 'crypto_settings'
}

/**
 * Default value for every settings category. Stored settings are merged OVER
 * this object on load, so adding a new key here is enough to roll it out to
 * existing installs. Notable defaults: dark theme, auto language (follows the
 * device), QUSD currency, `appearance.firstTime: true` (gates onboarding).
 */
export const DEFAULT_SETTINGS = {
	// Notification settings
	notifications: {
		pushEnabled: true,
		emailEnabled: true,
		smsEnabled: false,
		transactionAlerts: true,
		securityAlerts: true,
		promotionalAlerts: false,
		soundEnabled: true,
		vibrationEnabled: true,
		quietHours: {
			enabled: false,
			startTime: '22:00',
			endTime: '08:00'
		}
	},

	// Security settings
	security: {
		biometricsEnabled: false,
		/** Face ID / Touch ID para el bloqueo de app con marcador propio (no depende del login). Se arma tras el primer PIN correcto. */
		appLockBiometrics: true,
		autoLockTimeout: 5, // minutes
		sessionTimeout: 30, // minutes
		twoFactorEnabled: false,
		loginNotifications: true,
		suspiciousActivityAlerts: true
	},

	// Privacy settings
	privacy: {
		profileVisibility: 'public', // public, friends, private
		showBalance: true,
		showTransactionHistory: true,
		allowFriendRequests: true,
		shareAnalytics: true,
		shareCrashReports: true,
		dataRetention: '30days' // 30days, 90days, 1year, forever
	},

	// Appearance settings
	appearance: {
		theme: 'dark' as 'light' | 'dark' | 'auto',
		fontSize: 'medium', // small, medium, large, extraLarge
		accentColor: 'default', // id from ACCENT_COLORS (theme/themeTokens.ts) — applied only for GOLD users
		appIcon: 'default', // id from APP_ICONS (helpers/appIcon.js) — applied only for GOLD users
		reduceMotion: false,
		highContrast: false,
		boldText: false,
		firstTime: true,
		bottomBarLabels: false,
		// Última versión cuyas Novedades se vieron (null = instalación anterior a la pantalla: la verá al actualizar)
		lastSeenWhatsNew: null as string | null,
	},

	// Language and localization — currentLanguage: 'auto' | 'es' | 'en' | 'pt'
	// ('auto' sigue el idioma del dispositivo; settings/LanguageSync.jsx lo
	// aplica al singleton de i18next en runtime)
	language: {
		currentLanguage: 'auto' as 'auto' | 'es' | 'en' | 'pt',
		region: 'ES',
		dateFormat: 'DD/MM/YYYY',
		timeFormat: '12h', // 12h, 24h
		currency: 'QUSD',
		numberFormat: 'es-ES'
	},

	// Transaction settings
	transactions: {
		defaultCurrency: 'QUSD',
		showFees: true,
		confirmLargeTransactions: true,
		largeTransactionThreshold: 100,
		autoSaveReceipts: true,
		transactionHistoryLimit: 100
	},

	// P2P settings
	p2p: {
		enabled: true,
		autoAccept: false,
		requireVerification: true,
		maxTransactionLimit: 1000,
		showOnlineStatus: true,
		allowAnonymous: false
	},

	// Investment settings
	investment: {
		riskTolerance: 'moderate', // conservative, moderate, aggressive
		autoInvest: false,
		investmentAlerts: true,
		portfolioVisibility: 'private'
	},

	// Store settings
	store: {
		showPrices: true,
		defaultCategory: 'all',
		sortBy: 'popularity', // popularity, price, rating, newest
		filterByRating: 0,
		showOutOfStock: false
	},

	// Crypto wallet (self-custody) settings
	crypto: {
		/** Nodos RPC del usuario por cadena (Ajustes → Wallet → Nodos → "Añadir nodo"). No es secreto. */
		customRpcs: {} as Record<string, string[]>,
		/** "Gestionar activos": id de activo (`bsc:0x…`, `tron:native`) → visible. Solo lo que el usuario tocó. */
		visibleAssets: {} as Record<string, boolean>,
		/** Orden manual de la home de la wallet (ids, arrastrando en "Gestionar activos"). Vacío = automático por valor. */
		assetOrder: [] as string[],
		/** Activos fijados arriba de la home de la wallet (ids; se mantiene pulsada la fila para fijar o soltar). */
		pinnedAssets: [] as string[],
		/** Ocultar entradas pequeñas en la actividad (dust / address poisoning). */
		hideDust: true,
		/** Valor (USD) bajo el que una entrada es pequeña; lo elige el filtro de la actividad. */
		dustMinUsd: 0.01,
		/** Tipos de movimiento que el usuario quitó de la actividad (`wallet/activityFilter`). */
		hiddenActivityTypes: [] as string[],
		/** Face ID / Touch ID como atajo del PIN al firmar y ver la frase (marcador propio en Keychain). */
		walletBiometrics: true,
		/** Staking: familias (`solana`/`tron`/`stacks`) cuyo aviso de riesgos el usuario ya aceptó. */
		stakingDisclosure: {} as Record<string, boolean>,
	},

	// Sound and haptic settings
	sounds: {
		enabled: true,
		volume: 0.7,
		transactionSound: true,
		notificationSound: true,
		errorSound: true,
		successSound: true
	},

	// Vibration settings
	vibration: {
		enabled: true,
		intensity: 'medium', // light, medium, strong
		transactionVibration: true,
		notificationVibration: true,
		errorVibration: true,
		successVibration: true
	}
}

/** Forma completa de los ajustes (derivada del catálogo de defaults). */
export type Settings = typeof DEFAULT_SETTINGS

/** Nombre de categoría de ajustes ('notifications' | 'security' | ...). */
export type SettingsCategory = keyof Settings

/**
 * Categoría → su clave de AsyncStorage: la ÚNICA tabla que usan la carga, la escritura,
 * el reset y la importación. Antes la escritura derivaba la clave con
 * `STORAGE_KEYS[category.toUpperCase()]` y varias categorías (`transactions`, `p2p`,
 * `investment`, `store`) caían en `app_settings`, que la carga nunca lee: se
 * perdían al reiniciar. El tipo obliga a dar clave a toda categoría nueva.
 */
export const CATEGORY_STORAGE_KEYS: Record<SettingsCategory, string> = {
	notifications: STORAGE_KEYS.NOTIFICATIONS,
	security: STORAGE_KEYS.SECURITY,
	privacy: STORAGE_KEYS.PRIVACY,
	appearance: STORAGE_KEYS.APPEARANCE,
	language: STORAGE_KEYS.LANGUAGE,
	transactions: STORAGE_KEYS.TRANSACTION_HISTORY,
	p2p: STORAGE_KEYS.P2P_SETTINGS,
	investment: STORAGE_KEYS.INVESTMENT_SETTINGS,
	store: STORAGE_KEYS.STORE_SETTINGS,
	crypto: STORAGE_KEYS.CRYPTO,
	sounds: STORAGE_KEYS.SOUNDS,
	vibration: STORAGE_KEYS.VIBRATION,
}
