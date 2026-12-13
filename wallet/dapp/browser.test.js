/**
 * @jest-environment node
 */
import vm from 'vm'

import { buildDelivery, buildProviderScript, isReadMethod, originOfUrl, parseBrowserMessage, readParams, wcUriOfUrl } from './browser'

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const ORIGIN = 'https://app.uniswap.org'
const message = extra => JSON.stringify({ qp: TOKEN, origin: ORIGIN, id: 1, method: 'eth_chainId', ...extra })

describe('originOfUrl', () => {
	it('da el origen https sin ruta', () => {
		expect(originOfUrl('https://app.uniswap.org/swap?x=1')).toBe(ORIGIN)
		expect(originOfUrl('HTTPS://App.Uniswap.org')).toBe(ORIGIN)
	})

	it('rechaza http, usuario@, puerto y lo que no es una URL', () => {
		expect(originOfUrl('http://app.uniswap.org')).toBeNull()
		expect(originOfUrl('https://app.uniswap.org@evil.com/')).toBeNull()
		expect(originOfUrl('https://app.uniswap.org:8443/')).toBeNull()
		expect(originOfUrl('about:blank')).toBeNull()
		expect(originOfUrl(null)).toBeNull()
	})
})

describe('parseBrowserMessage', () => {
	it('lee una llamada del guion', () => {
		expect(parseBrowserMessage(message({ params: ['0x1'] }), TOKEN, `${ORIGIN}/swap`)).toEqual({ origin: ORIGIN, call: { id: 1, method: 'eth_chainId', params: ['0x1'] } })
	})

	it('descarta otro testigo: un iframe no lo conoce', () => {
		expect(parseBrowserMessage(message({ qp: 'f'.repeat(32) }), TOKEN, ORIGIN)).toBeNull()
		expect(parseBrowserMessage(message({ qp: undefined }), TOKEN, ORIGIN)).toBeNull()
	})

	it('el origen es el de la página que ve la app, no el que dice el mensaje', () => {
		expect(parseBrowserMessage(message(), TOKEN, 'https://evil.com/')).toBeNull()
		expect(parseBrowserMessage(message({ origin: 'https://evil.com' }), TOKEN, ORIGIN)).toBeNull()
		expect(parseBrowserMessage(message(), TOKEN, 'http://app.uniswap.org')).toBeNull()
	})

	it('descarta lo que no tiene forma de llamada', () => {
		expect(parseBrowserMessage('no json', TOKEN, ORIGIN)).toBeNull()
		expect(parseBrowserMessage(message({ id: '1' }), TOKEN, ORIGIN)).toBeNull()
		expect(parseBrowserMessage(message({ id: -1 }), TOKEN, ORIGIN)).toBeNull()
		expect(parseBrowserMessage(message({ method: 'eth_call; drop' }), TOKEN, ORIGIN)).toBeNull()
		expect(parseBrowserMessage(message({ params: 'x'.repeat(300 * 1024) }), TOKEN, ORIGIN)).toBeNull()
	})
})

describe('lecturas', () => {
	it('nada que firme o difunda es una lectura', () => {
		expect(isReadMethod('eth_call')).toBe(true)
		for (const method of ['eth_sendRawTransaction', 'eth_sendTransaction', 'eth_sign', 'personal_sign', 'eth_signTypedData_v4', 'eth_newFilter']) expect(isReadMethod(method)).toBe(false)
	})

	it('los parámetros son una lista o nada', () => {
		expect(readParams(undefined)).toEqual([])
		expect(readParams(['a'])).toEqual(['a'])
		expect(readParams({ a: 1 })).toBeNull()
	})
})

describe('wcUriOfUrl', () => {
	const wc = 'wc:7f6e504bfad60b485450578e05678ed3e8e8c4751d3c6160be17160d63ec90f9@2?relay-protocol=irn&symKey=587d5484ce2a2a6ee3ba1962fdd7e8588e06200c46823bd18fbd67def96ad303'

	it('saca el wc: del enlace a otra wallet', () => {
		expect(wcUriOfUrl(wc)).toBe(wc)
		expect(wcUriOfUrl(`metamask://wc?uri=${encodeURIComponent(wc)}`)).toBe(wc)
		expect(wcUriOfUrl(`https://link.trustwallet.com/wc?uri=${encodeURIComponent(encodeURIComponent(wc))}`)).toBe(wc)
	})

	it('null sin wc:', () => {
		expect(wcUriOfUrl('https://app.uniswap.org/?uri=https%3A%2F%2Fx.com')).toBeNull()
		expect(wcUriOfUrl('metamask://dapp/app.uniswap.org')).toBeNull()
	})
})

describe('buildDelivery', () => {
	it('el contenido no puede salirse del literal', () => {
		const script = buildDelivery({ id: 1, result: '</script><script>alert(1) ' })
		expect(script).not.toContain('<')
		expect(script).not.toContain(' ')
		expect(vm.runInNewContext(script, { window: { __qvapayWallet: () => {} } })).toBe(true)
	})
})

describe('guion del proveedor', () => {
	const boot = (top = true) => {
		const posted = []
		const events = []
		const listeners = {}
		const window = {
			ReactNativeWebView: { postMessage: text => posted.push(JSON.parse(text)) },
			addEventListener: (name, fn) => { (listeners[name] = listeners[name] || []).push(fn) },
			dispatchEvent: event => { events.push(event); (listeners[event.type] || []).forEach(fn => fn(event)); return true },
		}
		window.top = top ? window : {}
		class Event { constructor(type) { this.type = type } }
		class CustomEvent extends Event { constructor(type, init) { super(type); this.detail = init.detail } }
		const context = vm.createContext({ window, location: { origin: ORIGIN }, JSON, Promise, Object, Error, String, parseInt, Event, CustomEvent })
		vm.runInContext(buildProviderScript(TOKEN, 'data:image/png;base64,AAAA'), context)
		const deliver = delivery => vm.runInContext(buildDelivery(delivery), context)
		return { window, posted, events, deliver }
	}

	it('exige un testigo hex', () => {
		expect(() => buildProviderScript('"); alert(1); ("', 'x')).toThrow()
	})

	it('no se instala en un iframe', () => {
		expect(boot(false).window.ethereum).toBeUndefined()
	})

	it('anuncia la wallet por EIP-6963 y pide la red al arrancar', () => {
		const { window, posted, events } = boot()
		const announce = events.find(event => event.type === 'eip6963:announceProvider')
		expect(announce.detail.info).toMatchObject({ name: 'QvaPay', rdns: 'com.qvapay' })
		expect(announce.detail.provider).toBe(window.ethereum)
		expect(posted[0]).toEqual({ qp: TOKEN, origin: ORIGIN, id: 1, method: 'eth_chainId' })
	})

	it('una llamada viaja con testigo y origen, y se resuelve con su respuesta', async () => {
		const { window, posted, deliver } = boot()
		const promise = window.ethereum.request({ method: 'eth_requestAccounts' })
		const sent = posted[posted.length - 1]
		expect(sent).toMatchObject({ qp: TOKEN, origin: ORIGIN, method: 'eth_requestAccounts' })
		deliver({ id: sent.id, result: ['0xabc'] })
		await expect(promise).resolves.toEqual(['0xabc'])
		expect(window.ethereum.selectedAddress).toBe('0xabc')
	})

	it('un error llega con su código', async () => {
		const { window, posted, deliver } = boot()
		const promise = window.ethereum.request({ method: 'personal_sign', params: ['0x00', '0xabc'] })
		deliver({ id: posted[posted.length - 1].id, error: { code: 4001, message: 'User rejected the request.' } })
		await expect(promise).rejects.toMatchObject({ code: 4001 })
	})

	it('los eventos llegan a quien escucha', () => {
		const { window, deliver } = boot()
		const seen = []
		window.ethereum.on('chainChanged', id => seen.push(id))
		deliver({ event: 'chainChanged', data: '0x38' })
		expect(seen).toEqual(['0x38'])
		expect(window.ethereum.chainId).toBe('0x38')
		expect(window.ethereum.networkVersion).toBe('56')
	})

	it('pisar el puente después no desvía las llamadas', () => {
		const { window, posted } = boot()
		window.ReactNativeWebView.postMessage = () => { throw new Error('pisado') }
		window.ethereum.request({ method: 'eth_accounts' })
		expect(posted[posted.length - 1].method).toBe('eth_accounts')
	})
})
