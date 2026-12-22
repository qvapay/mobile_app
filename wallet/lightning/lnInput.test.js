/**
 * @jest-environment node
 */
import { bolt11AmountSat, parseLightningInput } from './lnInput'

// Facturas reales de los ejemplos de BOLT11 (mainnet)
const NO_AMOUNT = 'lnbc1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpl2pkx2ctnv5sxxmmwwd5kgetjypeh2ursdae8g6twvus8g6rfwvs8qun0dfjkxaq8rkx3yf5tcsyz3d73gafnh3cax9rn449d9p5uxz9ezhhypd0elx87sjle52x86fux2ypatgddc6k63n7erqz25le42c4u4ecky03ylcqca784w'
const MICRO = 'lnbc2500u1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpuaztrnwngzn3kdzw5hydlzf03qdgm2hdq27cqv3agm2awhz5se903vruatfhq77w3ls4evs3ch9zw97j25emudupq63nyw24cg27h2rspfj9srp'
const LNURL = 'LNURL1DP68GURN8GHJ7UM9WFMXJCM99E3K7MF0V9CXJ0M385EKVCENXC6R2C35XVUKXEFCV5MKVV34X5EKZD3EV56NYD3HXQURZEPEXEJXXEPNXSCRVWFNV9NXZCN9XQ6XYEFHVGCXXCMYXYMNSERXFQ5FNS'

describe('bolt11AmountSat', () => {
	test('sin importe = null', () => { expect(bolt11AmountSat(NO_AMOUNT)).toBeNull() })
	test('2500u = 250.000 sats', () => { expect(bolt11AmountSat(MICRO)).toBe(250000) })
	test('multiplicadores', () => {
		expect(bolt11AmountSat('lnbc1m1qqqq')).toBe(100000)
		expect(bolt11AmountSat('lnbc10n1qqqq')).toBe(1)
		expect(bolt11AmountSat('lnbc1n1qqqq')).toBeNull()
		expect(bolt11AmountSat('lnbc20000p1qqqq')).toBe(2)
		expect(bolt11AmountSat('lnbc1qqqq')).toBeNull()
		expect(bolt11AmountSat('lnbc21qqqq')).toBe(200000000)
	})
	test('testnet o basura = null', () => {
		expect(bolt11AmountSat('lntb2500u1qqqq')).toBeNull()
		expect(bolt11AmountSat('hola')).toBeNull()
	})
})

describe('parseLightningInput', () => {
	test('factura, con o sin esquema, en minúsculas', () => {
		expect(parseLightningInput(MICRO)).toEqual({ kind: 'bolt11', value: MICRO, amountSat: 250000 })
		expect(parseLightningInput(`lightning:${MICRO.toUpperCase()}`)).toEqual({ kind: 'bolt11', value: MICRO, amountSat: 250000 })
	})

	test('LNURL', () => {
		expect(parseLightningInput(LNURL)).toEqual({ kind: 'lnurl', value: LNURL.toLowerCase(), amountSat: null })
	})

	test('Lightning Address: escrita vale sin esquema; escaneada lo exige', () => {
		expect(parseLightningInput('Satoshi@QvPay.me')).toEqual({ kind: 'lnaddress', value: 'satoshi@qvpay.me', amountSat: null })
		expect(parseLightningInput('satoshi@qvpay.me', { source: 'scan' })).toBeNull()
		expect(parseLightningInput('lightning:satoshi@qvpay.me', { source: 'scan' })).toEqual({ kind: 'lnaddress', value: 'satoshi@qvpay.me', amountSat: null })
	})

	test('QR unificado BIP-21 con lightning=', () => {
		expect(parseLightningInput(`bitcoin:bc1qxyz?amount=0.001&lightning=${MICRO}`, { source: 'scan' })).toEqual({ kind: 'bolt11', value: MICRO, amountSat: 250000 })
		expect(parseLightningInput('bitcoin:bc1qxyz?amount=0.001', { source: 'scan' })).toBeNull()
	})

	test('lo que no es Lightning = null', () => {
		expect(parseLightningInput('')).toBeNull()
		expect(parseLightningInput('   ')).toBeNull()
		expect(parseLightningInput(null)).toBeNull()
		expect(parseLightningInput('0x742d35Cc6634C0532925a3b844Bc454e4438f44e')).toBeNull()
		expect(parseLightningInput('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toBeNull()
	})
})
