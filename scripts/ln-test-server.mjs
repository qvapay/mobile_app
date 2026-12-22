#!/usr/bin/env node
/**
 * Servidor de prueba de la Lightning de la wallet (E2E de `.maestro/wallet-lightning` y pruebas a mano).
 *
 * Hace de `/api/wallet/lightning/*` de qpweb según el contrato y comprueba de verdad las firmas
 * LUD-04 y de cada operación. No hay red Lightning detrás: los sats son números en memoria y las
 * facturas las firma un nodo inventado (`ln-test-bolt11.mjs`), así que nadie puede pagarlas fuera.
 *
 * La app en desarrollo llama a la IP de `config.ts`; el puerto y la IP salen de ahí. Lo que no es
 * Lightning (precios, catálogos) se pide a producción, solo lecturas y sin credenciales.
 *
 *   node scripts/ln-test-server.mjs             solo atiende a este ordenador (y a su emulador)
 *   node scripts/ln-test-server.mjs --lan       también a un teléfono de la misma red
 *   node scripts/ln-test-server.mjs --invoices  escribe un juego de facturas y sale
 *   … --port 3100                               otro puerto (dos emuladores a la vez, o el 3000 ocupado)
 *
 * A mano: http://127.0.0.1:3000/ln-test (facturas con su QR y botones). Los flujos usan:
 *   /ln-test/reset                      todo a cero
 *   /ln-test/set?…                      ver `controls.set`
 *   /ln-test/receive?sat=&note=         alguien paga a la dirección de la wallet
 *   /ln-test/settle[?sat=]              alguien paga la última factura que pidió la app
 *   /ln-test/invoice?kind=[&sat=&note=] una factura nueva para pagar desde la app (`KINDS`)
 *   /ln-test/type?text=[&device=]       escribe en el campo enfocado del emulador (`DEVICE`), de golpe
 *   /ln-test/state                      cuenta, opciones y recuento de lo que ha hecho la app
 *
 * Varias wallets a la vez (dos dispositivos contra el mismo servidor): cada una es su cuenta, y
 * pagar a la dirección o a una factura de otra la acredita a ella, como el pago interno de qpweb.
 * `name=<nombre>` en `set`, `receive`, `settle` y `state` elige la cuenta; sin él, la última que
 * habló con el servidor.
 */
import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { TEST_NODE_ID, decodeInvoice, encodeInvoice, encodeLnurl } from './ln-test-bolt11.mjs'

const require = createRequire(import.meta.url)
const { secp256k1 } = require('@noble/curves/secp256k1.js')
const QRCode = require('qrcode')
const runCommand = promisify(execFile)

const PRODUCTION = 'https://api.qvapay.com'
const DOMAIN = 'qvpay.me'
const BASE = '/wallet/lightning'
const FEE_BPS = 40
/** 1.000 sats = 1 $: los importes de los flujos se leen a simple vista. */
const USD_PER_SAT = 0.001
const ROUTE_FEE_SAT = 3
/** Lo que qpweb aparta para la ruta: 1 %, con 10 sats de mínimo. Se cobra lo que cueste de verdad. */
const maxFeeOf = sat => Math.max(10, Math.ceil(sat / 100))
const EXTERNAL_MAX_SAT = 500_000
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

const TARGETS = [
	['tron:TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', 1, 20],
	['solana:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 0.01, null],
	['solana:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 0.01, null],
	['bsc:0x55d398326f99059fF775485246999027B3197955', 0.05, null],
	['base:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 0.02, null],
].map(([asset, network_fee_usd, min_threshold_usd]) => ({ asset, network_fee_usd, min_threshold_usd }))
const LIMITS = { min_sendable_sat: 1, max_sendable_sat: 1_000_000, daily_usd: 1000 }
const MIN_THRESHOLD_USD = 5

const toHex = bytes => Buffer.from(bytes).toString('hex')
const fromHex = hex => new Uint8Array(Buffer.from(String(hex ?? ''), 'hex'))
const randomHex = size => toHex(randomBytes(size))
const isoIn = ms => new Date(Date.now() + ms).toISOString()
const usdOf = sat => +(sat * USD_PER_SAT * (1 - FEE_BPS / 10_000)).toFixed(2)

// --- Facturas para pagar desde la app --------------------------------------------------------

/**
 * Qué pasa al pagar cada una. El tipo viaja en el primer byte del hash: una factura copiada hoy
 * se comporta igual mañana, aunque el servidor se haya reiniciado.
 */
const KINDS = {
	normal: { sat: 1500, note: 'Café en La Habana', expect: 'Se paga: «Pago enviado», con 3 sats de comisión' },
	open: { sat: null, note: 'Propina', expect: 'Pide el monto antes de pagar' },
	big: { sat: 900_000, note: 'Televisor', expect: '«No tienes saldo suficiente» y Pagar apagado' },
	expired: { sat: 2000, note: 'Entrada de ayer', expect: '«La factura caducó»' },
	paid: { sat: 500, note: 'Ya cobrada', expect: 'Al pagar: «Esa factura ya está pagada», sin cobrar' },
	noroute: { sat: 700, note: 'Nodo apagado', expect: 'Al pagar: «No se encontró una ruta», sin cobrar' },
	pending: { sat: 800, note: 'Tarda en confirmarse', expect: '«Pago en curso», y queda pendiente en los movimientos' },
}
const KIND_NAMES = Object.keys(KINDS)

const testInvoice = (kind, { sat, note } = {}) => {
	const rule = KINDS[kind]
	if (!rule) throw new Error(`tipo de factura desconocido: ${kind} (${KIND_NAMES.join(', ')})`)
	const amount = sat === undefined ? rule.sat : sat
	const now = Math.floor(Date.now() / 1000)
	const age = kind === 'expired' ? 2 * 86_400 : 0
	const bolt11 = encodeInvoice({
		sat: amount,
		description: note ?? rule.note,
		hash: toHex([KIND_NAMES.indexOf(kind), ...randomBytes(31)]),
		timestamp: now - age,
		expiry: kind === 'expired' ? 3600 : 365 * 86_400,
	})
	return { kind, sat: amount, note: note ?? rule.note, expect: rule.expect, bolt11 }
}

// --- Estado ----------------------------------------------------------------------------------

const nonces = new Map()
const sessions = new Map()
const accounts = new Map()
const operations = new Map()
/** Facturas que ha emitido cada wallet: payment_hash → clave de su dueño. */
const appInvoices = new Map()
let options, stats, issued, paidHashes, taken, current

const reset = () => {
	for (const map of [nonces, sessions, accounts, operations, appInvoices]) map.clear()
	options = { targets: false, config: 'on', beta: null, drop: 0, invoiceTtl: 3600 }
	stats = { configCalls: 0, configWithoutKey: 0, signaturesOk: 0, signaturesBad: 0, payments: 0, replays: 0, conversions: 0, accountTokenSeen: 0, sessions: 0, lastPay: null }
	issued = null
	paidHashes = new Set()
	taken = new Set(['erich', 'satoshi'])
	current = null
}
reset()

class Rejected extends Error {
	constructor(status, code, extra) { super(code); Object.assign(this, { status, code, extra }) }
}

const stateOf = account => account && ({
	address: { name: account.name, address: `${account.name}@${DOMAIN}`, ...lnurlOf(account.name), status: 'active' },
	renames_left: account.renames,
	balance_sat: account.sat,
	mode: account.mode,
	target: account.target,
	pending: { sat: account.pending, usd: usdOf(account.pending), usd_locked: true },
	fees: { bps: FEE_BPS, network_fee_usd: account.target ? targetOf(account.target.asset).network_fee_usd : null },
	receiving: !account.reason,
	reason_code: account.reason,
	limits: { ...LIMITS, used_24h_usd: 0 },
})
const lnurlOf = (name) => {
	const lnurl = encodeLnurl(`https://${DOMAIN}/.well-known/lnurlp/${name}`)
	return { lnurl, qr: `lightning:${lnurl}` }
}
const targetOf = asset => TARGETS.find(target => target.asset === asset)

const record = (account, payment) => {
	const entry = {
		id: `${payment.kind}-${randomHex(4)}`, status: 'succeeded', fee_sat: 0, usd: usdOf(payment.amount_sat), description: null,
		created_at: isoIn(0), payment_hash: randomHex(32), payout: null, ...payment,
	}
	account.payments.unshift(entry)
	return entry
}
const payout = (account) => {
	const { asset, address } = account.target
	const amount = (usdOf(account.pending) - targetOf(asset).network_fee_usd).toFixed(2)
	record(account, { kind: 'payout', amount_sat: account.pending, payment_hash: null, payout: { asset, address, amount, txid: null } })
	account.pending = 0
	stats.conversions++
}
const receive = (account, payment) => {
	if (account.mode === 'stable') account.pending += payment.amount_sat
	else account.sat += payment.amount_sat
	record(account, { kind: 'receive', ...payment })
	if (account.mode === 'stable' && usdOf(account.pending) >= account.target.threshold_usd) payout(account)
}

// --- Reglas del contrato ---------------------------------------------------------------------

const spendNonce = (k1) => {
	const expires = nonces.get(k1)
	nonces.delete(k1)
	if (!expires || expires < Date.now()) throw new Rejected(400, 'LN_CHALLENGE_EXPIRED')
}
const checkSignature = (valid, text) => {
	if (valid) stats.signaturesOk++
	else stats.signaturesBad++
	console.log(valid ? '  firma OK ' : '  FIRMA MAL', text)
	if (!valid) throw new Rejected(401, 'LN_SIGNATURE_INVALID')
}
const verifies = (sig, message, key, prehash) => {
	try { return secp256k1.verify(fromHex(sig), message, fromHex(key), { prehash, format: 'der', lowS: true }) } catch { return false }
}
const signedBy = (account, action, body, fields) => {
	spendNonce(body.nonce)
	const text = ['qvapay-ln:v1', action, body.nonce, ...fields.map(value => value ?? '')].join('|')
	checkSignature(verifies(body.sig, new Uint8Array(Buffer.from(text, 'utf8')), account.key, true), text)
}

/** La clave se busca ANTES de gastar el nonce: un reintento repite el mismo. */
const once = (account, scope, body, data, run) => {
	if (!/^[A-Za-z0-9._-]{8,64}$/.test(body.idempotency_key ?? '')) throw new Rejected(400, 'VALIDATION_ERROR')
	const key = `${account.key}|${scope}|${body.idempotency_key}`
	const print = JSON.stringify(data)
	const done = operations.get(key)
	if (done) {
		if (done.print !== print) throw new Rejected(422, 'IDEMPOTENCY_KEY_REUSED')
		stats.replays++
		return { status: 200, body: { ...done.answer.body, duplicate: true } }
	}
	const answer = run()
	operations.set(key, { print, answer })
	return answer
}

const checkName = (name) => {
	if (!/^[a-z0-9](?:[a-z0-9]|[._-](?=[a-z0-9])){1,30}[a-z0-9]$/.test(name ?? '')) throw new Rejected(400, 'LN_NAME_INVALID')
	if (taken.has(name)) throw new Rejected(409, 'LN_NAME_TAKEN')
}

const accountByName = name => [...accounts.values()].find(account => account.name === name)

/**
 * Qué es un destino para quien paga (`payer`). Las reglas de cada factura de prueba, en `KINDS`.
 * Una factura o una dirección de otra wallet de este servidor lleva `payee`: el pago se le acredita.
 */
const readInput = (input, payer) => {
	const text = String(input ?? '')
	if (text.startsWith('lnbc')) {
		const invoice = decodeInvoice(text)
		if (!invoice) throw new Rejected(400, 'LN_INVOICE_INVALID')
		if ((invoice.timestamp + invoice.expiry) * 1000 < Date.now()) throw new Rejected(400, 'LN_INVOICE_EXPIRED')
		// Una factura de verdad, de otro nodo: aquí no hay red con la que pagarla
		if (invoice.node !== TEST_NODE_ID) throw new Rejected(502, 'LN_DESTINATION_UNREACHABLE')
		const owner = appInvoices.get(invoice.hash)
		if (owner) {
			const own = owner === payer?.key
			return { type: 'bolt11', sat: invoice.sat, invoice, internal: true, payee: own ? null : accounts.get(owner), rule: own ? 'own' : 'normal' }
		}
		return { type: 'bolt11', sat: invoice.sat, invoice, rule: KIND_NAMES[fromHex(invoice.hash)[0]] ?? 'normal' }
	}
	const host = text.split('@')[1]
	if (host === DOMAIN) {
		const name = text.split('@')[0]
		const payee = accountByName(name)
		const own = !!payee && payee.key === payer?.key
		if (!own && !taken.has(name)) throw new Rejected(502, 'LN_DESTINATION_UNREACHABLE')
		return { type: 'lnaddress', sat: null, internal: true, payee: own ? null : payee, rule: own ? 'own' : 'normal' }
	}
	if (host?.startsWith('no.')) throw new Rejected(502, 'LN_DESTINATION_UNREACHABLE')
	// Una LNURL también es `lnaddress`, como en qpweb
	return { type: 'lnaddress', sat: null, rule: 'normal' }
}

const pay = (account, body) => once(account, 'pay', body, [body.input, body.amount_sat ?? null, body.comment ?? null], () => {
	signedBy(account, 'pay', body, [body.input, body.amount_sat, body.comment])
	const target = readInput(body.input, account)
	const sat = target.sat ?? body.amount_sat
	if (!sat) throw new Rejected(400, 'LN_AMOUNT_REQUIRED')
	if (target.sat && body.amount_sat && body.amount_sat !== target.sat) throw new Rejected(400, 'LN_AMOUNT_OUT_OF_RANGE')
	if (sat < LIMITS.min_sendable_sat || sat > LIMITS.max_sendable_sat) throw new Rejected(400, 'LN_AMOUNT_OUT_OF_RANGE')
	if (target.rule === 'own') throw new Rejected(400, 'LN_SELF_PAY')
	if (target.rule === 'paid' || paidHashes.has(target.invoice?.hash)) throw new Rejected(400, 'LN_INVOICE_PAID')
	if (target.rule === 'noroute') throw new Rejected(502, 'LN_ROUTE_FAILED')
	const fee = target.internal ? 0 : ROUTE_FEE_SAT
	if (sat + (target.internal ? 0 : maxFeeOf(sat)) > account.sat) throw new Rejected(400, 'LN_INSUFFICIENT_BALANCE')
	account.sat -= sat + fee
	if (target.invoice) paidHashes.add(target.invoice.hash)
	stats.payments++
	const pending = target.rule === 'pending'
	const payment = record(account, {
		kind: 'send', amount_sat: sat, fee_sat: fee, status: pending ? 'pending' : 'succeeded',
		description: target.invoice?.description || body.comment || null, payment_hash: target.invoice?.hash ?? randomHex(32),
	})
	// Otra wallet de este servidor: le llega al momento, como un pago interno de qpweb
	if (target.payee) receive(target.payee, { amount_sat: sat, description: body.comment || target.invoice?.description || null, payment_hash: payment.payment_hash })
	return { status: pending ? 202 : 200, body: { data: { payment, state: stateOf(account) } } }
})

const setMode = (account, body) => {
	signedBy(account, 'mode', body, [body.mode, body.target_asset, body.target_address, body.threshold_usd])
	if (body.mode === 'stable') {
		const target = options.targets ? targetOf(body.target_asset) : null
		if (!target) throw new Rejected(400, 'LN_TARGET_UNSUPPORTED')
		if (!body.target_address) throw new Rejected(400, 'LN_TARGET_ADDRESS_INVALID')
		if (body.threshold_usd < Math.max(MIN_THRESHOLD_USD, target.min_threshold_usd ?? 0, target.network_fee_usd * 2)) throw new Rejected(400, 'LN_THRESHOLD_TOO_LOW')
		account.target = { asset: body.target_asset, address: body.target_address, threshold_usd: body.threshold_usd }
	} else if (body.mode === 'sats') account.target = null
	else throw new Rejected(400, 'LN_MODE_INVALID')
	account.mode = body.mode
	return ok(stateOf(account))
}

const ok = data => ({ status: 200, body: { data } })
/** En beta la función solo existe para las claves de la lista: el resto recibe un 404, como en qpweb. */
const onlyBeta = (key) => {
	if (options.beta && !options.beta.includes(key)) throw new Rejected(404, 'NOT_FOUND')
}
const configOf = key => ({
	enabled: options.config !== 'off', domain: DOMAIN, fee_bps: FEE_BPS, min_threshold_usd: MIN_THRESHOLD_USD, default_threshold_usd: 10,
	targets: options.targets ? TARGETS : [], limits: LIMITS, ...(key ? { registered: accounts.has(key) } : {}),
})

/** `open` = sin sesión; `keyed` = con sesión pero quizá sin dirección; el resto exige dirección. */
const routes = {
	'GET /config': { open: true, run: ({ query }) => {
		const key = query.get('key')
		stats.configCalls++
		if (!key) stats.configWithoutKey++
		if (options.config === 'missing') throw new Rejected(404, 'NOT_FOUND')
		onlyBeta(key)
		return ok(configOf(key))
	} },
	'POST /auth/challenge': { open: true, run: () => {
		const k1 = randomHex(32)
		nonces.set(k1, Date.now() + 5 * MINUTE)
		return ok({ k1, expires_at: isoIn(5 * MINUTE) })
	} },
	'POST /auth/verify': { open: true, run: ({ body }) => {
		onlyBeta(body.key)
		spendNonce(body.k1)
		checkSignature(verifies(body.sig, fromHex(body.k1), body.key, false), `sesión de ${body.key}`)
		const token = randomHex(24)
		sessions.set(token, body.key)
		stats.sessions++
		current = accounts.get(body.key) ?? current
		return ok({ token, expires_at: isoIn(30 * DAY), state: stateOf(accounts.get(body.key)) ?? null })
	} },
	'GET /names/check': { open: true, run: ({ query }) => ok(taken.has(query.get('name')) ? { available: false, problem: 'taken' } : { available: true, problem: null }) },
	'GET /names/suggest': { open: true, run: () => ok({ name: `${['lucky-otter', 'brave-manati', 'calm-tocororo'][randomBytes(1)[0] % 3]}-${10 + (randomBytes(1)[0] % 90)}` }) },
	'POST /activate': { keyed: true, run: ({ key, body }) => {
		if (accounts.has(key)) throw new Rejected(409, 'LN_ADDRESS_EXISTS')
		checkName(body.name)
		taken.add(body.name)
		current = { key, name: body.name, renames: 2, sat: 0, mode: 'sats', target: null, pending: 0, reason: null, payments: [] }
		accounts.set(key, current)
		return ok(stateOf(current))
	} },
	'GET ': { run: ({ account }) => ok(stateOf(account)) },
	'POST /rename': { run: ({ account, body }) => {
		signedBy(account, 'rename', body, [body.name])
		if (account.renames <= 0) throw new Rejected(409, 'LN_RENAME_LIMIT')
		checkName(body.name)
		taken.add(body.name)
		account.name = body.name
		account.renames--
		return ok(stateOf(account))
	} },
	'POST /mode': { run: ({ account, body }) => setMode(account, body) },
	'POST /invoice': { run: ({ account, body }) => {
		const hash = randomHex(32)
		const ttl = options.invoiceTtl
		issued = {
			bolt11: encodeInvoice({ sat: body.amount_sat ?? null, description: body.description ?? '', hash, timestamp: Math.floor(Date.now() / 1000), expiry: ttl }),
			payment_hash: hash, amount_sat: body.amount_sat ?? 0, expires_at: isoIn(ttl * 1000),
		}
		appInvoices.set(hash, account.key)
		account.issued = issued
		console.log(`  factura de ${account.name}: ${issued.bolt11}`)
		return ok(issued)
	} },
	'POST /decode': { run: ({ account, body }) => {
		const { type, sat, invoice, internal, rule } = readInput(body.input, account)
		if (rule === 'own') throw new Rejected(400, 'LN_SELF_PAY')
		const address = type === 'lnaddress'
		return ok({
			// Como qpweb: en una dirección, el tope es el de su máximo; sin importe en la factura, null
			max_fee_sat: internal ? 0 : sat ? maxFeeOf(sat) : address ? maxFeeOf(EXTERNAL_MAX_SAT) : null,
			kind: type, amount_sat: sat, min_sat: address ? 1 : null, max_sat: address ? EXTERNAL_MAX_SAT : null, description: invoice?.description ?? null,
			expires_at: invoice ? new Date((invoice.timestamp + invoice.expiry) * 1000).toISOString() : null, internal: !!internal,
		})
	} },
	'POST /pay': { money: true, run: ({ account, body }) => pay(account, body) },
	'POST /convert': { money: true, run: ({ account, body }) => once(account, 'convert', body, 'convert', () => {
		signedBy(account, 'convert', body, [])
		if (account.mode !== 'stable') throw new Rejected(400, 'LN_MODE_INVALID')
		if (!account.pending) throw new Rejected(400, 'LN_CONVERT_BELOW_MIN', { min_usd: MIN_THRESHOLD_USD })
		payout(account)
		return ok(stateOf(account))
	}) },
	'GET /payments': { run: ({ account, query }) => {
		const from = Number(query.get('cursor') ?? 0)
		const next = from + 20
		return ok({ items: account.payments.slice(from, next), next_cursor: next < account.payments.length ? String(next) : null })
	} },
}

// --- Mandos de las pruebas -------------------------------------------------------------------

const needAccount = (query) => {
	const name = query?.get('name')
	if (name) {
		const account = accountByName(name)
		if (!account) throw new Error(`no hay ninguna wallet con el nombre ${name}`)
		return account
	}
	if (!current) throw new Error('la app aún no ha activado ninguna dirección')
	return current
}
const numberOf = (query, name, fallback) => (query.has(name) ? Number(query.get(name)) : fallback)

const controls = {
	reset,
	/**
	 * targets=1|0 (convertir a estables) · config=on|missing|off|down (down = 503 en TODO) ·
	 * beta=<claves separadas por comas>|off (config y sesión dan 404 a quien no esté en la lista) ·
	 * drop=<n> (cortar la conexión tras ejecutar los n próximos pagos) · invoice_ttl=<s> ·
	 * balance=<sats> · receiving=LIMIT|PAUSED|ok · sessions=expire
	 */
	set: (query) => {
		if (query.has('targets')) options.targets = query.get('targets') === '1'
		if (query.has('config')) options.config = query.get('config')
		if (query.has('beta')) options.beta = query.get('beta') === 'off' ? null : query.get('beta').split(',')
		options.drop = numberOf(query, 'drop', options.drop)
		options.invoiceTtl = numberOf(query, 'invoice_ttl', options.invoiceTtl)
		if (query.has('balance')) needAccount(query).sat = numberOf(query, 'balance', 0)
		if (query.has('receiving')) needAccount(query).reason = query.get('receiving') === 'ok' ? null : query.get('receiving')
		if (query.get('sessions') === 'expire') sessions.clear()
	},
	receive: query => receive(needAccount(query), { amount_sat: numberOf(query, 'sat', 25_000), description: query.get('note') }),
	settle: (query) => {
		// La última factura de esa wallet; sin `name`, la última que pidió cualquiera, y se le paga a su dueño
		const invoice = query.has('name') ? needAccount(query).issued : issued
		if (!invoice) throw new Error('la app aún no ha pedido ninguna factura')
		if (paidHashes.has(invoice.payment_hash)) throw new Error('esa factura ya está pagada')
		paidHashes.add(invoice.payment_hash)
		const { description } = decodeInvoice(invoice.bolt11)
		receive(accounts.get(appInvoices.get(invoice.payment_hash)), { amount_sat: invoice.amount_sat || numberOf(query, 'sat', 2100), description: description || null, payment_hash: invoice.payment_hash })
	},
	/** Maestro teclea letra a letra y una factura son 330: aquí van todas de una vez, por adb. */
	type: (query) => {
		const { ANDROID_HOME } = process.env
		const DEVICE = query.get('device') || process.env.DEVICE
		if (!DEVICE) throw new Error('falta DEVICE: no sé en qué dispositivo escribir')
		const text = query.get('text') ?? ''
		// `input text` pasa por la shell del teléfono: solo lo que lleva una factura o una dirección
		if (!/^[A-Za-z0-9@._-]+$/.test(text)) throw new Error('solo facturas y direcciones')
		const adb = ANDROID_HOME ? join(ANDROID_HOME, 'platform-tools/adb') : 'adb'
		// Ctrl+A y borrar antes de escribir: con el emulador cargado se pierde alguna tecla y se repite
		return runCommand(adb, ['-s', DEVICE, 'shell', `input keycombination 113 29; input keyevent 67; input text ${text}`], { timeout: 45_000 })
	},
	state: () => {},
}

const snapshot = (query) => {
	const account = query?.has('name') ? accountByName(query.get('name')) : current
	return {
		options, stats, key: account?.key ?? null, account: stateOf(account) ?? null, payments: account?.payments ?? [], invoice: account?.issued ?? issued,
		wallets: [...accounts.values()].map(({ name, sat, payments }) => ({ name, balance_sat: sat, payments: payments.length })),
	}
}

const ACTIONS = [
	['receive?sat=25000&note=Pago de prueba', 'Pagar 25.000 sats a la dirección'], ['settle', 'Pagar la última factura de la app'],
	['set?targets=1', 'Encender la conversión'], ['set?targets=0', 'Apagar la conversión'], ['set?drop=1', 'Cortar la respuesta del próximo pago'],
	['set?invoice_ttl=20', 'Facturas que caducan en 20 s'], ['set?invoice_ttl=3600', 'Facturas de 1 hora'], ['set?sessions=expire', 'Caducar la sesión'],
	['set?config=down', 'Servidor caído (503)'], ['set?config=missing', 'Función apagada (404)'], ['set?beta=ninguna', 'Beta sin esta wallet (404)'], ['set?config=on&beta=off', 'Todo encendido'], ['reset', 'Empezar de cero'],
]
const escapeHtml = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
const page = async () => {
	const cards = await Promise.all(KIND_NAMES.map(async (kind) => {
		const { sat, note, expect, bolt11 } = testInvoice(kind)
		const qr = await QRCode.toString(`lightning:${bolt11}`, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' })
		return `<article><div class="qr">${qr}</div><h2>${sat ? `${sat.toLocaleString('es')} sats` : 'Sin monto'} · ${escapeHtml(note)}</h2><p>${escapeHtml(expect)}</p><textarea readonly rows="4" onclick="this.select()">${bolt11}</textarea></article>`
	}))
	const buttons = ACTIONS.map(([path, label]) => `<button data-path="${escapeHtml(path)}">${escapeHtml(label)}</button>`).join('')
	return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Lightning de prueba</title>
<style>body{font:16px/1.45 system-ui;margin:24px auto;max-width:1080px;padding:0 16px;color:#16182b;background:#f2f3f7}h1{font-size:24px;margin:0}h2{font-size:16px;margin:12px 0 4px}p{margin:0 0 8px;color:#4a5565}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}article{background:#fff;border:1px solid #e0e3e9;border-radius:12px;padding:16px}.qr svg{display:block;width:100%}
textarea{width:100%;box-sizing:border-box;font:12px ui-monospace,monospace;border:1px solid #c4c9d2;border-radius:8px;padding:8px}nav{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}button{font:inherit;padding:8px 12px;border:1px solid #c4c9d2;border-radius:8px;background:#fff;cursor:pointer}</style>
<h1>Lightning de prueba</h1><p>Facturas inventadas: solo las entiende este servidor. No las pagues desde una wallet de verdad, no hay nadie que las cobre.</p><nav>${buttons}</nav><p id="out" role="status"></p><main>${cards.join('')}</main>
<script>document.querySelectorAll('button').forEach(b=>b.onclick=async()=>{const r=await fetch('/ln-test/'+b.dataset.path);const j=await r.json();document.getElementById('out').textContent=r.ok?b.textContent+': hecho. Saldo '+(j.account?j.account.balance_sat+' sats':'sin dirección activada'):j.error})</script></html>`
}

// --- HTTP ------------------------------------------------------------------------------------

const answer = (res, status, body) => {
	res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
	res.end(JSON.stringify(body))
}

const handleControl = async (url, res) => {
	const name = url.pathname.slice('/ln-test'.length).replace(/^\//, '')
	if (!name) {
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
		return res.end(await page())
	}
	try {
		if (name === 'invoice') return answer(res, 200, testInvoice(url.searchParams.get('kind') ?? 'normal', { sat: numberOf(url.searchParams, 'sat', undefined), note: url.searchParams.get('note') ?? undefined }))
		if (!controls[name]) return answer(res, 404, { error: `mando desconocido: ${name}` })
		await controls[name](url.searchParams)
		if (name !== 'state') console.log(`[prueba] ${name}${decodeURIComponent(url.search)}`)
		return answer(res, 200, snapshot(url.searchParams))
	} catch (err) { return answer(res, 400, { error: err.message }) }
}

const handleLightning = (req, res, url, body) => {
	const path = url.pathname.replace(/^\/api/, '').slice(BASE.length)
	const route = routes[`${req.method} ${path}`]
	// El token de la cuenta no debe viajar NUNCA a estas rutas
	if (req.headers.authorization) { stats.accountTokenSeen++; console.log('  ¡TOKEN DE LA CUENTA EN', path || '/') }
	try {
		if (options.config === 'down') throw new Rejected(503, 'LN_UNAVAILABLE_TEMP')
		if (!route) throw new Rejected(404, 'NOT_FOUND')
		const key = sessions.get(req.headers['x-qvapay-ln-session'])
		if (!route.open && !key) throw new Rejected(401, 'LN_SESSION_INVALID')
		const account = accounts.get(key)
		if (!route.open && !route.keyed && !account) throw new Rejected(404, 'LN_NOT_REGISTERED')
		if (account) current = account
		const result = route.run({ body, query: url.searchParams, key, account })
		if (path === '/pay') stats.lastPay = 'OK'
		if (route.money && options.drop > 0) {
			options.drop--
			console.log(req.method, path, 'hecho, y se corta la conexión')
			return req.socket.destroy()
		}
		console.log(req.method, path || '/', result.status)
		return answer(res, result.status, result.body)
	} catch (err) {
		if (!(err instanceof Rejected)) console.error(err)
		if (path === '/pay') stats.lastPay = err.code
		console.log(req.method, path || '/', err.status ?? 500, err.code ?? err.message)
		return answer(res, err.status ?? 500, { error: 'servidor de prueba', code: err.code, ...err.extra })
	}
}

const proxyRead = async (req, res, url) => {
	if (req.method !== 'GET') return answer(res, 404, { error: 'el servidor de prueba solo reenvía lecturas' })
	try {
		const upstream = await fetch(PRODUCTION + url.pathname.replace(/^\/api/, '') + url.search, { headers: { accept: 'application/json' }, signal: globalThis.AbortSignal.timeout(15_000) })
		const text = await upstream.text()
		res.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') ?? 'application/json' })
		return res.end(text)
	} catch { return answer(res, 502, { error: 'producción no contesta' }) }
}

if (process.argv.includes('--invoices')) {
	for (const kind of KIND_NAMES) {
		const { sat, note, expect, bolt11 } = testInvoice(kind)
		console.log(`${kind} · ${sat ? `${sat} sats` : 'sin monto'} · ${note}\n  ${expect}\n  ${bolt11}\n`)
	}
	process.exit(0)
}

const [, host, configPort] = readFileSync(new URL('../config.ts', import.meta.url), 'utf8').match(/__DEV__ \? 'http:\/\/([\d.]+):(\d+)\/api'/) ?? []
if (!host) { console.error('No encuentro la IP de desarrollo en config.ts'); process.exit(1) }
const portAt = process.argv.indexOf('--port')
const port = portAt > 0 ? process.argv[portAt + 1] : configPort
const ownAddresses = new Set(['127.0.0.1', '::1', ...Object.values(networkInterfaces()).flat().map(net => net.address)])
const openToLan = process.argv.includes('--lan')

http.createServer(async (req, res) => {
	// Sin --lan, otro aparato de la red no entra: su app de desarrollo pasa sola a producción
	if (!openToLan && !ownAddresses.has(req.socket.remoteAddress?.replace('::ffff:', ''))) return req.socket.destroy()
	const url = new URL(req.url, 'http://localhost')
	let raw = ''
	for await (const chunk of req) raw += chunk
	let body = {}
	try { body = raw ? JSON.parse(raw) : {} } catch { return answer(res, 400, { error: 'JSON inválido' }) }
	const path = url.pathname.replace(/^\/api/, '')
	if (/^\/ln-test(\/|$)/.test(path)) return handleControl(url, res)
	if (path === '/status') return answer(res, 200, { ok: true })
	if (path === BASE || path.startsWith(`${BASE}/`)) return handleLightning(req, res, url, body)
	return proxyRead(req, res, url)
}).on('error', (err) => {
	console.error(err.code === 'EADDRINUSE' ? `El puerto ${port} está ocupado (¿qpweb en desarrollo?). Páralo, o usa --port con \`adb reverse\`: la app llama al de config.ts.` : err)
	process.exit(1)
}).listen(Number(port), () => {
	console.log(`Lightning de prueba en http://127.0.0.1:${port}/ln-test${openToLan ? ` (abierto a la red: http://${host}:${port}/ln-test)` : ''}`)
	if (!ownAddresses.has(host)) console.warn(`OJO: config.ts apunta a ${host}, que no es este ordenador: la app acabará en producción y no verá Lightning.`)
})
