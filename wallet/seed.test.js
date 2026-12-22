/**
 * @jest-environment node
 *
 * Quiz de backup: la palabra correcta NO puede tener posición predecible
 * entre las opciones (un usuario reportó que "siempre era la primera") y las
 * opciones nunca se repiten aunque la frase tenga palabras duplicadas.
 */
import { buildQuiz, pickQuizPositions, QUIZ_QUESTIONS, QUIZ_OPTIONS, secureRandomInt, shuffleSecure } from './seed'

const WORDS = 'legal winner thank year wave sausage worth useful legal winner thank yellow'.split(' ')

describe('secureRandomInt', () => {
	test('siempre dentro de rango', () => {
		for (let i = 0; i < 2000; i++) {
			const value = secureRandomInt(7)
			expect(value).toBeGreaterThanOrEqual(0)
			expect(value).toBeLessThan(7)
		}
		expect(secureRandomInt(1)).toBe(0)
	})
})

describe('shuffleSecure', () => {
	test('no muta la entrada y conserva los elementos', () => {
		const input = ['a', 'b', 'c', 'd']
		const output = shuffleSecure(input)
		expect(input).toEqual(['a', 'b', 'c', 'd'])
		expect([...output].sort()).toEqual(input)
	})

	test('reparto uniforme de la primera posición (3 opciones)', () => {
		const RUNS = 30000
		const counts = { a: 0, b: 0, c: 0 }
		for (let i = 0; i < RUNS; i++) counts[shuffleSecure(['a', 'b', 'c'])[0]]++
		Object.values(counts).forEach(count => {
			// 1/3 ± 2 puntos: holgura de ~7 sigmas, el test no es flaky
			expect(count / RUNS).toBeGreaterThan(0.31)
			expect(count / RUNS).toBeLessThan(0.357)
		})
	})
})

describe('buildQuiz', () => {
	test('4 preguntas en posiciones distintas, 3 opciones con la correcta', () => {
		const quiz = buildQuiz(WORDS)
		expect(QUIZ_QUESTIONS).toBe(4)
		expect(quiz).toHaveLength(QUIZ_QUESTIONS)
		expect(new Set(quiz.map(q => q.position)).size).toBe(QUIZ_QUESTIONS)
		quiz.forEach(({ position, options }) => {
			expect(options).toHaveLength(QUIZ_OPTIONS)
			expect(options).toContain(WORDS[position])
			// "legal/winner/thank" están duplicadas en la frase: jamás dos opciones iguales
			expect(new Set(options).size).toBe(QUIZ_OPTIONS)
		})
	})

	test('la correcta no cae siempre en el mismo índice', () => {
		const RUNS = 3000
		const hits = [0, 0, 0]
		for (let i = 0; i < RUNS; i++) {
			const [{ position, options }] = buildQuiz(WORDS, 1)
			hits[options.indexOf(WORDS[position])]++
		}
		hits.forEach(count => {
			expect(count / RUNS).toBeGreaterThan(0.28)
			expect(count / RUNS).toBeLessThan(0.39)
		})
	})

	test('la fuente aleatoria es inyectable (determinista en tests)', () => {
		let next = 11
		const descending = (max) => next-- % max
		expect(pickQuizPositions(12, 3, descending)).toEqual([9, 10, 11])
	})
})

describe('mnemonicToSeedAsync', () => {
	const PHRASE = WORDS.join(' ')
	const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
	const withSubtle = subtle => Object.defineProperty(globalThis, 'crypto', { value: { subtle }, configurable: true })
	const fresh = () => { let seed; jest.isolateModules(() => { seed = require('./seed') }); return seed }

	afterEach(() => Object.defineProperty(globalThis, 'crypto', original))

	test('da la misma seed que el síncrono, también con espacios y mayúsculas', async () => {
		const real = original.get ? original.get.call(globalThis).subtle : original.value.subtle
		const deriveBits = jest.fn((...args) => real.deriveBits(...args))
		withSubtle({ importKey: (...args) => real.importKey(...args), deriveBits })
		const { mnemonicToSeed, mnemonicToSeedAsync } = fresh()
		expect([...await mnemonicToSeedAsync(`  ${PHRASE.toUpperCase()} `)]).toEqual([...mnemonicToSeed(PHRASE)])
		// El vector conocido + la frase: de verdad pasó por el nativo
		expect(deriveBits).toHaveBeenCalledTimes(2)
	})

	test.each([
		['sin PBKDF2 nativo', undefined],
		['si el nativo falla', { importKey: () => Promise.reject(new Error('no')), deriveBits: jest.fn() }],
		['si el nativo da otra cosa', { importKey: async () => ({}), deriveBits: async () => new Uint8Array(64).buffer }],
	])('%s usa el síncrono', async (_name, subtle) => {
		withSubtle(subtle)
		const { mnemonicToSeed, mnemonicToSeedAsync } = fresh()
		expect([...await mnemonicToSeedAsync(PHRASE)]).toEqual([...mnemonicToSeed(PHRASE)])
	})

	test('una frase inválida se rechaza igual que en el síncrono', async () => {
		await expect(fresh().mnemonicToSeedAsync('hola mundo')).rejects.toThrow()
	})
})
