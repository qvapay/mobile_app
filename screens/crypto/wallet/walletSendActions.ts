/**
 * Orquestación de Enviar en la wallet self-custody (capa React → capa pura),
 * común a TRON y EVM. Aquí es el ÚNICO sitio donde la seed se lee para
 * firmar: se lee del Keychain justo antes, se deriva la clave, se firma y
 * ambas se descartan. Ninguna se guarda en estado, ref ni contexto.
 */
import { getAppRpcRouter } from '../../../wallet/registry/appRpcRouter'
import { readWalletSecret } from '../../../wallet/keystore'
import { getActiveWallet } from '../../../wallet/activeWallet'
import { hexToKey } from '../../../wallet/privateKey'
import { mnemonicToSeed, mnemonicToSeedAsync } from '../../../wallet/seed'
import { addressesFromPrivateKey, derivePrivateKey, walletScope } from '../../../wallet/derive'
import type { KeyFamily } from '../../../wallet/derive'
import { deriveLinkingKey } from '../../../wallet/lightning/lnurlAuth'
import type { LinkingKey } from '../../../wallet/lightning/lnurlAuth'
import type { RegistryChain } from '../../../wallet/registry/types'
import { broadcastTronTransaction, isValidTronAddress, lookupTronTransaction, prepareTronSend, signTronTransaction, tronTxId, TRON_TX_RPC } from '../../../wallet/tron/tx'
import type { PreparedTronSend } from '../../../wallet/tron/tx'
import { broadcastEvmTransaction, getEvmFeeData, isValidEvmAddress, lookupEvmTransaction, NATIVE_TRANSFER_GAS, prepareEvmSend, signEvmTransaction } from '../../../wallet/evm/tx'
import type { PreparedEvmSend, SignedEvmTx } from '../../../wallet/evm/tx'
import { broadcastBtcTransaction, estimateBtcSendReserve, estimateVsize, feeFor, FEE_TIER_ETA_MINUTES, isValidBtcAddress, lookupBtcTransaction, prepareBtcSend, signBtcTransaction } from '../../../wallet/btc/tx'
import type { FeeTier, PreparedBtcSend, SignedBtcTx } from '../../../wallet/btc/tx'
import { broadcastStacksTransaction, isValidStacksAddress, lookupStacksTransaction, prepareStacksSend, signStacksTransaction } from '../../../wallet/stacks/tx'
import type { PreparedStacksSend, SignedStacksTx } from '../../../wallet/stacks/tx'
import { broadcastSolanaTransaction, getSolanaRentExemptMinimum, lookupSolanaTransaction, lookupSponsoredSolanaTransaction, prepareSolanaSend, signSolanaTransaction } from '../../../wallet/solana/tx'
import type { PreparedSolanaSend, SignedSolanaTx } from '../../../wallet/solana/tx'
import { fromBase64, isValidSolanaAddress, toBase64 } from '../../../wallet/solana/codec'
import type { WalletAsset } from '../../../wallet/assets'
import type { TxLookup } from '../../../wallet/chains/txLookup'
import type { SentRef } from './sentRef'

/** Todas las familias del registry envían: TRON, EVM, Bitcoin, Stacks y Solana. */
export const canSendAsset = (asset: Pick<WalletAsset, 'kind'>): boolean => ['tron', 'evm', 'btc', 'stacks', 'solana'].includes(asset.kind)

/** Validación LOCAL del destino por familia (checksum incluido). */
export const isValidAddressFor = (kind: WalletAsset['kind'], address: string): boolean =>
	kind === 'tron' ? isValidTronAddress(address) : kind === 'evm' ? isValidEvmAddress(address) : kind === 'stacks' ? isValidStacksAddress(address) : kind === 'solana' ? isValidSolanaAddress(address) : isValidBtcAddress(address)

export type SendIntent = {
	chainKey: string
	from: string
	/** Solo Stacks: clave pública comprimida del remitente (la tx sin firmar la lleva). */
	fromPublicKey?: string
	to: string
	/** Unidades mínimas del activo. */
	amount: bigint
	/** null = nativo. */
	contract: string | null
}

export type { FeeTier }

/** Una opción de comisión: importe estimado en el nativo y, si se conoce, minutos hasta confirmar. */
export type FeeOption = { tier: FeeTier, feeEstimated: bigint, etaMinutes: number | null }

/** Lo que la pantalla de confirmación pinta, igual para todas las cadenas. */
export type SendSummary = {
	/** Cantidad verificada en unidades mínimas (sale de la tx construida/decodificada, no del formulario). */
	amount: bigint
	/** Fee que se espera pagar, en unidades mínimas del NATIVO de la cadena. */
	feeEstimated: bigint
	/** Fee máxima autorizada por la tx (fee_limit TRON / gas × maxFeePerGas EVM); null si no aplica. */
	feeMax: bigint | null
	/** Solo TRON: el destino no existe y se paga 1 TRX por activarlo. */
	activatesAccount: boolean
	/** Solana: renta de la cuenta de token del destinatario que crea esta tx (incluida en feeEstimated); null si no se crea. */
	accountCreationFee?: bigint | null
	/** Vigencia de la tx construida (ms epoch); null = sin expiración (EVM). */
	expiresAt: number | null
	/** Nivel de comisión con el que se construyó (null = la cadena no lo permite elegir: TRON). */
	feeTier: FeeTier | null
	/** Opciones Rápido/Normal/Económico para cambiar de nivel (vacío en TRON). */
	feeOptions: FeeOption[]
}

export type PreparedSend =
	| { kind: 'tron', chain: RegistryChain, intent: SendIntent, summary: SendSummary, inner: PreparedTronSend }
	| { kind: 'evm', chain: RegistryChain, intent: SendIntent, summary: SendSummary, inner: PreparedEvmSend }
	| { kind: 'btc', chain: RegistryChain, intent: SendIntent, summary: SendSummary, inner: PreparedBtcSend }
	| { kind: 'stacks', chain: RegistryChain, intent: SendIntent, summary: SendSummary, inner: PreparedStacksSend }
	| { kind: 'solana', chain: RegistryChain, intent: SendIntent, summary: SendSummary, inner: PreparedSolanaSend }

/** Firma retenida solo para re-difundir la MISMA tx (mismo hash) tras un fallo de red. */
export type SignedSend =
	| { kind: 'tron', signature: string }
	| { kind: 'evm', signed: SignedEvmTx }
	| { kind: 'btc', signed: SignedBtcTx }
	| { kind: 'stacks', signed: SignedStacksTx }
	| { kind: 'solana', signed: SignedSolanaTx }

/** Opciones de patrocinio: la tx la paga QvaPay y `broadcastSigned` la rechaza (la difunde el backend). */
export type PrepareOptions = {
	/** Stacks: tx patrocinada (fee 0, authType sponsored). */
	sponsored?: boolean
	/** Solana: dirección del fee payer patrocinador (QvaPay); el usuario firma solo su hueco. */
	feePayer?: string | null
	/** EVM (BSC): tx patrocinada por paymaster BEP-414, legacy con gasPrice 0. */
	zeroGas?: boolean
	/**
	 * El destino tiene que recibir el importe EXACTO: es el depósito de un intercambio y el
	 * proveedor espera el de la orden. En Bitcoin impide «enviar todo», que descuenta la
	 * comisión de lo enviado.
	 */
	exact?: boolean
}

export const prepareSend = async (chain: RegistryChain, intent: SendIntent, tier: FeeTier = 'normal', options: PrepareOptions = {}): Promise<PreparedSend> => {
	const router = getAppRpcRouter()
	if (chain.kind === 'tron') {
		const inner = await router.call(intent.chainKey, (rpc, signal) => prepareTronSend(rpc, { from: intent.from, to: intent.to, amount: intent.amount, contract: intent.contract }, { signal }), { accept: TRON_TX_RPC })
		const contract = inner.raw.contracts[0]
		const amount = contract.type === 'TransferContract' ? contract.amount : intent.amount
		return {
			kind: 'tron', chain, intent, inner,
			summary: { amount, feeEstimated: inner.fee.burnSun, feeMax: inner.fee.feeLimitSun > 0n ? inner.fee.feeLimitSun : null, activatesAccount: inner.fee.activatesAccount, expiresAt: inner.expiresAt, feeTier: null, feeOptions: [] },
		}
	}
	if (chain.kind === 'evm') {
		if (!chain.chainId) throw new Error(`wallet: la cadena ${intent.chainKey} no declara chainId`)
		const evmIntent = { chainId: chain.chainId, from: intent.from, to: intent.to, amount: intent.amount, contract: intent.contract }
		const zeroGas = options.zeroGas === true
		const inner = await router.call(intent.chainKey, (rpc, signal) => prepareEvmSend(rpc, chain, evmIntent, { signal, tier, zeroGas }))
		// Lo verificado en EVM es la tx construida: value (nativo) o calldata (token) salen de ella
		const amount = intent.contract ? intent.amount : inner.tx.value ?? 0n
		// Patrocinada: el usuario no paga gas, así que ni comisión, ni techo, ni niveles que elegir
		return {
			kind: 'evm', chain, intent, inner,
			summary: inner.sponsored
				? { amount, feeEstimated: 0n, feeMax: null, activatesAccount: false, expiresAt: null, feeTier: null, feeOptions: [] }
				: {
					amount, feeEstimated: inner.fee.estimatedWei, feeMax: inner.fee.maxWei, activatesAccount: false, expiresAt: null, feeTier: inner.tier,
					feeOptions: (['fast', 'normal', 'slow'] as FeeTier[]).map(t => ({ tier: t, feeEstimated: inner.feeByTier[t], etaMinutes: null })),
				},
		}
	}
	if (chain.kind === 'btc') {
		const inner = await router.call(intent.chainKey, (rpc, signal) => prepareBtcSend(rpc, { from: intent.from, to: intent.to, amount: intent.amount }, { signal, tier, exact: options.exact }))
		// Con "enviar todo" la cantidad verificada es total − fee: lo que de verdad recibe el destino
		return {
			kind: 'btc', chain, intent, inner,
			summary: {
				amount: inner.selection.amount, feeEstimated: inner.selection.fee, feeMax: null, activatesAccount: false, expiresAt: null, feeTier: inner.tier,
				// Mismo tamaño de tx, distinta tasa: con "enviar todo" cambia lo enviado, no el tamaño
				feeOptions: (['fast', 'normal', 'slow'] as FeeTier[]).map(t => ({ tier: t, feeEstimated: feeFor(estimateVsize(inner.selection.inputs.length, inner.selection.change > 0n ? 2 : 1), inner.feeRates[t]), etaMinutes: FEE_TIER_ETA_MINUTES[t] })),
			},
		}
	}
	if (chain.kind === 'stacks') {
		if (!intent.fromPublicKey) throw new Error('wallet: falta la clave pública Stacks (metadata sin migrar)')
		const publicKey = intent.fromPublicKey
		const sponsored = options.sponsored === true
		const inner = await router.call(intent.chainKey, (rpc, signal) => prepareStacksSend(rpc, { from: intent.from, to: intent.to, amount: intent.amount, contract: intent.contract }, publicKey, { signal, tier, sponsored }))
		return {
			kind: 'stacks', chain, intent, inner,
			summary: {
				amount: intent.amount, feeEstimated: inner.fee, feeMax: null, activatesAccount: false, expiresAt: null, feeTier: sponsored ? null : inner.tier,
				feeOptions: sponsored ? [] : (['fast', 'normal', 'slow'] as FeeTier[]).map(t => ({ tier: t, feeEstimated: inner.feeByTier[t], etaMinutes: null })),
			},
		}
	}
	if (chain.kind === 'solana') {
		const token = intent.contract ? chain.tokens?.find(t => t.address === intent.contract) : null
		if (intent.contract && !token) throw new Error(`wallet: token ${intent.contract} fuera del registry`)
		const decimals = token ? token.decimals : chain.native.decimals
		// feePayer ajeno = patrocinada (QvaPay paga tarifa y renta); la difunde el backend
		const inner = await router.call(intent.chainKey, (rpc, signal) => prepareSolanaSend(rpc, { from: intent.from, to: intent.to, amount: intent.amount, mint: intent.contract, decimals }, { signal, feePayer: options.feePayer ?? null }))
		const userPays = !inner.sponsored
		return {
			kind: 'solana', chain, intent, inner,
			summary: {
				amount: intent.amount,
				feeEstimated: userPays ? inner.feeLamports + inner.rentLamports : 0n,
				feeMax: null,
				activatesAccount: false,
				accountCreationFee: inner.createsTokenAccount ? inner.rentLamports : null,
				expiresAt: inner.expiresAt,
				feeTier: null,
				feeOptions: [],
			},
		}
	}
	throw new Error(`wallet: enviar en ${chain.kind} aún no está disponible`)
}

/**
 * Reserva al pulsar MÁX en TRX: el ancho de banda (≈0,35 TRX si no queda gratis) y la
 * activación de una cuenta nueva (1 TRX).
 */
export const TRX_MAX_RESERVE_SUN = 1_400_000n

/**
 * Lo MÁS que se puede entregar de verdad de un activo. PURO.
 *
 * Un MÁX que deja la cuenta sin gas para su propia transacción es el error más común de las
 * wallets: el botón rellena el campo con el saldo entero y el envío falla después. Así que
 * MÁX significa "lo más que puedes enviar", no "todo lo que tienes".
 *
 * Un token no reserva nada —el gas se paga en el nativo, que no se toca— y Bitcoin tampoco:
 * ahí la comisión se descuenta del propio envío, así que MÁX es el saldo entero.
 *
 * @param reserve - Lo que la cadena exige dejar atrás (`estimateNativeReserve`); en TRON,
 *   `TRX_MAX_RESERVE_SUN`. Se ignora salvo en el nativo de una cadena que no sea Bitcoin.
 */
/**
 * Porcentaje de un saldo EN UNIDADES MÍNIMAS.
 *
 * El helper de dólares (`percentAmount`) no vale aquí: devuelve `toFixed(2)`, que REDONDEA.
 * Con un saldo de 5,436789 USDC, "MÁX" escribía 5,44 —más de lo que hay—, el importe salía
 * insuficiente y la pantalla dejaba de cotizar sin decir nada; y con 0,00123456 BTC escribía
 * 0,00, o sea nada. En bigint no hay redondeo ni basura binaria que valga.
 */
export const percentOfUnits = (balance: bigint, percent: number): bigint => {
	if (balance <= 0n) { return 0n }
	if (percent >= 100) { return balance }
	return (balance * BigInt(Math.round(percent))) / 100n
}

export const maxSendableUnits = ({ balance, isNative, kind, reserve, exact = false }: {
	balance: bigint
	isNative: boolean
	kind: string
	reserve: bigint
	/** Lo enviado tiene que llegar tal cual (el depósito de un intercambio). */
	exact?: boolean
}): bigint => {
	if (!isNative) { return balance }
	// Bitcoin en un envío normal: MÁX es todo y la comisión se descuenta de lo enviado. En un
	// depósito no vale (X-05): la orden se abría por el total y llegaba el total menos la comisión
	if (kind === 'btc' && !exact) { return balance }
	return balance > reserve ? balance - reserve : 0n
}

/**
 * Gas que MÁX deja atrás cuando lo que sale puede ser un SWAP ejecutado desde la wallet, no
 * un envío. Con los 21.000 de un envío, MÁX de BNB por LI.FI se quedaba sin comisión: la red
 * lo rechazaba y la app decía «no hay nodos». Medido el 2026-11-17 en BNB Smart Chain: 288.000
 * de gas estimado con un importe pequeño y 522.000 con 3 BNB (la ruta se reparte en más
 * tramos), a lo que el swap añade un 30 % de margen. Un millón cubre hasta ~920.000 estimados;
 * una ruta más pesada avisa de que hay que bajar el importe (`EvmInsufficientFundsError`).
 * En las redes baratas son céntimos; en Ethereum, lo que de todos modos cuesta un swap.
 */
export const SWAP_RESERVE_GAS = 1_000_000n

/** Bytes de una cuenta de token SPL: su renta se pregunta al nodo. */
const SOLANA_TOKEN_ACCOUNT_SPACE = 165
/** Cuentas de token cuya renta puede pedir un swap desde SOL: el wSOL temporal, la del activo que llega y dos intermedias. */
const SOLANA_SWAP_TOKEN_ACCOUNTS = 4n
/** Comisión con prioridad de un swap de Solana, con holgura. */
const SOLANA_SWAP_FEE_LAMPORTS = 100_000n

/**
 * Reserva de gas para el botón MAX de un NATIVO: lo que costaría la propia
 * transferencia con la fee actual, con margen. TRON no lo necesita aquí
 * (reserva fija en WalletSend); EVM lee la fee del nodo; Bitcoin, en un envío
 * normal, no reserva nada: MAX = todo el saldo y la fee se descuenta del envío
 * ("enviar todo"). Con `address` (el MÁX de un intercambio, donde lo depositado
 * tiene que ser el importe exacto) sí: la comisión de gastar todos sus UTXOs.
 *
 * `purpose: 'swap'` (el formulario de swap): lo que sale puede ser un swap firmado desde la
 * wallet, que cuesta mucho más que un envío. En EVM reserva `SWAP_RESERVE_GAS`; en Solana,
 * además del mínimo de la cuenta, la renta de las cuentas de token que el swap abre.
 */
export const estimateNativeReserve = async (chain: RegistryChain, chainKey: string, address?: string | null, purpose: 'send' | 'swap' = 'send'): Promise<bigint> => {
	if (chain.kind === 'btc') {
		if (!address) return 0n
		return getAppRpcRouter().call(chainKey, (rpc, signal) => estimateBtcSendReserve(rpc, address, { signal }), { idempotent: true })
	}
	// Solana: el mínimo exento de renta MÁS la comisión. Una cuenta que hoy está exenta
	// no puede quedarse por debajo de ese mínimo con saldo distinto de cero — el runtime
	// lo rechaza con InsufficientFundsForRent, y el rechazo llega en la simulación como
	// un "Transaction simulation failed" que no explica nada. Reservar solo la comisión
	// (lo que se hacía antes) dejaba la cuenta con calderilla y rompía el "enviar todo".
	if (chain.kind === 'solana') {
		if (purpose === 'swap') {
			// Un swap desde SOL necesita además la renta de las cuentas de token que abre
			const [minimum, tokenRent] = await getAppRpcRouter().call(chainKey, (rpc, signal) => Promise.all([
				getSolanaRentExemptMinimum(rpc, { signal }),
				getSolanaRentExemptMinimum(rpc, { signal, space: SOLANA_TOKEN_ACCOUNT_SPACE }),
			]), { idempotent: true })
			return minimum + SOLANA_SWAP_TOKEN_ACCOUNTS * tokenRent + SOLANA_SWAP_FEE_LAMPORTS
		}
		const minimum = await getAppRpcRouter().call(chainKey, (rpc, signal) => getSolanaRentExemptMinimum(rpc, { signal }), { idempotent: true })
		return minimum + 20_000n
	}
	if (chain.kind !== 'evm') return 0n
	const fee = await getAppRpcRouter().call(chainKey, (rpc, signal) => getEvmFeeData(rpc, { signal }), { idempotent: true })
	const perGas = fee.eip1559 ? fee.baseFee * 2n + fee.priorityFee : fee.gasPrice
	return (purpose === 'swap' ? SWAP_RESERVE_GAS : NATIVE_TRANSFER_GAS) * perGas * 12n / 10n
}

/** La clave de una familia en la wallet EN USO: derivada de su frase, o la propia clave importada. */
const readFamilyKey = async (family: KeyFamily): Promise<Uint8Array> => {
	const stored = await readWalletSecret(getActiveWallet().id)
	if (!stored) throw new Error('wallet: sin seed en el dispositivo')
	if (stored.source === 'mnemonic') return derivePrivateKey(mnemonicToSeed(stored.secret), family)
	const key = stored.source === family ? hexToKey(stored.secret) : null
	if (!key) throw new Error('wallet: esta wallet no firma en esa red')
	return key
}

/** ¿Es la misma cuenta? En EVM las mayúsculas son solo el checksum. */
const sameAccount = (family: KeyFamily, a: string, b: string): boolean =>
	family === 'evm' ? a.toLowerCase() === b.toLowerCase() : a === b

/**
 * Presta la clave privada de una familia a `fn` y la pone a cero al salir,
 * pase lo que pase. Es la ÚNICA puerta a la seed para firmar: la usan tanto
 * los envíos como el staking (`walletStakeActions`).
 *
 * `from` es la cuenta de la que sale la tx ya preparada. Con varias wallets hay que
 * comprobarlo: si se cambió de wallet entre prepararla y firmarla, no se firma.
 */
export const withWalletKey = async <T>(family: KeyFamily, from: string, fn: (privateKey: Uint8Array) => T | Promise<T>): Promise<T> => {
	const privateKey = await readFamilyKey(family)
	try {
		if (!sameAccount(family, walletScope(addressesFromPrivateKey(family, privateKey)), from)) throw new Error('wallet: la transacción es de otra wallet')
		return await fn(privateKey)
	} finally {
		privateKey.fill(0)
	}
}

/**
 * La misma puerta para la Lightning de la wallet: presta la clave de enlace LNURL-auth
 * (LUD-05, `m/138'/…`) y la pública que le corresponde. Con ella se abre sesión y se firman
 * pagar, convertir, el destino del auto-convert y renombrar. Quien llama ya pasó el PIN.
 *
 * `evm`: la dirección de la wallet dueña de esa Lightning. Si la que está en uso es otra, o es
 * de clave privada (sin frase no hay identidad LUD-05), no se presta nada.
 */
export const withLightningKey = async <T>(evm: string, fn: (key: LinkingKey) => T | Promise<T>): Promise<T> => {
	const stored = await readWalletSecret(getActiveWallet().id)
	if (stored?.source !== 'mnemonic') throw new Error('wallet: sin seed en el dispositivo')
	// Nativa y sin parar la pantalla: abrir sesión corre solo al entrar en la wallet
	const seed = await mnemonicToSeedAsync(stored.secret)
	const evmKey = derivePrivateKey(seed, 'evm')
	const owner = addressesFromPrivateKey('evm', evmKey).evm
	evmKey.fill(0)
	if (!sameAccount('evm', owner, evm)) throw new Error('wallet: esa Lightning es de otra wallet')
	const key = deriveLinkingKey(seed)
	try {
		return await fn(key)
	} finally {
		key.privateKey.fill(0)
	}
}

/** Firma la tx ya verificada. La clave privada se pone a cero al salir. */
export const signPrepared = (prepared: PreparedSend): Promise<SignedSend> =>
	withWalletKey(prepared.kind, prepared.intent.from, async (privateKey): Promise<SignedSend> => {
		if (prepared.kind === 'tron') return { kind: 'tron', signature: signTronTransaction(prepared.inner.tx.raw_data_hex, privateKey) }
		if (prepared.kind === 'btc') return { kind: 'btc', signed: signBtcTransaction(prepared.inner, privateKey) }
		if (prepared.kind === 'stacks') return { kind: 'stacks', signed: signStacksTransaction(prepared.inner, privateKey) }
		if (prepared.kind === 'solana') return { kind: 'solana', signed: signSolanaTransaction(prepared.inner, privateKey) }
		return { kind: 'evm', signed: await signEvmTransaction(prepared.inner, privateKey) }
	})

/**
 * El hash de un envío ya firmado, calculado en el teléfono (sin esperar a que un nodo lo
 * devuelva). null solo en una patrocinada de Solana: su id es la firma del pagador, que
 * aún no existe.
 */
export const signedTxid = (prepared: PreparedSend, signed: SignedSend): string | null => {
	if (prepared.kind === 'tron') return tronTxId(prepared.inner.tx.raw_data_hex)
	if (signed.kind === 'evm') return signed.signed.hash
	if (signed.kind === 'btc' || signed.kind === 'stacks' || signed.kind === 'solana') return signed.signed.txid
	return null
}

export type BroadcastResult = { txid: string, duplicate: boolean }

export const broadcastSigned = async (prepared: PreparedSend, signed: SignedSend): Promise<BroadcastResult> => {
	const router = getAppRpcRouter()
	if (prepared.kind === 'tron' && signed.kind === 'tron') {
		return router.call(prepared.intent.chainKey, (rpc, signal) => broadcastTronTransaction(rpc, prepared.inner.tx.raw_data_hex, signed.signature, { signal }), { accept: TRON_TX_RPC })
	}
	if (prepared.kind === 'evm' && signed.kind === 'evm') {
		// Con gasPrice 0 solo la mete un paymaster; en el mempool público se quedaría colgada
		// ocupando el nonce del usuario
		if (prepared.inner.sponsored) throw new Error('wallet: una tx patrocinada no se difunde desde la app')
		const result = await router.call(prepared.intent.chainKey, (rpc, signal) => broadcastEvmTransaction(rpc, signed.signed, { signal }))
		return { txid: result.hash, duplicate: result.duplicate }
	}
	if (prepared.kind === 'btc' && signed.kind === 'btc') {
		return router.call(prepared.intent.chainKey, (rpc, signal) => broadcastBtcTransaction(rpc, signed.signed, { signal }))
	}
	if (prepared.kind === 'stacks' && signed.kind === 'stacks') {
		// Una patrocinada sin co-firma no vale nada en la red y, si valiera, la pagaría el usuario
		if (prepared.inner.sponsored) throw new Error('wallet: una tx patrocinada no se difunde desde la app')
		return router.call(prepared.intent.chainKey, (rpc, signal) => broadcastStacksTransaction(rpc, signed.signed, { signal }))
	}
	if (prepared.kind === 'solana' && signed.kind === 'solana') {
		if (prepared.inner.sponsored) throw new Error('wallet: una tx patrocinada no se difunde desde la app')
		return router.call(prepared.intent.chainKey, (rpc, signal) => broadcastSolanaTransaction(rpc, signed.signed, { signal }))
	}
	throw new Error('wallet: firma y transacción de cadenas distintas')
}

/**
 * Lo que identifica ante la cadena un envío ya firmado, en una forma que cabe en disco
 * (`SentRef`). null: no hay con qué preguntar por él (una patrocinada de Stacks cambia de
 * id al co-firmarla; una firma de otra familia).
 */
export const sentRefOf = (prepared: PreparedSend, signed: SignedSend): SentRef | null => {
	const chainKey = prepared.intent.chainKey
	if (prepared.kind === 'tron') return { kind: 'tron', chainKey, rawHex: prepared.inner.tx.raw_data_hex }
	if (prepared.kind === 'solana' && signed.kind === 'solana') {
		const { lastValidBlockHeight, blockhashSlot } = prepared.inner
		// Su id es la firma del pagador, que la app no tiene: se la reconoce por su mensaje
		if (prepared.inner.sponsored) return { kind: 'solana-sponsored', chainKey, owner: prepared.intent.from, message: toBase64(prepared.inner.messageBytes), lastValidBlockHeight, blockhashSlot }
		return signed.signed.txid ? { kind: 'solana', chainKey, signature: signed.signed.txid, owner: prepared.intent.from, lastValidBlockHeight, blockhashSlot } : null
	}
	if (prepared.kind === 'evm' && signed.kind === 'evm') {
		// Vale también para la patrocinada de BSC: es la misma tx, con el mismo hash y nonce
		const nonce = prepared.inner.tx.nonce
		return typeof nonce === 'number' ? { kind: 'evm', chainKey, hash: signed.signed.hash, from: prepared.intent.from, nonce } : null
	}
	if (prepared.kind === 'btc' && signed.kind === 'btc') {
		return { kind: 'btc', chainKey, txid: signed.signed.txid, inputs: prepared.inner.selection.inputs.map(({ txid, vout }) => ({ txid, vout })) }
	}
	if (prepared.kind === 'stacks' && signed.kind === 'stacks' && !prepared.inner.sponsored) {
		return { kind: 'stacks', chainKey, txid: signed.signed.txid, from: prepared.intent.from, nonce: prepared.inner.nonce.toString() }
	}
	return null
}

/**
 * ¿Entró ese envío? Se pregunta a la cadena en todas las familias.
 *
 * TRON y Solana caducan: pasada su vigencia sin estar en un bloque, ya no entrarán. EVM,
 * Bitcoin y Stacks no caducan, así que ahí «no está» nunca basta para `dropped`: hace falta
 * que otra tx haya gastado su nonce o sus inputs (ver el `lookup` de cada una). Una
 * patrocinada de Solana también se consulta, aunque su id sea la firma del pagador de
 * QvaPay (que la app no tiene): se la reconoce por su mensaje en el historial del remitente.
 */
export const lookupSentRef = async (ref: SentRef): Promise<TxLookup> => {
	const router = getAppRpcRouter()
	switch (ref.kind) {
		case 'tron':
			return router.call(ref.chainKey, (rpc, signal) => lookupTronTransaction(rpc, ref.rawHex, { signal }), { accept: TRON_TX_RPC, idempotent: true })
		case 'solana': {
			const sent = { signature: ref.signature, owner: ref.owner, lastValidBlockHeight: ref.lastValidBlockHeight, blockhashSlot: ref.blockhashSlot }
			return router.call(ref.chainKey, (rpc, signal) => lookupSolanaTransaction(rpc, sent, signal), { idempotent: true })
		}
		case 'solana-sponsored': {
			const sent = { owner: ref.owner, messageBytes: fromBase64(ref.message), lastValidBlockHeight: ref.lastValidBlockHeight, blockhashSlot: ref.blockhashSlot }
			return router.call(ref.chainKey, (rpc, signal) => lookupSponsoredSolanaTransaction(rpc, sent, signal), { idempotent: true })
		}
		case 'evm': {
			const sent = { hash: ref.hash, from: ref.from, nonce: ref.nonce }
			return router.call(ref.chainKey, (rpc, signal) => lookupEvmTransaction(rpc, sent, { signal }), { idempotent: true })
		}
		case 'btc': {
			const sent = { txid: ref.txid, inputs: ref.inputs }
			return router.call(ref.chainKey, (rpc, signal) => lookupBtcTransaction(rpc, sent, { signal }), { idempotent: true })
		}
		case 'stacks': {
			const sent = { txid: ref.txid, from: ref.from, nonce: BigInt(ref.nonce) }
			return router.call(ref.chainKey, (rpc, signal) => lookupStacksTransaction(rpc, sent, { signal }), { idempotent: true })
		}
		default:
			return { status: 'unknown' }
	}
}

/** ¿Entró un envío ya difundido? Lo que no se puede preguntar contesta `unknown`. */
export const lookupSend = async (prepared: PreparedSend, signed: SignedSend): Promise<TxLookup> => {
	const ref = sentRefOf(prepared, signed)
	return ref ? lookupSentRef(ref) : { status: 'unknown' }
}
