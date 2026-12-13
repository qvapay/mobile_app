/**
 * Lo que una dApp dice de sí misma llega a pantallas de confianza: se sanea una vez.
 * @jest-environment node
 */
import { cleanText, peerView, redirectTarget, sessionView } from './sessions'

test('texto: sin controles, sin marcas de dirección, acotado', () => {
	// U+202E invierte el texto: «Uniswap‮gro.live» se leería terminado en «evil.org»
	expect(cleanText('Uni‮swap​\u0000  \n App﻿', 60)).toBe('Uniswap App')
	expect(cleanText('x'.repeat(100), 10)).toHaveLength(10)
	for (const bad of [null, undefined, 5, {}, ['a']]) expect(cleanText(bad, 10)).toBe('')
})

test('metadatos de la dApp', () => {
	expect(peerView({ name: ' Uniswap ', description: 'Swap', url: 'https://app.uniswap.org', icons: ['http://x/i.png', 'data:image/png;base64,AAA', 'https://app.uniswap.org/logo.svg', 'https://app.uniswap.org/logo.png'] })).toEqual({
		name: 'Uniswap',
		description: 'Swap',
		host: 'app.uniswap.org',
		url: 'https://app.uniswap.org',
		icon: 'https://app.uniswap.org/logo.png',
	})
	expect(peerView({ name: 5, url: 'javascript:alert(1)', icons: 'no' })).toEqual({ name: '', description: '', host: null, url: null, icon: null })
	expect(peerView(null).host).toBeNull()
})

test('una sesión lista para pintar', () => {
	const view = sessionView({
		topic: 't1',
		expiry: 1_800_000_000,
		peer: { metadata: { name: 'PancakeSwap', url: 'https://pancakeswap.finance', icons: [] } },
		namespaces: { eip155: { accounts: ['eip155:56:0xabc', 'eip155:1:0xabc', 7], methods: ['personal_sign', 'eth_sendTransaction'] }, solana: { accounts: ['solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:So1'], methods: ['solana_signMessage'] } },
	})
	expect(view.chains).toEqual(['eip155:56', 'eip155:1', 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'])
	expect(view.accounts).toHaveLength(3)
	expect(view.methods).toEqual(['personal_sign', 'eth_sendTransaction', 'solana_signMessage'])
	expect(view.expiresAt).toBe(1_800_000_000_000)
	expect(view.peer.host).toBe('pancakeswap.finance')
})

test('a dónde volver tras contestar', () => {
	expect(redirectTarget({ redirect: { native: 'metamask://', universal: 'https://x.org/app' } })).toBe('metamask://')
	expect(redirectTarget({ redirect: { universal: 'https://dapp.org/wc' } })).toBe('https://dapp.org/wc')
	// Nunca a la propia app ni a algo que ejecute o lea
	for (const native of ['qvapay://send?to=x', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'intent://x#Intent;end', 'sin-esquema', 'app ://x', 7]) {
		expect(redirectTarget({ redirect: { native } })).toBeNull()
	}
	expect(redirectTarget({ redirect: { native: 'javascript:1', universal: 'http://sin-tls.org' } })).toBeNull()
	expect(redirectTarget(null)).toBeNull()
})
