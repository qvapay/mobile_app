/**
 * El enlace de emparejamiento llega de una cámara o del portapapeles: solo pasa el de la
 * versión 2, con la forma exacta.
 * @jest-environment node
 */
import { MAX_WC_URI_LENGTH, parseWcUri } from './uri'

const TOPIC = 'a'.repeat(64)
const KEY = 'b'.repeat(64)
const NOW = 1_800_000_000_000
const good = `wc:${TOPIC}@2?relay-protocol=irn&symKey=${KEY}`

test('un emparejamiento v2 válido, con y sin caducidad', () => {
	expect(parseWcUri(good, NOW)).toEqual({ ok: true, uri: good, topic: TOPIC, expiresAt: null })
	const withExpiry = `${good}&expiryTimestamp=1800000300&methods=wc_sessionAuthenticate`
	expect(parseWcUri(`  ${withExpiry}\n`, NOW)).toEqual({ ok: true, uri: withExpiry, topic: TOPIC, expiresAt: 1_800_000_300_000 })
})

test('caducado', () => {
	expect(parseWcUri(`${good}&expiryTimestamp=1799999999`, NOW)).toEqual({ ok: false, problem: 'expired' })
})

test('lo que no es de WalletConnect', () => {
	for (const raw of ['', 'bitcoin:bc1q…', 'https://qvapay.com', 'Wc', null, undefined, 42, {}]) expect(parseWcUri(raw, NOW)).toEqual({ ok: false, problem: 'not-wc' })
})

test('WalletConnect v1 se distingue para poder explicarlo', () => {
	expect(parseWcUri(`wc:${'c'.repeat(36)}@1?bridge=https%3A%2F%2Fbridge&key=${KEY}`, NOW)).toEqual({ ok: false, problem: 'v1' })
})

test.each([
	['sin versión', `wc:${TOPIC}?relay-protocol=irn&symKey=${KEY}`],
	['versión 3', `wc:${TOPIC}@3?relay-protocol=irn&symKey=${KEY}`],
	['tema corto', `wc:${'a'.repeat(63)}@2?relay-protocol=irn&symKey=${KEY}`],
	['tema en mayúsculas', `wc:${'A'.repeat(64)}@2?relay-protocol=irn&symKey=${KEY}`],
	['sin clave', `wc:${TOPIC}@2?relay-protocol=irn`],
	['clave que no es hex', `wc:${TOPIC}@2?relay-protocol=irn&symKey=${'z'.repeat(64)}`],
	['otro relé', `wc:${TOPIC}@2?relay-protocol=waku&symKey=${KEY}`],
	['clave repetida', `${good}&symKey=${'c'.repeat(64)}`],
	['relé repetido', `${good}&relay-protocol=irn`],
	['caducidad que no es un número', `${good}&expiryTimestamp=mañana`],
	['con espacios dentro', `wc:${TOPIC}@2?relay-protocol=irn &symKey=${KEY}`],
	['demasiado largo', `${good}&x=${'1'.repeat(MAX_WC_URI_LENGTH)}`],
])('mal formado: %s', (_, raw) => {
	expect(parseWcUri(raw, NOW)).toEqual({ ok: false, problem: 'malformed' })
})
