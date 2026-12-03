/**
 * @jest-environment node
 */
import { phoneCodeChannel } from './phoneCodeChannel'

describe('phoneCodeChannel', () => {
	test('lee el canal de la respuesta', () => {
		expect(phoneCodeChannel({ success: true, channel: 'whatsapp' })).toBe('whatsapp')
		expect(phoneCodeChannel({ success: true, channel: 'telegram' })).toBe('telegram')
	})

	test('un código reutilizado no es un envío nuevo', () => {
		expect(phoneCodeChannel({ success: true, channel: 'telegram', reused: true })).toBe('reused')
	})

	test('sin canal (backend anterior) es Telegram, como antes', () => {
		expect(phoneCodeChannel({ success: true })).toBe('telegram')
		expect(phoneCodeChannel(undefined)).toBe('telegram')
		expect(phoneCodeChannel('ok')).toBe('telegram')
	})
})
