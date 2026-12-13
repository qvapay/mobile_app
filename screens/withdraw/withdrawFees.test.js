/**
 * Fee math for the Withdraw screen — mirror of the server's rules in
 * `qpweb app/api/withdraw/route.js` (and the web wizard preview): threshold
 * boundary is STRICTLY ABOVE for the % branch, GOLD users pay `fee_out_gold`,
 * and `type: select` options can add a `fee_pct` surcharge on the gross.
 * @jest-environment node
 */
import { HIGH_FEE_RATIO, amountLimitIssue, calculateFee, cheaperCryptoCoin, feeBreakdownText, feeParts, grossFromNet, isHighFee, getSelectFeePct, isAllowedFieldValue, parseFeeOutFixed, keyFromFieldName, satsRedeemable } from './withdrawFees'

// 5% + threshold config: at/below $50 a flat $2, strictly above it 5%
const THRESHOLD_COIN = { fee_out: '5', fee_out_gold: '2', fee_out_fixed: ['50', '2'] }
// 5% + flat $1 always
const SCALAR_COIN = { fee_out: '5', fee_out_gold: '2', fee_out_fixed: 1 }
// % only
const PCT_COIN = { fee_out: '5', fee_out_gold: '2', fee_out_fixed: null }

const PROVINCE_FIELDS = [
	{ name: 'Nombre', type: 'text' },
	{
		name: 'Provincia',
		type: 'select',
		options: [
			{ value: 'La Habana', fee_pct: 0 },
			{ value: 'Holguín', fee_pct: 5 },
			{ value: 'Granma', fee_pct: '7.5' },
		],
	},
]

describe('calculateFee', () => {
	test('percent-only coin charges the rate on the gross', () => {
		expect(calculateFee(100, PCT_COIN)).toBe(5)
	})

	test('scalar fixed fee adds on top of the percent, always', () => {
		expect(calculateFee(100, SCALAR_COIN)).toBe(6)
		expect(calculateFee(10, SCALAR_COIN)).toBe(1.5)
	})

	test('threshold config: at or below the threshold only the flat fee applies', () => {
		expect(calculateFee(30, THRESHOLD_COIN)).toBe(2)
		// The boundary belongs to the fixed branch, exactly like the server
		// (`amount > threshold` switches to percent)
		expect(calculateFee(50, THRESHOLD_COIN)).toBe(2)
	})

	test('threshold config: strictly above the threshold only the percent applies', () => {
		expect(calculateFee(50.01, THRESHOLD_COIN)).toBe(2.5)
		expect(calculateFee(100, THRESHOLD_COIN)).toBe(5)
	})

	test('GOLD users pay fee_out_gold instead of fee_out', () => {
		expect(calculateFee(100, PCT_COIN, { isGold: true })).toBe(2)
		expect(calculateFee(100, THRESHOLD_COIN, { isGold: true })).toBe(2)
	})

	test('the select surcharge is a % of the gross added to the base fee', () => {
		expect(calculateFee(100, PCT_COIN, { selectFeePct: 5 })).toBe(10)
		// Fixed branch keeps the flat fee and adds the surcharge
		expect(calculateFee(40, THRESHOLD_COIN, { selectFeePct: 5 })).toBe(4)
	})

	test('fee_out_fixed arriving as a JSON string still parses (web-wizard parity)', () => {
		expect(calculateFee(30, { ...THRESHOLD_COIN, fee_out_fixed: '["50","2"]' })).toBe(2)
		expect(calculateFee(100, { ...SCALAR_COIN, fee_out_fixed: '1' })).toBe(6)
	})

	test('invalid inputs cost nothing', () => {
		expect(calculateFee(0, PCT_COIN)).toBe(0)
		expect(calculateFee('abc', PCT_COIN)).toBe(0)
		expect(calculateFee(100, null)).toBe(0)
	})
})

describe('grossFromNet (inverse)', () => {
	test('round-trips with calculateFee on the percent branch', () => {
		const gross = grossFromNet(95, PCT_COIN)
		expect(gross).toBeCloseTo(100, 6)
		expect(gross - calculateFee(gross, PCT_COIN)).toBeCloseTo(95, 2)
	})

	test('round-trips on the scalar fixed + percent branch', () => {
		const gross = grossFromNet(94, SCALAR_COIN)
		expect(gross - calculateFee(gross, SCALAR_COIN)).toBeCloseTo(94, 2)
	})

	test('below the threshold the flat fee is simply added back', () => {
		expect(grossFromNet(28, THRESHOLD_COIN)).toBe(30)
	})

	test('the threshold boundary goes to the fixed branch, like the server', () => {
		// net 47.5 → % branch would give exactly gross 50, which is NOT > 50,
		// so the fixed branch wins: 47.5 + 2 = 49.5
		expect(grossFromNet(47.5, THRESHOLD_COIN)).toBe(49.5)
	})

	test('above the threshold the percent is inverted', () => {
		expect(grossFromNet(95, THRESHOLD_COIN)).toBeCloseTo(100, 6)
	})

	test('folds the select surcharge into the effective rate', () => {
		const gross = grossFromNet(90, PCT_COIN, { selectFeePct: 5 })
		expect(gross).toBeCloseTo(100, 6)
		expect(gross - calculateFee(gross, PCT_COIN, { selectFeePct: 5 })).toBeCloseTo(90, 2)
	})

	test('GOLD rate applies to the inverse too', () => {
		expect(grossFromNet(98, PCT_COIN, { isGold: true })).toBeCloseTo(100, 6)
	})

	test('an impossible rate (>= 100%) yields 0 instead of a negative amount', () => {
		expect(grossFromNet(50, { fee_out: '100', fee_out_fixed: null })).toBe(0)
	})
})

describe('getSelectFeePct', () => {
	test('sums the fee_pct of the chosen option, matched by slug key', () => {
		const form = { [keyFromFieldName('Provincia')]: 'Holguín', nombre: 'John' }
		expect(getSelectFeePct(PROVINCE_FIELDS, form)).toBe(5)
	})

	test('string fee_pct values count too', () => {
		expect(getSelectFeePct(PROVINCE_FIELDS, { provincia: 'Granma' })).toBe(7.5)
	})

	test('no choice, unknown value or fee-free option add nothing', () => {
		expect(getSelectFeePct(PROVINCE_FIELDS, {})).toBe(0)
		expect(getSelectFeePct(PROVINCE_FIELDS, { provincia: 'Marte' })).toBe(0)
		expect(getSelectFeePct(PROVINCE_FIELDS, { provincia: 'La Habana' })).toBe(0)
		expect(getSelectFeePct(null, { provincia: 'Holguín' })).toBe(0)
	})
})

describe('isAllowedFieldValue', () => {
	const PROVINCE = PROVINCE_FIELDS.find((field) => field.type === 'select')

	test('a select only takes one of its options, exactly as the chip sends it', () => {
		expect(isAllowedFieldValue(PROVINCE, 'Holguín')).toBe(true)
		// A saved method from an older form: no chip matches, so no fee_pct either
		expect(isAllowedFieldValue(PROVINCE, 'HOL')).toBe(false)
		expect(isAllowedFieldValue(PROVINCE, 'holguín')).toBe(false)
		expect(isAllowedFieldValue(PROVINCE, '')).toBe(false)
		expect(isAllowedFieldValue(PROVINCE, undefined)).toBe(false)
	})

	test('numeric option values match their text', () => {
		expect(isAllowedFieldValue({ name: 'Plazo', type: 'select', options: [{ value: 30 }] }, '30')).toBe(true)
	})

	test('text fields and selects without options (rendered as inputs) take anything', () => {
		expect(isAllowedFieldValue({ name: 'Nombre', type: 'text' }, 'John')).toBe(true)
		expect(isAllowedFieldValue({ name: 'Nombre' }, 'John')).toBe(true)
		expect(isAllowedFieldValue({ name: 'Provincia', type: 'select', options: [] }, 'HOL')).toBe(true)
		expect(isAllowedFieldValue({ name: 'Provincia', type: 'select' }, 'HOL')).toBe(true)
	})
})

describe('parseFeeOutFixed', () => {
	test('passes through arrays and numbers, parses JSON strings, nulls the rest', () => {
		expect(parseFeeOutFixed(['50', '2'])).toEqual(['50', '2'])
		expect(parseFeeOutFixed(2)).toBe(2)
		expect(parseFeeOutFixed('["50","2"]')).toEqual(['50', '2'])
		expect(parseFeeOutFixed('not json')).toBeNull()
		expect(parseFeeOutFixed(undefined)).toBeNull()
	})
})

describe('amountLimitIssue (min_out / max_out de la moneda)', () => {
	// USD CASH de producción: mínimo $50 sobre el bruto, aunque la zona diga "mínimo a entregar $20"
	const CASH = { min_out: '50', max_out: 100000 }

	test('por debajo del mínimo devuelve el mínimo', () => {
		expect(amountLimitIssue('30', CASH)).toEqual({ kind: 'belowMin', limit: 50 })
	})

	test('justo en el mínimo pasa, como en el servidor (amount < min_out)', () => {
		expect(amountLimitIssue('50', CASH)).toBeNull()
		expect(amountLimitIssue(50.01, CASH)).toBeNull()
	})

	test('por encima del máximo devuelve el máximo', () => {
		expect(amountLimitIssue('100000.01', CASH)).toEqual({ kind: 'aboveMax', limit: 100000 })
		expect(amountLimitIssue('100000', CASH)).toBeNull()
	})

	test('sin importe, sin moneda o sin límites no hay aviso', () => {
		expect(amountLimitIssue('', CASH)).toBeNull()
		expect(amountLimitIssue('0', CASH)).toBeNull()
		expect(amountLimitIssue('abc', CASH)).toBeNull()
		expect(amountLimitIssue('30', null)).toBeNull()
		expect(amountLimitIssue('1', {})).toBeNull()
		expect(amountLimitIssue('1', { min_out: '0', max_out: null })).toBeNull()
	})
})

describe('satsRedeemable', () => {
	const BTCLN = { price: '60000', min_out: '1' } // 5000 sats = $3

	test('needs BTCLN, the redeem minimum and enough value to cover min_out', () => {
		expect(satsRedeemable(5000, BTCLN, 100)).toBe(true)
		expect(satsRedeemable(5000, null, 100)).toBe(false)
		expect(satsRedeemable(50, BTCLN, 100)).toBe(false) // por debajo del mínimo de redención
		expect(satsRedeemable(1000, BTCLN, 100)).toBe(false) // $0.60 < min_out $1
		expect(satsRedeemable(5000, { price: '60000' }, 100)).toBe(true) // sin min_out = 0
		expect(satsRedeemable(NaN, BTCLN, 100)).toBe(false)
	})
})

describe('feeParts', () => {
	// El caso de soporte del 11 dic 2026: DOGE cobra 5 % + $7 fijos
	const DOGE = { tick: 'DOGE', coins_categories_id: 1, network: 'DOGE', fee_out: '5', fee_out_gold: '2', fee_out_fixed: 7 }
	const i18n = require('../../i18n').default
	const t = (key, params) => i18n.t(key, params)

	test('solo porcentaje', () => {
		expect(feeParts(24, PCT_COIN)).toEqual({ pct: 5, pctUsd: 1.2, fixedUsd: 0, threshold: null, selectPct: 0, selectUsd: 0, total: 1.2 })
		expect(feeBreakdownText(t, 1.2, feeParts(24, PCT_COIN))).toBe('$1.20 (5%)')
	})

	test('porcentaje + fijo', () => {
		const parts = feeParts(23.95, DOGE)
		expect(parts.pct).toBe(5)
		expect(parts.fixedUsd).toBe(7)
		expect(parts.total).toBe(8.2)
		expect(feeBreakdownText(t, parts.total, parts)).toBe('$8.20 (5% + $7 fijo)')
	})

	test('umbral: en el umbral o por debajo, solo la tarifa fija', () => {
		const parts = feeParts(50, THRESHOLD_COIN)
		expect(parts).toMatchObject({ pct: 0, pctUsd: 0, fixedUsd: 2, threshold: 50, total: 2 })
		expect(feeBreakdownText(t, parts.total, parts)).toBe('$2.00 (fija hasta $50)')
	})

	test('umbral: por encima, solo el porcentaje', () => {
		const parts = feeParts(50.01, THRESHOLD_COIN)
		expect(parts).toMatchObject({ pct: 5, fixedUsd: 0, threshold: null })
		expect(feeBreakdownText(t, parts.total, parts)).toBe('$2.50 (5%)')
	})

	test('GOLD usa fee_out_gold', () => {
		const parts = feeParts(100, SCALAR_COIN, { isGold: true })
		expect(parts.pct).toBe(2)
		expect(feeBreakdownText(t, parts.total, parts)).toBe('$3.00 (2% + $1 fijo)')
	})

	test('la logística va aparte y se añade al texto', () => {
		const parts = feeParts(100, PCT_COIN, { selectFeePct: 7.5 })
		expect(parts).toMatchObject({ selectPct: 7.5, selectUsd: 7.5, total: 12.5 })
		expect(feeBreakdownText(t, parts.total, parts)).toBe('$12.50 (5% · incluye 7.5% de logística)')
	})

	test('solo cargo fijo, sin comisión y sin desglose', () => {
		expect(feeBreakdownText(t, 2, feeParts(10, { fee_out: '0', fee_out_fixed: 2 }))).toBe('$2.00 (cargo fijo de esta moneda)')
		expect(feeBreakdownText(t, 0, feeParts(10, { fee_out: '0', fee_out_fixed: null }))).toBe('$0.00')
		expect(feeBreakdownText(t, 3.5, null)).toBe('$3.50')
		expect(feeParts(0, PCT_COIN).total).toBe(0)
		expect(feeParts(10, null).total).toBe(0)
	})

	test('el total coincide SIEMPRE con calculateFee (lo que cobra el servidor)', () => {
		const coins = [PCT_COIN, SCALAR_COIN, THRESHOLD_COIN, DOGE, { fee_out: '1.5', fee_out_gold: '0.75', fee_out_fixed: '[100, 1]' }, { fee_out: '3.3', fee_out_fixed: 0.35 }]
		const amounts = [0.01, 1, 7.77, 19.99, 23.95, 49.99, 50, 50.01, 99.999, 100, 100.01, 333.33, 1234.56]
		for (const coin of coins) {
			for (const amount of amounts) {
				for (const isGold of [false, true]) {
					for (const selectFeePct of [0, 5, 7.5]) {
						const opts = { isGold, selectFeePct }
						expect(feeParts(amount, coin, opts).total).toBe(calculateFee(amount, coin, opts))
					}
				}
			}
		}
	})
})

describe('aviso de comisión alta y moneda sugerida', () => {
	const DOGE = { tick: 'DOGE', coins_categories_id: 1, network: 'DOGE', fee_out: '5', fee_out_fixed: 7 }
	const USDT = { tick: 'USDT', coins_categories_id: 1, network: 'TRC20', fee_out: '0', fee_out_fixed: 1 }
	const LTC = { tick: 'LTC', coins_categories_id: 1, network: 'LTC', fee_out: '10', fee_out_fixed: null }
	const BANK = { tick: 'BANK_CUP', fee_out: '0', fee_out_fixed: null } // gratis, pero no es cripto
	const BIG = { tick: 'BTC', coins_categories_id: 1, network: 'BTC', fee_out: '0', fee_out_fixed: 0, min_out: '50' } // el importe no llega a su mínimo

	test('DOGE con 23,95: la comisión (8,20) pasa del 20 % y se avisa', () => {
		const fee = calculateFee(23.95, DOGE)
		expect(fee).toBe(8.2)
		expect(isHighFee(fee, 23.95)).toBe(true)
		expect(HIGH_FEE_RATIO).toBe(0.2)
	})

	test('el umbral es el 20 % justo; por debajo no se avisa', () => {
		expect(isHighFee(20, 100)).toBe(true)
		expect(isHighFee(19.99, 100)).toBe(false)
		expect(isHighFee(0, 100)).toBe(false)
		expect(isHighFee(5, '')).toBe(false)
	})

	test('sugiere la cripto más barata para ese importe', () => {
		const pick = cheaperCryptoCoin(23.95, [DOGE, LTC, USDT, BANK, BIG], 'DOGE', 8.2)
		expect(pick.coin.tick).toBe('USDT')
		expect(pick.fee).toBe(1)
	})

	test('la sugerida nunca es más cara (ni igual) que la elegida', () => {
		const coins = [DOGE, LTC, USDT]
		for (const amount of [1, 5, 10, 23.95, 100, 1000]) {
			for (const selected of coins) {
				const current = calculateFee(amount, selected)
				const pick = cheaperCryptoCoin(amount, coins, selected.tick, current)
				if (pick) {
					expect(pick.fee).toBeLessThan(current)
					expect(pick.coin.tick).not.toBe(selected.tick)
				}
			}
		}
		// Ya es la más barata: no se sugiere nada
		expect(cheaperCryptoCoin(23.95, coins, 'USDT', 1)).toBeNull()
		expect(cheaperCryptoCoin(23.95, [DOGE, BANK, BIG], 'DOGE', 8.2)).toBeNull()
		expect(cheaperCryptoCoin('', coins, 'DOGE', 8.2)).toBeNull()
	})
})
