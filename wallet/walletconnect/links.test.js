/**
 * Enlaces que abren la app por WalletConnect.
 * @jest-environment node
 */
import { isWalletConnectLink, parseWalletConnectLink } from './links'

const TOPIC = 'a'.repeat(64)
const WC = `wc:${TOPIC}@2?relay-protocol=irn&symKey=${'b'.repeat(64)}`

test('wc: a secas', () => {
	expect(parseWalletConnectLink(WC)).toEqual({ kind: 'pair', uri: WC })
	expect(isWalletConnectLink(WC)).toBe(true)
})

test('qvapay://wc?uri= codificado, sin codificar y codificado dos veces', () => {
	const once = encodeURIComponent(WC)
	expect(parseWalletConnectLink(`qvapay://wc?uri=${once}`)).toEqual({ kind: 'pair', uri: WC })
	// Sin codificar, los parámetros del wc: parecen del enlace de fuera: se toma todo lo que sigue a uri=
	expect(parseWalletConnectLink(`qvapay://wc?uri=${WC}`)).toEqual({ kind: 'pair', uri: WC })
	expect(parseWalletConnectLink(`qvapay://wc?uri=${encodeURIComponent(once)}`)).toEqual({ kind: 'pair', uri: WC })
	expect(parseWalletConnectLink(`https://www.qvapay.com/wc?uri=${once}`)).toEqual({ kind: 'pair', uri: WC })
	expect(parseWalletConnectLink(`QVAPAY://wc/?uri=${once}`)).toEqual({ kind: 'pair', uri: WC })
})

test('sin uri: solo trae la app al frente', () => {
	expect(parseWalletConnectLink('qvapay://wc')).toEqual({ kind: 'wake', sessionTopic: null })
	expect(parseWalletConnectLink(`qvapay://wc?requestId=1765400000000123&sessionTopic=${TOPIC}`)).toEqual({ kind: 'wake', sessionTopic: TOPIC })
	expect(parseWalletConnectLink('qvapay://wc?sessionTopic=no-es-un-tema')).toEqual({ kind: 'wake', sessionTopic: null })
	// Un `uri` que no es un wc: no se le pasa a nadie
	expect(parseWalletConnectLink('qvapay://wc?uri=https%3A%2F%2Fevil.com')).toEqual({ kind: 'wake', sessionTopic: null })
	expect(parseWalletConnectLink('qvapay://wc?uri=wc%ZZ')).toEqual({ kind: 'wake', sessionTopic: null })
})

test('lo demás no es de WalletConnect', () => {
	for (const url of ['qvapay://send', 'qvapay://wcabc', 'qvapay://wc-otra', 'https://www.qvapay.com/wcx?uri=wc:1', 'https://evil.com/wc?uri=wc:1', 'https://www.qvapay.com/p2p/abc', '', null, 5]) {
		expect(parseWalletConnectLink(url)).toBeNull()
		expect(isWalletConnectLink(url)).toBe(false)
	}
})
