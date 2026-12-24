/**
 * @jest-environment node
 */
import {
	SESSION_SKEW_MS, bpsToPercent, parseLnIdentity, balanceMoved, lightningRowIndex, lightningTotalSat, lightningTotalUsd, conversionCost, defaultThresholdFor, errorCodeOf, formatExpiry, formatSat, isSessionError,
	lightningErrorKey, maxRouteFeeSat, minThresholdFor, modeChanged, newestReceive, parseLnConfig, parseThreshold, paymentDirection, paymentTime, paymentTotalSat, paymentTotalUsd,
	payoutTargets, pendingProgress, satsToUsd, usableSession,
} from './lightningModel'

const USDT_TRON = { id: 'tron:TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', symbol: 'USDT', stable: true }
const USDC_SOL = { id: 'solana:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', stable: true }
const TRX = { id: 'tron:native', symbol: 'TRX', stable: false }
const FAKE_USDT = { id: 'tron:TFakeContract', symbol: 'USDT', stable: true }

describe('parseLnConfig', () => {
	test('lee la forma del contrato y descarta lo que no la tiene', () => {
		const config = parseLnConfig({
			enabled: true, domain: 'QvPay.me', fee_bps: 40, min_threshold_usd: '5', default_threshold_usd: 10,
			targets: [{ asset: USDT_TRON.id, network_fee_usd: '0.9', min_threshold_usd: 10 }, { asset: 7 }, null, { asset: USDC_SOL.id }],
			limits: { min_sendable_sat: 1, max_sendable_sat: 1000000, daily_usd: null }, registered: false,
		})
		expect(config).toEqual({
			enabled: true, domain: 'qvpay.me', fee_bps: 40, min_threshold_usd: 5, default_threshold_usd: 10,
			targets: [{ asset: USDT_TRON.id, network_fee_usd: 0.9, min_threshold_usd: 10 }, { asset: USDC_SOL.id, network_fee_usd: null, min_threshold_usd: null }],
			limits: { min_sendable_sat: 1, max_sendable_sat: 1000000, daily_usd: null }, registered: false,
		})
	})

	test('sin dominio no hay Lightning', () => {
		expect(parseLnConfig({ enabled: true })).toBeNull()
		expect(parseLnConfig(null)).toBeNull()
		expect(parseLnConfig('x')).toBeNull()
	})

	test('enabled solo con true literal', () => {
		expect(parseLnConfig({ domain: 'qvpay.me', enabled: 'true' }).enabled).toBe(false)
	})
})

describe('importes', () => {
	test('sats a USD', () => {
		expect(satsToUsd(100000, 90000)).toBeCloseTo(90)
		expect(satsToUsd(1000, null)).toBeNull()
		expect(satsToUsd(1000, 0)).toBeNull()
	})
	test('formatExpiry: solo la hora si vence hoy; si no, también el día', () => {
		const now = new Date(2026, 11, 17, 9, 0)
		expect(formatExpiry(new Date(2026, 11, 17, 12, 22).toISOString(), 'es-ES', now)).toBe('12:22')
		expect(formatExpiry(new Date(2027, 11, 17, 12, 22).toISOString(), 'es-ES', now)).toMatch(/17 dic 2027.*12:22/)
	})

	test('formatSat sin decimales ni negativos', () => {
		expect(formatSat(1234.9, 'en-US')).toBe('1,234')
		expect(formatSat(-5, 'en-US')).toBe('0')
	})
	test('bps a porcentaje', () => {
		expect(bpsToPercent(40)).toBe(0.4)
		expect(bpsToPercent(125)).toBe(1.25)
	})
})

describe('destinos del auto-convert', () => {
	const options = [
		{ asset: USDT_TRON.id, network_fee_usd: 1 },
		{ asset: TRX.id, network_fee_usd: 0.1 },
		{ asset: USDC_SOL.id, network_fee_usd: 0.01 },
		{ asset: 'bsc:0xnotinwallet', network_fee_usd: 0.05 },
		{ asset: USDT_TRON.id, network_fee_usd: 2 },
	]

	test('solo estables de esta wallet, por ID (contrato), sin repetir', () => {
		const targets = payoutTargets(options, [USDT_TRON, USDC_SOL, TRX, FAKE_USDT])
		expect(targets.map(t => t.asset.id)).toEqual([USDT_TRON.id, USDC_SOL.id])
		expect(targets[0].networkFeeUsd).toBe(1)
	})

	test('un USDT con otro contrato no casa', () => {
		expect(payoutTargets([{ asset: USDT_TRON.id, network_fee_usd: 1 }], [FAKE_USDT])).toEqual([])
	})
})

describe('umbral', () => {
	const config = { min_threshold_usd: 5, default_threshold_usd: 10 }
	test('mínimo = el del servidor o dos veces la red, el mayor', () => {
		expect(minThresholdFor(config, null)).toBe(5)
		expect(minThresholdFor(config, { networkFeeUsd: 1 })).toBe(5)
		expect(minThresholdFor(config, { networkFeeUsd: 3.333 })).toBe(6.67)
	})
	test('el mínimo de la red manda si es mayor (TRON)', () => {
		expect(minThresholdFor(config, { networkFeeUsd: 1, minThresholdUsd: 20 })).toBe(20)
		expect(defaultThresholdFor(config, { networkFeeUsd: 1, minThresholdUsd: 20 })).toBe(20)
	})
	test('por defecto nunca por debajo del mínimo', () => {
		expect(defaultThresholdFor(config, { networkFeeUsd: 0.5 })).toBe(10)
		expect(defaultThresholdFor(config, { networkFeeUsd: 8 })).toBe(16)
	})
	test('parseThreshold', () => {
		expect(parseThreshold('12,5', 5)).toBe(12.5)
		expect(parseThreshold(' 5 ', 5)).toBe(5)
		expect(parseThreshold('4.99', 5)).toBeNull()
		expect(parseThreshold('10.123', 5)).toBeNull()
		expect(parseThreshold('abc', 5)).toBeNull()
		expect(parseThreshold('', 5)).toBeNull()
	})
})

describe('coste de convertir', () => {
	test('0,4 % + red', () => {
		expect(conversionCost(100, 40, 1)).toEqual({ feeUsd: 0.4, networkUsd: 1, netUsd: 98.6 })
	})
	test('red desconocida: se calcula sin ella', () => {
		expect(conversionCost(10, 40, null)).toEqual({ feeUsd: 0.04, networkUsd: null, netUsd: 9.96 })
	})
	test('nunca negativo', () => {
		expect(conversionCost(0.5, 40, 1).netUsd).toBe(0)
	})
	test('progreso hacia el umbral', () => {
		expect(pendingProgress(5, 10)).toBe(0.5)
		expect(pendingProgress(15, 10)).toBe(1)
		expect(pendingProgress(null, 10)).toBe(0)
		expect(pendingProgress(5, 0)).toBe(0)
	})
})

describe('maxRouteFeeSat', () => {
	const invoice = { internal: false, amount_sat: 1500, max_sat: null, max_fee_sat: 15 }
	const address = { internal: false, amount_sat: null, max_sat: 1_000_000, max_fee_sat: 10_000 }
	const open = { internal: false, amount_sat: null, max_sat: null, max_fee_sat: null }

	test('dentro de QvaPay no hay ruta', () => {
		expect(maxRouteFeeSat({ ...address, internal: true, max_fee_sat: 0 }, 5000)).toBe(0)
	})
	test('factura con importe: el tope del servidor, tal cual', () => {
		expect(maxRouteFeeSat(invoice, 1500)).toBe(15)
	})
	test('dirección: el tope es el de su máximo, y se escala al importe escrito', () => {
		expect(maxRouteFeeSat(address, 1_000_000)).toBe(10_000)
		expect(maxRouteFeeSat(address, 50_000)).toBe(500)
		expect(maxRouteFeeSat(address, 5001)).toBe(51)
		// Nunca menos que el mínimo que aparta el servidor
		expect(maxRouteFeeSat(address, 200)).toBe(10)
	})
	test('un destino con un máximo pequeño no pasa de su tope', () => {
		expect(maxRouteFeeSat({ ...address, max_sat: 100, max_fee_sat: 10 }, 100)).toBe(10)
	})
	test('factura sin importe (sin tope): 1 %, con 10 sats de mínimo', () => {
		expect(maxRouteFeeSat(open, 210)).toBe(10)
		expect(maxRouteFeeSat(open, 30_000)).toBe(300)
	})
	test('sin importe escrito aún no hay comisión que enseñar', () => {
		expect(maxRouteFeeSat(address, 0)).toBe(0)
	})
	test('un servidor que aún no manda el campo no rompe la cuenta', () => {
		expect(maxRouteFeeSat({ internal: false, amount_sat: 1500, max_sat: null }, 1500)).toBe(15)
	})
})

describe('modeChanged', () => {
	const stable = { mode: 'stable', target: { asset: USDT_TRON.id, address: 'TAddr', threshold_usd: 10 } }
	test('igual = no se firma nada', () => {
		expect(modeChanged(stable, { mode: 'stable', asset: USDT_TRON.id, address: 'TAddr', threshold: 10 })).toBe(false)
		expect(modeChanged({ mode: 'sats', target: null }, { mode: 'sats', asset: null, address: null, threshold: null })).toBe(false)
	})
	test('cualquier cambio cuenta', () => {
		expect(modeChanged(stable, { mode: 'sats', asset: null, address: null, threshold: null })).toBe(true)
		expect(modeChanged(stable, { mode: 'stable', asset: USDC_SOL.id, address: 'SolAddr', threshold: 10 })).toBe(true)
		expect(modeChanged(stable, { mode: 'stable', asset: USDT_TRON.id, address: 'TAddr', threshold: 20 })).toBe(true)
		expect(modeChanged({ mode: 'sats', target: null }, { mode: 'stable', asset: USDT_TRON.id, address: 'TAddr', threshold: 10 })).toBe(true)
	})
})

describe('sesión', () => {
	const now = 1_000_000_000
	const identity = { evm: '0xAbC', key: '02aa', token: 'tok', expiresAt: now + SESSION_SKEW_MS + 1 }
	test('vale para la misma wallet y lejos de caducar', () => {
		expect(usableSession(identity, '0xabc', now)).toBe('tok')
	})
	test('otra wallet, sin token o a punto de caducar = no', () => {
		expect(usableSession(identity, '0xdef', now)).toBeNull()
		expect(usableSession({ ...identity, token: null }, '0xabc', now)).toBeNull()
		expect(usableSession({ ...identity, expiresAt: now + SESSION_SKEW_MS }, '0xabc', now)).toBeNull()
		expect(usableSession(null, '0xabc', now)).toBeNull()
	})
	test('códigos que piden firmar otra vez', () => {
		expect(isSessionError('LN_SESSION_EXPIRED')).toBe(true)
		expect(isSessionError('LN_SESSION_INVALID')).toBe(true)
		expect(isSessionError('LN_SIGNATURE_INVALID')).toBe(false)
	})
})

describe('errores', () => {
	test('por código, nunca por status', () => {
		expect(lightningErrorKey('LN_NAME_TAKEN')).toBe('crypto.lightning.errors.nameTaken')
		expect(lightningErrorKey('LN_SELF_PAY')).toBe('crypto.lightning.errors.selfPay')
		expect(lightningErrorKey('NOPE')).toBeNull()
		expect(lightningErrorKey(undefined)).toBeNull()
	})
	test('errorCodeOf lee details.code', () => {
		expect(errorCodeOf({ details: { code: 'LN_NAME_TAKEN' } })).toBe('LN_NAME_TAKEN')
		expect(errorCodeOf({ details: null })).toBeNull()
		expect(errorCodeOf(null)).toBeNull()
	})
})

describe('historial', () => {
	test('payout y conversión no son gastos', () => {
		expect(paymentDirection({ kind: 'receive' })).toBe('in')
		expect(paymentDirection({ kind: 'send' })).toBe('out')
		expect(paymentDirection({ kind: 'payout' })).toBe('neutral')
		expect(paymentDirection({ kind: 'conversion' })).toBe('neutral')
	})
	test('un pago resta su importe más la comisión; lo demás, su importe', () => {
		expect(paymentTotalSat({ kind: 'send', amount_sat: 500, fee_sat: 2 })).toBe(502)
		expect(paymentTotalSat({ kind: 'send', amount_sat: 300, fee_sat: 0 })).toBe(300)
		expect(paymentTotalSat({ kind: 'receive', amount_sat: 9609, fee_sat: 0 })).toBe(9609)
		expect(paymentTotalSat({ kind: 'conversion', amount_sat: 1000, fee_sat: 4 })).toBe(1000)
		expect(paymentTotalSat({ kind: 'send', amount_sat: 100, fee_sat: -1 })).toBe(100)
	})
	test('el USD del total, a la cotización del importe', () => {
		expect(paymentTotalUsd({ kind: 'send', amount_sat: 500, fee_sat: 5, usd: 0.2 })).toBeCloseTo(0.202)
		expect(paymentTotalUsd({ kind: 'receive', amount_sat: 500, fee_sat: 0, usd: 0.2 })).toBe(0.2)
		expect(paymentTotalUsd({ kind: 'send', amount_sat: 500, fee_sat: 5, usd: null })).toBeNull()
		expect(paymentTotalUsd({ kind: 'send', amount_sat: 0, fee_sat: 5, usd: 0 })).toBe(0)
	})
	test('la hora es la de liquidación si el servidor la da', () => {
		expect(paymentTime({ created_at: '2026-12-23T16:22:00Z', settled_at: '2026-12-23T16:24:00Z' })).toBe('2026-12-23T16:24:00Z')
		expect(paymentTime({ created_at: '2026-12-23T16:22:00Z', settled_at: null })).toBe('2026-12-23T16:22:00Z')
		expect(paymentTime({ created_at: '2026-12-23T16:22:00Z' })).toBe('2026-12-23T16:22:00Z')
	})
	test('el cobro confirmado más reciente que no se ha visto', () => {
		const payments = [
			{ id: 'c', kind: 'receive', status: 'pending' },
			{ id: 'b', kind: 'send', status: 'succeeded' },
			{ id: 'a', kind: 'receive', status: 'succeeded' },
		]
		expect(newestReceive(payments, new Set()).id).toBe('a')
		expect(newestReceive(payments, new Set(['a']))).toBeNull()
	})
})

describe('parseLnIdentity', () => {
	const KEY = '03295d8776e71baa6f08a262c82c926e196fde523d3599a07ead698dafe0737010'
	test('lee lo guardado', () => {
		expect(parseLnIdentity(JSON.stringify({ evm: '0xabc', key: KEY, token: 't', expiresAt: 5 }))).toEqual({ evm: '0xabc', key: KEY, token: 't', expiresAt: 5 })
	})
	test('token sin caducidad no vale; la identidad sí', () => {
		expect(parseLnIdentity(JSON.stringify({ evm: '0xabc', key: KEY, token: 't' }))).toEqual({ evm: '0xabc', key: KEY, token: null, expiresAt: null })
	})
	test('forma rota = null', () => {
		expect(parseLnIdentity('{')).toBeNull()
		expect(parseLnIdentity(JSON.stringify({ evm: '0xabc', key: 'zz' }))).toBeNull()
		expect(parseLnIdentity(JSON.stringify({ key: KEY }))).toBeNull()
		expect(parseLnIdentity(null)).toBeNull()
	})
})

describe('total y posición en la home', () => {
	const base = { balance_sat: 100000, mode: 'sats', pending: { sat: 0, usd: null, usd_locked: false } }
	test('saldo al precio de BTC', () => {
		expect(lightningTotalUsd(base, 90000)).toBeCloseTo(90)
	})
	test('en stable suma lo pendiente', () => {
		expect(lightningTotalUsd({ ...base, mode: 'stable', pending: { sat: 1000, usd: 5, usd_locked: true } }, 90000)).toBeCloseTo(95)
	})
	test('sin precio: solo lo pendiente; sin nada, null (salvo saldo 0)', () => {
		expect(lightningTotalUsd({ ...base, mode: 'stable', pending: { sat: 0, usd: 5, usd_locked: true } }, null)).toBe(5)
		expect(lightningTotalUsd(base, null)).toBeNull()
		expect(lightningTotalUsd({ ...base, balance_sat: 0 }, null)).toBe(0)
		expect(lightningTotalUsd(null, 90000)).toBeNull()
	})
	test('se mueve el saldo o lo pendiente, no la estimación en USD', () => {
		expect(balanceMoved(base, { ...base })).toBe(false)
		expect(balanceMoved(base, { ...base, balance_sat: 100001 })).toBe(true)
		expect(balanceMoved(base, { ...base, pending: { ...base.pending, sat: 5 } })).toBe(true)
		expect(balanceMoved(base, { ...base, pending: { ...base.pending, usd: 3 } })).toBe(false)
	})
	test('los sats de la fila suman lo pendiente solo en stable', () => {
		const pending = { sat: 1000, usd: 5, usd_locked: true }
		expect(lightningTotalSat({ ...base, pending })).toBe(100000)
		expect(lightningTotalSat({ ...base, mode: 'stable', balance_sat: 0, pending })).toBe(1000)
		expect(lightningTotalSat(null)).toBe(0)
	})
	test('se inserta por USD descendente', () => {
		expect(lightningRowIndex([100, 50, 10], 60)).toBe(1)
		expect(lightningRowIndex([100, 50, 10], 500)).toBe(0)
		expect(lightningRowIndex([100, 50, 10], 1)).toBe(3)
	})
	test('QUSD fijado arriba a cero no la pone por encima de lo que vale más', () => {
		expect(lightningRowIndex([0, 71046, 146, 0, 0], 17)).toBe(3)
		expect(lightningRowIndex([0, 71046, 146, 0, 0], null)).toBe(3)
	})
	test('sin saldo o sin activar: tras los activos con fondos y antes de los que están a cero', () => {
		expect(lightningRowIndex([100, 0, null, 0], 0)).toBe(1)
		expect(lightningRowIndex([100, 0, 0], null)).toBe(1)
		expect(lightningRowIndex([0, 0], null)).toBe(0)
		expect(lightningRowIndex([], null)).toBe(0)
	})
})
