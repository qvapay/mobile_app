/**
 * @jest-environment node
 *
 * Catálogo de activos sobre el registry REAL empaquetado: si alguien cambia
 * bundled.json y rompe la lista base (p. ej. renombra una cadena), esto falla.
 */
import bundled from './registry/bundled.json'
import {
	assetPrice,
	buildAssetCatalog,
	DEFAULT_ASSETS,
	explorerAddressUrl,
	explorerTxUrl,
	findAssetForCoin,
	findCoinForAsset,
	isAssetVisible,
	isDefaultAsset,
	isHouseToken,
	isSameAddress,
	sortAssets,
	sortCatalog,
	moveItem,
	toAssetView,
	togglePinned,
	totalUsd,
} from './assets'

const catalog = buildAssetCatalog(bundled)
const byId = Object.fromEntries(catalog.map(asset => [asset.id, asset]))
const find = (chainKey, symbol) => catalog.find(a => a.chainKey === chainKey && a.symbol === symbol)

const PRICES = { ETH: 2500, BNBBSC: 700, TRX: 0.34, BTC: 77000, MATICMAINNET: 0.1 }

describe('buildAssetCatalog', () => {

	test('cada activo de la lista base existe en el registry empaquetado', () => { DEFAULT_ASSETS.forEach(({ chainKey, symbol }) => { expect(find(chainKey, symbol)).toBeDefined() }) })

	test('ETH, BSC y Base van por separado aunque compartan dirección', () => {
		expect(find('ethereum', 'ETH').id).toBe('ethereum:native')
		expect(find('base', 'ETH').id).toBe('base:native')
		expect(find('bsc', 'USDT').id).not.toBe(find('tron', 'USDT').id)
	})

	test('ticks de precio/logo de QvaPay y redes con nombre corto', () => {
		expect(find('bsc', 'BNB')).toMatchObject({ priceTick: 'BNBBSC', networkTick: 'BNBBSC', chainName: 'BNB Chain' })
		expect(find('base', 'ETH')).toMatchObject({ priceTick: 'ETH', logoTick: 'ETH', networkTick: 'BASE' })
		expect(find('polygon', 'USDC')).toMatchObject({ stable: true, logoTick: 'USDC', priceTick: 'USDC' })
		// USDC.e (puenteado) salió del registry el 2026-10-03: solo queda el USDC nativo
		expect(find('polygon', 'USDC.e')).toBeUndefined()
		expect(find('tron', 'USDT')).toMatchObject({ contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', decimals: 6 })
	})

	test('el LOGO de Polygon no es su tick de precio: el fichero del CDN se llama matic', () => {
		// El tick que tiene el precio es MATICMAINNET, pero `maticmainnet.svg` no existe:
		// pedirlo dejaba la insignia de red en el placeholder de tres letras
		expect(find('polygon', 'POL')).toMatchObject({ priceTick: 'MATICMAINNET', logoTick: 'MATIC', networkTick: 'MATIC' })
		expect(find('polygon', 'USDC').networkTick).toBe('MATIC')
	})

	test('QUSD en BNB Chain: su contrato y sus 8 decimales, aparte del QUSD de Stacks', () => {
		// Contrato comprobado en la cadena (symbol QUSD, name QvaPayUSD, decimals 8) el 2026-12-30.
		// USDT y USDC en esta red llevan 18: el 8 no se copia de ellos
		const qusdBsc = find('bsc', 'QUSD')
		expect(qusdBsc).toMatchObject({
			id: 'bsc:0x3CeFc72C4d7c07C4158D9BE1c0AE056eF71fF637',
			contract: '0x3CeFc72C4d7c07C4158D9BE1c0AE056eF71fF637',
			decimals: 8,
			kind: 'evm',
			chainName: 'BNB Chain',
			stable: true,
			logoTick: 'QUSD',
			networkTick: 'BNBBSC',
		})
		expect(qusdBsc.id).not.toBe(find('stacks', 'QUSD').id)
		// El par 1:1 con el saldo sigue siendo solo del de Stacks
		expect(isHouseToken(find('stacks', 'QUSD'))).toBe(true)
		expect(isHouseToken(qusdBsc)).toBe(false)
	})
})

describe('valoración y visibilidad', () => {
	test('stable sin precio = 1 USD; volátil sin precio = null (no suma)', () => {
		expect(assetPrice(find('tron', 'USDT'), {})).toBe(1)
		expect(assetPrice(find('ethereum', 'ETH'), {})).toBeNull()
		expect(assetPrice(find('ethereum', 'ETH'), PRICES)).toBe(2500)
	})

	test('USDT-BEP20 con 18 decimales se valora bien', () => {
		const usdtBsc = find('bsc', 'USDT')
		const view = toAssetView(usdtBsc, { [usdtBsc.id]: '300000000000000000000' }, PRICES)
		expect(view).toMatchObject({ amount: '300', amountLabel: '300', usd: 300, hasBalance: true })
	})

	test('QUSD en BNB Chain: 8 decimales, 1 USD, y su fila sale también en cero', () => {
		const qusdBsc = find('bsc', 'QUSD')
		const view = toAssetView(qusdBsc, { [qusdBsc.id]: '2550000000' }, PRICES)
		expect(view).toMatchObject({ amount: '25.5', usd: 25.5, hasBalance: true })
		expect(isAssetVisible(view, {})).toBe(true)
		const empty = toAssetView(qusdBsc, {}, PRICES)
		expect(isDefaultAsset(qusdBsc)).toBe(true)
		expect(isAssetVisible(empty, {})).toBe(true)
		// Quien lo apagó a mano no lo vuelve a ver
		expect(isAssetVisible(empty, { [qusdBsc.id]: false })).toBe(false)
	})

	test('selector de Recibir: la lista base en su orden, con QUSD de BNB Chain el primero', () => {
		const sorted = sortCatalog(catalog)
		expect(sorted).toHaveLength(catalog.length)
		expect(sorted.slice(0, DEFAULT_ASSETS.length).map(({ chainKey, symbol }) => ({ chainKey, symbol }))).toEqual(DEFAULT_ASSETS)
		expect(sorted[0].id).toBe(find('bsc', 'QUSD').id)
	})

	test('base visible aunque esté en cero; extra visible solo con saldo; prefs mandan', () => {
		const zero = toAssetView(find('ethereum', 'ETH'), {}, PRICES)
		const usdcBase = find('base', 'USDC')
		const usdcBaseEmpty = toAssetView(usdcBase, {}, PRICES)
		const usdcBaseFunded = toAssetView(usdcBase, { [usdcBase.id]: '5000000' }, PRICES)

		expect(isAssetVisible(zero, {})).toBe(true)
		expect(isAssetVisible(usdcBaseEmpty, {})).toBe(false)
		expect(isAssetVisible(usdcBaseFunded, {})).toBe(true)
		expect(isAssetVisible(zero, { 'ethereum:native': false })).toBe(false)
		expect(isAssetVisible(usdcBaseEmpty, { [usdcBase.id]: true })).toBe(true)
	})

	test('USDC está en la lista base allí donde lo está USDT', () => {
		// Antes no estaba en NINGUNA red: su fila solo aparecía si ya había saldo, así que
		// quien quería recibir USDC no encontraba dónde
		const chains = DEFAULT_ASSETS.filter(a => a.symbol === 'USDT').map(a => a.chainKey)
		expect(chains.length).toBeGreaterThan(0)
		for (const chainKey of chains) {
			expect(DEFAULT_ASSETS).toContainEqual({ chainKey, symbol: 'USDC' })
		}
	})

	test('orden: USD desc, empates por lista base; total suma solo lo valorado', () => {
		const balances = {
			'tron:native': '45100000', // 45.1 TRX ≈ 15.33
			'bitcoin:native': '120000', // 0.0012 BTC ≈ 92.4
			[find('tron', 'USDT').id]: '820000000', // 820
		}
		const views = DEFAULT_ASSETS.map(({ chainKey, symbol }) => toAssetView(find(chainKey, symbol), balances, PRICES))
		const sorted = sortAssets(views).map(v => `${v.chainKey}:${v.symbol}`)
		// Los QUSD primero aunque estén en cero (BNB Chain y luego Stacks); después por valor
		expect(sorted.slice(0, 5)).toEqual(['bsc:QUSD', 'stacks:QUSD', 'tron:USDT', 'bitcoin:BTC', 'tron:TRX'])
		// ceros después, en el orden de la lista base
		expect(sorted.slice(5)).toEqual(['tron:USDC', 'bsc:USDT', 'bsc:USDC', 'solana:USDT', 'solana:USDC', 'ethereum:ETH', 'base:ETH', 'bsc:BNB', 'solana:SOL'])
		expect(totalUsd(views)).toBeCloseTo(820 + 92.4 + 15.334, 2)
	})
})

describe('orden manual', () => {
	const views = ['tron:TRX', 'bitcoin:BTC', 'stacks:QUSD', 'bsc:QUSD', 'ethereum:ETH', 'solana:SOL'].map(key => {
		const [chainKey, symbol] = key.split(':')
		return toAssetView(find(chainKey, symbol), {}, PRICES)
	})
	const label = list => list.map(v => `${v.chainKey}:${v.symbol}`)

	test('vacío = automático', () => {
		expect(sortAssets(views, [])).toEqual(sortAssets(views))
	})

	test('un orden guardado sin los QUSD los deja primero, y lo demás no ordenado va detrás en automático', () => {
		const order = [find('solana', 'SOL').id, find('tron', 'TRX').id]
		const sorted = label(sortAssets(views, order))
		expect(sorted.slice(0, 4)).toEqual(['bsc:QUSD', 'stacks:QUSD', 'solana:SOL', 'tron:TRX'])
		// el resto, en el orden automático de siempre
		const autoRest = label(sortAssets(views)).filter(k => !['bsc:QUSD', 'stacks:QUSD', 'solana:SOL', 'tron:TRX'].includes(k))
		expect(sorted.slice(4)).toEqual(autoRest)
	})

	test('el usuario mueve los QUSD como cualquier otro: por separado y hasta el final', () => {
		const wanted = ['tron:TRX', 'stacks:QUSD', 'bitcoin:BTC', 'ethereum:ETH', 'solana:SOL', 'bsc:QUSD']
		const order = wanted.map(key => find(...key.split(':')).id)
		expect(label(sortAssets(views, order))).toEqual(wanted)
	})

	test('ids del orden que ya no existen no rompen nada', () => {
		expect(label(sortAssets(views, ['fantasma:native']))).toEqual(label(sortAssets(views)))
	})
})

describe('activos fijados por el usuario', () => {
	const views = ['tron:TRX', 'bitcoin:BTC', 'stacks:QUSD', 'bsc:QUSD', 'solana:SOL'].map(key => toAssetView(find(...key.split(':')), {}, PRICES))
	const ids = list => list.map(v => v.id)
	const btc = find('bitcoin', 'BTC').id
	const sol = find('solana', 'SOL').id

	test('van delante de todo, QUSD incluido, con orden automático y con manual', () => {
		const rest = sorted => sorted.filter(id => id !== btc)
		const auto = ids(sortAssets(views, [], [btc]))
		expect(auto[0]).toBe(btc)
		expect(rest(auto)).toEqual(rest(ids(sortAssets(views))))
		const order = [sol, btc]
		const manual = ids(sortAssets(views, order, [btc]))
		expect(manual[0]).toBe(btc)
		expect(rest(manual)).toEqual(rest(ids(sortAssets(views, order))))
	})

	test('fijar pone el último en el primer puesto; repetir lo suelta', () => {
		const pinned = togglePinned(togglePinned([], btc), sol)
		expect(ids(sortAssets(views, [], pinned)).slice(0, 2)).toEqual([sol, btc])
		expect(togglePinned(pinned, sol)).toEqual([btc])
	})

	test('un fijado que no está a la vista no altera el resto', () => {
		expect(ids(sortAssets(views, [], ['fantasma:native']))).toEqual(ids(sortAssets(views)))
	})
})

describe('moveItem', () => {
	test('mueve hacia abajo y hacia arriba sin mutar', () => {
		const list = ['a', 'b', 'c', 'd']
		expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
		expect(moveItem(list, 3, 1)).toEqual(['a', 'd', 'b', 'c'])
		expect(list).toEqual(['a', 'b', 'c', 'd'])
	})

	test('acota los extremos', () => {
		expect(moveItem(['a', 'b'], 0, 9)).toEqual(['b', 'a'])
		expect(moveItem(['a', 'b'], 5, 0)).toEqual(['a', 'b'])
	})
})

describe('exploradores', () => {
	test('tx y address desde el template del registry', () => {
		expect(explorerTxUrl(bundled.chains.bsc, '0xabc')).toBe('https://bscscan.com/tx/0xabc')
		expect(explorerAddressUrl(bundled.chains.bsc, '0x1')).toBe('https://bscscan.com/address/0x1')
		expect(explorerAddressUrl(bundled.chains.tron, 'TX')).toBe('https://tronscan.org/#/address/TX')
		expect(explorerAddressUrl(bundled.chains.bitcoin, 'bc1q')).toBe('https://mempool.space/address/bc1q')
		expect(explorerAddressUrl(bundled.chains.stacks, 'SPX')).toBe('https://explorer.hiro.so/address/SPX?chain=mainnet')
		expect(explorerTxUrl(bundled.chains.solana, 'sig')).toBe('https://solscan.io/tx/sig')
		expect(explorerAddressUrl(bundled.chains.solana, 'Hx')).toBe('https://solscan.io/account/Hx')
		expect(find('solana', 'USDT')).toMatchObject({ stable: true, decimals: 6, contract: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', networkTick: 'SOL' })
		expect(find('solana', 'SOL')).toMatchObject({ id: 'solana:native', decimals: 9, priceTick: 'SOL', logoTick: 'SOL' })
		expect(find('stacks', 'QUSD')).toMatchObject({ stable: true, decimals: 8, contract: 'SP14CTSJZNKZ7YTR6C84368J2QXRW8RC20GSQ8KS2.QUSD::QUSD', networkTick: 'STX', priceTick: 'QUSD' })
		expect(byId['bitcoin:native']).toBeDefined()
	})
})

describe('puente con el catálogo de QvaPay', () => {
	const COINS = [
		{ tick: 'USDT', network: 'TRON' }, { tick: 'USDTBSC', network: 'BSC' }, { tick: 'USDCTRC20', network: 'TRON' },
		{ tick: 'BNBBSC', network: 'BSC' }, { tick: 'TRX', network: 'TRON' }, { tick: 'ETH', network: 'ETH' },
		{ tick: 'USDCBASE', network: 'BASE' }, { tick: 'USDTMATIC', network: 'POL' }, { tick: 'MATICMAINNET', network: null },
		{ tick: 'BTC', network: 'BTC' }, { tick: 'BTCLN', network: 'BTC' }, { tick: 'USDTSOL', network: 'SOL' }, { tick: 'EURCBASE', network: 'BASE' },
		{ tick: 'SOL', network: null }, { tick: 'USDCSOL', network: 'SOL' }, { tick: 'TRUMP', network: 'SOL' },
		{ tick: 'QUSDBSC', network: 'BSC' },
	]
	const id = (tick) => findAssetForCoin(catalog, COINS.find(c => c.tick === tick))?.id ?? null

	test('moneda → activo por red y símbolo', () => {
		expect(id('USDT')).toBe(find('tron', 'USDT').id)
		expect(id('USDTBSC')).toBe(find('bsc', 'USDT').id)
		expect(id('USDCTRC20')).toBe(find('tron', 'USDC').id)
		expect(id('BNBBSC')).toBe('bsc:native')
		expect(id('TRX')).toBe('tron:native')
		expect(id('ETH')).toBe('ethereum:native')
		expect(id('USDCBASE')).toBe(find('base', 'USDC').id)
		expect(id('USDTMATIC')).toBe(find('polygon', 'USDT').id)
		expect(id('BTC')).toBe('bitcoin:native')
		// Solana: tokens con network 'SOL'; el SOL nativo viene SIN network en /coins/v2
		expect(id('USDTSOL')).toBe(find('solana', 'USDT').id)
		expect(id('USDCSOL')).toBe(find('solana', 'USDC').id)
		expect(id('SOL')).toBe('solana:native')
		// QUSD en BNB Chain (moneda de depósito de qpweb): al de BSC, nunca al de Stacks
		expect(id('QUSDBSC')).toBe(find('bsc', 'QUSD').id)
	})

	test('sin puente: Lightning, redes ajenas, tokens fuera del registry, sin network', () => {
		expect(id('BTCLN')).toBeNull() // comparte network BTC pero es Lightning, no on-chain
		expect(id('TRUMP')).toBeNull() // token de Solana fuera del registry
		expect(id('EURCBASE')).toBeNull()
		expect(id('MATICMAINNET')).toBeNull()
	})

	test('activo → moneda (primera que casa)', () => {
		expect(findCoinForAsset(COINS, catalog, find('tron', 'USDT')).tick).toBe('USDT')
		expect(findCoinForAsset(COINS, catalog, find('bsc', 'BNB')).tick).toBe('BNBBSC')
		expect(findCoinForAsset(COINS, catalog, find('polygon', 'USDC'))).toBeNull()
		expect(findCoinForAsset(COINS, catalog, find('bsc', 'QUSD')).tick).toBe('QUSDBSC')
		expect(findCoinForAsset(COINS, catalog, find('stacks', 'QUSD'))).toBeNull()
	})
})

describe('isSameAddress', () => {
	test('EVM no distingue mayúsculas (checksum EIP-55)', () => {
		expect(isSameAddress('evm', '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', '0x9858effd232b4033e47d90003d41ec34ecaeda94')).toBe(true)
		expect(isSameAddress('evm', '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', '0x9858EfFD232B4033E47d90003D41EC34EcaEda95')).toBe(false)
	})

	test('bech32 no distingue mayúsculas; base58 sí', () => {
		expect(isSameAddress('btc', 'BC1QCR8TE4KR609GCAWUTMRZA0J4XV80JY8Z306FYU', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu')).toBe(true)
		expect(isSameAddress('btc', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', '1a1zp1ep5qgefi2dmptftl5slmv7divfna')).toBe(false)
		expect(isSameAddress('tron', 'TWqvtpZkwfpbjujqJtzLsVx5bm79wFDJTg', 'twqvtpzkwfpbjujqjtzlsvx5bm79wfdjtg')).toBe(false)
		expect(isSameAddress('solana', 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk')).toBe(true)
	})

	test('espacios alrededor no cuentan y vacío nunca es la misma', () => {
		expect(isSameAddress('tron', ' TWqvtpZkwfpbjujqJtzLsVx5bm79wFDJTg ', 'TWqvtpZkwfpbjujqJtzLsVx5bm79wFDJTg')).toBe(true)
		expect(isSameAddress('evm', '', '')).toBe(false)
	})
})
