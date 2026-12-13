/**
 * `eth_signTypedData_v4`: firmar datos tipados (EIP-712). Módulo PURO.
 *
 * Es la firma con la que se vacía una wallet sin una sola transacción: un Permit da permiso
 * para gastar un token, una orden de Seaport pone a la venta un NFT, y ninguna cuesta gas ni
 * sale en el historial. Aquí se decide qué ES lo que se pide firmar y se calcula el resumen
 * que se firmará, de los MISMOS datos:
 *
 * - forma estricta: cada campo del mensaje tiene que estar declarado en su tipo y cada campo
 *   declarado tiene que venir. Un campo de más no entra en el resumen, así que enseñarlo
 *   sería enseñar algo que no se firma;
 * - la red del dominio tiene que ser la de la sesión;
 * - quien concede (owner, holder, from, offerer) tiene que ser esta wallet;
 * - lo conocido (Permit, Permit2, EIP-3009, Seaport) se lee y se avisa en rojo; lo demás se
 *   enseña campo a campo, con aviso.
 *
 * Los formatos se reconocen por la FORMA de sus tipos, no por el contrato: una firma con
 * forma de Permit se trata como un permiso la pida quien la pida.
 */
import { hashTypedData, validateTypedData } from 'viem'

import { signDigest } from './sign'

/** Una orden de Seaport con varias piezas ronda 4 KB. */
export const MAX_TYPED_DATA_CHARS = 64 * 1024
const MAX_TYPES = 64
const MAX_FIELDS = 64
const MAX_DEPTH = 8
const MAX_ITEMS = 256
/** Líneas de la vista campo a campo. */
export const MAX_LINES = 80

/** El mismo en todas las redes. */
export const PERMIT2_ADDRESS = '0x000000000022d473030f116ddee9f6b43ac78ba3'

/** A partir de aquí un importe no es un importe: ningún token tiene tanto en circulación. */
export const UNLIMITED_FROM = 2n ** 159n

type Field = { name: string, type: string }
type Types = Record<string, Field[]>

const DOMAIN_FIELDS: Record<string, string> = { name: 'string', version: 'string', chainId: 'uint256', verifyingContract: 'address', salt: 'bytes32' }
const DOMAIN_ORDER = ['name', 'version', 'chainId', 'verifyingContract', 'salt']

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/
const ATOMIC = /^(address|bool|string|bytes|bytes([1-9]|[12][0-9]|3[0-2])|u?int(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256))$/
const ARRAY = /^(.*)\[(\d*)\]$/
const ADDRESS = /^0x[0-9a-fA-F]{40}$/

export type TypedDataProblem = 'invalid-params' | 'unauthorized' | 'too-long' | 'malformed' | 'wrong-chain'

export type ParsedTypedData = {
	types: Types
	primaryType: string
	domain: Record<string, unknown>
	message: Record<string, unknown>
	/** Lo que se firma. Sale de los cuatro campos de arriba y de nada más. */
	digest: `0x${string}`
}

export type TypedDataRequest = { ok: true, data: ParsedTypedData } | { ok: false, problem: TypedDataProblem }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const sameAddress = (a: unknown, b: string): boolean => typeof a === 'string' && a.toLowerCase() === b.toLowerCase()

const baseOf = (type: string): string => {
	let base = type
	for (let match = ARRAY.exec(base); match; match = ARRAY.exec(base)) base = match[1]
	return base
}

const readTypes = (raw: unknown): Types | null => {
	if (!isObject(raw)) return null
	const names = Object.keys(raw)
	if (names.length === 0 || names.length > MAX_TYPES) return null
	const types: Types = {}
	for (const name of names) {
		const fields = raw[name]
		if (!IDENT.test(name) || !Array.isArray(fields) || fields.length > MAX_FIELDS) return null
		const seen = new Set<string>()
		const clean: Field[] = []
		for (const field of fields) {
			if (!isObject(field) || typeof field.name !== 'string' || typeof field.type !== 'string') return null
			if (!IDENT.test(field.name) || seen.has(field.name)) return null
			seen.add(field.name)
			clean.push({ name: field.name, type: field.type })
		}
		types[name] = clean
	}
	// Todo tipo usado existe: atómico o declarado
	for (const name of names) {
		for (const field of types[name]) {
			const base = baseOf(field.type)
			if (!ATOMIC.test(base) && !(base in types && base !== 'EIP712Domain')) return null
		}
	}
	return types
}

/** El valor tiene la forma de su tipo: sin campos de más ni de menos, y sin números que JSON ya redondeó. */
const fits = (types: Types, type: string, value: unknown, depth: number): boolean => {
	if (depth > MAX_DEPTH) return false
	const array = ARRAY.exec(type)
	if (array) {
		if (!Array.isArray(value) || value.length > MAX_ITEMS) return false
		if (array[2] !== '' && value.length !== Number(array[2])) return false
		return value.every(item => fits(types, array[1], item, depth + 1))
	}
	if (type in types) {
		if (!isObject(value)) return false
		const fields = types[type]
		if (Object.keys(value).length !== fields.length) return false
		return fields.every(field => field.name in value && fits(types, field.type, value[field.name], depth + 1))
	}
	if (type === 'bool') return typeof value === 'boolean'
	if (type === 'string') return typeof value === 'string'
	if (/^u?int/.test(type)) {
		if (typeof value === 'number') return Number.isSafeInteger(value)
		return typeof value === 'string' && /^(-?\d+|0x[0-9a-fA-F]+)$/.test(value)
	}
	// address, bytes, bytesN: el tamaño lo comprueba viem
	return typeof value === 'string' && /^0x[0-9a-fA-F]*$/.test(value)
}

/**
 * Lee `[dirección, datos]` (hay dApps que los mandan al revés). Los datos llegan como texto
 * JSON o ya como objeto.
 *
 * @param chainId Red de la sesión: la del dominio, si viene, tiene que ser esta.
 */
export const parseTypedData = (params: unknown, owner: string, chainId: number): TypedDataRequest => {
	if (!Array.isArray(params) || params.length < 2) return { ok: false, problem: 'invalid-params' }
	const [first, second] = params as [unknown, unknown]
	const isAddress = (value: unknown): value is string => typeof value === 'string' && ADDRESS.test(value)
	const [address, raw] = isAddress(first) ? [first, second] : isAddress(second) ? [second, first] : [null, null]
	if (address === null) return { ok: false, problem: 'invalid-params' }
	if (!sameAddress(address, owner)) return { ok: false, problem: 'unauthorized' }

	let data: unknown = raw
	if (typeof raw === 'string') {
		if (raw.length > MAX_TYPED_DATA_CHARS) return { ok: false, problem: 'too-long' }
		try { data = JSON.parse(raw) } catch { return { ok: false, problem: 'invalid-params' } }
	} else {
		let size = 0
		try { size = JSON.stringify(raw)?.length ?? 0 } catch { return { ok: false, problem: 'invalid-params' } }
		if (size > MAX_TYPED_DATA_CHARS) return { ok: false, problem: 'too-long' }
	}
	if (!isObject(data)) return { ok: false, problem: 'invalid-params' }

	const { primaryType, domain, message } = data
	const types = readTypes(data.types)
	if (!types || typeof primaryType !== 'string' || primaryType === 'EIP712Domain' || !(primaryType in types) || !isObject(domain) || !isObject(message)) return { ok: false, problem: 'malformed' }

	// El dominio: solo los cinco campos del estándar, con su tipo, y exactamente los declarados
	const declared = types.EIP712Domain ?? DOMAIN_ORDER.filter(name => name in domain).map(name => ({ name, type: DOMAIN_FIELDS[name] }))
	if (declared.some(field => DOMAIN_FIELDS[field.name] !== field.type)) return { ok: false, problem: 'malformed' }
	const withDomain: Types = { ...types, EIP712Domain: declared }
	if (!fits(withDomain, 'EIP712Domain', domain, 0) || !fits(withDomain, primaryType, message, 0)) return { ok: false, problem: 'malformed' }

	if ('chainId' in domain) {
		let domainChain: bigint
		try { domainChain = BigInt(domain.chainId as string | number) } catch { return { ok: false, problem: 'malformed' } }
		if (domainChain !== BigInt(chainId)) return { ok: false, problem: 'wrong-chain' }
	}

	try {
		const typed = { types: withDomain, primaryType, domain, message } as unknown as Parameters<typeof hashTypedData>[0]
		validateTypedData(typed)
		return { ok: true, data: { types: withDomain, primaryType, domain, message, digest: hashTypedData(typed) } }
	} catch {
		return { ok: false, problem: 'malformed' }
	}
}

// ---------------------------------------------------------------------------
// Qué es
// ---------------------------------------------------------------------------

/** Un permiso para gastar: quién puede mover cuánto de qué token, y hasta cuándo. */
export type TypedGrant = {
	token: string
	spender: string
	amount: bigint
	unlimited: boolean
	/** Segundos Unix hasta los que vale la FIRMA o el permiso (lo que caduque más tarde). `null` = no consta. */
	expiresAt: bigint | null
}

/** Una pieza de una orden de Seaport. `itemType`: 0 nativo, 1 ERC-20, 2-5 NFT. */
export type TypedOrderItem = { itemType: number, token: string, id: bigint, amount: bigint, recipient: string | null }

export type TypedDataKind = 'permit' | 'permit2' | 'transfer' | 'order' | 'unknown'

export type TypedDataView = {
	kind: TypedDataKind
	/** `blocked` no se firma. `danger` se confirma manteniendo pulsado. */
	risk: 'warning' | 'danger' | 'blocked'
	block: 'unreadable-batch' | 'foreign-owner' | null
	grants: TypedGrant[]
	/** Solo `transfer`: a quién va. */
	recipient: string | null
	offer: TypedOrderItem[]
	consideration: TypedOrderItem[]
	/** La firma lleva además datos de otro contrato (órdenes de UniswapX). */
	witness: boolean
	/** El contrato es el Permit2 canónico. */
	permit2: boolean
	/** Sin red en el dominio: la firma valdría en cualquiera. */
	noChain: boolean
	domainName: string | null
	contract: string | null
	primaryType: string
	lines: TypedLine[]
}

export type TypedLine = { depth: number, label: string, value: string | null }

const shape = (types: Types, name: string): string => (types[name] ?? []).map(field => `${field.name}:${field.type}`).join(',')
const big = (value: unknown): bigint => BigInt(value as string | number)
const grantOf = (token: unknown, spender: unknown, amount: bigint, expiresAt: bigint | null): TypedGrant =>
	({ token: String(token), spender: String(spender), amount, unlimited: amount >= UNLIMITED_FROM, expiresAt })

const PERMIT = 'owner:address,spender:address,value:uint256,nonce:uint256,deadline:uint256'
const DAI_PERMIT = 'holder:address,spender:address,nonce:uint256,expiry:uint256,allowed:bool'
const PERMIT_DETAILS = 'token:address,amount:uint160,expiration:uint48,nonce:uint48'
const TOKEN_PERMISSIONS = 'token:address,amount:uint256'
const AUTHORIZATION = 'from:address,to:address,value:uint256,validAfter:uint256,validBefore:uint256,nonce:bytes32'
const OFFER_ITEM = 'itemType:uint8,token:address,identifierOrCriteria:uint256,startAmount:uint256,endAmount:uint256'

const flatten = (types: Types, type: string, value: unknown, depth: number, label: string, out: TypedLine[]): void => {
	if (out.length >= MAX_LINES) return
	const array = ARRAY.exec(type)
	if (array) {
		const items = value as unknown[]
		out.push({ depth, label, value: items.length === 0 ? '[]' : null })
		items.forEach((item, index) => flatten(types, array[1], item, depth + 1, `${index + 1}`, out))
		return
	}
	if (type in types) {
		out.push({ depth, label, value: null })
		for (const field of types[type]) flatten(types, field.type, (value as Record<string, unknown>)[field.name], depth + 1, field.name, out)
		return
	}
	out.push({ depth, label, value: String(value) })
}

const orderItems = (raw: unknown, withRecipient: boolean): TypedOrderItem[] => (raw as Record<string, unknown>[]).map(item => {
	const start = big(item.startAmount)
	const end = big(item.endAmount)
	return {
		itemType: Number(item.itemType),
		token: String(item.token),
		id: big(item.identifierOrCriteria),
		// Lo que se ENTREGA cuenta por su máximo y lo que se RECIBE por su mínimo
		amount: withRecipient ? (start < end ? start : end) : (start > end ? start : end),
		recipient: withRecipient ? String(item.recipient) : null,
	}
})

export const classifyTypedData = (data: ParsedTypedData, owner: string): TypedDataView => {
	const { types, primaryType, domain, message } = data
	const contract = typeof domain.verifyingContract === 'string' ? domain.verifyingContract : null
	const lines: TypedLine[] = []
	for (const field of types[primaryType]) flatten(types, field.type, message[field.name], 0, field.name, lines)

	const view: TypedDataView = {
		kind: 'unknown', risk: 'warning', block: null, grants: [], recipient: null, offer: [], consideration: [], witness: false,
		permit2: !!contract && contract.toLowerCase() === PERMIT2_ADDRESS, noChain: !('chainId' in domain),
		domainName: typeof domain.name === 'string' ? domain.name : null, contract, primaryType, lines,
	}
	const mine = (value: unknown): boolean => sameAddress(value, owner)
	const foreign = (): TypedDataView => ({ ...view, risk: 'blocked', block: 'foreign-owner' })
	// Un permiso de importe cero RETIRA el permiso: no hace falta el rojo
	const settle = (kind: TypedDataKind): TypedDataView => ({ ...view, kind, risk: view.grants.some(grant => grant.amount > 0n) || kind === 'order' ? 'danger' : 'warning' })

	const own = shape(types, primaryType)

	if (own === PERMIT) {
		if (!contract) return { ...view, risk: 'danger' }
		if (!mine(message.owner)) return foreign()
		view.grants = [grantOf(contract, message.spender, big(message.value), big(message.deadline))]
		return settle('permit')
	}
	if (own === DAI_PERMIT) {
		if (!contract) return { ...view, risk: 'danger' }
		if (!mine(message.holder)) return foreign()
		const expiry = big(message.expiry)
		// En DAI es todo o nada, y `expiry` 0 significa «sin caducidad»
		view.grants = [grantOf(contract, message.spender, message.allowed === true ? 2n ** 256n - 1n : 0n, expiry === 0n ? null : expiry)]
		return settle('permit')
	}
	if (own === AUTHORIZATION) {
		if (!contract) return { ...view, risk: 'danger' }
		if (!mine(message.from)) return foreign()
		view.grants = [grantOf(contract, message.to, big(message.value), big(message.validBefore))]
		view.recipient = String(message.to)
		return { ...settle('transfer'), risk: 'danger' }
	}

	// Permit2: permiso que dura (PermitSingle/Batch) o de un solo uso (PermitTransferFrom y variantes)
	const single = own === 'details:PermitDetails,spender:address,sigDeadline:uint256'
	const batch = own === 'details:PermitDetails[],spender:address,sigDeadline:uint256'
	if ((single || batch) && shape(types, 'PermitDetails') === PERMIT_DETAILS) {
		const details = (single ? [message.details] : message.details) as Record<string, unknown>[]
		// TODOS los tokens, no solo el primero
		view.grants = details.map(detail => grantOf(detail.token, message.spender, big(detail.amount), big(detail.expiration)))
		return settle('permit2')
	}
	const transferHead = /^permitted:TokenPermissions(\[\])?,spender:address,nonce:uint256,deadline:uint256(,[A-Za-z_$][A-Za-z0-9_$]*:[^,]+)?$/.exec(own)
	if (transferHead && shape(types, 'TokenPermissions') === TOKEN_PERMISSIONS) {
		const permitted = (transferHead[1] ? message.permitted : [message.permitted]) as Record<string, unknown>[]
		view.grants = permitted.map(item => grantOf(item.token, message.spender, big(item.amount), big(message.deadline)))
		view.witness = !!transferHead[2]
		return settle('permit2')
	}

	// Seaport: una orden suelta se lee entera
	if ('offerer' in message && shape(types, 'OfferItem') === OFFER_ITEM && shape(types, 'ConsiderationItem') === `${OFFER_ITEM},recipient:address`
		&& types[primaryType].some(field => field.name === 'offer' && field.type === 'OfferItem[]')
		&& types[primaryType].some(field => field.name === 'consideration' && field.type === 'ConsiderationItem[]')) {
		if (!mine(message.offerer)) return foreign()
		view.offer = orderItems(message.offer, false)
		view.consideration = orderItems(message.consideration, true)
		return settle('order')
	}
	// Un lote de órdenes (o cualquier cosa que las lleve dentro) se enseña campo a campo, en rojo
	if ('OfferItem' in types || 'OrderComponents' in types || 'Order' in types) return settle('order')

	// Solo una raíz Merkle: lo que autoriza no está en lo que se firma, así que no se puede leer
	if (types[primaryType].length === 1 && types[primaryType][0].type === 'bytes32' && /root/i.test(`${primaryType}${types[primaryType][0].name}`)) {
		return { ...view, risk: 'blocked', block: 'unreadable-batch' }
	}
	return view
}

/** Firma el resumen que salió de leer los datos y comprueba que la firma es de `owner`. */
export const signTypedData = (data: ParsedTypedData, privateKey: Uint8Array, owner: string): Promise<`0x${string}`> =>
	signDigest(data.digest, privateKey, owner)
