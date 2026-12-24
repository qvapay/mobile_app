/**
 * El «QR inteligente»: qué hace el escáner con cada QR.
 * @jest-environment node
 */
import { decideScan } from './scanDecision'

// Factura de los ejemplos de BOLT11 (mainnet, 2.500 µBTC)
const INVOICE = 'lnbc2500u1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpuaztrnwngzn3kdzw5hydlzf03qdgm2hdq27cqv3agm2awhz5se903vruatfhq77w3ls4evs3ch9zw97j25emudupq63nyw24cg27h2rspfj9srp'
const TRON = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7'
const TRON_USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
const EVM = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const BSC_USDT = '0x55d398326f99059fF775485246999027B3197955'
const BTC = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
const STX = 'SP14CTSJZNKZ7YTR6C84368J2QXRW8RC20GSQ8KS2'
const WC = `wc:${'a'.repeat(64)}@2?relay-protocol=irn&symKey=${'b'.repeat(64)}`

const ASSETS = [
	{ id: 'tron:native', kind: 'tron', chainKey: 'tron', contract: null, decimals: 6, chainName: 'TRON' },
	{ id: `tron:${TRON_USDT}`, kind: 'tron', chainKey: 'tron', contract: TRON_USDT, decimals: 6, chainName: 'TRON' },
	{ id: 'ethereum:native', kind: 'evm', chainKey: 'ethereum', contract: null, decimals: 18, chainName: 'Ethereum' },
	{ id: 'bsc:native', kind: 'evm', chainKey: 'bsc', contract: null, decimals: 18, chainName: 'BNB Smart Chain' },
	{ id: `bsc:${BSC_USDT}`, kind: 'evm', chainKey: 'bsc', contract: BSC_USDT, decimals: 18, chainName: 'BNB Smart Chain' },
	{ id: 'bitcoin:native', kind: 'btc', chainKey: 'bitcoin', contract: null, decimals: 8, chainName: 'Bitcoin' },
]

const ctx = (over = {}) => ({
	returnTo: null,
	assetId: null,
	account: false,
	hasWallet: true,
	lightningAddress: false,
	lightningEnabled: false,
	assets: ASSETS,
	chainIdOf: chainKey => ({ ethereum: 1, bsc: 56 })[chainKey],
	...over,
})

describe('desde la cabecera', () => {
	test('WalletConnect: empareja; un enlace sin nada que emparejar se ignora', () => {
		expect(decideScan(WC, ctx())).toEqual({ kind: 'walletconnect', uri: WC })
		expect(decideScan('qvapay://wc?requestId=1&sessionTopic=' + 'c'.repeat(64), ctx())).toEqual({ kind: 'ignore' })
		// también con sesión
		expect(decideScan(WC, ctx({ account: true }))).toEqual({ kind: 'walletconnect', uri: WC })
	})

	test('una dirección de TRON abre Enviar con TRX y USDT para elegir', () => {
		expect(decideScan(TRON, ctx())).toEqual({ kind: 'send', params: { assetIds: ['tron:native', `tron:${TRON_USDT}`], address: TRON } })
	})

	test('una dirección EVM: todas sus redes; con `@chainId`, solo esa', () => {
		expect(decideScan(EVM, ctx()).params.assetIds).toEqual(['ethereum:native', 'bsc:native', `bsc:${BSC_USDT}`])
		expect(decideScan(`ethereum:${EVM}@56`, ctx()).params.assetIds).toEqual(['bsc:native', `bsc:${BSC_USDT}`])
	})

	test('cuando solo encaja un activo, ya va elegido y con el importe del QR', () => {
		expect(decideScan(`ethereum:${BSC_USDT}@56/transfer?address=${EVM}&uint256=2e18`, ctx())).toEqual({ kind: 'send', params: { assetId: `bsc:${BSC_USDT}`, address: EVM, amount: '2' } })
		expect(decideScan(`bitcoin:${BTC}?amount=0.0005`, ctx())).toEqual({ kind: 'send', params: { assetId: 'bitcoin:native', address: BTC, amount: '0.0005' } })
		expect(decideScan(`tron:${TRON}?amount=10&token=${TRON_USDT}`, ctx())).toEqual({ kind: 'send', params: { assetId: `tron:${TRON_USDT}`, address: TRON, amount: '10' } })
	})

	test('una red o un token que la wallet no tiene', () => {
		expect(decideScan(STX, ctx())).toEqual({ kind: 'error', key: 'networkMissing' })
		expect(decideScan(`ethereum:${EVM}@8453`, ctx())).toEqual({ kind: 'error', key: 'networkMissing' })
		expect(decideScan(`tron:${TRON}?token=TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj`, ctx())).toEqual({ kind: 'error', key: 'tokenMissing' })
	})

	test('sin wallet, una dirección no lleva a ningún sitio', () => {
		expect(decideScan(TRON, ctx({ hasWallet: false }))).toEqual({ kind: 'error', key: 'noWallet' })
		expect(decideScan(TRON, ctx({ hasWallet: false, account: true }))).toEqual({ kind: 'error', key: 'noWallet' })
	})

	test('Lightning: se paga desde la wallet si tiene dirección', () => {
		expect(decideScan(INVOICE, ctx({ lightningAddress: true }))).toEqual({ kind: 'lightning', input: INVOICE })
		expect(decideScan(`lightning:${INVOICE.toUpperCase()}`, ctx({ lightningAddress: true }))).toEqual({ kind: 'lightning', input: INVOICE })
		expect(decideScan('lightning:alguien@qvpay.me', ctx({ lightningAddress: true }))).toEqual({ kind: 'lightning', input: 'alguien@qvpay.me' })
	})

	test('Lightning sin dirección: actívala, o no existe; un QR unificado se paga on-chain', () => {
		expect(decideScan(INVOICE, ctx({ lightningEnabled: true }))).toEqual({ kind: 'error', key: 'lightningInactive' })
		expect(decideScan(INVOICE, ctx())).toEqual({ kind: 'error', key: 'lightningUnavailable' })
		expect(decideScan(`bitcoin:${BTC}?amount=0.001&lightning=${INVOICE}`, ctx())).toEqual({ kind: 'send', params: { assetId: 'bitcoin:native', address: BTC, amount: '0.001' } })
		// con dirección Lightning gana Lightning
		expect(decideScan(`bitcoin:${BTC}?amount=0.001&lightning=${INVOICE}`, ctx({ lightningAddress: true }))).toEqual({ kind: 'lightning', input: INVOICE })
	})

	test('con sesión, una factura va por la cuenta (se paga desde el saldo)', () => {
		expect(decideScan(INVOICE, ctx({ account: true, lightningAddress: true }))).toEqual({ kind: 'account' })
	})

	test('un correo no es un pago; lo desconocido avisa sin sesión y va a la cuenta con ella', () => {
		expect(decideScan('alguien@qvpay.me', ctx({ lightningAddress: true }))).toEqual({ kind: 'error', key: 'notRecognized' })
		expect(decideScan('https://www.qvapay.com/payme/alguien', ctx())).toEqual({ kind: 'error', key: 'notRecognized' })
		expect(decideScan('https://www.qvapay.com/payme/alguien', ctx({ account: true }))).toEqual({ kind: 'account' })
		expect(decideScan('', ctx())).toEqual({ kind: 'error', key: 'notRecognized' })
		expect(decideScan(undefined, ctx())).toEqual({ kind: 'error', key: 'notRecognized' })
	})
})

describe('desde Enviar de un activo', () => {
	const fromTrx = over => ctx({ returnTo: 'WalletSend', assetId: 'tron:native', ...over })

	test('una dirección de su red vuelve a Enviar, con el importe si es de ese activo', () => {
		expect(decideScan(TRON, fromTrx())).toEqual({ kind: 'send', params: { assetId: 'tron:native', address: TRON } })
		expect(decideScan(`tron:${TRON}?amount=5`, fromTrx())).toEqual({ kind: 'send', params: { assetId: 'tron:native', address: TRON, amount: '5' } })
		// pide USDT y se está enviando TRX: vale la dirección, no el importe
		expect(decideScan(`tron:${TRON}?amount=5&token=${TRON_USDT}`, fromTrx())).toEqual({ kind: 'send', params: { assetId: 'tron:native', address: TRON } })
	})

	test('una dirección de otra red, o de otra red EVM por `@chainId`, avisa con el nombre de la red', () => {
		expect(decideScan(EVM, fromTrx())).toEqual({ kind: 'error', key: 'otherNetwork', network: 'TRON' })
		expect(decideScan(`ethereum:${EVM}@1`, ctx({ returnTo: 'WalletSend', assetId: 'bsc:native' }))).toEqual({ kind: 'error', key: 'otherNetwork', network: 'BNB Smart Chain' })
	})

	test('lo que no es una dirección, ni siquiera una factura o WalletConnect', () => {
		expect(decideScan(INVOICE, fromTrx({ lightningAddress: true }))).toEqual({ kind: 'error', key: 'notAnAddress' })
		expect(decideScan(WC, fromTrx())).toEqual({ kind: 'error', key: 'notAnAddress' })
	})

	test('el QR unificado da su dirección on-chain', () => {
		expect(decideScan(`bitcoin:${BTC}?lightning=${INVOICE}`, ctx({ returnTo: 'WalletSend', assetId: 'bitcoin:native' }))).toEqual({ kind: 'send', params: { assetId: 'bitcoin:native', address: BTC } })
	})
})

describe('desde Pagar de Lightning', () => {
	const fromLn = ctx({ returnTo: 'WalletLightningSend' })
	test('solo un destino Lightning', () => {
		expect(decideScan(INVOICE, fromLn)).toEqual({ kind: 'lightning', input: INVOICE })
		expect(decideScan(`bitcoin:${BTC}?lightning=${INVOICE}`, fromLn)).toEqual({ kind: 'lightning', input: INVOICE })
		expect(decideScan(TRON, fromLn)).toEqual({ kind: 'error', key: 'notLightning' })
	})
})
