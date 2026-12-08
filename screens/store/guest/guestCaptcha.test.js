/**
 * Puente del captcha: solo mensajes de la página de qpweb y con la forma del puente; el iframe
 * de Turnstile carga, los enlaces van al navegador.
 * @jest-environment node
 */
import { captchaNavigation, captchaUrl, guestWebOrderUrl, parseCaptchaMessage } from './guestCaptcha'

const PAGE = 'https://www.qvapay.com/captcha?theme=dark&lang=es'
const msg = (o) => JSON.stringify({ source: 'qvapay-captcha', ...o })

test('captchaUrl lleva tema e idioma', () => {
	expect(captchaUrl({ dark: true, lang: 'en' })).toBe('https://www.qvapay.com/captcha?theme=dark&lang=en')
	expect(captchaUrl({ dark: false, lang: 'pt' })).toBe('https://www.qvapay.com/captcha?theme=light&lang=pt')
})

describe('parseCaptchaMessage', () => {
	test('token de la página', () => {
		expect(parseCaptchaMessage(msg({ type: 'token', token: 'abc' }), PAGE)).toEqual({ type: 'token', token: 'abc' })
	})
	test('error de la página', () => {
		expect(parseCaptchaMessage(msg({ type: 'error', error: 110200 }), PAGE)).toEqual({ type: 'error', error: '110200' })
	})
	test('ignora otro origen, otra fuente, JSON roto y tokens vacíos', () => {
		expect(parseCaptchaMessage(msg({ type: 'token', token: 'abc' }), 'https://evil.com/captcha')).toBeNull()
		expect(parseCaptchaMessage(msg({ type: 'token', token: 'abc' }), 'https://qvapay.com.evil.com/')).toBeNull()
		expect(parseCaptchaMessage(JSON.stringify({ source: 'x', type: 'token', token: 'abc' }), PAGE)).toBeNull()
		expect(parseCaptchaMessage('{nope', PAGE)).toBeNull()
		expect(parseCaptchaMessage(msg({ type: 'token', token: '' }), PAGE)).toBeNull()
		expect(parseCaptchaMessage(msg({ type: 'token', token: 'x'.repeat(5000) }), PAGE)).toBeNull()
	})
})

describe('captchaNavigation', () => {
	test('la página del captcha y el iframe de Turnstile cargan dentro', () => {
		expect(captchaNavigation({ url: PAGE, isTopFrame: true })).toBe('allow')
		expect(captchaNavigation({ url: 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x', isTopFrame: false })).toBe('allow')
		expect(captchaNavigation({ url: 'about:blank', isTopFrame: false })).toBe('allow')
	})
	test('otra página del marco principal va al navegador; un iframe ajeno no carga', () => {
		expect(captchaNavigation({ url: 'https://www.cloudflare.com/privacypolicy/', isTopFrame: true })).toBe('external')
		expect(captchaNavigation({ url: 'https://www.qvapay.com/p2p', isTopFrame: true })).toBe('external')
		expect(captchaNavigation({ url: 'https://ads.example.com/', isTopFrame: false })).toBe('block')
		expect(captchaNavigation({ url: 'javascript:alert(1)', isTopFrame: true })).toBe('block')
	})
})

test('guestWebOrderUrl lleva el producto', () => {
	expect(guestWebOrderUrl({ source: 'topup', country: 'mx', brand: 'Telcel' })).toBe('https://www.qvapay.com/order/new?source=topup&country=MX&brand=Telcel')
	expect(guestWebOrderUrl({ source: 'esim' })).toBe('https://www.qvapay.com/order/new?source=esim')
})
