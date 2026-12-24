/**
 * QR de pago on-chain: dirección, red, token e importe.
 * @jest-environment node
 */
import { eip681Units, matchUriAssets, parsePaymentUri } from './paymentUri'

const TRON = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7'
const TRON_USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
const EVM = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const ETH_USDT = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
const BSC_USDT = '0x55d398326f99059fF775485246999027B3197955'
const BTC = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
const SOL = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const SOL_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const STX = 'SP14CTSJZNKZ7YTR6C84368J2QXRW8RC20GSQ8KS2'

const ANY = { kind: 'any' }
const NATIVE = { kind: 'native' }

describe('parsePaymentUri', () => {
	test('direcciones a secas de cada red, sin red, token ni importe', () => {
		expect(parsePaymentUri(TRON)).toEqual({ family: 'tron', address: TRON, chainId: null, asset: ANY, amount: null })
		expect(parsePaymentUri(EVM)).toMatchObject({ family: 'evm', address: EVM, asset: ANY })
		expect(parsePaymentUri(BTC)).toMatchObject({ family: 'btc', address: BTC })
		expect(parsePaymentUri(SOL)).toMatchObject({ family: 'solana', address: SOL })
		expect(parsePaymentUri(STX)).toMatchObject({ family: 'stacks', address: STX })
		expect(parsePaymentUri(`  ${TRON}\n`)).toMatchObject({ address: TRON })
	})

	test('lo que no es una dirección', () => {
		for (const raw of ['', 'hola', 'alguien@qvpay.me', 'https://www.qvapay.com/pay/abc', '0x123', null, 42]) {
			expect(parsePaymentUri(raw)).toBeNull()
		}
	})

	test('BIP-21: importe en BTC, también en MAYÚSCULAS y con Lightning al lado', () => {
		expect(parsePaymentUri(`bitcoin:${BTC}?amount=0.001&label=Cafe`)).toEqual({ family: 'btc', address: BTC, chainId: null, asset: NATIVE, amount: { kind: 'decimal', value: '0.001' } })
		expect(parsePaymentUri(`BITCOIN:${BTC.toUpperCase()}?AMOUNT=0.5`)).toMatchObject({ address: BTC, amount: { kind: 'decimal', value: '0.5' } })
		expect(parsePaymentUri(`bitcoin:${BTC}?amount=0.001&lightning=lnbc1xyz`)).toMatchObject({ address: BTC, amount: { value: '0.001' } })
	})

	test('un importe raro, a cero o repetido se descarta (la dirección se queda)', () => {
		for (const amount of ['abc', '0', '0.000', '-1', '1,5', '1e3']) {
			expect(parsePaymentUri(`bitcoin:${BTC}?amount=${amount}`)).toMatchObject({ address: BTC, amount: null })
		}
		expect(parsePaymentUri(`bitcoin:${BTC}?amount=1&amount=2`)).toMatchObject({ amount: null })
	})

	test('EIP-681: nativo con red y valor en wei (también en notación científica)', () => {
		expect(parsePaymentUri(`ethereum:${EVM}@56?value=2.5e18`)).toEqual({ family: 'evm', address: EVM, chainId: 56, asset: NATIVE, amount: { kind: 'units', value: 2_500_000_000_000_000_000n } })
		expect(parsePaymentUri(`ethereum:pay-${EVM}@1?value=1000`)).toMatchObject({ chainId: 1, amount: { kind: 'units', value: 1000n } })
		expect(parsePaymentUri(`ethereum:${EVM}@8453`)).toMatchObject({ chainId: 8453, asset: ANY, amount: null })
	})

	test('EIP-681 transfer: el destino es `address`, el contrato es el token', () => {
		expect(parsePaymentUri(`ethereum:${BSC_USDT}@56/transfer?address=${EVM}&uint256=1.5e18`)).toEqual({
			family: 'evm', address: EVM, chainId: 56, asset: { kind: 'token', contract: BSC_USDT }, amount: { kind: 'units', value: 1_500_000_000_000_000_000n },
		})
	})

	test('EIP-681: nunca el contrato como destino', () => {
		// otra función que no es pagar
		expect(parsePaymentUri(`ethereum:${ETH_USDT}@1/approve?address=${EVM}&uint256=1`)).toBeNull()
		// transfer sin destino
		expect(parsePaymentUri(`ethereum:${ETH_USDT}@1/transfer?uint256=1`)).toBeNull()
		expect(parsePaymentUri(`ethereum:${ETH_USDT}/transfer?address=nope`)).toBeNull()
	})

	test('ethereum: con token= y amount= en decimal (fuera de EIP-681)', () => {
		expect(parsePaymentUri(`ethereum:${EVM}?token=${ETH_USDT}&amount=10`)).toMatchObject({ asset: { kind: 'token', contract: ETH_USDT }, amount: { kind: 'decimal', value: '10' } })
		expect(parsePaymentUri(`ethereum:${EVM}?amount=0.2`)).toMatchObject({ asset: NATIVE, amount: { kind: 'decimal', value: '0.2' } })
		// un token que no es un contrato, o que choca con `value`: solo la dirección
		expect(parsePaymentUri(`ethereum:${EVM}?token=USDT&amount=10`)).toMatchObject({ asset: ANY, amount: null })
		expect(parsePaymentUri(`ethereum:${EVM}?token=${ETH_USDT}&value=1`)).toMatchObject({ asset: ANY, amount: null })
	})

	test('Solana Pay: importe en unidades del token; sin spl-token es SOL', () => {
		expect(parsePaymentUri(`solana:${SOL}?amount=1.5&spl-token=${SOL_USDC}&label=Tienda`)).toMatchObject({ family: 'solana', asset: { kind: 'token', contract: SOL_USDC }, amount: { kind: 'decimal', value: '1.5' } })
		expect(parsePaymentUri(`solana:${SOL}?amount=0.01`)).toMatchObject({ asset: NATIVE, amount: { value: '0.01' } })
		expect(parsePaymentUri(`solana:${SOL}`)).toMatchObject({ asset: ANY, amount: null })
		expect(parsePaymentUri(`solana:${SOL}?amount=1&spl-token=nope`)).toMatchObject({ asset: ANY, amount: null })
	})

	test('tron: con token= de contrato, o importe en TRX', () => {
		expect(parsePaymentUri(`tron:${TRON}?amount=25&token=${TRON_USDT}`)).toMatchObject({ family: 'tron', asset: { kind: 'token', contract: TRON_USDT }, amount: { value: '25' } })
		expect(parsePaymentUri(`tron:${TRON}?amount=3`)).toMatchObject({ asset: NATIVE, amount: { value: '3' } })
		expect(parsePaymentUri(`tron:${TRON}?token=USDT&amount=3`)).toMatchObject({ asset: ANY, amount: null })
	})

	test('los parámetros de un esquema que no es el de la dirección no se leen', () => {
		expect(parsePaymentUri(`solana:${TRON}?amount=3`)).toMatchObject({ family: 'tron', asset: ANY, amount: null })
		expect(parsePaymentUri(`ethereum:${TRON}`)).toBeNull()
	})
})

describe('eip681Units', () => {
	test.each([
		['1000', 1000n], ['2.014e18', 2_014_000_000_000_000_000n], ['1e0', 1n], ['+5', 5n], ['1.50e2', 150n],
	])('%s', (text, units) => { expect(eip681Units(text)).toBe(units) })
	test.each(['', '0', '1.5', '1.25e1', '-1', 'abc', '1e', null, undefined])('%s no es un entero positivo', text => {
		expect(eip681Units(text)).toBeNull()
	})
})

describe('matchUriAssets', () => {
	const assets = [
		{ id: 'tron:native', kind: 'tron', chainKey: 'tron', contract: null, decimals: 6 },
		{ id: `tron:${TRON_USDT}`, kind: 'tron', chainKey: 'tron', contract: TRON_USDT, decimals: 6 },
		{ id: 'ethereum:native', kind: 'evm', chainKey: 'ethereum', contract: null, decimals: 18 },
		{ id: `ethereum:${ETH_USDT}`, kind: 'evm', chainKey: 'ethereum', contract: ETH_USDT, decimals: 6 },
		{ id: 'bsc:native', kind: 'evm', chainKey: 'bsc', contract: null, decimals: 18 },
		{ id: `bsc:${BSC_USDT}`, kind: 'evm', chainKey: 'bsc', contract: BSC_USDT, decimals: 18 },
		{ id: 'bitcoin:native', kind: 'btc', chainKey: 'bitcoin', contract: null, decimals: 8 },
		{ id: 'solana:native', kind: 'solana', chainKey: 'solana', contract: null, decimals: 9 },
		{ id: `solana:${SOL_USDC}`, kind: 'solana', chainKey: 'solana', contract: SOL_USDC, decimals: 6 },
	]
	const chainIdOf = chainKey => ({ ethereum: 1, bsc: 56 })[chainKey]
	const match = raw => matchUriAssets(parsePaymentUri(raw), assets, chainIdOf)

	test('una dirección a secas: todos los activos de su red', () => {
		expect(match(TRON)).toEqual({ ok: true, assetIds: ['tron:native', `tron:${TRON_USDT}`], amount: null })
		expect(match(EVM).assetIds).toEqual(['ethereum:native', `ethereum:${ETH_USDT}`, 'bsc:native', `bsc:${BSC_USDT}`])
		expect(match(BTC)).toEqual({ ok: true, assetIds: ['bitcoin:native'], amount: null })
	})

	test('la red del QR (`@chainId`) acota los EVM', () => {
		expect(match(`ethereum:${EVM}@56`).assetIds).toEqual(['bsc:native', `bsc:${BSC_USDT}`])
		expect(match(`ethereum:${EVM}@8453`)).toEqual({ ok: false, reason: 'network' })
	})

	test('el token por contrato (sin distinguir mayúsculas en EVM) y su importe con sus decimales', () => {
		expect(match(`ethereum:${BSC_USDT.toLowerCase()}@56/transfer?address=${EVM}&uint256=1.5e18`)).toEqual({ ok: true, assetIds: [`bsc:${BSC_USDT}`], amount: '1.5' })
		expect(match(`ethereum:${ETH_USDT}@1/transfer?address=${EVM}&uint256=2500000`)).toEqual({ ok: true, assetIds: [`ethereum:${ETH_USDT}`], amount: '2.5' })
		expect(match(`solana:${SOL}?amount=1.5&spl-token=${SOL_USDC}`)).toEqual({ ok: true, assetIds: [`solana:${SOL_USDC}`], amount: '1.5' })
		expect(match(`tron:${TRON}?amount=25&token=${TRON_USDT}`)).toEqual({ ok: true, assetIds: [`tron:${TRON_USDT}`], amount: '25' })
	})

	test('el nativo, con el importe en wei de cualquier red EVM (todas con 18 decimales)', () => {
		expect(match(`ethereum:${EVM}?value=1e17`)).toEqual({ ok: true, assetIds: ['ethereum:native', 'bsc:native'], amount: '0.1' })
		expect(match(`bitcoin:${BTC}?amount=0.001`)).toEqual({ ok: true, assetIds: ['bitcoin:native'], amount: '0.001' })
	})

	test('un token que la wallet no tiene, o una red que no tiene', () => {
		expect(match(`tron:${TRON}?amount=1&token=TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj`)).toEqual({ ok: false, reason: 'token' })
		expect(match(STX)).toEqual({ ok: false, reason: 'network' })
	})

	test('un importe con más decimales de los que admite el activo no se propone', () => {
		expect(match(`solana:${SOL}?amount=1.1234567&spl-token=${SOL_USDC}`)).toEqual({ ok: true, assetIds: [`solana:${SOL_USDC}`], amount: null })
		expect(match(`tron:${TRON}?amount=1.1234567`)).toEqual({ ok: true, assetIds: ['tron:native'], amount: null })
	})
})
