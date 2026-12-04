/**
 * «Repetir» una transferencia: qué transacciones lo ofrecen y con qué params
 * se abre Send.
 * @jest-environment node
 */
import { repeatTransferParams, repeatAmount } from './repeatTransfer'

const ME = { uuid: 'me-1', username: 'yo' }
const ANA = { uuid: 'ana-9', username: 'ana' }

/** Transferencia que YO envié a Ana, en forma detalle (minúsculas). */
const sent = (overrides = {}) => ({
	uuid: 'tx-1',
	amount: '25.00',
	description: 'para el café',
	status: 'paid',
	created_at: '2026-12-01T10:00:00Z',
	updated_at: '2026-12-01T10:00:00Z',
	remote_id: 'TRANSFER_TO_42',
	user: ANA,
	paid_by: ME,
	app: null,
	...overrides,
})

describe('repeatTransferParams', () => {
	test('a transfer I sent repeats to the same recipient with amount and note', () => {
		expect(repeatTransferParams(sent(), ME.uuid)).toEqual({ user_uuid: 'ana-9', send_amount: '25', description: 'para el café' })
	})

	test('also reads the list shape (PascalCase relations)', () => {
		const tx = sent({ user: undefined, paid_by: undefined, User: ANA, PaidBy: ME })
		expect(repeatTransferParams(tx, ME.uuid)).toEqual({ user_uuid: 'ana-9', send_amount: '25', description: 'para el café' })
	})

	test('a transfer I received does not repeat', () => {
		expect(repeatTransferParams(sent({ user: ME, paid_by: ANA }), ME.uuid)).toBeNull()
	})

	test('a payment made with App credentials does not repeat', () => {
		expect(repeatTransferParams(sent({ app: { uuid: 'app-1', name: 'Tienda' } }), ME.uuid)).toBeNull()
		expect(repeatTransferParams(sent({ App: { uuid: 'app-1', name: 'Tienda' } }), ME.uuid)).toBeNull()
	})

	test('anything that is not a user transfer does not repeat', () => {
		for (const remote_id of ['INVITE_TRANSFER_42', 'P2P_abc', 'WITHDRAW_7', '', null, undefined]) {
			expect(repeatTransferParams(sent({ remote_id }), ME.uuid)).toBeNull()
		}
	})

	test('a transfer to myself, without recipient or without a session does not repeat', () => {
		expect(repeatTransferParams(sent({ user: ME }), ME.uuid)).toBeNull()
		expect(repeatTransferParams(sent({ user: null }), ME.uuid)).toBeNull()
		expect(repeatTransferParams(sent(), null)).toBeNull()
		expect(repeatTransferParams(null, ME.uuid)).toBeNull()
	})

	test('the note the server writes for a transfer without note is dropped', () => {
		const params = repeatTransferParams(sent({ description: 'TRANSFER @yo → @ana' }), ME.uuid)
		expect(params).toEqual({ user_uuid: 'ana-9', send_amount: '25' })
		expect(repeatTransferParams(sent({ description: null }), ME.uuid)).toEqual({ user_uuid: 'ana-9', send_amount: '25' })
	})

	test('a sticker is kept only with GOLD, like the sticker picker', () => {
		const tx = sent({ description: ':sticker:ok.webm' })
		expect(repeatTransferParams(tx, ME.uuid, { isGold: true }).description).toBe(':sticker:ok.webm')
		expect(repeatTransferParams(tx, ME.uuid, { isGold: false })).toEqual({ user_uuid: 'ana-9', send_amount: '25' })
	})

	test('a zero or broken amount does not repeat', () => {
		expect(repeatTransferParams(sent({ amount: '0.00' }), ME.uuid)).toBeNull()
		expect(repeatTransferParams(sent({ amount: 'abc' }), ME.uuid)).toBeNull()
	})
})

describe('repeatAmount', () => {
	test('two decimals without trailing zeros', () => {
		expect(repeatAmount('10.00')).toBe('10')
		expect(repeatAmount('10.50')).toBe('10.5')
		expect(repeatAmount(10.25)).toBe('10.25')
		expect(repeatAmount('7.999')).toBe('8')
	})
})
