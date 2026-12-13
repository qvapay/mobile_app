#!/usr/bin/env node
/**
 * dApp de prueba para los E2E de WalletConnect (.maestro/walletconnect).
 *
 * Hace de dApp contra el relé real y expone un HTTP local que los flujos de Maestro llaman
 * con `runScript` (su JS corre en este ordenador, no en el teléfono):
 *
 *   GET /new                       → pide una conexión nueva; devuelve { uri }
 *   GET /wait?for=<estado>&ms=<n>  → espera a `approved|rejected|deleted|request-done` y devuelve el estado
 *   GET /request?kind=personal_sign|permit|tx[&as=other] → lanza una solicitud a la wallet (no espera)
 *       permit = Permit ilimitado de USDT en BSC (as=other: en nombre de otra dirección)
 *       tx     = approve ilimitado de USDT en BSC (la wallet de prueba no tiene con qué pagarlo)
 *   GET /state                     → el estado tal cual
 *
 * Una firma devuelta se comprueba aquí (`request.signer` = la dirección que se recupera de ella).
 *
 * Nunca recibe ni guarda nada secreto: solo ve la dirección pública que la wallet expone.
 * Usa `@walletconnect/sign-client`, que ya llega con `@reown/walletkit`.
 *
 * Uso: node scripts/wc-test-dapp.mjs [puerto]   (por defecto 8765)
 */
import { Buffer } from 'node:buffer'
import http from 'node:http'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { SignClient } = require('@walletconnect/sign-client')
const { recoverMessageAddress, recoverTypedDataAddress } = require('viem')
// El mismo proyecto que la app (wallet/walletconnect/config.ts); es público
const WC_PROJECT_ID = '32493a41435df217698ceaaf24fedefa'

const PORT = Number(process.argv[2] ?? 8765)
const TEST_MESSAGE = 'QvaPay E2E: no firmar'
const OTHER_ADDRESS = '0x000000000000000000000000000000000000dEaD'

let client = null
let state = { status: 'idle' }
const waiters = new Set()
const update = (patch) => {
	state = { ...state, ...patch }
	for (const check of [...waiters]) check()
}

const reached = (target) =>
	target === 'request-done' ? state.request && state.request.status !== 'pending'
		: target === 'deleted' ? state.deleted === true
			: state.status === target

const newConnection = async () => {
	// Un cliente por conexión, con almacén propio: nada de una prueba llega a la siguiente
	client = await SignClient.init({
		projectId: WC_PROJECT_ID,
		logger: 'silent',
		customStoragePrefix: `qp-e2e-${Date.now()}`,
		metadata: { name: 'QvaPay E2E', description: 'dApp de prueba', url: 'https://example.org', icons: [] },
	})
	state = { status: 'waiting' }
	const { uri, approval } = await client.connect({
		// Optimism y eth_sign van a propósito: la wallet no debe conceder ninguno de los dos
		optionalNamespaces: { eip155: { chains: ['eip155:1', 'eip155:56', 'eip155:10'], methods: ['personal_sign', 'eth_signTypedData_v4', 'eth_sendTransaction', 'eth_sign'], events: ['chainChanged', 'accountsChanged'] } },
	})
	const mine = client
	mine.on('session_delete', () => { if (client === mine) update({ deleted: true }) })
	approval()
		.then(session => { if (client === mine) update({ status: 'approved', topic: session.topic, namespaces: session.namespaces }) })
		.catch(err => { if (client === mine) update({ status: 'rejected', error: { code: err?.code ?? null, message: String(err?.message ?? err) } }) })
	return uri
}

const USDT_BSC = '0x55d398326f99059fF775485246999027B3197955'
const SPENDER = '0x1111111254EEB25477B68fb85Ed929f73A960582'
const MAX_UINT = (2n ** 256n - 1n).toString()

/** Un Permit (EIP-2612) ilimitado, con la forma exacta del estándar. */
const permitOf = (owner) => ({
	types: {
		EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }],
		Permit: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' }],
	},
	primaryType: 'Permit',
	domain: { name: 'Tether USD', version: '1', chainId: 56, verifyingContract: USDT_BSC },
	message: { owner, spender: SPENDER, value: MAX_UINT, nonce: '0', deadline: '1900000000' },
})

const sendRequest = (query) => {
	if (state.status !== 'approved') throw new Error('sin sesión aprobada')
	const account = state.namespaces.eip155.accounts[0].split(':')[2]
	const signer = query.get('as') === 'other' ? OTHER_ADDRESS : account
	const kind = query.get('kind') ?? 'personal_sign'
	const settle = (promise, recover) => promise
		// Quién firmó se recupera aquí, con viem: la wallet no puede «decir» que firmó
		.then(async result => update({ request: { status: 'result', result, signer: recover ? await recover(result).catch(() => null) : null, account } }))
		.catch(err => update({ request: { status: 'error', code: err?.code ?? null, message: String(err?.message ?? err) } }))
	const ask = (method, params) => client.request({ topic: state.topic, chainId: 'eip155:56', request: { method, params } })
	update({ request: { status: 'pending' } })

	if (kind === 'permit') {
		// La dirección que firma es siempre la de la sesión; `as=other` cambia a quién se le quita el permiso
		const typed = permitOf(signer)
		return settle(ask('eth_signTypedData_v4', [account, JSON.stringify(typed)]), signature => recoverTypedDataAddress({ ...typed, signature }))
	}
	if (kind === 'tx') {
		// approve(SPENDER, ilimitado)
		const data = `0x095ea7b3${SPENDER.slice(2).toLowerCase().padStart(64, '0')}${'f'.repeat(64)}`
		return settle(ask('eth_sendTransaction', [{ from: account, to: USDT_BSC, data, value: '0x0', gas: '0x1', nonce: '0x0' }]), null)
	}
	const hex = `0x${Buffer.from(TEST_MESSAGE, 'utf8').toString('hex')}`
	return settle(ask('personal_sign', [hex, signer]), signature => recoverMessageAddress({ message: TEST_MESSAGE, signature }))
}

const send = (res, code, body) => {
	res.writeHead(code, { 'content-type': 'application/json' })
	res.end(JSON.stringify(body))
}

http.createServer(async (req, res) => {
	const url = new URL(req.url, `http://localhost:${PORT}`)
	try {
		if (url.pathname === '/new') return send(res, 200, { uri: await newConnection() })
		if (url.pathname === '/state') return send(res, 200, state)
		if (url.pathname === '/request') { sendRequest(url.searchParams); return send(res, 200, { ok: true }) }
		if (url.pathname === '/wait') {
			const target = url.searchParams.get('for')
			const ms = Math.min(Number(url.searchParams.get('ms') ?? 20000), 60000)
			if (reached(target)) return send(res, 200, { reached: true, state })
			const done = (ok) => { clearTimeout(timer); waiters.delete(check); send(res, 200, { reached: ok, state }) }
			const check = () => { if (reached(target)) done(true) }
			const timer = setTimeout(() => done(false), ms)
			waiters.add(check)
			return
		}
		send(res, 404, { error: 'ruta desconocida' })
	} catch (err) {
		send(res, 500, { error: String(err?.message ?? err) })
	}
}).listen(PORT, '127.0.0.1', () => console.log(`dApp de prueba en http://127.0.0.1:${PORT}`))
