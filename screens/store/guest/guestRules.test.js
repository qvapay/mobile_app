/**
 * Reglas de la compra sin cuenta: espejo de qpweb (`scripts/guest-store/rules.ts`,
 * `scripts/store/esim-activation.ts`). Los vectores son los de `tests/guest-store-rules.test.mjs`
 * y `tests/esim-activation.test.mjs` de qpweb: si allí cambian, aquí también.
 * @jest-environment node
 */
import {
	GUEST_CODE_ALPHABET, appleEsimInstallUrl, guestBadgeStatus, guestErrorText, guestPayUnit, ownRefundAddress, guestStoreOpen, classifyGuestError, esimLpaOf, esimMatchingIdOf, groupGuestCoins, guestBaseUsd,
	guestLangOf, guestNetworkFamily, guestNetworkLabel, guestOfferKey, guestPaymentUri, guestPollDelay, guestQuote, iosSupportsEsimLink,
	isCentAmount, isFinalGuestStatus, isGuestBrandBlocked, isGuestComboGold, isHttpUrl, isPlausibleEmail, normalizeOrderCode,
	rangeAmountProblem, refundAddressProblem, refundReasonOf,
} from './guestRules'

const coin = (tick, network, extra = {}) => ({ id: tick, tick, name: tick, logo: null, network, stable: true, price: 1, coins_categories_id: null, ...extra })

// Las 16 monedas de producción del 2026-12-05, en el orden de /guest/config
const LIVE = [
	coin('USDT', 'TRON'), coin('USDTBSC', 'BSC'), coin('USDTERC20', 'ETH'), coin('USDTMATIC', 'POL'), coin('USDTARBITRUM', 'ARBITRUM'),
	coin('USDTSOL', 'SOL'), coin('USDTTON', 'TON'), coin('USDC', 'ETH'), coin('USDCBSC', 'BSC'), coin('USDCMATIC', 'POL'),
	coin('USDCARBITRUM', 'ARBITRUM'), coin('USDCBASE', 'BASE'), coin('USDCSOL', 'SOL'), coin('USDCXLM', 'XLM'),
	coin('BTC', 'BTC', { stable: false, price: 97000 }), coin('BTCLN', 'BTC', { stable: false, price: 97000 }),
]

describe('normalizeOrderCode', () => {
	const code = 'QPO-7K2M-9XQ4-HB6T'
	test('acepta el código como lo teclee la persona', () => {
		expect(normalizeOrderCode('qpo 7k2m 9xq4 hb6t')).toBe(code)
		expect(normalizeOrderCode('7K2M9XQ4HB6T')).toBe(code)
		expect(normalizeOrderCode(code)).toBe(code)
	})
	test('rechaza símbolos fuera del alfabeto y largos que no son', () => {
		expect(normalizeOrderCode('QPO-0K2M-9XQ4-HB6T')).toBeNull()
		expect(normalizeOrderCode('QPO-7K2M-9XQ4')).toBeNull()
		expect(normalizeOrderCode('new')).toBeNull()
		expect(normalizeOrderCode(null)).toBeNull()
		for (const ch of '01OIL') { expect(GUEST_CODE_ALPHABET.includes(ch)).toBe(false) }
	})
})

test('isPlausibleEmail', () => {
	expect(isPlausibleEmail('ana@example.com')).toBe(true)
	expect(isPlausibleEmail(' ana@example.com ')).toBe(true)
	expect(isPlausibleEmail('ana@example')).toBe(false)
	expect(isPlausibleEmail('')).toBe(false)
})

describe('monedas', () => {
	test('USDT y USDC salen una vez con sus redes; BTC y Lightning son filas distintas', () => {
		const entries = groupGuestCoins(LIVE)
		expect(entries.map(e => e.key)).toEqual(['asset:USDT', 'asset:USDC', 'BTC', 'BTCLN'])
		expect(entries[0].networks.map(c => c.tick)).toEqual(['USDT', 'USDTBSC', 'USDTERC20', 'USDTMATIC', 'USDTSOL', 'USDTTON', 'USDTARBITRUM'])
		expect(entries[1].networks[0].tick).toBe('USDC')
	})

	test('una familia con una sola red se queda como moneda normal', () => {
		expect(groupGuestCoins([coin('USDT', 'TRON'), coin('BTC', 'BTC')]).map(e => e.kind)).toEqual(['coin', 'coin'])
	})

	test('Lightning se distingue por el tick, no por la red', () => {
		expect(guestNetworkLabel(LIVE[15])).toBe('Lightning')
		expect(guestNetworkLabel(LIVE[14])).toBe('Bitcoin')
		expect(guestNetworkLabel(LIVE[1])).toBe('BNB Chain (BEP20)')
		expect(guestNetworkFamily(LIVE[15])).toBe('lightning')
		expect(guestNetworkFamily(LIVE[14])).toBe('btc')
	})

	test('familia de red de cada moneda en vivo', () => {
		expect(LIVE.map(guestNetworkFamily)).toEqual(['tron', 'evm', 'evm', 'evm', 'evm', 'sol', 'ton', 'evm', 'evm', 'evm', 'evm', 'evm', 'sol', 'xlm', 'btc', 'lightning'])
	})

	test('el QR lleva la factura con lightning: y la dirección a secas en el resto', () => {
		expect(guestPaymentUri({ tick: 'BTCLN', address: 'lnbc1abc' })).toBe('lightning:lnbc1abc')
		expect(guestPaymentUri({ tick: 'USDT', address: 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8' })).toBe('TJRabPrwbZy45sbavfcjinPJC18kjpRTv8')
		expect(guestPaymentUri({ tick: 'USDT', address: null })).toBe('')
	})
})

describe('guestQuote (mismos vectores que qpweb)', () => {
	test('estable a la par', () => {
		expect(guestQuote({ baseUsd: 25.5, tick: 'USDT', priceUsd: 1 })).toEqual({ totalUsd: 25.5, payAmount: '25.500000' })
	})
	test('una estable por debajo de 1 redondea hacia arriba y cubre el total', () => {
		const under = guestQuote({ baseUsd: 10, tick: 'USDC', priceUsd: 0.9993 })
		expect(Number(under.payAmount) * 0.9993).toBeGreaterThanOrEqual(10)
	})
	test('el recargo va sobre la base', () => {
		expect(guestQuote({ baseUsd: 100, surchargePct: 3, tick: 'USDT', priceUsd: 1 }).totalUsd).toBe(103)
	})
	test('Lightning a 8 decimales cubre el total', () => {
		const ln = guestQuote({ baseUsd: 20, tick: 'BTCLN', priceUsd: 97000 })
		expect(ln.payAmount).toMatch(/^\d+\.\d{8}$/)
		expect(Number(ln.payAmount) * 97000).toBeGreaterThanOrEqual(20)
	})
	test('sin precio no hay cotización', () => {
		expect(guestQuote({ baseUsd: 10, tick: 'BTC', priceUsd: 0 })).toBeNull()
		expect(guestQuote({ baseUsd: 0, tick: 'USDT', priceUsd: 1 })).toBeNull()
		expect(guestQuote({ baseUsd: 10, tick: 'USDT', priceUsd: NaN })).toBeNull()
	})
})

describe('precio base y monto', () => {
	test('FIXED usa price (nunca el de GOLD) y RANGE suma el cargo de servicio', () => {
		expect(guestBaseUsd({ price_type: 'FIXED', price: '5.25', gold_price: 4 })).toBe(5.25)
		expect(guestBaseUsd({ price_type: 'RANGE', service_fee_pct: 10 }, 20)).toBeCloseTo(22)
		expect(guestBaseUsd({ price_type: 'RANGE' }, 0)).toBeNull()
		expect(guestBaseUsd(null)).toBeNull()
	})
	test('el monto de un RANGE: dos decimales, mínimo y máximo', () => {
		const offer = { price_type: 'RANGE', price_min: 5, price_max: 100 }
		expect(rangeAmountProblem('10', offer)).toBeNull()
		expect(rangeAmountProblem('10,50', offer)).toBeNull()
		expect(rangeAmountProblem('10.555', offer)).toBe('format')
		expect(rangeAmountProblem('', offer)).toBe('format')
		expect(rangeAmountProblem('4', offer)).toBe('min')
		expect(rangeAmountProblem('101', offer)).toBe('max')
		expect(isCentAmount(0.1 + 0.2)).toBe(true)
	})
})

describe('catálogo', () => {
	test('combos GOLD de Cuba', () => {
		expect(isGuestComboGold('Combo GOLD 3 meses')).toBe(true)
		expect(isGuestComboGold('  combo gold')).toBe(true)
		expect(isGuestComboGold('Combo Goldfish')).toBe(false)
		expect(isGuestComboGold('Paquete 10 GB')).toBe(false)
	})
	test('marcas bloqueadas por contenido y sin distinguir grafía', () => {
		const list = ['Visa', 'RazerGold']
		expect(isGuestBrandBlocked('Visa')).toBe(false)
		expect(isGuestBrandBlocked('Visa', list)).toBe(true)
		expect(isGuestBrandBlocked('VISA Prepaid USD', list)).toBe(true)
		expect(isGuestBrandBlocked('Razer Gold', list)).toBe(true)
		expect(isGuestBrandBlocked('Amazon', list)).toBe(false)
		expect(isGuestBrandBlocked('', list)).toBe(false)
	})
	test('la clave del producto no depende del formato del teléfono', () => {
		const a = guestOfferKey({ source: 'topup', country: 'mx', offerId: 'X1', phoneNumber: '+52 55 1234 5678' })
		expect(a).toBe(guestOfferKey({ source: 'topup', country: 'MX', offerId: 'X1', phoneNumber: '+525512345678' }))
		expect(a).not.toBe(guestOfferKey({ source: 'topup', country: 'MX', offerId: 'X2', phoneNumber: '+525512345678' }))
	})
})

describe('seguimiento', () => {
	const now = Date.parse('2026-12-05T12:00:00Z')
	test('5 s los primeros 10 min, luego 20 s; nunca en un estado final', () => {
		expect(guestPollDelay({ status: 'pending', createdAt: '2026-12-05T11:55:00Z', now })).toBe(5000)
		expect(guestPollDelay({ status: 'pending', createdAt: '2026-12-05T11:40:00Z', now })).toBe(20000)
		expect(guestPollDelay({ status: 'processing', createdAt: null, now })).toBe(20000)
		for (const status of ['delivered', 'refund_due', 'refunded', 'expired']) {
			expect(guestPollDelay({ status, createdAt: '2026-12-05T11:59:00Z', now })).toBe(false)
			expect(isFinalGuestStatus(status)).toBe(true)
		}
	})
})

describe('reembolso (mismos vectores que qpweb)', () => {
	test('direcciones por red', () => {
		expect(refundAddressProblem('tron', 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8')).toBeNull()
		expect(refundAddressProblem('tron', '0x52908400098527886E0F7030069857D2E4169EE7')).toBe('format')
		expect(refundAddressProblem('evm', '0x52908400098527886E0F7030069857D2E4169EE7')).toBeNull()
		expect(refundAddressProblem('btc', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toBeNull()
		expect(refundAddressProblem('btc', '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2')).toBeNull()
		expect(refundAddressProblem('xlm', 'GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ')).toBeNull()
		expect(refundAddressProblem('lightning', 'ana@walletofsatoshi.com')).toBeNull()
		expect(refundAddressProblem('lightning', 'lnbc20u1p3xnhl2pp5jptserfk3zk4qy42tlucycrfwxhydvlemu9pqr93tuzlv9cc7g3sdq')).not.toBeNull()
		expect(refundAddressProblem('tron', '')).toBe('empty')
		expect(refundAddressProblem('tron', 'T'.repeat(200))).toBe('too_long')
		expect(refundAddressProblem(null, 'algo-de-diez-o-mas')).toBeNull()
	})
	test('motivos', () => {
		expect(refundReasonOf('sanctions')).toBe('provider_failed')
		expect(refundReasonOf('provider_failed:rejected')).toBe('provider_failed')
		expect(refundReasonOf('underpaid')).toBe('underpaid')
		expect(refundReasonOf(null)).toBe('provider_failed')
	})
})

describe('classifyGuestError', () => {
	const fail = (details, status) => ({ success: false, error: details?.error || 'x', details, status })
	test('captcha caducado → pedir otro', () => {
		expect(classifyGuestError(fail({ code: 'CAPTCHA_FAILED' }, 400))).toMatchObject({ action: 'recaptcha', messageKey: 'store.guest.errors.captchaFailed' })
	})
	test('campos que faltan y campos marcados', () => {
		expect(classifyGuestError(fail({ code: 'GUEST_FIELDS_REQUIRED', missing: ['name', 'lastname'] }, 400)).fields).toEqual(['name', 'lastname'])
		expect(classifyGuestError(fail({ code: 'BAD_REQUEST', fields: ['phone_number'] }, 400)).fields).toEqual(['phone_number'])
		expect(classifyGuestError(fail({ code: 'EMAIL_INVALID', reason: 'DISPOSABLE' }, 400))).toMatchObject({ fields: ['email'], reason: 'DISPOSABLE' })
	})
	test('topes con su límite', () => {
		expect(classifyGuestError(fail({ code: 'GUEST_DAILY_LIMIT', limit: 500, remaining: 50 }, 429))).toMatchObject({ action: 'notice', limit: 500, remaining: 50 })
		expect(classifyGuestError(fail({ code: 'GUEST_OPEN_ORDERS', limit: 4 }, 429))).toMatchObject({ action: 'myOrders', limit: 4 })
	})
	test('sin respuesta no se sabe si se creó', () => {
		expect(classifyGuestError({ success: false, error: 'red', status: undefined })).toMatchObject({ action: 'unknown', messageKey: 'store.guest.errors.noAnswer', code: null })
	})
	test('un código desconocido deja el texto del servidor', () => {
		expect(classifyGuestError(fail({ code: 'NUEVO', error: 'Algo nuevo' }, 400))).toMatchObject({ action: 'notice', messageKey: null, serverError: 'Algo nuevo' })
	})
})

describe('eSIM (mismos vectores que qpweb)', () => {
	test('LPA directo, desde el código o compuesto', () => {
		expect(esimLpaOf({ lpa: 'LPA:1$rsp-3104.idemia.io$YDF0C-OIREW-JDMJ0-4OCY4' })).toBe('LPA:1$rsp-3104.idemia.io$YDF0C-OIREW-JDMJ0-4OCY4')
		expect(esimLpaOf({ activationCode: '1$smdp.io$ABC' })).toBe('LPA:1$smdp.io$ABC')
		expect(esimLpaOf({ smdpAddress: 'smdp.io', activationCode: 'ABC' })).toBe('LPA:1$smdp.io$ABC')
		expect(esimLpaOf({ activationCode: '0000' })).toBe('')
		expect(esimLpaOf({})).toBe('')
	})
	test('matching ID del LPA', () => {
		expect(esimMatchingIdOf('LPA:1$rsp-3104.idemia.io$YDF0C-OIREW-JDMJ0-4OCY4')).toBe('YDF0C-OIREW-JDMJ0-4OCY4')
		expect(esimMatchingIdOf('', 'ABC-123')).toBe('ABC-123')
	})
	test('instalación directa en iOS 17.4+', () => {
		expect(appleEsimInstallUrl('LPA:1$smdp.io$ABC')).toBe('https://esimsetup.apple.com/esim_qrcode_provisioning?carddata=LPA%3A1%24smdp.io%24ABC')
		expect(appleEsimInstallUrl('')).toBe('')
		expect(iosSupportsEsimLink('17.4')).toBe(true)
		expect(iosSupportsEsimLink('17.3.1')).toBe(false)
		expect(iosSupportsEsimLink('26.1')).toBe(true)
		expect(iosSupportsEsimLink(undefined)).toBe(false)
	})
	test('instrucciones: enlace o texto', () => {
		expect(isHttpUrl('https://www.qvapay.com/esim/install')).toBe(true)
		expect(isHttpUrl('Ve a Ajustes > Datos móviles')).toBe(false)
	})
})

test('idioma de los correos', () => {
	expect(guestLangOf('pt-BR')).toBe('pt')
	expect(guestLangOf('en')).toBe('en')
	expect(guestLangOf('es')).toBe('es')
	expect(guestLangOf(undefined)).toBe('es')
})

test('guestStoreOpen: encendida, con captcha y con monedas', () => {
	const config = { enabled: true, coins: [{ tick: 'USDT' }], captcha: { site_key: 'k' } }
	expect(guestStoreOpen(config)).toBe(true)
	expect(guestStoreOpen({ ...config, enabled: false })).toBe(false)
	expect(guestStoreOpen({ ...config, captcha: { site_key: null } })).toBe(false)
	expect(guestStoreOpen({ ...config, coins: [] })).toBe(false)
	expect(guestStoreOpen(null)).toBe(false)
})

describe('pantallas', () => {
	test('unidad de pago: BTC en Lightning y la familia en las stablecoins', () => {
		expect(guestPayUnit('BTCLN')).toBe('BTC')
		expect(guestPayUnit('USDTBSC')).toBe('USDT')
		expect(guestPayUnit('USDCSOL')).toBe('USDC')
		expect(guestPayUnit('BTC')).toBe('BTC')
	})

	test('texto del error: clave con su tope, o el del servidor', () => {
		const t = (key, opts) => `${key}${opts?.limit ? `:${opts.limit}` : ''}`
		const limit = classifyGuestError({ success: false, status: 422, error: 'x', details: { code: 'GUEST_ORDER_LIMIT', limit: 200 } })
		expect(guestErrorText(limit, t)).toBe('store.guest.errors.orderLimit:$200.00')
		const raw = classifyGuestError({ success: false, status: 400, error: 'Algo raro' })
		expect(guestErrorText(raw, t)).toBe('Algo raro')
	})

	test('insignia: el reembolso pendiente espera, el hecho es neutro', () => {
		expect(guestBadgeStatus('refund_due')).toBe('waiting')
		expect(guestBadgeStatus('refunded')).toBe('refunded')
		expect(guestBadgeStatus('delivered')).toBe('delivered')
		expect(guestBadgeStatus(null)).toBe('pending')
	})

	test('reembolso a la propia wallet: solo en las familias que la wallet tiene', () => {
		const addresses = { evm: '0x' + 'ab'.repeat(20), tron: 'T' + 'A'.repeat(33), btc: 'bc1q' + 'q'.repeat(38), sol: '9'.repeat(44) }
		expect(ownRefundAddress('evm', addresses)).toBe(addresses.evm)
		expect(ownRefundAddress('tron', addresses)).toBe(addresses.tron)
		expect(ownRefundAddress('sol', addresses)).toBe(addresses.sol)
		expect(ownRefundAddress('btc', addresses)).toBe(addresses.btc)
		expect(ownRefundAddress('ton', addresses)).toBeNull()
		expect(ownRefundAddress('lightning', addresses)).toBeNull()
		expect(ownRefundAddress('evm', null)).toBeNull()
	})
})
