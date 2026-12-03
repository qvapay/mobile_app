/**
 * El QPIcon real (en el resto de suites es un host 'QPIcon'): pinta trazados de Lineicons con
 * relleno y los propios con trazo, del color pedido, y se esconde a los lectores de pantalla.
 * @jest-environment node
 */
import { act, create } from 'react-test-renderer'

jest.unmock('./QPIcon')
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Svg: 'Svg', Path: 'Path' }))
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	const theme = createTheme(true)
	return { useTheme: () => ({ theme }) }
})

const QPIcon = jest.requireActual('./QPIcon').default

const render = async (props) => {
	let tree
	await act(async () => { tree = create(<QPIcon {...props} />) })
	return tree
}

describe('QPIcon (real)', () => {
	test('a Lineicons glyph renders filled paths in the given color and size', async () => {
		const tree = await render({ name: 'wallet', size: 24, color: '#123456' })
		const svg = tree.root.findByType('Svg')
		expect(svg.props.width).toBe(24)
		const paths = tree.root.findAllByType('Path')
		expect(paths.length).toBeGreaterThan(0)
		paths.forEach(path => expect(path.props.fill).toBe('#123456'))
	})

	test('every icon is filled, never stroked (no hand-drawn glyphs left)', async () => {
		const tree = await render({ name: 'qrcode', color: '#ABCDEF' })
		const paths = tree.root.findAllByType('Path')
		expect(paths.length).toBeGreaterThan(0)
		paths.forEach(path => { expect(path.props.fill).toBe('#ABCDEF'); expect(path.props.stroke).toBeUndefined() })
	})

	test('hidden from accessibility unless labelled', async () => {
		const plain = await render({ name: 'copy' })
		expect(plain.root.findByType('Svg').props.accessible).toBeFalsy()
		const labelled = await render({ name: 'copy', accessibilityLabel: 'Copiar' })
		expect(labelled.root.findByType('Svg').props.accessibilityLabel).toBe('Copiar')
	})

	test('an unknown name renders nothing', async () => {
		const spy = jest.spyOn(console, 'warn').mockImplementation(() => { })
		const tree = await render({ name: 'not-an-icon' })
		expect(tree.toJSON()).toBeNull()
		spy.mockRestore()
	})
})
