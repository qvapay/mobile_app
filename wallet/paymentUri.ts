/**
 * Lo que pide un QR de pago on-chain. Módulo PURO.
 *
 * Una dirección a secas, o un URI con esquema que además puede decir red, token e importe:
 * - `bitcoin:<dirección>?amount=0.001` (BIP-21: el importe en BTC; un QR unificado con
 *   `lightning=` también trae aquí su dirección on-chain)
 * - `ethereum:<dirección>[@<chainId>][?value=<wei>]` y
 *   `ethereum:<contrato>@<chainId>/transfer?address=<dirección>&uint256=<unidades>` (EIP-681)
 * - `solana:<dirección>?amount=1.5&spl-token=<mint>` (Solana Pay: el importe en unidades del
 *   token, sin `spl-token` es SOL)
 * - `tron:<dirección>?amount=…&token=<contrato>` y `stacks:<dirección>` (sin estándar: lo que
 *   escriben las wallets)
 *
 * El importe es una PROPUESTA que Enviar rellena y el usuario ve antes de confirmar. Lo que no
 * se entiende entero (un importe raro, un parámetro repetido, un token que no tiene forma de
 * contrato) se descarta en vez de adivinar. Qué activo de la wallet encaja lo decide
 * `matchUriAssets`, por contrato y red, nunca por símbolo.
 */
import { isValidSolanaAddress } from './solana/codec'
import { isValidBtcAddress } from './btc/tx'
import { formatUnits } from './chains/units'
import type { ChainKind } from './registry/types'

export type AddressFamily = 'tron' | 'evm' | 'btc' | 'stacks' | 'solana'

/** Qué activo pide el QR: cualquiera de esa red, su nativo o un token concreto. */
export type UriAsset = { kind: 'any' } | { kind: 'native' } | { kind: 'token', contract: string }

/** En decimal humano (`1.5`) o en unidades mínimas (EIP-681: wei y `uint256`). */
export type UriAmount = { kind: 'decimal', value: string } | { kind: 'units', value: bigint }

export type PaymentUri = {
	family: AddressFamily
	address: string
	/** Solo EVM, con `@chainId` (EIP-681). null = no dice la red. */
	chainId: number | null
	asset: UriAsset
	amount: UriAmount | null
}

const SCHEME = /^(bitcoin|tron|ethereum|solana|stacks):(\/\/)?/i
const SCHEME_FAMILY: Record<string, AddressFamily> = { bitcoin: 'btc', tron: 'tron', ethereum: 'evm', solana: 'solana', stacks: 'stacks' }
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/
const TRON_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/
const STACKS_ADDRESS = /^S[PM][0-9A-HJKMNP-TV-Z]{28,41}$/
const DECIMAL = /^\d+(\.\d+)?$/

/** Familia por la FORMA de la dirección (y el checksum en BTC y Solana). */
const familyOf = (bare: string): { family: AddressFamily, address: string } | null => {
	if (TRON_ADDRESS.test(bare)) return { family: 'tron', address: bare }
	if (EVM_ADDRESS.test(bare)) return { family: 'evm', address: bare }
	// BTC con su checksum (y no solo la forma): un base58 que empieza por 1 o 3 también puede
	// ser de Solana, y lo que decide es el checksum. bech32 va en minúsculas (los QR BIP-21 la
	// escriben en MAYÚSCULAS para ocupar menos); base58 distingue mayúsculas: se deja tal cual
	const btc = /^bc1/i.test(bare) ? bare.toLowerCase() : bare
	if (/^(bc1|[13])/i.test(btc) && isValidBtcAddress(btc)) return { family: 'btc', address: btc }
	if (STACKS_ADDRESS.test(bare)) return { family: 'stacks', address: bare }
	// Al final: base58 de 32 bytes (una TRON también es base58, pero de 25 bytes y ya salió arriba)
	if (isValidSolanaAddress(bare)) return { family: 'solana', address: bare }
	return null
}

/**
 * Parámetros de la consulta, con la clave en minúsculas (un QR BIP-21 en MAYÚSCULAS también
 * las lleva así). Uno repetido no se sabe cuál vale: queda como `null`, que nadie usa.
 */
const queryOf = (query: string | undefined): Record<string, string | null> => {
	const out: Record<string, string | null> = {}
	for (const pair of (query ?? '').split('&')) {
		const eq = pair.indexOf('=')
		if (eq <= 0) continue
		const key = pair.slice(0, eq).toLowerCase()
		let value: string | null
		try {
			value = decodeURIComponent(pair.slice(eq + 1)).trim()
		} catch {
			value = null
		}
		out[key] = key in out ? null : value
	}
	return out
}

/** Un importe decimal mayor que cero, o null. */
const decimalAmount = (text: string | null | undefined): UriAmount | null =>
	text && DECIMAL.test(text) && /[1-9]/.test(text) ? { kind: 'decimal', value: text } : null

/**
 * Un número de EIP-681 (`2014000000000000000`, `2.014e18`) en unidades enteras, o null si no es
 * un entero positivo.
 */
export const eip681Units = (text: string | null | undefined): bigint | null => {
	const match = text?.match(/^\+?(\d*)(?:\.(\d+))?(?:[eE](\d{1,2}))?$/)
	if (!match || (!match[1] && !match[2])) return null
	const whole = match[1] || '0'
	const fraction = match[2] ?? ''
	const exponent = Number(match[3] ?? '0')
	// Lo que queda de la parte decimal tras correr la coma tiene que ser cero
	if (/[1-9]/.test(fraction.slice(exponent))) return null
	const digits = whole + fraction.slice(0, exponent).padEnd(exponent, '0')
	const units = BigInt(digits)
	return units > 0n ? units : null
}

/** `token=` o `contract=`: undefined si no viene ninguno (y uno repetido es null). */
const tokenParam = (params: Record<string, string | null>): string | null | undefined =>
	'token' in params ? params.token : params.contract

/** EIP-681: `<destino>[@<chainId>][/<función>][?<parámetros>]`, sin el `pay-` opcional. */
const parseEthereum = (target: string): PaymentUri | null => {
	const match = target.replace(/^pay-/i, '').match(/^(0x[0-9a-fA-F]{40})(?:@(\d+))?(?:\/([A-Za-z0-9_]+))?(?:\?(.*))?$/)
	if (!match) return null
	const chainId = match[2] ? Number(match[2]) : null
	const params = queryOf(match[4])
	if (match[3] !== undefined) {
		// Una llamada: la dirección de delante es el CONTRATO del token y el destino viaja en
		// `address`. Devolver la de delante haría enviar los tokens a su propio contrato, y se
		// perderían. Cualquier otra función (approve…) no es un pago
		if (match[3] !== 'transfer') return null
		const to = params.address
		if (!to || !EVM_ADDRESS.test(to)) return null
		const units = eip681Units(params.uint256)
		return { family: 'evm', address: to, chainId, asset: { kind: 'token', contract: match[1] }, amount: units === null ? null : { kind: 'units', value: units } }
	}
	// Sin llamada: `value` es el nativo en wei. Hay wallets que escriben `token=` y `amount=`
	// en decimal (fuera de EIP-681): se aceptan si no chocan con `value`
	const token = tokenParam(params)
	if (token !== undefined) {
		if (!token || !EVM_ADDRESS.test(token) || params.value !== undefined) return { family: 'evm', address: match[1], chainId, asset: { kind: 'any' }, amount: null }
		return { family: 'evm', address: match[1], chainId, asset: { kind: 'token', contract: token }, amount: decimalAmount(params.amount) }
	}
	if (params.value !== undefined) {
		const units = eip681Units(params.value)
		return { family: 'evm', address: match[1], chainId, asset: { kind: 'native' }, amount: units === null ? null : { kind: 'units', value: units } }
	}
	const amount = decimalAmount(params.amount)
	return { family: 'evm', address: match[1], chainId, asset: amount ? { kind: 'native' } : { kind: 'any' }, amount }
}

/**
 * @returns Lo que pide el QR, o null si no es una dirección on-chain que la wallet entienda.
 */
export const parsePaymentUri = (raw: unknown): PaymentUri | null => {
	if (typeof raw !== 'string') return null
	const text = raw.trim()
	const scheme = text.match(SCHEME)?.[1]?.toLowerCase() ?? null
	const target = scheme ? text.replace(SCHEME, '') : text
	// Sin pasar a la lectura de abajo: un `ethereum:<contrato>/approve…` rechazado allí daría
	// aquí el CONTRATO como destino
	if (scheme === 'ethereum') return parseEthereum(target)
	const at = target.search(/[?@]/)
	const bare = (at === -1 ? target : target.slice(0, at)).trim()
	const found = familyOf(bare)
	if (!found) return null
	const plain: PaymentUri = { ...found, chainId: null, asset: { kind: 'any' }, amount: null }
	// Los parámetros solo se leen con el esquema de SU red (un `ethereum:` con una dirección de
	// TRON no se sabe qué pide)
	if (!scheme || SCHEME_FAMILY[scheme] !== found.family || target[at] !== '?') return plain
	const params = queryOf(target.slice(at + 1))
	if (found.family === 'btc') {
		const amount = decimalAmount(params.amount)
		return { ...plain, asset: { kind: 'native' }, amount }
	}
	if (found.family === 'solana') {
		const mint = params['spl-token']
		if (mint !== undefined) return mint && isValidSolanaAddress(mint) ? { ...plain, asset: { kind: 'token', contract: mint }, amount: decimalAmount(params.amount) } : plain
		const amount = decimalAmount(params.amount)
		return amount ? { ...plain, asset: { kind: 'native' }, amount } : plain
	}
	if (found.family === 'tron') {
		const token = tokenParam(params)
		if (token !== undefined) return token && TRON_ADDRESS.test(token) ? { ...plain, asset: { kind: 'token', contract: token }, amount: decimalAmount(params.amount) } : plain
		const amount = decimalAmount(params.amount)
		return amount ? { ...plain, asset: { kind: 'native' }, amount } : plain
	}
	return plain
}

export type MatchableAsset = { id: string, kind: ChainKind, chainKey: string, contract: string | null, decimals: number }

export type UriAssetMatch =
	| { ok: true, assetIds: string[], amount: string | null }
	/** `network`: la wallet no tiene esa red; `token`: tiene la red pero no ese token. */
	| { ok: false, reason: 'network' | 'token' }

/** En EVM los contratos no distinguen mayúsculas (checksum EIP-55); en el resto, sí. */
const sameContract = (family: AddressFamily, a: string, b: string): boolean =>
	family === 'evm' ? a.toLowerCase() === b.toLowerCase() : a === b

/**
 * Un importe decimal vale si ningún candidato tiene menos decimales de los que escribe; uno en
 * unidades, si todos comparten decimales (si no, no se sabe cuánto es).
 */
const amountFor = (amount: UriAmount | null, assets: readonly MatchableAsset[]): string | null => {
	if (!amount || !assets.length) return null
	if (amount.kind === 'decimal') {
		const places = amount.value.split('.')[1]?.length ?? 0
		return assets.every(asset => places <= asset.decimals) ? amount.value : null
	}
	const decimals = assets[0].decimals
	return assets.every(asset => asset.decimals === decimals) ? formatUnits(amount.value, decimals) : null
}

/**
 * Qué activos de la wallet pueden pagar lo que pide el QR, en el orden en que llegan.
 * @param chainIdOf El `chainId` EVM de una red de la wallet (del registro).
 */
export const matchUriAssets = (uri: PaymentUri, assets: readonly MatchableAsset[], chainIdOf: (chainKey: string) => number | undefined): UriAssetMatch => {
	const family = assets.filter(asset => asset.kind === uri.family)
	const onChain = uri.chainId === null ? family : family.filter(asset => chainIdOf(asset.chainKey) === uri.chainId)
	if (!onChain.length) return { ok: false, reason: 'network' }
	const { asset: wanted } = uri
	const picked = wanted.kind === 'token' ? onChain.filter(asset => asset.contract !== null && sameContract(uri.family, asset.contract, wanted.contract))
		: wanted.kind === 'native' ? onChain.filter(asset => asset.contract === null)
			: onChain
	if (!picked.length) return { ok: false, reason: wanted.kind === 'token' ? 'token' : 'network' }
	return { ok: true, assetIds: picked.map(asset => asset.id), amount: amountFor(uri.amount, picked) }
}
