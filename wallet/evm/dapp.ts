/**
 * `eth_sendTransaction` de una dApp: una transacción que la wallet no construyó. Módulo PURO.
 *
 * De lo que manda la dApp se toman CUATRO cosas: quién, a quién, cuánto nativo y la calldata.
 * El nonce, el gas y su precio son siempre nuestros (lo que traiga se ignora): una dApp no
 * decide cuánto se paga de comisión ni qué transacción pendiente se reemplaza.
 *
 * La calldata se lee cuando es una de las llamadas que mueven o comprometen tokens (transfer,
 * approve, setApprovalForAll, Permit2); el resto se enseña como «llamada a un contrato». En
 * los dos casos la tx se SIMULA antes (`eth_estimateGas` desde la wallet, con su valor): si
 * revierte no se firma.
 */
import type { TransactionSerializable } from 'viem'

import { ChainHttpError, hexToBigInt, jsonRpc } from '../chains/http'
import type { RegistryRpc } from '../registry/types'
import { assertSaneGasPrice, checksumAddress, EvmInsufficientFundsError, getEvmFeeData, rejectedEstimate, signAndVerifyEvmTx } from './tx'
import type { EvmFeeEstimate, ExpectedEvmTx, SignedEvmTx } from './tx'
import { PERMIT2_ADDRESS, UNLIMITED_FROM } from './typedData'

/** La calldata de un swap con varios saltos ronda 2-4 KB. */
export const MAX_CALLDATA_BYTES = 64 * 1024
const GAS_MARGIN_PERCENT = 30n
/** Por encima de esto la estimación no es de una tx normal. */
export const MAX_DAPP_GAS = 5_000_000n
/** Pasado este tiempo la comisión enseñada ya no es la de la red: se vuelve a preparar. */
export const DAPP_TX_TTL_MS = 60_000

const ADDRESS = /^0x[0-9a-fA-F]{40}$/
const HEX = /^0x([0-9a-fA-F]{2})*$/
const QUANTITY = /^0x[0-9a-fA-F]{1,64}$/

export type DappTxProblem = 'invalid-params' | 'unauthorized' | 'too-long' | 'unsupported-type' | 'wrong-chain'

/** Lo único que se toma de la dApp. `to` null = crea un contrato. */
export type DappTxRequest = { from: string, to: string | null, value: bigint, data: `0x${string}` }

export type ParsedDappTx = { ok: true, request: DappTxRequest } | { ok: false, problem: DappTxProblem }

/** Campos que cambian QUÉ hace la tx y que esta wallet no firma (EIP-7702, blobs). */
const UNSUPPORTED_FIELDS = ['authorizationList', 'blobs', 'blobVersionedHashes', 'maxFeePerBlobGas', 'sidecars']

export const parseDappTransaction = (params: unknown, owner: string, chainId: number): ParsedDappTx => {
	const tx = Array.isArray(params) && params.length === 1 ? params[0] : null
	if (typeof tx !== 'object' || tx === null || Array.isArray(tx)) return { ok: false, problem: 'invalid-params' }
	const raw = tx as Record<string, unknown>

	if (typeof raw.from !== 'string' || !ADDRESS.test(raw.from)) return { ok: false, problem: 'invalid-params' }
	if (raw.from.toLowerCase() !== owner.toLowerCase()) return { ok: false, problem: 'unauthorized' }
	if (UNSUPPORTED_FIELDS.some(field => raw[field] !== undefined && raw[field] !== null)) return { ok: false, problem: 'unsupported-type' }
	if (raw.type !== undefined && raw.type !== null && !['0x0', '0x1', '0x2', '0x00', '0x01', '0x02'].includes(String(raw.type).toLowerCase())) return { ok: false, problem: 'unsupported-type' }
	if (raw.chainId !== undefined && raw.chainId !== null) {
		let asked: bigint
		try { asked = BigInt(raw.chainId as string | number) } catch { return { ok: false, problem: 'invalid-params' } }
		if (asked !== BigInt(chainId)) return { ok: false, problem: 'wrong-chain' }
	}

	// `data` e `input` son el mismo campo con dos nombres: si vienen los dos, tienen que coincidir
	const fields = [raw.data, raw.input].filter(value => value !== undefined && value !== null)
	if (fields.some(value => typeof value !== 'string' || !HEX.test(value))) return { ok: false, problem: 'invalid-params' }
	if (fields.length === 2 && (fields[0] as string).toLowerCase() !== (fields[1] as string).toLowerCase()) return { ok: false, problem: 'invalid-params' }
	const data = ((fields[0] as string | undefined) ?? '0x').toLowerCase() as `0x${string}`
	if ((data.length - 2) / 2 > MAX_CALLDATA_BYTES) return { ok: false, problem: 'too-long' }

	let value = 0n
	if (raw.value !== undefined && raw.value !== null && raw.value !== '0x') {
		if (typeof raw.value !== 'string' || !QUANTITY.test(raw.value)) return { ok: false, problem: 'invalid-params' }
		value = BigInt(raw.value)
	}

	const hasTo = raw.to !== undefined && raw.to !== null && raw.to !== ''
	if (hasTo && (typeof raw.to !== 'string' || !ADDRESS.test(raw.to))) return { ok: false, problem: 'invalid-params' }
	// Crear un contrato sin código no es nada
	if (!hasTo && data === '0x') return { ok: false, problem: 'invalid-params' }
	return { ok: true, request: { from: raw.from, to: hasTo ? raw.to as string : null, value, data } }
}

// ---------------------------------------------------------------------------
// Qué hace
// ---------------------------------------------------------------------------

export type DappCall =
	| { kind: 'native', to: string, value: bigint }
	/** `increase`: suma al permiso que ya hubiera (increaseAllowance). En un NFT, `amount` es su número. */
	| { kind: 'approve', token: string, spender: string, amount: bigint, unlimited: boolean, increase: boolean }
	/** Permiso sobre TODOS los NFT de una colección. */
	| { kind: 'approve-all', token: string, operator: string, approved: boolean }
	| { kind: 'transfer', token: string, to: string, amount: bigint }
	| { kind: 'transfer-from', token: string, from: string, to: string, amount: bigint }
	/** Permit2.approve: permiso a un tercero sobre lo que ya se le concedió a Permit2. `expiresAt` en segundos. */
	| { kind: 'permit2-approve', token: string, spender: string, amount: bigint, unlimited: boolean, expiresAt: bigint }
	| { kind: 'create' }
	| { kind: 'call', to: string, selector: string | null, value: bigint }

const words = (data: string): string[] | null => {
	const body = data.slice(10)
	if (body.length === 0 || body.length % 64 !== 0) return null
	return body.match(/.{64}/g)
}
/** Una dirección ocupa los 20 bytes bajos de su palabra; con algo en los 12 altos no es una dirección. */
const addressOf = (word: string): string | null => (/^0{24}/.test(word) ? checksumAddress(`0x${word.slice(24)}`) : null)
const uintOf = (word: string): bigint => BigInt(`0x${word}`)

/**
 * Lee la llamada. Solo se da por leída si la calldata tiene EXACTAMENTE la forma de esa
 * función; con bytes de más o una dirección mal formada es una llamada cualquiera.
 */
export const decodeDappCall = ({ to, value, data }: DappTxRequest): DappCall => {
	if (to === null) return { kind: 'create' }
	if (data === '0x') return { kind: 'native', to, value }
	const selector = data.length >= 10 ? data.slice(0, 10) : null
	const unknown: DappCall = { kind: 'call', to, selector, value }
	const args = selector ? words(data) : null
	// Ninguna de estas funciones cobra nativo: con valor, se enseña como lo que es
	if (!selector || !args || value !== 0n) return unknown

	const first = addressOf(args[0])
	if (selector === '0x095ea7b3' || selector === '0x39509351') {
		if (args.length !== 2 || !first) return unknown
		const amount = uintOf(args[1])
		return { kind: 'approve', token: to, spender: first, amount, unlimited: amount >= UNLIMITED_FROM, increase: selector === '0x39509351' }
	}
	if (selector === '0xa22cb465') {
		if (args.length !== 2 || !first || uintOf(args[1]) > 1n) return unknown
		return { kind: 'approve-all', token: to, operator: first, approved: uintOf(args[1]) === 1n }
	}
	if (selector === '0xa9059cbb') {
		if (args.length !== 2 || !first) return unknown
		return { kind: 'transfer', token: to, to: first, amount: uintOf(args[1]) }
	}
	if (selector === '0x23b872dd') {
		const recipient = args.length === 3 ? addressOf(args[1]) : null
		if (!first || !recipient) return unknown
		return { kind: 'transfer-from', token: to, from: first, to: recipient, amount: uintOf(args[2]) }
	}
	if (selector === '0x87517c45' && to.toLowerCase() === PERMIT2_ADDRESS) {
		const spender = args.length === 4 ? addressOf(args[1]) : null
		if (!first || !spender) return unknown
		const amount = uintOf(args[2])
		return { kind: 'permit2-approve', token: first, spender, amount, unlimited: amount >= UNLIMITED_FROM, expiresAt: uintOf(args[3]) }
	}
	return unknown
}

export type DappTxRisk = {
	/** Rojo: compromete tokens más allá de esta tx, o manda valor a algo que no se pudo leer. */
	danger: boolean
	notes: DappTxNote[]
}
export type DappTxNote = 'approval' | 'approval-all' | 'unlimited' | 'unreadable-value' | 'unreadable' | 'create' | 'not-a-contract' | 'foreign-from'

/**
 * @param toIsContract El destino tiene código. `null` = no se pudo saber.
 */
export const assessDappCall = (call: DappCall, owner: string, toIsContract: boolean | null): DappTxRisk => {
	const notes: DappTxNote[] = []
	if (call.kind === 'approve' || call.kind === 'permit2-approve') {
		// Importe cero = retirar el permiso
		if (call.amount > 0n) notes.push(call.unlimited ? 'unlimited' : 'approval')
	} else if (call.kind === 'approve-all') {
		if (call.approved) notes.push('approval-all')
	} else if (call.kind === 'transfer-from') {
		if (call.from.toLowerCase() !== owner.toLowerCase()) notes.push('foreign-from')
	} else if (call.kind === 'create') {
		notes.push('create')
	} else if (call.kind === 'call') {
		notes.push(call.value > 0n ? 'unreadable-value' : 'unreadable')
	}
	// Calldata hacia una dirección sin código no ejecuta nada: lo que la dApp dice que hace, no lo hace
	if (call.kind !== 'native' && call.kind !== 'create' && toIsContract === false) notes.push('not-a-contract')
	const red: DappTxNote[] = ['approval', 'approval-all', 'unlimited', 'unreadable-value', 'create', 'not-a-contract']
	return { danger: notes.some(note => red.includes(note)), notes }
}

// ---------------------------------------------------------------------------
// Preparar, firmar
// ---------------------------------------------------------------------------

export type PreparedDappTx = {
	request: DappTxRequest
	call: DappCall
	tx: TransactionSerializable
	fee: EvmFeeEstimate
	expected: ExpectedEvmTx
	toIsContract: boolean | null
	/** Cuándo se preparó (ms): la comisión enseñada envejece. */
	preparedAt: number
}

type Deps = { signal?: AbortSignal, now?: number }

/**
 * Nonce, gas y comisión de la red, y la simulación. Lanza si la tx revertiría
 * (`ChainHttpError` no reintentable) o si el nativo no cubre valor + comisión máxima
 * (`EvmInsufficientFundsError`): en los dos casos no hay nada que firmar.
 */
export const prepareDappTransaction = async (rpc: RegistryRpc, chainId: number, request: DappTxRequest, deps: Deps = {}): Promise<PreparedDappTx> => {
	const opts = { signal: deps.signal, headers: rpc.headers }
	const call = { from: request.from, ...(request.to ? { to: request.to } : {}), data: request.data, value: `0x${request.value.toString(16)}` }
	const [nonceHex, feeData, gasHex, balanceHex, code] = await Promise.all([
		jsonRpc<string>(rpc.url, 'eth_getTransactionCount', [request.from, 'pending'], opts),
		getEvmFeeData(rpc, deps),
		jsonRpc<string>(rpc.url, 'eth_estimateGas', [call], opts).catch(rejectedEstimate),
		jsonRpc<string>(rpc.url, 'eth_getBalance', [request.from, 'latest'], opts),
		// Saber si el destino es un contrato no decide si se puede firmar: sin respuesta, no consta
		request.to ? jsonRpc<string>(rpc.url, 'eth_getCode', [request.to, 'latest'], opts).catch(() => null) : Promise.resolve(null),
	])

	const gasLimit = hexToBigInt(gasHex) * (100n + GAS_MARGIN_PERCENT) / 100n
	if (gasLimit > MAX_DAPP_GAS) throw new ChainHttpError(`evm: gas estimado anómalo (${gasLimit})`, { retryable: false })

	const base = { chainId, nonce: Number(hexToBigInt(nonceHex)), ...(request.to ? { to: request.to as `0x${string}` } : {}), value: request.value, data: request.data, gas: gasLimit }
	let tx: TransactionSerializable
	let fee: EvmFeeEstimate
	if (feeData.eip1559) {
		const maxFeePerGas = feeData.baseFee * 2n + feeData.priorityFee
		assertSaneGasPrice(chainId, maxFeePerGas)
		tx = { ...base, type: 'eip1559', maxFeePerGas, maxPriorityFeePerGas: feeData.priorityFee }
		fee = { gasLimit, estimatedWei: gasLimit * (feeData.baseFee + feeData.priorityFee), maxWei: gasLimit * maxFeePerGas, eip1559: true }
	} else {
		assertSaneGasPrice(chainId, feeData.gasPrice)
		tx = { ...base, type: 'legacy', gasPrice: feeData.gasPrice }
		fee = { gasLimit, estimatedWei: gasLimit * feeData.gasPrice, maxWei: gasLimit * feeData.gasPrice, eip1559: false }
	}
	const balance = hexToBigInt(balanceHex)
	if (balance < request.value + fee.maxWei) throw new EvmInsufficientFundsError(balance, request.value + fee.maxWei)

	return {
		request, call: decodeDappCall(request), tx, fee,
		expected: { chainId, from: request.from, to: request.to, value: request.value, data: request.data },
		toIsContract: typeof code === 'string' ? code !== '0x' && code !== '0x0' : null,
		preparedAt: deps.now ?? Date.now(),
	}
}

export const isStaleDappTx = (prepared: PreparedDappTx, now: number): boolean => now >= prepared.preparedAt + DAPP_TX_TTL_MS

/** Firma EXACTAMENTE la tx preparada y la verifica re-parseando. */
export const signDappTransaction = (prepared: PreparedDappTx, privateKey: Uint8Array): Promise<SignedEvmTx> =>
	signAndVerifyEvmTx(prepared.tx, prepared.expected, privateKey)
