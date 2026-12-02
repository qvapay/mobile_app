/**
 * Pure-logic unit tests for the legacy helpers grab-bag — run in the node
 * environment to avoid the React Native jest preset's bundled jest 29
 * packages (which clash with jest 30 in devDeps).
 * @jest-environment node
 */
jest.mock('sonner-native', () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock('@react-native-clipboard/clipboard', () => ({ setString: jest.fn() }))
jest.mock('react-native-haptic-feedback', () => ({ trigger: jest.fn() }))

import {
	timeSince,
	reduceString,
	getShortDateTime,
	parseQRData,
	parseAddressQR,
	isValidQRData,
	filterCoins,
	truncateWalletAddress,
	adjustNumber,
	timeAgo,
	p2pTypeText,
	shuffleArray,
	statusText,
	copyTextToClipboard,
	getFirstChunk,
	getTypeText,
	getTypeColor,
	reduceStringInside,
	formatCryptoAmount,
	detectCopyableText,
	tinyfiNumber,
	formatMoney,
} from './helpers'
import { toast } from 'sonner-native'
import Clipboard from '@react-native-clipboard/clipboard'
import ReactNativeHapticFeedback from 'react-native-haptic-feedback'

const NOW = new Date('2026-07-07T12:00:00.000Z')
const secondsAgo = (s) => new Date(NOW.getTime() - s * 1000)

beforeAll(() => { jest.useFakeTimers({ now: NOW }) })
afterAll(() => { jest.useRealTimers() })

describe('timeSince', () => {
	test('seconds, singular and plural', () => {
		expect(timeSince(secondsAgo(1))).toBe('1 segundo')
		expect(timeSince(secondsAgo(45))).toBe('45 segundos')
	})

	test('minutes and hours', () => {
		expect(timeSince(secondsAgo(60))).toBe('1 minuto')
		expect(timeSince(secondsAgo(15 * 60))).toBe('15 minutos')
		expect(timeSince(secondsAgo(3600))).toBe('1 hora')
		expect(timeSince(secondsAgo(5 * 3600))).toBe('5 horas')
	})

	test('anything over a day reports in days', () => {
		// i18n unificó "dia" (typo del viejo timeSince) con "día" (common.time.day)
		expect(timeSince(secondsAgo(2 * 86400))).toBe('2 días')
		expect(timeSince(secondsAgo(10 * 86400))).toBe('10 días')
	})
})

describe('timeAgo', () => {
	test('largest unit only, Spanish labels', () => {
		expect(timeAgo(secondsAgo(30))).toBe('30 segundos')
		expect(timeAgo(secondsAgo(90))).toBe('1 minuto')
		expect(timeAgo(secondsAgo(2 * 3600))).toBe('2 horas')
		expect(timeAgo(secondsAgo(3 * 86400))).toBe('3 días')
		expect(timeAgo(secondsAgo(60 * 86400))).toBe('2 meses')
		expect(timeAgo(secondsAgo(2 * 31536000))).toBe('2 años')
	})

	test('singular month and year', () => {
		expect(timeAgo(secondsAgo(35 * 86400))).toBe('1 mes')
		expect(timeAgo(secondsAgo(400 * 86400))).toBe('1 año')
	})
})

describe('reloj del teléfono desfasado (cambio de hora)', () => {
	const { noteServerDate, resetServerClock } = require('./helpers/serverClock')
	afterEach(() => resetServerClock())

	test('una fecha en el futuro del teléfono nunca da tiempos negativos', () => {
		expect(timeSince(secondsAgo(-3540))).toBe('0 segundos')
		expect(timeAgo(secondsAgo(-3540))).toBe('0 segundos')
	})

	test('con el teléfono una hora atrasado, «hace 5 minutos» sigue siendo 5 minutos', () => {
		// El servidor va una hora por delante del teléfono
		noteServerDate(new Date(NOW.getTime() + 3600_000).toUTCString(), NOW.getTime())
		// Una tx de hace 5 minutos según el servidor = 55 minutos en el futuro del teléfono
		const createdAt = new Date(NOW.getTime() + 3600_000 - 5 * 60_000)
		expect(timeSince(createdAt)).toBe('5 minutos')
		expect(timeAgo(createdAt)).toBe('5 minutos')
	})
})

describe('getShortDateTime', () => {
	test('formats as a short es-ES date-time', () => {
		const out = getShortDateTime('2026-07-07T10:30:00')
		expect(out).toMatch(/07\/07\/26/)
		expect(out).toMatch(/10:30/)
	})
})

describe('string helpers', () => {
	test('reduceString keeps the first N characters', () => {
		expect(reduceString('P2P_796a9e71-3d67-4a42-9dc2-02a5d069fa23', 12)).toBe('P2P_796a9e71')
		expect(reduceString('short')).toBe('short')
	})

	test('reduceStringInside keeps N characters on each side', () => {
		expect(reduceStringInside('TEvQ7WSPCbJCKVC7qLo29L6zGJb2VQBRVy', 4)).toBe('TEvQ...BRVy')
	})

	test('truncateWalletAddress middle-ellipsizes long addresses only', () => {
		const addr = 'TEvQ7WSPCbJCKVC7qLo29L6zGJb2VQBRVy'
		expect(truncateWalletAddress(addr, 4)).toBe('TEvQ...BRVy')
		expect(truncateWalletAddress('shortaddress')).toBe('shortaddress')
		// 28 chars exactly passes through untouched
		expect(truncateWalletAddress('a'.repeat(28))).toBe('a'.repeat(28))
	})

	test('getFirstChunk returns the first uuid segment, empty on invalid input', () => {
		expect(getFirstChunk('796a9e71-3d67-4a42-9dc2-02a5d069fa23')).toBe('796a9e71')
		expect(getFirstChunk('')).toBe('')
		expect(getFirstChunk(null)).toBe('')
		expect(getFirstChunk(42)).toBe('')
	})
})

describe('parseQRData', () => {
	test('direcciones on-chain sueltas o con esquema (wallet self-custody)', () => {
		expect(parseQRData('TWqvtpZkwfpbjujqJtzLsVx5bm79wFDJTg')).toEqual({ type: 'address', family: 'tron', address: 'TWqvtpZkwfpbjujqJtzLsVx5bm79wFDJTg' })
		expect(parseQRData('tron:TWqvtpZkwfpbjujqJtzLsVx5bm79wFDJTg')).toEqual({ type: 'address', family: 'tron', address: 'TWqvtpZkwfpbjujqJtzLsVx5bm79wFDJTg' })
		expect(parseQRData('ethereum:0x9858EfFD232B4033E47d90003D41EC34EcaEda94@56?value=1')).toEqual({ type: 'address', family: 'evm', address: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94' })
		expect(parseQRData('BC1QCR8TE4KR609GCAWUTMRZA0J4XV80JY8Z306FYU')).toEqual({ type: 'address', family: 'btc', address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu' })
		// BIP-21 sin lightning= (también en MAYÚSCULAS) y los otros tipos de BTC
		expect(parseQRData('bitcoin:bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu?amount=0.001&label=x')).toEqual({ type: 'address', family: 'btc', address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu' })
		expect(parseQRData('BITCOIN:BC1QCR8TE4KR609GCAWUTMRZA0J4XV80JY8Z306FYU?AMOUNT=0.001')).toEqual({ type: 'address', family: 'btc', address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu' })
		expect(parseQRData('bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297')).toEqual({ type: 'address', family: 'btc', address: 'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297' })
		expect(parseQRData('bitcoin:3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy')).toEqual({ type: 'address', family: 'btc', address: '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy' })
		expect(parseQRData('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toEqual({ type: 'address', family: 'btc', address: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa' })
		// Checksum roto: no es BTC
		expect(parseQRData('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb')?.family).not.toBe('btc')
		// Un base58 de 32 bytes que empieza por 1 o 3 sigue siendo Solana (no casa con el checksum de BTC)
		expect(parseQRData('13pqhNqi1DMYe5jVA48Sk7mpM4z7x1R6jpvtoBXc5cKC')).toEqual({ type: 'address', family: 'solana', address: '13pqhNqi1DMYe5jVA48Sk7mpM4z7x1R6jpvtoBXc5cKC' })
		expect(parseQRData('3FAUuwfqQT7ayXSE67BpXDdHBoqoMHHaWQpEgxSr7kLf')).toEqual({ type: 'address', family: 'solana', address: '3FAUuwfqQT7ayXSE67BpXDdHBoqoMHHaWQpEgxSr7kLf' })
		// Un bitcoin: con lightning= sigue siendo Lightning, no dirección
		expect(parseQRData('bitcoin:bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu?lightning=lnbc1pjxyz')?.type).toBe('lightning')
		expect(parseQRData('SPC5KHM41H6WHAST7MWWDD807YSPRQKJ69FSH54J')).toEqual({ type: 'address', family: 'stacks', address: 'SPC5KHM41H6WHAST7MWWDD807YSPRQKJ69FSH54J' })
		expect(parseQRData('HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk')).toEqual({ type: 'address', family: 'solana', address: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk' })
		// Solana Pay
		expect(parseQRData('solana:HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk?amount=1&spl-token=Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB')).toEqual({ type: 'address', family: 'solana', address: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk' })
		expect(parseQRData('TWqvtpZkwfpbjujqJtzLsVx5bm79wFDJT')).toBeNull()
		expect(parseQRData('0x1234')).toBeNull()
	})

	test('rejects non-strings and unrelated payloads', () => {
		expect(parseQRData(null)).toBeNull()
		expect(parseQRData(123)).toBeNull()
		expect(parseQRData('https://example.com/whatever')).toBeNull()
		expect(parseQRData('random text')).toBeNull()
	})

	test('merchant invoice links (https, www, dev hosts, custom scheme)', () => {
		const uuid = '796a9e71-3d67-4a42-9dc2-02a5d069fa23'
		expect(parseQRData(`https://qvapay.com/pay/${uuid}`)).toEqual({ type: 'pay', uuid })
		expect(parseQRData(`https://www.qvapay.com/pay/${uuid}/`)).toEqual({ type: 'pay', uuid })
		expect(parseQRData(`http://192.168.0.10:3000/pay/${uuid}`)).toEqual({ type: 'pay', uuid })
		expect(parseQRData(`http://localhost:3000/pay/${uuid}`)).toEqual({ type: 'pay', uuid })
		expect(parseQRData(`qvapay://pay/${uuid}`)).toEqual({ type: 'pay', uuid })
	})

	test('explicit username payme routes, with and without amount', () => {
		expect(parseQRData('https://qvapay.com/payme/username/erich'))
			.toEqual({ type: 'payme', username: 'erich' })
		expect(parseQRData('https://www.qvapay.com/payme/username/erich/25.50'))
			.toEqual({ type: 'payme', username: 'erich', amount: '25.50' })
	})

	test('explicit uuid payme routes', () => {
		const uuid = '796a9e71-3d67-4a42-9dc2-02a5d069fa23'
		expect(parseQRData(`https://qvapay.com/payme/uuid/${uuid}`))
			.toEqual({ type: 'payme', uuid })
		expect(parseQRData(`https://qvapay.com/payme/uuid/${uuid}/10`))
			.toEqual({ type: 'payme', uuid, amount: '10' })
	})

	test('untyped payme route auto-detects uuid vs username', () => {
		const uuid = '796a9e71-3d67-4a42-9dc2-02a5d069fa23'
		expect(parseQRData(`https://qvapay.com/payme/${uuid}`)).toEqual({ type: 'payme', uuid })
		expect(parseQRData('https://qvapay.com/payme/erich')).toEqual({ type: 'payme', username: 'erich' })
		expect(parseQRData('https://qvapay.com/payme/erich/5'))
			.toEqual({ type: 'payme', username: 'erich', amount: '5' })
	})

	test('strips query string and hash before matching', () => {
		expect(parseQRData('https://qvapay.com/payme/erich?utm_source=qr#top'))
			.toEqual({ type: 'payme', username: 'erich' })
	})
})

describe('parseLightningQR (via parseQRData)', () => {
	// Invoice real de estructura: lnbc + monto HRP + '1' + data bech32
	const zeroAmount = 'lnbc1pjluzsdpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypq'
	const withAmount = 'lnbc1500n1pjluzsdpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqf'

	test('bare BOLT11 invoice, case-insensitive', () => {
		expect(parseQRData(zeroAmount)).toEqual({ type: 'lightning', invoice: zeroAmount, amountSats: null })
		const upper = parseQRData(withAmount.toUpperCase())
		expect(upper.type).toBe('lightning')
		expect(upper.amountSats).toBe(150) // 1500n = 1500e-9 BTC = 150 sats
	})

	test('HRP amount multipliers (m/u/n)', () => {
		expect(parseQRData(`lnbc20m1${'q'.repeat(40)}`).amountSats).toBe(2000000)   // 20 mBTC
		expect(parseQRData(`lnbc250u1${'q'.repeat(40)}`).amountSats).toBe(25000)    // 250 uBTC
		expect(parseQRData(`lnbc1500n1${'q'.repeat(40)}`).amountSats).toBe(150)
	})

	test('lightning: prefix (with and without //, any case)', () => {
		expect(parseQRData(`lightning:${withAmount}`).type).toBe('lightning')
		expect(parseQRData(`LIGHTNING://${withAmount}`).type).toBe('lightning')
	})

	test('BIP-21 bitcoin: URI carrying lightning= param', () => {
		const uri = `bitcoin:bc1qxyzexampleaddr?amount=0.001&lightning=${withAmount}`
		expect(parseQRData(uri)).toEqual({ type: 'lightning', invoice: withAmount, amountSats: 150 })
	})

	// Desde Enviar de la wallet (Scan con returnTo) se pide la dirección on-chain
	// directamente: un QR unificado no debe acabar en el retiro Lightning
	// EIP-681 de token: la dirección de delante es el CONTRATO; el destino va en `address`.
	// Devolver el contrato haría enviar los tokens a su propio contrato (perdidos)
	test('EIP-681 /transfer da el destinatario, nunca el contrato del token', () => {
		const usdt = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
		const dest = '0x9858EfFD232B4033E47d90003D41EC34EcaEda94'
		expect(parseQRData(`ethereum:${usdt}@1/transfer?address=${dest}&uint256=1e6`)).toEqual({ type: 'address', family: 'evm', address: dest })
		expect(parseQRData(`ethereum:pay-${usdt}@56/transfer?uint256=5&address=${dest}`)).toEqual({ type: 'address', family: 'evm', address: dest })
		// Sin destino, o con otra función (approve), no hay dirección a la que enviar
		expect(parseQRData(`ethereum:${usdt}@1/transfer?uint256=1e6`)).toBeNull()
		expect(parseQRData(`ethereum:${usdt}/approve?address=${dest}&uint256=1`)).toBeNull()
		// Un pago nativo con pay- sigue dando su dirección
		expect(parseQRData(`ethereum:pay-${dest}@1?value=1e18`)).toEqual({ type: 'address', family: 'evm', address: dest })
	})

	test('parseAddressQR saca la dirección on-chain de un QR unificado', () => {
		expect(parseAddressQR(`bitcoin:bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu?amount=0.001&lightning=${withAmount}`)).toEqual({ type: 'address', family: 'btc', address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu' })
	})

	test('bitcoin: URI without lightning param is not a lightning intent', () => {
		expect(parseQRData('bitcoin:bc1qxyzexampleaddr?amount=0.001')).toBeNull()
	})

	test('LNURL-pay bech32', () => {
		const lnurl = `lnurl1${'d'.repeat(50)}`
		expect(parseQRData(lnurl)).toEqual({ type: 'lightning', invoice: lnurl, amountSats: null })
	})

	test('lightning address only with explicit lightning: prefix (bare emails never misfire)', () => {
		expect(parseQRData('lightning:erich@getalby.com'))
			.toEqual({ type: 'lightning', invoice: 'erich@getalby.com', amountSats: null })
		expect(parseQRData('erich@getalby.com')).toBeNull()
	})

	test('qvapay routes keep winning (regression)', () => {
		expect(parseQRData('https://qvapay.com/payme/erich').type).toBe('payme')
		expect(parseQRData('qvapay://pay/796a9e71-3d67-4a42-9dc2-02a5d069fa23').type).toBe('pay')
	})
})

describe('isValidQRData', () => {
	test('null is invalid', () => { expect(isValidQRData(null)).toBe(false) })

	test('legacy transactionUUID payloads are valid', () => {
		expect(isValidQRData({ transactionUUID: 'abc' })).toBe(true)
	})

	test('payme intents need BOTH username and amount', () => {
		expect(isValidQRData({ type: 'payme', username: 'erich', amount: '5' })).toBe(true)
		expect(isValidQRData({ type: 'payme', username: 'erich' })).toBe(false)
		expect(isValidQRData({ type: 'payme', uuid: 'x', amount: '5' })).toBe(false)
	})
})

describe('filterCoins', () => {
	const catalog = [
		{
			name: 'Bank',
			coins: [
				{ tick: 'BANK_IN', enabled_in: 1, enabled_out: 0, enabled_p2p: 1, min_in: '10', min_out: '20' },
				{ tick: 'BANK_OUT', enabled_in: 0, enabled_out: 1, enabled_p2p: 0, min_in: '5', min_out: '50' },
			],
		},
		{
			name: 'Criptomonedas',
			coins: [
				{ tick: 'BTC', enabled_in: 1, enabled_out: 1, enabled_p2p: 1, min_in: '100', min_out: '10' },
			],
		},
		// E-Wallet category intentionally missing to exercise the fallback
	]

	test('filters by enabled_in for IN mode and groups by category', () => {
		const { banks, cryptoCurrencies, eWallets } = filterCoins({ coins: catalog, in_out_p2p: 'IN' })
		expect(banks.map(c => c.tick)).toEqual(['BANK_IN'])
		expect(cryptoCurrencies.map(c => c.tick)).toEqual(['BTC'])
		expect(eWallets).toEqual([]) // missing category falls back to []
	})

	test('filters by enabled_out for OUT mode', () => {
		const { banks } = filterCoins({ coins: catalog, in_out_p2p: 'OUT' })
		expect(banks.map(c => c.tick)).toEqual(['BANK_OUT'])
	})

	test('filters by enabled_p2p for P2P mode', () => {
		const { banks } = filterCoins({ coins: catalog, in_out_p2p: 'P2P' })
		expect(banks.map(c => c.tick)).toEqual(['BANK_IN'])
	})

	test('unknown mode yields empty groups', () => {
		const { banks, cryptoCurrencies } = filterCoins({ coins: catalog, in_out_p2p: 'NOPE' })
		expect(banks).toEqual([])
		expect(cryptoCurrencies).toEqual([])
	})

	test('amount > 0 also drops coins whose min_in exceeds it (IN mode)', () => {
		const { banks, cryptoCurrencies } = filterCoins({ coins: catalog, in_out_p2p: 'IN', amount: 50 })
		expect(banks.map(c => c.tick)).toEqual(['BANK_IN']) // min_in 10 <= 50
		expect(cryptoCurrencies).toEqual([]) // BTC min_in 100 > 50
	})

	test('amount > 0 checks min_out in OUT mode', () => {
		const { banks, cryptoCurrencies } = filterCoins({ coins: catalog, in_out_p2p: 'OUT', amount: 30 })
		expect(banks).toEqual([]) // BANK_OUT min_out 50 > 30
		expect(cryptoCurrencies.map(c => c.tick)).toEqual(['BTC']) // min_out 10 <= 30
	})
})

describe('adjustNumber', () => {
	test('two decimals from 0.0001 upward', () => {
		expect(adjustNumber(12)).toBe('12.00')
		expect(adjustNumber(1)).toBe('1.00')
		expect(adjustNumber(0.5)).toBe('0.50')
		expect(adjustNumber('0.0001')).toBe('0.00')
	})

	test('exponential notation below 0.0001', () => {
		expect(adjustNumber(0.000015)).toBe('1.5e-5')
		expect(adjustNumber(0.00005)).toBe('5.0e-5')
	})

	test('null for exactly zero, passthrough for non-numeric', () => {
		expect(adjustNumber(0)).toBeNull()
		expect(adjustNumber('0')).toBeNull()
		expect(adjustNumber('abc')).toBe('abc')
	})
})

describe('P2P label helpers', () => {
	test('p2pTypeText translates buy/sell and passes through the rest', () => {
		expect(p2pTypeText('buy')).toBe('Compra')
		expect(p2pTypeText('sell')).toBe('Venta')
		expect(p2pTypeText('other')).toBe('other')
	})

	test('statusText translates known statuses and passes through the rest', () => {
		expect(statusText('open')).toBe('Abierta')
		expect(statusText('revision')).toBe('Revisión')
		expect(statusText('cancelled')).toBe('Cancelada')
		expect(statusText('closed')).toBe('Cerrada')
		expect(statusText('completed')).toBe('Completada')
		expect(statusText('processing')).toBe('Procesando')
		expect(statusText('pending')).toBe('Pendiente')
		expect(statusText('paid')).toBe('Pagada')
		expect(statusText('received')).toBe('Recibida')
		expect(statusText('weird')).toBe('weird')
	})

	test('getTypeText uppercases: buy → COMPRA, anything else → VENTA', () => {
		expect(getTypeText('buy')).toBe('COMPRA')
		expect(getTypeText('sell')).toBe('VENTA')
		expect(getTypeText(undefined)).toBe('VENTA')
	})

	test('getTypeColor maps buy → success, otherwise error', () => {
		const theme = { colors: { success: '#7BFFB1', error: '#DB253E' } }
		expect(getTypeColor('buy', theme)).toBe('#7BFFB1')
		expect(getTypeColor('sell', theme)).toBe('#DB253E')
	})
})

describe('shuffleArray', () => {
	test('returns the same array reference with the same elements', () => {
		const input = [1, 2, 3, 4, 5]
		const out = shuffleArray(input)
		expect(out).toBe(input)
		expect([...out].sort()).toEqual([1, 2, 3, 4, 5])
	})

	test('handles empty and single-element arrays', () => {
		expect(shuffleArray([])).toEqual([])
		expect(shuffleArray([1])).toEqual([1])
	})
})

describe('copyTextToClipboard', () => {
	test('copies, triggers haptic and shows the Spanish toast', () => {
		copyTextToClipboard('hola')
		expect(Clipboard.setString).toHaveBeenCalledWith('hola')
		expect(ReactNativeHapticFeedback.trigger).toHaveBeenCalledWith(
			'notificationSuccess',
			expect.objectContaining({ enableVibrateFallback: true })
		)
		expect(toast.success).toHaveBeenCalledWith('Copiado al portapapeles', { duration: 1500 })
	})

	test('a custom message replaces the generic toast instead of adding a second one', () => {
		toast.success.mockClear()
		ReactNativeHapticFeedback.trigger.mockClear()
		copyTextToClipboard('0xabc', { message: 'Hash copiado', description: 'detalle' })
		expect(Clipboard.setString).toHaveBeenCalledWith('0xabc')
		expect(ReactNativeHapticFeedback.trigger).toHaveBeenCalledTimes(1)
		expect(toast.success).toHaveBeenCalledTimes(1)
		expect(toast.success).toHaveBeenCalledWith('Hash copiado', { duration: 1500, description: 'detalle' })
	})
})

describe('formatCryptoAmount', () => {
	test('removes unnecessary trailing zeros keeping at least 2 decimals', () => {
		expect(formatCryptoAmount(0.00145, 8)).toBe('0.00145')
		expect(formatCryptoAmount(1.5, 8)).toBe('1.50')
		expect(formatCryptoAmount(5)).toBe('5.00')
		expect(formatCryptoAmount('0.10000000')).toBe('0.10')
		expect(formatCryptoAmount(0)).toBe('0.00')
	})

	test('returns "0" for non-numeric input', () => {
		expect(formatCryptoAmount('abc')).toBe('0')
		expect(formatCryptoAmount(undefined)).toBe('0')
	})
})

describe('detectCopyableText', () => {
	test('empty / non-string input yields an empty array', () => {
		expect(detectCopyableText('')).toEqual([])
		expect(detectCopyableText(null)).toEqual([])
		expect(detectCopyableText(42)).toEqual([])
		expect(detectCopyableText('sin nada copiable aqui')).toEqual([])
	})

	test('detects emails', () => {
		const out = detectCopyableText('escribe a soporte@qvapay.com por ayuda')
		expect(out).toHaveLength(1)
		expect(out[0]).toMatchObject({ type: 'email', value: 'soporte@qvapay.com' })
	})

	test('detects card numbers with spaces or dashes', () => {
		const out = detectCopyableText('tarjeta 1234 5678 9012 3456 lista')
		expect(out.some(m => m.type === 'card' && m.value === '1234 5678 9012 3456')).toBe(true)
	})

	test('detects phone numbers', () => {
		const out = detectCopyableText('llama al +53 5555 1234')
		expect(out.some(m => m.type === 'phone')).toBe(true)
	})

	test('overlapping matches keep the earlier/longer one (email wins over its digits)', () => {
		const out = detectCopyableText('user123@mail.com')
		expect(out).toHaveLength(1)
		expect(out[0].type).toBe('email')
	})

	test('reports start/end offsets', () => {
		const text = 'a@b.co fin'
		const [m] = detectCopyableText(text)
		expect(text.slice(m.start, m.end)).toBe(m.value)
	})
})

describe('tinyfiNumber', () => {
	test('floors integers below 1000', () => {
		expect(tinyfiNumber(999.9)).toBe('999')
		expect(tinyfiNumber(0)).toBe('0')
	})

	test('1000 exactly stays as-is', () => {
		expect(tinyfiNumber(1000)).toBe('1000')
	})

	test('K notation with 2 decimals below 10K, 1 decimal above', () => {
		expect(tinyfiNumber(1234)).toBe('1.23K')
		expect(tinyfiNumber(12345)).toBe('12.3K')
	})

	test('M notation from a million', () => {
		expect(tinyfiNumber(1234567)).toBe('1.2M')
	})

	test('non-numeric input coerces to 0', () => {
		expect(tinyfiNumber('abc')).toBe('0')
	})
})

describe('formatMoney', () => {
	test('sign goes BEFORE the symbol', () => {
		expect(formatMoney(12.5)).toBe('$12.50')
		expect(formatMoney(-12.5)).toBe('-$12.50')
	})

	test('coerces strings and defaults to $0.00', () => {
		expect(formatMoney('7')).toBe('$7.00')
		expect(formatMoney(undefined)).toBe('$0.00')
		expect(formatMoney('abc')).toBe('$0.00')
	})
})
