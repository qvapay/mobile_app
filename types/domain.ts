/**
 * Tipos de dominio del backend QvaPay, derivados de los campos que el cliente
 * consume realmente (no del schema completo de Prisma): si un campo no se lee
 * en ninguna pantalla, no está aquí. Ampliar según se migren consumidores.
 *
 * Convención transversal: los decimales de Laravel/Prisma viajan como STRING
 * ("10.50") y a veces como number — todo el cliente los envuelve en
 * `Number()`/`parseFloat()` antes de operar. De ahí el alias `Decimal`.
 */

/** Decimal del backend: string ("10.50") o number según el endpoint. Operar siempre vía Number()/parseFloat(). */
export type Decimal = string | number

/** Booleano de MySQL: llega como 0/1 (p. ej. P2POffer.only_vip). */
export type BoolInt = 0 | 1

// ---------------------------------------------------------------------------
// User / sesión
// ---------------------------------------------------------------------------

/** Señal de UI del KYC (pending = Didit en revisión); el flag autoritativo de gating es `kyc`. */
export type KycStatus = 'none' | 'pending' | 'approved' | 'declined' | (string & {})

/**
 * Payload `me` de los endpoints de auth (login 200, passkey, registro).
 * El índice `unknown` absorbe campos que el backend añada sin romper.
 */
export type Me = {
	uuid: string
	username?: string
	email?: string
	name?: string
	lastname?: string
	two_factor_secret?: string | null
	bio?: string | null
	balance?: Decimal
	satoshis?: number
	/** Valor en USD del saldo de sats al precio del momento (`/user` y `/user/extended`); null sin precio. */
	satoshis_usd?: number | null
	btc_price?: number | null
	phone?: string | null
	phone_verified?: boolean | BoolInt
	kyc?: boolean | BoolInt
	kyc_status?: KycStatus
	telegram_id?: string | number | null
	trustscore?: number
	createdAt?: string
	vip?: boolean | BoolInt
	golden_check?: boolean | BoolInt
	golden_expire?: string | null
	p2p_enabled?: boolean | BoolInt
	cover?: string | null
	image?: string | null
	average_rating?: number
	role?: string
	/** Flags de features servidos por el backend (rollout remoto). */
	features?: Record<string, unknown>
	/**
	 * «¿Desde qué cuenta vas a pagar?» del P2P (`/user/extended`, qpweb 4.112.0): `ask` ya combina
	 * la clase de la cuenta con el ajuste del panel; `ticks` = métodos de EE. UU. que lo piden.
	 * Ver screens/p2p/p2pPayer.ts.
	 */
	p2p_payer?: P2PPayerConfig
} & Record<string, unknown>

/**
 * Perfil local del usuario: lo que guarda `mapMeToUser` (auth/useAuthState)
 * más el perfil completo de `/user/extended` que lo sobreescribe después.
 * TODO opcional a propósito: puede venir de caché parcial o de merges
 * (`updateUser` mezcla campos sueltos).
 */
/** `p2p_payer` de `/user/extended`. */
export type P2PPayerConfig = { ask?: boolean, ticks?: string[] }

/** Parentesco con el titular de la cuenta que paga (valores del contrato de qpweb). */
export type P2PPayerRelationship = 'self' | 'parent' | 'child' | 'sibling' | 'grandparent' | 'grandchild' | 'uncle' | 'cousin' | 'spouse' | 'relative' | 'friend'

/** `payer` de `POST /p2p/{uuid}/apply` y `/p2p/create`. Con `saved` el nombre lo pone el servidor. */
export type P2PPayerPayload =
	| { source: 'saved', payment_method_id: string, relationship: P2PPayerRelationship | null }
	| { source: 'typed', name: string, country: string | null, relationship: P2PPayerRelationship | null }

export type User = {
	uuid?: string
	email?: string
	username?: string
	name?: string
	lastname?: string
	two_factor_secret?: string | null
	bio?: string | null
	balance?: Decimal
	satoshis?: number
	/** Valor en USD del saldo de sats al precio del momento (`/user/extended`); null sin precio. */
	satoshis_usd?: number | null
	btc_price?: number | null
	phone?: string | null
	phone_verified?: boolean | BoolInt
	kyc?: boolean | BoolInt
	kyc_status?: KycStatus
	telegram_id?: string | number | null
	trustscore?: number
	createdAt?: string
	vip?: boolean | BoolInt
	golden_check?: boolean | BoolInt
	golden_expire?: string | null
	p2p_enabled?: boolean | BoolInt
	cover?: string | null
	cover_photo_url?: string | null
	image?: string | null
	average_rating?: number
	role?: string
	/** Flags de features servidos por el backend (rollout remoto). */
	features?: Record<string, unknown>
	/**
	 * «¿Desde qué cuenta vas a pagar?» del P2P (`/user/extended`, qpweb 4.112.0): `ask` ya combina
	 * la clase de la cuenta con el ajuste del panel; `ticks` = métodos de EE. UU. que lo piden.
	 * Ver screens/p2p/p2pPayer.ts.
	 */
	p2p_payer?: P2PPayerConfig
} & Record<string, unknown>

// ---------------------------------------------------------------------------
// Ficha CIP (`GET /user/cip`) y verificación del SSN (`POST /user/cip/verify-ssn`)
// ---------------------------------------------------------------------------

export type SsnVerificationStatus = 'none' | 'verified' | 'partial' | 'no_match'

/** Por qué no puede empezar la verificación (403 de verify-ssn y `block_reason` de la ficha). */
export type SsnBlockReason =
	| 'GOLD_REQUIRED' | 'KYC_REQUIRED' | 'NOT_US_PERSON' | 'SSN_MISSING' | 'DOCUMENT_REQUIRED'
	| 'ADDRESS_REQUIRED' | 'ATTEMPTS_EXHAUSTED' | 'SDN_BLOCKED' | 'STAFF_ACCOUNT' | 'UNAVAILABLE'
	// Un SSN, una cuenta (qpweb, 27 nov 2026): ese SSN ya está verificado en otra cuenta
	| 'SSN_IN_USE'

/**
 * Estado de la verificación del SSN contra registros de crédito. `can_start` decide
 * el botón; `block_reason` + `message` (prosa en español del servidor) dicen por qué no.
 * Un cambio del SSN en la ficha devuelve `status` a `none`.
 */
export type SsnVerification = {
	status: SsnVerificationStatus
	verified_at: string | null
	/** Intentos CON respuesta del proveedor que quedan en los últimos 30 días. */
	attempts_left: number
	attempts_max: number
	can_start: boolean
	block_reason: SsnBlockReason | null
	message: string | null
}

export type CpfVerificationStatus = 'none' | 'verified' | 'partial' | 'no_match' | 'conflict'

/** Por qué no puede empezar la verificación (403 de verify-cpf y `block_reason` de la ficha). */
export type CpfBlockReason =
	| 'GOLD_REQUIRED' | 'KYC_REQUIRED' | 'DOCUMENT_REQUIRED' | 'MINOR' | 'UNAVAILABLE' | 'GEO_BR_REQUIRED'
	| 'ATTEMPTS_EXHAUSTED' | 'SDN_BLOCKED' | 'STAFF_ACCOUNT'

/**
 * Verificación del CPF contra el registro de Brasil: la llave del pago con PIX. Se contrasta con
 * el nombre y la fecha del DOCUMENTO verificado, nunca con lo tecleado, así que solo se envía el
 * número. `can_start` decide el formulario; `block_reason` + `message` dicen por qué no.
 */
export type CpfVerification = {
	status: CpfVerificationStatus
	verified_at: string | null
	/** Los dos últimos dígitos del CPF verificado: lo único que vuelve del servidor. */
	cpf_last2: string | null
	/** Intentos CON respuesta del registro que quedan en los últimos 30 días. */
	attempts_left: number
	attempts_max: number
	can_start: boolean
	block_reason: CpfBlockReason | null
	message: string | null
}

/**
 * Ficha CIP del titular. Respuesta PLANA de `GET /user/cip` (sin sobre `data`).
 * `us_person` es la autodeclaración y la ÚNICA fuente de "US person" del backend
 * (no `users.country` ni el país del KYC). El SSN nunca viaja en claro: solo `ssn_itin_last4`.
 */
export type UserCip = {
	us_person: boolean
	ssn_itin_last4: string | null
	addr_line1: string
	addr_line2: string
	addr_city: string
	addr_state: string
	addr_postal: string
	addr_country: string
	cip_status: 'complete' | 'incomplete'
	has_document_hash: boolean
	ssn_verification: SsnVerification
	/** Opcional: un qpweb sin PIX aún no la manda. */
	cpf_verification?: CpfVerification
	/** Ficha completa antes de sacar valor (`helpers/cipRequirement.ts`). null o ausente = sin regla. */
	withdraw_requirement?: CipWithdrawRequirement | null
}

/**
 * `withdraw_requirement` de `GET /user/cip`: si la ficha incompleta frena (o va a frenar)
 * los retiros, el paso de saldo a la wallet y la venta de saldo en el P2P.
 */
export type CipWithdrawRequirement = {
	/** Hay algo que enseñar (aviso o bloqueo). */
	required: boolean
	/** El servidor ya responde 403 `CIP_REQUIRED`. */
	blocking: boolean
	phase?: 'off' | 'scheduled' | 'grace' | 'enforced'
	reason?: 'incomplete' | 'us_document' | null
	/** `address` (dirección + declaración) y/o `ssn`. */
	missing?: string[]
	starts_at?: string | null
	/** Desde cuándo frena a todos (ISO, medianoche UTC). */
	enforce_from?: string | null
	/** Prosa del servidor en español; la app redacta la suya. */
	message?: string | null
}

/**
 * Objeto `cip` de `POST /user/update`. Con `us_person: true` la dirección viaja ENTERA
 * (el backend pone a null lo que no llega) y `ssn` se omite para conservar el guardado.
 * `us_person: false` borra el SSN de la ficha; quien no es persona de EE. UU. manda
 * igual su dirección entera (calle, ciudad y país), o solo la casilla si no escribió ninguna.
 */
export type CipPayload = {
	us_person: boolean
	ssn?: string
	addr_line1?: string
	addr_line2?: string
	addr_city?: string
	addr_state?: string
	addr_postal?: string
	addr_country?: string
}

// ---------------------------------------------------------------------------
// Pago de compras con PIX (`/pix/*`): paga compras, nunca fondea el saldo
// ---------------------------------------------------------------------------

/** Compras que se pueden pagar con PIX. La app solo ofrece PIX en recargas, gift cards y el carrito: la eSIM se paga con saldo (o en cripto sin cuenta). */
export type PixSurface = 'cuba' | 'topup' | 'esim' | 'voucher' | 'market'

/** Por qué no se puede pagar ahora. Solo `CPF_REQUIRED` se le enseña al usuario. */
export type PixIneligibleReason = 'DISABLED' | 'GEO' | 'KYC_REQUIRED' | 'CPF_REQUIRED' | 'RATE_UNAVAILABLE'

/**
 * Con qué se cotiza. `surcharge_pct` = lo que gana QvaPay sobre la base; `provider_pct` = lo que el
 * procesador retiene del TOTAL. `null` si la cuenta aún no puede pagar.
 */
export type PixRate = { usd_per_brl: number, surcharge_pct: number, provider_pct?: number }

/** Respuesta de `GET /pix/eligibility` (desenvuelta de `data`). */
export type PixEligibility = {
	eligible: boolean
	reason: PixIneligibleReason | null
	/** Falta el CPF y la cuenta no es GOLD, así que todavía no puede verificarlo. */
	gold_required?: boolean
	/** Compras abiertas ahora mismo. */
	surfaces: PixSurface[]
	quote: PixRate | null
	cap: { cap: number, used: number, remaining: number, resets_at: string | null, window_days: number }
	/** Lo que puede tardar la primera compra desde una cuenta Pix nueva. */
	hold_hours: number
	instant_max_usd: number
}

/** Lo que ve el comprador. No distingue revisión, disputa ni reembolso fallido: es `verifying`. */
export type PixStage = 'awaiting_payment' | 'verifying' | 'delivered' | 'refunded' | 'expired' | 'cancelled' | 'failed'

/** El QR del cobro: `data` es el código Pix «copia y pega». */
export type PixQr = {
	data: string
	image_url_png?: string | null
	hosted_instructions_url?: string | null
	/** Unix en segundos; la cuenta atrás usa `expires_at` del cobro. */
	expires_at?: number | null
}

/**
 * Un cobro por PIX (`POST`/`GET /pix/checkout`, `charge` del 409 y `pix_holds` de `GET /store/my`).
 * Recién reservado puede llegar con `stage: awaiting_payment` pero sin `qr` ni `expires_at`.
 */
export type PixCharge = {
	uuid: string
	surface: PixSurface
	stage: PixStage
	description: string | null
	total_usd: number
	total_brl: number
	refunded_brl: number
	expires_at: string | null
	paid_at: string | null
	clearing_until: string | null
	qr: PixQr | null
}

// ---------------------------------------------------------------------------
// Elegibilidad de depósito (`GET /user/deposit-eligibility`)
// ---------------------------------------------------------------------------

/** Nivel con el que la cuenta accede a un riel gateado: sin tope (`full`) o $500/30 días (`ssn`). */
export type DepositTier = 'full' | 'ssn'

export type DepositRailReason = 'NOT_ELIGIBLE' | 'GEO_CU' | 'SSN_TIER_OFF' | 'CHANNEL'

export type DepositRailEligibility = {
	eligible: boolean
	tier: DepositTier | null
	reason: DepositRailReason | null
}

/** Cupo del nivel `ssn`: `remaining` es lo que aún puede cobrarse (tarjeta + PayPal sumados). */
export type SsnDepositTier = {
	enabled: boolean
	verified: boolean
	tester?: boolean
	cap: number
	used_30d: number
	remaining: number
	window_days: number
	/** Cuándo sale de la ventana el cobro más antiguo; null sin cobros. */
	resets_at: string | null
}

/**
 * Qué rieles gateados aceptará `POST /topup` a ESTA cuenta desde ESTE canal.
 * `GET /coins/v2` sigue listando CARD/PAYPAL para todos: no sirve para decidir.
 */
export type DepositEligibility = {
	channel: string
	card: DepositRailEligibility
	paypal: DepositRailEligibility
	bank: DepositRailEligibility
	ssn_tier: SsnDepositTier
}

// ---------------------------------------------------------------------------
// Lightning Address (`GET|POST /user/lightning-address`, LUD-16 `name@qvpay.me`)
// ---------------------------------------------------------------------------

export type LnAddressStatus = 'active' | 'paused' | 'blocked'
/** En qué entra un cobro: al saldo en USD (con comisión) o al saldo de sats (sin ella). */
export type LnReceiveUnit = 'usd' | 'sats'

export type LightningAddress = {
	uuid: string
	/** La parte antes de la `@`, fija: no se deriva del username. */
	name: string
	/** `name@domain`, lo que se copia y comparte. */
	address: string
	/** La misma dirección como LNURL (LUD-01) en mayúsculas. */
	lnurl: string
	/** Valor recomendado para el QR (`lightning:` + LNURL). */
	qr: string
	status: LnAddressStatus
	receive_as: LnReceiveUnit
	created_at: string
}

export type LightningPayment = {
	uuid: string
	address: string
	sats: number
	/** En USD lo acreditado tras la comisión; en sats, solo el equivalente. Decimal como string. */
	credit_usd: string
	credit_unit: LnReceiveUnit
	/** Lo escribió quien pagó: NO está verificado. */
	comment: string | null
	paid_at: string
	transaction_uuid: string | null
}

/** Estado completo que devuelven el GET y todo POST de `/user/lightning-address`. */
export type LightningAddressState = {
	/** La función está abierta para esta cuenta (modo `on`, o beta y en la lista). */
	visible: boolean
	/** La cuenta cumple los requisitos para recibir. */
	available: boolean
	/** Hay una dirección activa recibiendo pagos. */
	receiving: boolean
	/** Por qué no recibe (`KYC`, `ROLE`, `PAUSED`, `BLOCKED`, `MODE_OFF`…), o null. */
	reason_code: string | null
	/** Explicación del motivo, en español (la app traduce por `reason_code`). */
	message: string | null
	address: LightningAddress | null
	/** Dominio de las direcciones, para pintarlo junto al campo del nombre. */
	domain: string
	/** Nombre propuesto para activar (el username si está libre). */
	suggested_name: string | null
	renames_left: number
	limits: { min_usd: number, max_usd: number, daily_usd: number, used_24h_usd: number, remaining_usd: number }
	/** `effective` es `usd` aunque se eligiera `sats` si la opción no está disponible. */
	receive: { as: LnReceiveUnit, effective: LnReceiveUnit, sats_available: boolean }
	fees: { usd_pct: number, sats_pct: number }
	/** Saldo de satoshis del usuario. */
	satoshis: number
	/** Cobros acreditados, más recientes primero (20 por página). */
	payments: LightningPayment[]
}

export type LightningAddressAction =
	| { action: 'activate', name?: string }
	| { action: 'rename', name: string }
	| { action: 'pause' }
	| { action: 'resume' }
	| { action: 'receive', receive_as: LnReceiveUnit }

// ---------------------------------------------------------------------------
// Lightning de la wallet (`/wallet/lightning/*`): saldo custodiado por QvaPay cuyo DUEÑO es
// una clave de las 12 palabras (LNURL-auth), no una cuenta. Contrato en
// ~/.claude/plans/wallet-lightning-contract.md
// ---------------------------------------------------------------------------

/** `sats` = los cobros se quedan como saldo Lightning; `stable` = se convierten y pagan a la wallet. */
export type WalletLnMode = 'sats' | 'stable'

/** Destino al que el servidor sabe pagar la conversión (`asset` = ID de activo de la wallet). */
export type WalletLnTargetOption = {
	asset: string
	/** Coste de red estimado de UN pago a esa red, en USD (null = el servidor no lo sabe). */
	network_fee_usd: number | null
	/** Umbral mínimo para ESTA red (TRON cuesta más por pago que Solana o BSC). */
	min_threshold_usd: number | null
}

/** `GET /wallet/lightning/config` (público). 404/503 = la función no existe: no se pinta. */
export type WalletLnConfig = {
	enabled: boolean
	/** Dominio de las direcciones (`qvpay.me`); nunca fijo en la app. */
	domain: string
	/** Comisión de la conversión en puntos básicos (40 = 0,4 %). */
	fee_bps: number
	min_threshold_usd: number
	default_threshold_usd: number
	targets: WalletLnTargetOption[]
	limits: { min_sendable_sat: number, max_sendable_sat: number, daily_usd: number | null }
	/** Solo si se pidió con `?key=`: esa clave ya tiene una dirección. */
	registered?: boolean
}

export type WalletLnAddress = {
	name: string
	address: string
	lnurl: string
	/** `lightning:` + LNURL: lo que va en el QR. */
	qr: string
	status: 'active' | 'paused' | 'blocked'
}

export type WalletLnTarget = { asset: string, address: string, threshold_usd: number }

/** `GET /wallet/lightning` y respuesta de toda acción que cambia el estado. */
export type WalletLnState = {
	address: WalletLnAddress
	renames_left: number
	/** Saldo Lightning (custodiado), en sats. */
	balance_sat: number
	mode: WalletLnMode
	target: WalletLnTarget | null
	/**
	 * Lo cobrado en modo `stable` que espera a llegar al umbral. `usd_locked`: el servidor ya
	 * fijó el precio al cobrar y `usd` es exacto; si no, es una estimación al precio de ahora
	 * (la conversión se hace al pagar).
	 */
	pending: { sat: number, usd: number | null, usd_locked: boolean }
	fees: { bps: number, network_fee_usd: number | null }
	/** false = no se puede cobrar ahora (`reason_code` dice por qué). */
	receiving: boolean
	reason_code: string | null
	limits: { min_sendable_sat: number, max_sendable_sat: number, daily_usd: number | null, used_24h_usd: number | null }
}

/** Lo que la home y Ajustes necesitan saber de la Lightning de la wallet (`useLightningOverview`). */
export type WalletLnOverview = {
	/** La función existe para esta wallet. */
	available: boolean
	/** Aún no se sabe si existe (primera consulta de la config, sin copia en disco). */
	checking: boolean
	config: WalletLnConfig | null
	/** true = tiene dirección; false = se puede activar; null = aún no se sabe. */
	registered: boolean | null
	state: WalletLnState | null
	isLoading: boolean
	/** No se pudo leer y no hay nada que enseñar. */
	isError: boolean
	/** Lo que se ve (si hay algo) no se pudo actualizar: el servidor no contesta. */
	isStale: boolean
	refetch: () => void
}

/** `POST /wallet/lightning/auth/verify`. `state` = null si esa clave aún no tiene dirección. */
export type WalletLnSession = { token: string, expires_at: string, state: WalletLnState | null }

export type WalletLnChallenge = { k1: string, expires_at: string }

export type WalletLnNameCheck = { available: boolean, problem: 'length' | 'format' | 'reserved' | 'taken' | null }

export type WalletLnPaymentKind = 'receive' | 'send' | 'conversion' | 'payout'
export type WalletLnPaymentStatus = 'pending' | 'succeeded' | 'failed'

export type WalletLnPayment = {
	id: string
	kind: WalletLnPaymentKind
	status: WalletLnPaymentStatus
	amount_sat: number
	fee_sat: number
	/** Valor en USD al momento (en `payout`, lo que se pagó). */
	usd: number | null
	/** Del pagador (no verificado) o la descripción de la factura. */
	description: string | null
	created_at: string
	/** Cuándo se liquidó (un cobro por factura se crea antes de pagarse). Opcional: un qpweb anterior no lo manda. */
	settled_at?: string | null
	payment_hash: string | null
	/** Solo en `payout`: el pago on-chain a la wallet. */
	payout: { asset: string, address: string, amount: string, txid: string | null } | null
}

export type WalletLnPaymentsPage = { items: WalletLnPayment[], next_cursor: string | null }

/** `amount_sat`: 0 = sin importe, lo pone quien paga. `expires_at`: null = el servidor no lo sabe. */
export type WalletLnInvoice = { bolt11: string, payment_hash: string, amount_sat: number | null, expires_at: string | null }

/** `POST /wallet/lightning/decode`: mismo contrato que `/lightning/decode` + `internal`. */
export type WalletLnDecoded = {
	kind: 'bolt11' | 'lnaddress' | 'lnurl'
	amount_sat: number | null
	min_sat: number | null
	max_sat: number | null
	description: string | null
	expires_at: string | null
	/** Destino de QvaPay (qvpay.me o factura propia): se liquida dentro, sin ruta Lightning. */
	internal: boolean
	/**
	 * Tope de la comisión de ruta. Con importe fijo, el de ese importe; en una dirección o LNURL, el
	 * de `max_sat`; null en una factura sin importe; 0 si es interno. Se lee con `maxRouteFeeSat`.
	 */
	max_fee_sat: number | null
}

// ---------------------------------------------------------------------------
// Coins (`GET /coins/v2`)
// ---------------------------------------------------------------------------

/** Campo del formulario de destino de un retiro (columna Json `working_data`). */
export type CoinWorkingField = {
	/** Clave del campo y a la vez label visible. */
	name: string
	type?: 'text' | 'number' | 'select'
	options?: { value: string | number, fee_pct?: Decimal }[]
}

export type Coin = {
	tick: string
	name: string
	/** Slug del logo: media.qvapay.com/coins/{logo}.svg */
	logo: string
	id?: number
	network?: string | null
	/** `Number(...) === 1` ⇒ criptomoneda (el backend lo añadió tarde: opcional). */
	coins_categories_id?: number | string

	price: Decimal
	/** true ⇒ estable, no se convierte por precio. */
	stable?: boolean
	decimals?: number

	fee_in?: Decimal
	fee_out?: Decimal
	fee_in_gold?: Decimal
	fee_out_gold?: Decimal
	/** Columna Json: number, tupla [umbral, fijo], string JSON o null. */
	fee_out_fixed?: number | [Decimal, Decimal] | string | null
	min_in?: Decimal
	/** Límites del bruto a extraer: el servidor rechaza fuera de ellos (después del PIN). */
	min_out?: Decimal
	max_out?: Decimal

	// CoinDetail trata `undefined` como "sí" — opcionales de verdad
	enabled_in?: boolean
	enabled_out?: boolean
	enabled_p2p?: boolean

	/** Puede llegar YA parseada o como string JSON — los call-sites parsean condicionalmente. */
	working_data?: CoinWorkingField[] | string | null
}

/** Una zona de entrega de efectivo tal como la sirve `GET /withdraw/cash-zones` (reglas en `screens/withdraw/cashZones.ts`). */
export type CashZone = {
	id: string
	coin_tick: string
	province_code: string
	province_name: string
	municipality: string
	is_capital?: boolean
	provider_pct: number
	/** null ⇒ se usa el margen global de la respuesta. */
	margin_pct: number | null
	min_usd: number
	small_flat_usd: number | null
	eta_min_hours: number
	eta_max_hours: number
	home_delivery: boolean
	route?: string
	enabled: boolean
}

/** Respuesta de `GET /withdraw/cash-zones?coin=`. `zones` vacío ⇒ la moneda no va por zonas. */
export type CashZonesPayload = { coin: string, margin_pct: number, zones: CashZone[] }

/**
 * Coin enriquecida por el CLIENTE (cryptoQueries/homeQueries): precio spot
 * sobrescrito + variación calculada contra el histórico. No viene del backend.
 */
export type EnrichedCoin = Coin & {
	change?: number
	changeDollar?: number
	/** Histórico crudo de `coinsApi.priceHistory`: puntos `{ time?, value }` (los sparklines leen `.value`). */
	priceHistory?: { time?: string | number, value: number }[]
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

export type TransactionStatus =
	| 'paid' | 'pending' | 'processing' | 'cancelled' | 'received'
	| 'completed' | 'open' | 'unpaid' | 'failed' | 'revision'
	| (string & {})

/** Usuario embebido en transacciones y quick-pay (subset del perfil). */
export type EmbeddedUser = {
	uuid: string
	username?: string
	name?: string
	image?: string | null
	vip?: boolean
}

export type TxWallet = {
	status: string
	value: Decimal
	received: Decimal
	wallet: string
	txid?: string | null
	created_at: string
	/** Forma detalle (minúsculas). */
	coin?: { logo: string, name: string }
	/** Forma lista (PascalCase). */
	Coin?: { logo?: string, tick?: string }
	wallet_type?: string
}

export type TxWithdraw = {
	status: string
	amount: Decimal
	receive: Decimal
	tx_id?: string | null
	/** Objeto o string JSON — el cliente parsea condicionalmente. */
	details?: object | string | null
	created_at: string
	coin?: { logo: string, name: string }
	payment_method?: string
}

export type TxP2P = {
	uuid: string
	status: string
	type: 'buy' | 'sell'
	amount: Decimal
	receive: Decimal
	coin?: { logo: string, name: string }
}

/** Comercio (App) de una transacción. La LISTA manda `App: { name, logo, url }`; el detalle añade `uuid` y `desc`. */
export type TxApp = {
	uuid?: string
	name: string
	/** Ruta relativa del CDN (`helpers/mediaUrl`). */
	logo?: string | null
	url?: string
	desc?: string
}

export type TxService = {
	status: string
	amount: Decimal
	created_at: string
	service?: { name: string }
	service_data?: object | string
}

export type TxCart = {
	cancelled: boolean
	delivered: boolean
	purchased: boolean
	address?: string
	tracking_code?: string
	note?: string
	created_at: string
}

/**
 * Transacción. OJO con la asimetría del backend: la LISTA (`GET /transaction`)
 * entrega las relaciones en PascalCase (`User`, `PaidBy`, `Wallet`…) y el
 * DETALLE (`GET /transaction/{uuid}`) en minúsculas (`user`, `paid_by`…).
 * Transaction.jsx y Pay.jsx normalizan; aquí ambas formas son opcionales.
 */
export type Transaction = {
	uuid: string
	amount: Decimal
	/** Puede ser un sticker persistido (`:sticker:<name>.webm`). */
	description: string | null
	status: TransactionStatus
	created_at: string
	updated_at: string
	/** Referencia del origen; una transferencia entre usuarios es `TRANSFER_TO_<id>` (invitación: `INVITE_TRANSFER_<id>`). */
	remote_id?: string | null

	// Relaciones, forma LISTA (PascalCase)
	User?: EmbeddedUser | null
	PaidBy?: EmbeddedUser | null
	Wallet?: TxWallet | null
	Withdraw?: TxWithdraw | null
	App?: TxApp | null
	BuyedService?: object | null

	// Relaciones, forma DETALLE (minúsculas)
	user?: EmbeddedUser | null
	paid_by?: EmbeddedUser | null
	wallet?: TxWallet | null
	withdraw?: TxWithdraw | null
	app?: TxApp | null
	p2p?: TxP2P | null
	cart?: TxCart | null
	service?: TxService | null

	/** Solo en la respuesta de POST /transaction/transfer: replay idempotente de una operación completada. */
	duplicate?: boolean
}

// ---------------------------------------------------------------------------
// P2P
// ---------------------------------------------------------------------------

export type P2PStatus = 'open' | 'processing' | 'paid' | 'completed' | 'cancelled' | 'revision'

/** Subset del perfil que viaja embebido como User/Peer de una oferta. */
export type P2PUser = EmbeddedUser & {
	kyc?: boolean | BoolInt
	golden_check?: boolean | BoolInt
	role?: string
	rating_avg?: number
	operations?: number
	_count?: { P2P: number, P2P_Peer: number }
	p2p_message?: string
}

/** Detalles de pago del anunciante: array de pares O mapa plano O string JSON. */
export type P2POfferDetails =
	| { name?: string, key?: string, value?: string, val?: string }[]
	| Record<string, unknown>
	| string
	| null

export type P2POffer = {
	uuid: string
	type: 'buy' | 'sell'
	status: P2PStatus
	/** Strings ya formateados por el backend ("10.00") — se pintan crudos y se operan vía Number(). */
	amount: Decimal
	receive: Decimal
	/** Tick plano de la moneda (la relación viaja aparte en `Coin`). */
	coin: string
	Coin?: { logo: string, name: string }
	User?: P2PUser | null
	Peer?: P2PUser | null
	only_vip: BoolInt
	private: BoolInt
	message?: string
	created_at: string
	tx_id?: string | null
	/** Datos sensibles: solo llegan en el detalle, nunca en la lista. */
	details?: P2POfferDetails
	/** Alias PascalCase del anterior (el backend ha mandado ambos). */
	Details?: P2POfferDetails
	payment_window_expires_at?: string | null
	/**
	 * `fixed` = se toma entera (lo de siempre; ausente en un backend viejo).
	 * `flexible` = POR RANGO: cada contraparte toma una parte entre `order_min` y
	 * `order_max`, y cada parte es una orden propia (`Orders`) con su pago, chat y disputa.
	 */
	offer_kind?: P2POfferKind
	/** Flexible: lo que queda por tomar (`amount` es el total original). */
	available_amount?: Decimal | null
	/** Flexible: lo comprometido en órdenes vivas. */
	reserved_amount?: Decimal | null
	order_min?: Decimal | null
	order_max?: Decimal | null
	/** Flexible: ¿puede esta cuenta tomar una parte? (hoy, VIP). */
	can_take_flexible?: boolean
	/** Flexible: el dueño ve todas; un taker, solo las suyas. */
	Orders?: P2POrder[]
	/** Flexible: solo llega al dueño. */
	OrdersSummary?: { active: number, completed: number, cancelled: number } | null
	/**
	 * Fija completada: las valoraciones del trato (las dos partes). Por rango llega
	 * siempre `[]`: ahí cada orden trae la suya en `my_rating`.
	 */
	Ratings?: P2POfferRating[]
	/** Id INTERNO de quien mira (string): casa con `Ratings[].rater` / `.rated`, no con uuids. */
	currentUserId?: string
	updated_at?: string
	/**
	 * Requisitos del maker para aplicar (solo las claves activas; null = ninguno).
	 * Viajan en la lista y en el detalle (`scripts/p2p/requirements-rules.js`).
	 */
	requirements?: P2PRequirements | null
	/** Detalle, para quien NO es el dueño: si cumple los requisitos y qué le falta. */
	requirements_met?: boolean
	requirements_missing?: { key: keyof P2PRequirements, required: number, actual: number }[]
	/** Lista con `my`: la parte que YO tomé de una oferta por rango (su estado manda en la card). */
	my_order?: { uuid: string, amount: Decimal, receive: Decimal, status: P2POrderStatus, created_at: string } | null
	/** Banco de la tarjeta cubana: texto para pintar tal cual (lista y detalle). */
	bank?: string | null
	/** Clave estable del banco de la tarjeta cubana. */
	bank_id?: 'BANDEC' | 'BPA' | 'METROPOLITANO' | null
	/**
	 * Lugar del efectivo (USDCASH, CUPCASH, EURCASH): texto para pintar tal cual
	 * («Playa, La Habana», «Holguín» o solo la provincia). null fuera de efectivo o si el
	 * servidor no reconoce el lugar. Llega a cualquiera que vea la oferta; la dirección,
	 * el nombre y el carnet siguen solo en `details`.
	 */
	place?: string | null
	/** Partes del lugar del efectivo. Es un OBJETO: nunca dentro de un <Text> (se pinta `place`). */
	place_detail?: P2POfferPlace | null
	/** Detalle y lista con `my`: la pausa vigente, o null. La oferta sigue `open`. */
	pause?: P2POfferPause | null
}

/** Municipio y provincia de una oferta de efectivo (`scripts/p2p/offer-place.ts` de qpweb). */
export type P2POfferPlace = {
	/** Código de 3 letras: `LHA`, `MTZ`, `VCL`… */
	province_code: string
	province: string
	/** null si solo se reconoció la provincia. */
	municipality: string | null
}

/** Pausa de una oferta: fuera del mercado y sin poder tomarse (`POST /p2p/{uuid}/pause`). */
export type P2POfferPause = {
	/** `owner` = la pausó su dueño · `taker_left` = automática tras irse quien la tomó. */
	reason: 'owner' | 'taker_left'
	/** ISO: cuándo vuelve sola al mercado; null = hasta que el dueño la reactive. */
	until: string | null
}

export type P2PRequirements = {
	min_completed?: number
	min_rating?: number
	min_account_days?: number
	min_trustscore?: number
}

export type P2POfferKind = 'fixed' | 'flexible'

/** Estado de una orden de una oferta por rango (sin `open`: nace ya tomada). */
export type P2POrderStatus = 'processing' | 'paid' | 'completed' | 'cancelled' | 'revision'

/**
 * Comprobante de un trato P2P (imagen o PDF), privado entre las dos partes y soporte.
 * `mine` dice si lo subió quien mira. El servidor no devuelve el nombre original del
 * fichero: enseñárselo a la contraparte sería texto libre en una interfaz de confianza.
 */
export type P2PAttachment = {
	uuid: string
	kind: 'image' | 'pdf'
	mime: string
	size: number
	mine: boolean
	created_at: string
}

/** Límites del trato (`GET /p2p/{uuid}/attachments`). */
export type P2PAttachmentLimits = {
	max_bytes: number
	max_per_party: number
	remaining: number
	can_upload: boolean
	/** El comprobante propio basta para «He pagado». Lo decide el servidor. */
	proof_replaces_tx_id: boolean
}

export type P2PAttachmentList = { attachments: P2PAttachment[], limits: P2PAttachmentLimits }

/** Orden hija de una oferta por rango (`GET /p2p/{uuid}` → `Orders`). */
export type P2POrder = {
	uuid: string
	amount: Decimal
	receive: Decimal
	status: P2POrderStatus
	created_at: string
	paid_at?: string | null
	released_at?: string | null
	cancelled_at?: string | null
	/** 15 min desde que se toma; null para VIP y monedas de efectivo. */
	payment_window_expires_at?: string | null
	tx_id?: string | null
	Taker?: P2PUser | null
	/** Mi valoración de esta orden: null si aún no la valoré (o no soy parte). */
	my_rating?: P2PMyRating | null
}

/** Etiquetas rápidas de una valoración P2P (lista blanca del backend). */
export type P2PRatingTag = 'rapido' | 'confiable' | 'comunicacion'

/**
 * Valoración propia de un trato P2P tal como la sirve `GET /p2p/{uuid}`.
 * `rating` viaja como STRING ("5"); `editable_until` = hasta cuándo se puede
 * cambiar con PATCH (null = ya no). El plazo lo decide el backend.
 */
export type P2PMyRating = {
	rating: string
	comment: string | null
	tags?: P2PRatingTag[]
	created_at?: string | null
	updated_at?: string | null
	editable_until?: string | null
}

/** Fila de `Ratings` de una oferta fija. `rater`/`rated` son ids INTERNOS (null en filas legacy). */
export type P2POfferRating = P2PMyRating & {
	id?: string
	rater: string | null
	rated: string | null
}

/** Paginador Laravel crudo de `GET /p2p/index` (las ofertas viven en `data`). */
export type P2PIndexEnvelope = {
	data: P2POffer[]
	current_page: number
	per_page: number
	total: number
	/** Puesto promocionado del par (solo con `coin` + `type`, sin `my`). La oferta TAMBIÉN viene en `data`. */
	promoted?: P2PPromoted | null
} & Record<string, unknown>

// ── Puesto promocionado del mercado P2P (qpweb content/docs/p2p/promo.mdx) ──

/** `sell` = pestaña Comprar (ofertas de venta de QUSD), `buy` = pestaña Vender. */
export type P2PPromoOfferType = 'sell' | 'buy'

/** Estado público de un puesto (`GET /p2p/promo`, `slot` de las respuestas). Los importes en USD. */
export type P2PPromoSlot = {
	coin: string
	offer_type: P2PPromoOfferType
	/** `free` se compra a `start_price`; `held` se puja por el periodo siguiente; `rotating` se está asignando. */
	state: 'free' | 'held' | 'rotating'
	holder: { uuid: string, username: string } | null
	starts_at: string | null
	ends_at: string | null
	/** Puja más alta por el periodo siguiente (quién la hizo no se publica). */
	leading_amount: number | null
	/** Lo mínimo que hay que mandar ahora como `amount`. */
	min_bid: number
	start_price: number
	period_days: number
}

/** Oferta que se pinta arriba del listado de su par. */
export type P2PPromoted = { slot: P2PPromoSlot, offer: P2POffer }

/**
 * Bloque «Ofertas P2P» del Home (`GET /p2p/featured`, el mismo del dashboard web): hasta dos
 * promocionadas al azar entre todos los puestos y las últimas de comerciantes GOLD, sin
 * repetir. Cada oferta tiene la forma de una fila de `/p2p/index`.
 */
export type P2PFeatured = { promoted: P2POffer[], offers: P2POffer[] }

/** Requisito de reputación que no se cumple (`label` llega en español del servidor). */
export type P2PPromoMissing = { key: string, required: number, actual: number, label?: string }

/** `GET /p2p/promo?coin=`: con la función apagada, `enabled: false`, sin slots y sin eligibility. */
export type P2PPromoPayload = {
	coin: string
	enabled: boolean
	slots: P2PPromoSlot[]
	rules: {
		requirements: { min_completed?: number, min_rating?: number }
		/** null = filtro de tasa apagado. */
		max_rate_gap_pct: number | null
		market_window_hours: number
		min_market_sample: number
	} | null
	eligibility: { ok: boolean, missing: P2PPromoMissing[] } | null
}

/** Compra o puja registrada (`POST /p2p/promo`). */
export type P2PPromoBid = {
	uuid: string
	coin: string
	offer_type: P2PPromoOfferType
	kind: 'purchase' | 'bid'
	status: 'held' | 'won' | 'outbid' | 'refunded'
	amount: number
	period_starts_at: string | null
	period_ends_at: string | null
	created_at: string
}

/** Media de mercado por tick (`GET /p2p/averages`). */
export type P2PMarketAverages = Record<string, {
	average?: number
	average_buy: number
	average_sell: number
	name: string
	count: number
}>

// ---------------------------------------------------------------------------
// Savings
// ---------------------------------------------------------------------------

/**
 * Resumen de ahorro (`['savings','summary']`). El backend ha mandado tanto
 * camelCase como snake_case en los totales (el cliente lee `camel || snake`),
 * y `rate`/`currentRate` conviven — ambos se mantienen hasta unificar en qpweb.
 */
export type SavingsSummary = {
	/** Puede ser NEGATIVO (deuda). */
	balance: number
	rate?: number
	currentRate?: number
	/** Siempre true desde el 17 dic 2026. Informativo: nada lo lee para reabrir los depósitos. */
	depositsClosed?: boolean
	/** Con deuda, lo máximo que se puede pagar; si no, 0. Se lee con `savingsDebt`. */
	debtRepaymentMax?: number
	totalDeposited?: Decimal
	total_deposited?: Decimal
	totalWithdrawn?: Decimal
	total_withdrawn?: Decimal
	totalEarned?: Decimal
	total_earned?: Decimal
}

/** Movimiento de ahorro — camelCase, a diferencia del resto de la API. */
export type SavingsMovement = {
	id: string | number
	type: 'deposit' | 'withdraw' | 'withdrawal' | 'roundup' | 'earning' | 'admin_debit'
	/** Aquí sí es number (el cliente hace Math.abs(amount).toFixed sin Number()). */
	amount: number
	description?: string
	createdAt: string
}

// ---------------------------------------------------------------------------
// Quick pay (`GET /transaction/latestusers`)
// ---------------------------------------------------------------------------

/** Item del carrusel de pago rápido; `image` garantizado no vacío (useQuickPayQuery filtra). */
export type QuickPayUser = EmbeddedUser & { image: string }

// ---------------------------------------------------------------------------
// Announcements (`GET /announcement`)
// ---------------------------------------------------------------------------

/**
 * Aviso global vigente, gestionado desde el panel admin de qpweb
 * (`/admin/announcements`) — la misma fuente que pinta el banner del dashboard
 * web. Solo hay uno activo a la vez; el backend ya filtra por la ventana
 * `starts_at`/`ends_at` y devuelve `null` cuando no toca ninguno.
 *
 * NO confundir con la promo (`promoApi`): la promo es una oferta comercial con
 * logo y sin descarte; el aviso es comunicación operativa, descartable.
 */
export type Announcement = {
	/** Identidad del aviso: la clave de descarte cuelga de aquí, así que uno nuevo vuelve a aparecer. */
	id: string
	/** Parte en negritas. */
	title: string
	message?: string
	cta_label?: string | null
	/** Ruta interna (`/p2p`) o URL absoluta `https://`. */
	cta_url?: string | null
	/** Días que dura el descarte; 0 = para siempre. */
	dismiss_days: number
	/** ISO 8601, o null si el aviso no caduca. Lo usa la app para no resucitar uno caducado desde la caché persistida. */
	ends_at?: string | null
}

// ---------------------------------------------------------------------------
// Wallet self-custody (historial on-chain vía proxy de qpweb)
// ---------------------------------------------------------------------------

/** Movimiento on-chain normalizado por `GET /wallet/history` (misma forma en todas las cadenas). */
export type WalletTx = {
	/**
	 * 'fee' = llamada a contrato propia (enviar un token, approve…): solo se quemó la comisión, `amount` es esa comisión en el nativo. Ausente = transferencia.
	 * Staking (solo si la app pide `staking=1`; hoy TRON): 'stake' congelar · 'unstake' descongelar · 'vote' votar (amount = votos, en TRX) · 'claim' cobrar recompensas · 'withdraw' retirar lo descongelado.
	 */
	kind?: 'transfer' | 'fee' | 'stake' | 'unstake' | 'vote' | 'claim' | 'withdraw'
	hash: string
	/** Unix en SEGUNDOS. */
	time: number
	direction: 'in' | 'out' | 'self'
	from: string | null
	to: string | null
	/** Decimal humano, siempre positivo ('12.5'). */
	amount: string
	symbol: string
	/** null = nativo. */
	contract: string | null
	/** En unidades del nativo de la cadena; null si no se conoce. */
	fee: string | null
	status: 'confirmed' | 'pending' | 'failed'
}

export type WalletHistoryPage = {
	items: WalletTx[]
	next_cursor: string | null
}

// ── Alquiler de energía TRON (`/v2/energy`, se cobra del saldo QvaPay) ──────

/** Plazos que vende el proveedor. Para enviar USDT ahora mismo, `1h` sobra. */
export type EnergyDuration = '1h' | '1d' | '3d' | '7d'

export type EnergyOrderStatus = 'pending' | 'dispatching' | 'completed' | 'refunded' | 'needs_review'

/** Clave de un monto popular de la tabla de precios (la prosa se traduce en la app). */
export type EnergyPreset = 'usdt_known' | 'usdt_new'

/** Fila de `GET /v2/energy/prices`: un monto popular para una duración. */
export type EnergyPriceRow = {
	preset: EnergyPreset
	/** Prosa del backend, en español. NO se pinta: el copy sale de i18n por `preset`. */
	title: string
	detail: string
	volume: number
	duration: EnergyDuration
	price_usd: number
	/** Precio por unidad de esa duración, para estimar volúmenes fuera de la tabla. */
	unit_price_usd: number
}

export type EnergyPricesPayload = {
	data: EnergyPriceRow[]
	meta: {
		durations: EnergyDuration[]
		min_volume: number
		max_volume: number
		presets: Array<{ key: EnergyPreset, volume: number, title: string, detail: string }>
		note: string
	}
}

/** Cotización congelada (90 s, un solo uso) de `POST /v2/energy/quote`. */
export type EnergyQuote = {
	quote_id: string
	volume: number
	duration: EnergyDuration
	price_usd: number
	expires_at: string
}

/** Orden de energía tal como la serializa el backend. */
export type EnergyOrder = {
	uuid: string
	resource: string
	/** Dirección que recibe la delegación: la que FIRMA el envío, no la que recibe los fondos. */
	target_address: string
	volume: number
	duration: EnergyDuration
	price_usd: number
	status: EnergyOrderStatus
	/** Solo legible en `refunded` / `needs_review`. */
	reason: string | null
	order_id: string | null
	txid: string | null
	explorer: string | null
	created_at: string
	completed_at: string | null
}

// ── Patrocinio de fees on-chain (QvaPay paga el gas de un envío del usuario) ─

/** Cadenas con patrocinio: Solana (QvaPay fee payer) y BSC (paymaster BEP-414, gasPrice 0). */
export type SponsorChain = 'solana' | 'bsc'

/**
 * Permiso acotado a UN envío. `fee_payer` viaja desde el backend a propósito: llevar
 * esa dirección en la app obligaría a publicar versión para rotar la tesorería.
 * En BSC no hay fee payer (null): la tx va con gasPrice 0 y la mete un paymaster.
 */
export type SponsorGrant = {
	uuid: string
	/** Ausente en un qpweb anterior a BSC: entonces es Solana. */
	chain?: SponsorChain
	fee_payer: string | null
	from: string
	to: string
	/** Contrato/mint del token. Alias histórico de `asset`. */
	mint: string
	asset?: string
	amount: string
	decimals: number
	expires_at: string
}

/**
 * Por qué NO se patrocina. No es un error: el usuario puede enviar igual pagando su
 * gas, y cada motivo tiene su copy (de `not_gold` sale el gancho de GOLD).
 */
export type GaslessIneligibleReason = 'disabled' | 'not_gold' | 'wallet_not_registered' | 'quota_exhausted' | 'grant_spent'

export type GaslessQuote =
	| { eligible: true, grant: SponsorGrant, remaining_today: number, renews_at: string, duplicate?: boolean }
	| { eligible: false, reason: GaslessIneligibleReason, remaining_today?: number, renews_at?: string, daily_limit?: number }

export type GaslessSubmitStatus = 'confirmed' | 'pending' | 'authorized' | 'failed' | 'review'

export type GaslessSubmitResult = {
	status: GaslessSubmitStatus
	reason: string | null
	/** Reconstruir, re-firmar y reenviar con ESTE mismo permiso (Solana: blockhash caducado; BSC: nonce ya usado). */
	rebuild: boolean
	retryable: boolean
	signature: string | null
	explorer: string | null
	message: string | null
}

export type SponsorGrantState = {
	uuid: string
	status: GaslessSubmitStatus | 'expired' | 'cancelled' | 'submitted'
	to: string
	mint: string
	amount: string
	decimals: number
	signature: string | null
	explorer: string | null
	creates_ata: boolean
	reason: string | null
	expires_at: string
	created_at: string
	completed_at: string | null
}

// ── Swap saldo QvaPay ↔ activo on-chain (primer par: QUSD en Stacks) ─────────

export type SwapDirection = 'out' | 'in'
export type SwapStatus = 'pending' | 'dispatching' | 'sent' | 'completed' | 'failed' | 'refunded' | 'needs_review'

/** Fila de `swaps` tal como la sirve `GET /swap/{uuid}` (BigInt como string). */
export type Swap = {
	uuid: string
	pair: string
	direction: SwapDirection
	amount: number
	amount_base: string | null
	asset: string
	from_address: string | null
	to_address: string
	txid: string | null
	explorer: string | null
	status: SwapStatus
	/** `nonce` | `funds` | `abort` | `cancelled` | `manual`… — legible solo en failed/refunded. */
	reason: string | null
	sponsored_fee_ustx: string | null
	created_at: string
	updated_at: string
	sent_at: string | null
	completed_at: string | null
	transaction_uuid?: string | null
}

export type SwapPair = {
	id: string
	base: string
	quote: string
	rate: number
	fee_bps: number
	min: number
	max: number
	decimals: number
	/** `SP….contrato::asset` del par: con esto (y `treasury`) la app construye la tx del IN. */
	asset: string
	contract_id: string
	asset_name: string
	treasury: string
	network: string
	enabled: boolean
	disabled_reason: string | null
}

/** `GET /swap/pairs`. */
export type SwapPairsPayload = {
	data: SwapPair[]
	limits: { kyc: boolean, daily: number | null, monthly: number | null, available: number | null, requires_kyc: boolean }
	sponsor: { daily_per_user: number, used_today: number, remaining_today: number, max_fee_ustx: number }
	wallet: { stx: string | null }
}

// ── Intercambio cripto↔cripto en la wallet (agregador de proveedores) ───────

/**
 * Estado de una operación de intercambio. Ojo: NO hay saldo de QvaPay de por medio —
 * los fondos van de la wallet del usuario al proveedor y vuelven a la wallet del usuario,
 * así que esto es seguimiento, no una transacción del libro.
 */
export type ExchangeStatus =
	/** Operación abierta: falta que el usuario envíe al depósito. */
	| 'awaiting_deposit'
	/** El depósito está on-chain esperando confirmaciones. */
	| 'confirming'
	/** El proveedor está cambiando (incluye su retención de cumplimiento). */
	| 'exchanging'
	/** El proveedor está pagando a la wallet del usuario. */
	| 'sending'
	/** Pagado: `payout_hash` es la prueba. */
	| 'completed'
	/** Devuelto a `refund_address`. */
	| 'refunded'
	| 'failed'
	/** Nunca se financió dentro de la ventana. */
	| 'expired'
	| 'needs_review'

/** Una cotización de un proveedor, ya normalizada. */
export type ExchangeQuote = {
	provider: string
	/** Lo que entra, tal y como se va a enviar: el importe tiene que ser EXACTO. */
	amountIn: number
	/** Estimado: la tasa es flotante y se mueve hasta que el proveedor ejecuta. */
	amountOut: number
	/** Comisión FIJA de la red de origen. No es proporcional: depende solo de la cadena. */
	depositFee: number
	/** En la moneda de DESTINO. */
	withdrawalFee: number
	/**
	 * Franja de minutos tal y como la da el proveedor ("10-60"), no un número: es un rango
	 * y redondearlo a uno solo sería inventar precisión.
	 */
	speedForecast: string | null
	/** Aviso del propio proveedor sobre este par. Se enseña tal cual. */
	providerWarning: string | null
}

/** Cuánto se lleva la comisión de depósito, y qué hacer al respecto. */
export type ExchangeAdvice = {
	level: 'ok' | 'warn' | 'severe'
	/** Puntos básicos que la comisión se come del importe enviado. */
	bps: number
	/** Importe a partir del cual la comisión deja de doler. null si ya está bien. */
	suggestedMinimum: number | null
}

/** "Lo mismo te sale más barato desde otra cadena." */
export type ExchangeCheaperOrigin = {
	assetId: string
	depositFee: number
	/** Lo que se ahorraría, en la moneda de origen. */
	saving: number
	savingBps: number
}

/**
 * Una ruta del intercambio: la cotización de UN proveedor, lista para elegirla.
 *
 * El backend las devuelve ordenadas por lo que recibe el usuario (`amount_out` ya es el
 * neto: incluye la comisión de QvaPay de las rutas on-chain), la primera es la mejor, y cada una trae SU `quote_id`
 * congelado: elegir la segunda abre la operación con la segunda, no con la mejor.
 */
export type ExchangeRoute = {
	/** null en las rutas por debajo del mínimo de su proveedor: no se pueden elegir. */
	quote_id: string | null
	expires_at: string | null
	provider: string
	provider_label: string
	/** `custodial`: el proveedor tiene los fondos durante el cambio y puede retenerlos. */
	custody: 'custodial' | 'onchain'
	kyc_risk: 'possible' | 'none'
	rate_type: 'floating' | 'fixed'
	amount_in: number | null
	amount_out: number | null
	deposit_fee: number | null
	withdrawal_fee: number | null
	/** Franja del proveedor ("10-60"). */
	eta: string | null
	/** Cota alta de la franja, en minutos. */
	eta_minutes: number | null
	warning: string | null
	/** Comisión de QvaPay YA incluida en `amount_out` (40 en LI.FI/Jupiter, 0 en custodiales). Backends nuevos. */
	service_fee_bps?: number
	/** Lo mínimo garantizado tras el deslizamiento (solo on-chain). Backends nuevos. */
	amount_out_min?: number | null
	best: boolean
	fastest: boolean
	/** Cuánto MENOS que la mejor recibe esta ruta, en la moneda de destino. */
	shortfall: number | null
	/** El importe no llega al mínimo de este proveedor: se enseña con su mínimo. */
	below_min: boolean
	min_amount: number | null
}

/** Instrucción de Solana tal y como la serializa Jupiter (datos en base64). */
export type OnchainRawInstruction = { programId: string, accounts: Array<{ pubkey: string, isSigner: boolean, isWritable: boolean }>, data: string }

type OnchainBuildBase = {
	provider: string
	quote_id: string
	expires_at: string
	from_asset: string
	to_asset: string
	amount: number
	toAmount: number | null
	/** Lo mínimo garantizado tras el deslizamiento: lo que la wallet exige en la simulación. */
	toAmountMin: number | null
}

/**
 * Transacción de una ruta ON-CHAIN (`POST /wallet/exchange/onchain/build`). La wallet no se
 * fía de nada de esto: lo verifica entero antes de firmar (`wallet/{evm,solana}/swap.ts`).
 */
export type ExchangeOnchainBuild =
	| (OnchainBuildBase & {
		family: 'evm'
		chainId: number
		tx: { to: string, data: string, value: string, gasLimit: string | null }
		approval: { token: string, spender: string, amount: string } | null
		/** Unidades mínimas que se pagan. */
		fromAmount: string | null
	})
	| (OnchainBuildBase & {
		family: 'solana'
		instructions: { computeBudget: OnchainRawInstruction[], setup: OnchainRawInstruction[], swap: OnchainRawInstruction, cleanup: OnchainRawInstruction | null, other: OnchainRawInstruction[] }
		lookupTables: string[]
		inAmount: string | null
		toAmountMinUnits: string | null
	})
	/** SunSwap: la wallet codifica la llamada ella misma; esto es solo para cotejar. */
	| (OnchainBuildBase & {
		family: 'tron'
		router: string
		path: string[]
		toAmountMinUnits: string | null
	})
	/** THORChain: el memo del OP_RETURN. La bóveda la pide la wallet a los nodos, no viene aquí. */
	| (OnchainBuildBase & {
		family: 'btc'
		memo: string
		pool: string
		amountSats: string
		expiry: number | null
		/** Lo cotizado en unidades de 1e8 (las de THORChain, sea cual sea el activo). */
		expectedOutUnits: string
	})

export type ExchangeQuotePayload = {
	quote: ExchangeQuote
	advice: ExchangeAdvice
	/** El mínimo de la ruta más accesible: por debajo no hay ninguna. */
	min_amount: number | null
	/** Para confirmar sin recotizar. Caduca en 2 minutos. Es el de la MEJOR ruta. */
	quote_id: string | null
	expires_at: string | null
	alternatives: ExchangeQuote[]
	/** Todas las rutas. Ausente con un backend anterior a las rutas: hay que caer a `quote`. */
	routes?: ExchangeRoute[]
	cheaper_origin: ExchangeCheaperOrigin | null
}

/** Catálogo de lo intercambiable (`GET /wallet/exchange/quote`). */
export type ExchangeCatalogPayload = {
	supported: string[]
	/** assetId → por qué no se puede intercambiar. Se enseña, no se esconde. */
	unsupported: Record<string, string>
}

/** Operación de intercambio tal como la serializa el backend. */
export type ExchangeOrder = {
	uuid: string
	provider: string
	provider_label: string
	/** Soporte del proveedor, para una operación retenida. Ausente en backends viejos. */
	provider_support_url?: string | null
	/** Referencia del proveedor: lo único que sirve para preguntarle por una operación. */
	provider_order_id: string | null
	from_asset: string
	to_asset: string
	/** Decimales como string: el importe a enviar tiene que ser exacto. */
	amount_in: string
	expected_out: string | null
	actual_out: string | null
	/** Adonde el usuario tiene que enviar. Null solo si algo fue mal al abrirla. */
	deposit_address: string | null
	refund_address: string
	payout_address: string
	/** Hashes on-chain: lo que mandó y lo que recibió. El enlace lo arma la app. */
	payin_hash: string | null
	payout_hash: string | null
	status: ExchangeStatus
	reason: string | null
	created_at: string
	funded_at: string | null
	completed_at: string | null
	/** Solo en el detalle: desviación de lo recibido frente a lo prometido. */
	deviation_bps?: number | null
}

// ---------------------------------------------------------------------------
// Mini-apps
// ---------------------------------------------------------------------------

/** Scope de identidad que una mini-app puede pedir (espejo de `miniapps/protocol.ts`). */
export type MiniAppScope = 'profile' | 'kyc'

/** Mini-app publicada (`GET /miniapps`, `GET /miniapps/{slug}`). */
export type MiniApp = {
	uuid: string
	slug: string
	name: string
	tagline: string | null
	icon: string | null
	/** Portada horizontal (16:9) para la tarjeta de destacadas; null = sin portada. */
	cover?: string | null
	/** URL https de arranque; su origen está en `allowed_origins`. */
	entry_url: string
	/** Orígenes https dentro de los que puede navegar el WebView. */
	allowed_origins: string[]
	category: string
	featured: boolean
	/** Scopes que la mini-app tiene aprobados (lo que PUEDE pedir). */
	scopes: MiniAppScope[]
	/** `App.uuid` del comercio: las facturas que cobra deben ser suyas. */
	app_uuid: string
	merchant: { name: string, logo: string | null }
	/** El usuario ya dio su consentimiento de identidad (no revocado). */
	granted: boolean
	granted_scopes: MiniAppScope[]
	/** Borrador o en revisión: solo la ven su autor y los testers que invitó. */
	preview?: boolean
	/**
	 * Quién la ve en prueba: su dueño o un tester que aceptó la invitación. Null si
	 * está publicada. Un qpweb anterior a los testers no lo manda: entonces una
	 * `preview` es siempre del dueño (era el único que las veía).
	 */
	preview_role?: 'owner' | 'tester' | null
}

/**
 * Invitación pendiente a probar una mini-app sin publicar (`GET /miniapps/invites`).
 * No la hace visible: hasta aceptarla, la mini-app no sale en el catálogo.
 */
export type MiniAppTesterInvite = {
	slug: string
	name: string
	tagline: string | null
	icon: string | null
	category: string
	merchant: { name: string | null, logo: string | null }
	/** Quien invita (el dueño de la mini-app). */
	invited_by: { username: string, name: string | null, image: string | null } | null
	created_at: string
}

/** Consentimiento vigente del usuario (`GET /miniapps/grants`). */
export type MiniAppGrant = {
	slug: string
	name: string
	icon: string | null
	scopes: MiniAppScope[]
	created_at: string
	updated_at: string
}

/** Identidad firmada para la mini-app (verificable en su servidor con su secret). */
export type MiniAppAuthorization = { init_data: string, hash: string, scopes: MiniAppScope[] }

/** Resultado de pagar una factura desde una mini-app. */
export type MiniAppPayment = { transaction_uuid: string, status: 'paid' }

/** Prueba extra del cambio de correo. `totp` acepta también un código de recuperación. */
export type EmailChangeProofType = 'totp' | 'telegram' | 'old_email'

export type EmailChangeProof = { type: EmailChangeProofType, code: string }

/** Pedido en curso: el correo viene enmascarado y las fechas son ISO. */
export type EmailChangePending = {
	uuid: string
	new_email: string
	execute_after: string
	requested_at?: string
	cancel_methods: EmailChangeProofType[]
}

/** Por qué no se puede pedir el cambio ahora. `until` = a partir de cuándo se podrá. */
export type EmailChangeProblem = { code: string, message: string, until: string | null }

/**
 * `GET /user/update/email`. El servidor decide todo: con `enabled: false` no llega nada
 * más, así que la app no tiene ningún interruptor propio.
 */
export type EmailChangeState =
	| { enabled: false }
	| {
		enabled: true
		can_start: boolean
		problem: EmailChangeProblem | null
		methods: EmailChangeProofType[]
		hold_hours: number
		pending: EmailChangePending | null
	}

/** Sesión abierta de la cuenta (`GET /auth/sessions`): un token de acceso completo, no uno de API acotado. */
export type AuthSession = {
	id: string | number
	/** App: «<dispositivo> - QvaPay v<versión>»; web: «<SO> <navegador> - <IP>». */
	name: string | null
	ip_address: string | null
	user_agent: string | null
	last_used_at: string | null
	created_at: string | null
	expires_at: string | null
}

/** Respuesta de `GET /auth/sessions`: `currentSessionId` es la sesión con la que se pidió. */
export type AuthSessionsPayload = {
	sessions: AuthSession[]
	currentSessionId: string | null
}

// ---------------------------------------------------------------------------
// Compra sin cuenta (`/guest/*`): recargas, gift cards y eSIM pagadas en cripto
// por quien no tiene sesión. Contrato en qpweb `content/docs/store/guest.mdx`.
// ---------------------------------------------------------------------------

/** Qué se vende sin cuenta. Las recargas a Cuba viajan como `topup` con país CU y `phone_package_id`. */
export type GuestSource = 'topup' | 'voucher' | 'esim'

/** Moneda con la que se puede pagar ahora (`GET /guest/config`). `network` es la red para enseñar (`TRON`, `BSC`…); BTC y BTCLN llegan las dos con `BTC`. */
export type GuestCoin = {
	id: string
	tick: string
	name: string
	/** Slug del logo (`usdt`), no una URL. */
	logo: string | null
	network: string | null
	stable: boolean
	price: number
	coins_categories_id: number | null
}

/** `GET /guest/config`. Sin `enabled` o sin `captcha.site_key` no se ofrece la compra. */
export type GuestConfig = {
	enabled: boolean
	sources: GuestSource[]
	coins: GuestCoin[]
	max_order_usd: number
	daily_usd: number
	quote_minutes: number
	surcharge_pct: number
	brand_block: string[]
	captcha: { provider: 'turnstile', site_key: string | null }
}

/** Familia de la red con la que se paga (`pay.network` al crear): decide el formato de la dirección de reembolso. */
export type GuestPayNetwork = 'tron' | 'evm' | 'sol' | 'btc' | 'ton' | 'xlm' | 'lightning'

/** Respuesta de `POST /guest/orders` (201, o 200 con `duplicate` si la clave ya creó el pedido). */
export type GuestOrderCreated = {
	code: string
	url: string
	description: string
	total_usd: number
	duplicate?: boolean
	pay: {
		tick: string
		network: GuestPayNetwork | (string & {})
		/** Dirección de un solo uso; en Lightning, la factura. */
		address: string
		/** Obligatorio cuando llega (Stellar). */
		memo: string | null
		/** Monto exacto, en texto (6 u 8 decimales). */
		amount: string
		expires_at: string
	}
}

/** Estado público de un pedido (`held` y `needs_review` del servidor salen como `processing`). */
export type GuestOrderStatus = 'pending' | 'processing' | 'delivered' | 'expired' | 'refund_due' | 'refunded'

/** Motivo de un reembolso que puede leer el cliente. */
export type GuestRefundReason = 'underpaid' | 'price_up' | 'offer_unavailable' | 'provider_failed' | 'provider_rejected' | 'late_payment' | 'staff'

/** `GET /guest/orders/{code}`. `pay.address` y `pay.memo` solo llegan mientras está `pending`. */
export type GuestOrder = {
	status: GuestOrderStatus
	source: GuestSource
	description: string
	brand: string | null
	country: string | null
	phone_last4: string | null
	total_usd: number
	pay: {
		tick: string
		amount: string | null
		address: string | null
		memo: string | null
		expires_at: string | null
		/** El pago ya se ve en la red, aunque aún no confirme. */
		seen: boolean
	}
	received_usd: number | null
	refund: { address_set: boolean, txid: string | null, usd: number | null } | null
	refund_reason: GuestRefundReason | null
	has_delivery: boolean
	created_at: string | null
	delivered_at: string | null
}

/** Datos de instalación de una eSIM. Con cuenta llegan en `service_data.esim`; sin cuenta, en la entrega. */
export type EsimActivation = {
	/** Texto del QR (`LPA:1$<SM-DP+>$<matching id>`). */
	lpa?: string | null
	iccid?: string | null
	smdp_address?: string | null
	/** Código de activación (matching ID) para la instalación manual. */
	matching_id?: string | null
	/** Solo si el proveedor pide uno distinto del matching ID. */
	confirmation_code?: string | null
	/** Sin cuenta: texto del proveedor. Con cuenta: la URL de la guía de instalación. */
	instructions?: string | null
}

/** `POST /guest/orders/{code}/delivery`: lo que se entrega, según el producto. */
export type GuestDelivery = {
	voucher?: string | null
	epin?: string | null
	redemption_url?: string | null
	confirmation?: string | null
	extra?: { value?: string | null, label?: string | null, hint?: string | null } | null
	esim?: EsimActivation | null
}
