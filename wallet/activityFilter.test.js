/** @jest-environment node */
import { activityTypesFor, filterActivity } from './activityFilter'
import { splitDust } from './dust'

const ITEMS = [
	{ hash: 'recibido', direction: 'in', amount: '1' },
	{ hash: 'enviado', direction: 'out', amount: '1' },
	{ hash: 'propio', direction: 'self', amount: '1' },
	{ hash: 'comision', kind: 'fee', direction: 'out', amount: '0.000005' },
	{ hash: 'staking', direction: 'out', amount: '1', activity: 'stake' },
	{ hash: 'retiro', direction: 'in', amount: '1', activity: 'withdraw' },
	{ hash: 'suplantacion', direction: 'out', amount: '0' },
]
const run = (direction, hiddenTypes = []) => filterActivity(ITEMS, { direction, hiddenTypes, activityOf: tx => tx.activity ?? null }).map(tx => tx.hash)

test('sin filtros devuelve la misma lista', () => {
	expect(filterActivity(ITEMS, { direction: 'all', hiddenTypes: [], activityOf: () => null })).toBe(ITEMS)
})

test('entradas y salidas: lo que se pinta sin signo no es ninguna de las dos', () => {
	expect(run('in')).toEqual(['recibido', 'retiro'])
	expect(run('out')).toEqual(['enviado', 'comision'])
})

test('tipos ocultos, solos y junto al sentido', () => {
	expect(run('all', ['fee', 'staking'])).toEqual(['recibido', 'enviado', 'propio', 'suplantacion'])
	expect(run('out', ['fee'])).toEqual(['enviado'])
})

test('un token no tiene tipos que elegir', () => {
	expect(activityTypesFor({ contract: 'Es9v', kind: 'solana' })).toEqual([])
	expect(activityTypesFor({ contract: null, kind: 'evm' })).toEqual(['transfer', 'fee'])
	expect(activityTypesFor({ contract: null, kind: 'solana' })).toContain('staking')
})

test('el importe mínimo elegido esconde entradas, nunca lo que sale', () => {
	const items = [{ direction: 'in', amount: '0.000754' }, { direction: 'out', amount: '0.000754' }]
	expect(splitDust(items, 57.59).dust).toHaveLength(0)
	expect(splitDust(items, 57.59, 0.1).dust).toEqual([items[0]])
})
