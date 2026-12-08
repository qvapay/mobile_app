/**
 * Render tests for the design-system primitives (ui/DESIGN.md). One harness for all of them:
 * dark theme, reanimated manual mock, QPIcon as a host node (jest.setup.js).
 * @jest-environment node
 */
import { Text, StyleSheet } from 'react-native'
import { act, create } from 'react-test-renderer'

jest.mock('react-native-reanimated')
jest.mock('react-native-qrcode-styled', () => 'QRCodeStyled')
jest.mock('../../helpers', () => ({ copyTextToClipboard: jest.fn() }))
jest.mock('../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../theme/themeTokens')
	const theme = createTheme(false)
	return { createTheme, useTheme: () => ({ theme }) }
})

import { createTheme } from '../../theme/themeTokens'
import { tint } from '../../theme/themeUtils'
import { copyTextToClipboard } from '../../helpers'
import QPCard from './QPCard'
import QPBadge, { QPStatusBadge } from './QPBadge'
import QPChip from './QPChip'
import QPNotice from './QPNotice'
import QPKeyValueRow from './QPKeyValueRow'
import QPEmptyState from './QPEmptyState'
import QPSegmented from './QPSegmented'
import QPQuantityStepper from './QPQuantityStepper'
import QPResultHero from './QPResultHero'
import QPCtaCard from './QPCtaCard'
import QPQRCode from './QPQRCode'
import QPIconButton from './QPIconButton'
import { QPBulletList, QPStepList } from './QPList'
import QPRadio from './QPRadio'
import QPSelectField from './QPSelectField'

const theme = createTheme(false)

const render = async (element) => {
	let tree
	await act(async () => { tree = create(element) })
	return tree
}
const flat = (node) => StyleSheet.flatten(node.props.style)
const texts = (tree) => tree.root.findAllByType(Text).map(n => n.props.children)
const pressables = (tree) => tree.root.findAll(node => typeof node.type === 'string' && typeof node.props.onResponderGrant === 'function')
// El nodo HOST con ese testID (el componente compuesto también lo lleva, sin estilo)
const byId = (tree, id) => tree.root.findAll(node => typeof node.type === 'string' && node.props.testID === id)[0]
const tap = async (node) => { await act(async () => { node.props.onResponderGrant(); node.props.onResponderRelease() }) }

describe('QPCard', () => {
	test('light: white surface, radius 12, hairline, no shadow', async () => {
		const tree = await render(<QPCard testID="c"><Text>x</Text></QPCard>)
		const style = flat(byId(tree, 'c'))
		expect(style).toMatchObject({ backgroundColor: theme.colors.surface, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.line, padding: 16 })
		expect(style.shadowOpacity).toBeUndefined()
		expect(style.boxShadow).toBeUndefined()
	})

	test('header with icon box tinted by tone and the title', async () => {
		const tree = await render(<QPCard title="Detalles" icon="wallet" iconTone="success"><Text>x</Text></QPCard>)
		expect(texts(tree)).toContain('Detalles')
		expect(tree.root.findByType('QPIcon').props.color).toBe(theme.colors.successText)
	})

	test('onPress makes the whole card a button', async () => {
		const onPress = jest.fn()
		const tree = await render(<QPCard onPress={onPress}><Text>x</Text></QPCard>)
		await tap(pressables(tree)[0])
		expect(onPress).toHaveBeenCalledTimes(1)
	})
})

describe('QPBadge / QPStatusBadge', () => {
	test('soft badge: radius 6, tone tint and ring', async () => {
		const tree = await render(<QPBadge label="Nuevo" tone="primary" testID="b" />)
		expect(flat(byId(tree, 'b'))).toMatchObject({ borderRadius: 6, backgroundColor: tint(theme, 'primary'), borderColor: tint(theme, 'primary', 'ring') })
	})

	test('status badge takes its tone from the shared table', async () => {
		const tree = await render(<QPStatusBadge status="cancelled" label="Cancelada" testID="s" />)
		const style = flat(byId(tree, 's'))
		expect(style.backgroundColor).toBe(tint(theme, 'danger'))
		expect(flat(tree.root.findByType(Text)).color).toBe(theme.colors.dangerText)
	})
})

describe('QPChip', () => {
	test('idle chip is transparent with a strong outline; selected is tinted with accent ink', async () => {
		const idle = await render(<QPChip label="USD" onPress={jest.fn()} testID="chip" />)
		expect(flat(byId(idle, 'chip'))).toMatchObject({ backgroundColor: 'transparent', borderColor: theme.colors.lineStrong, borderRadius: 999 })
		const on = await render(<QPChip label="USD" selected onPress={jest.fn()} testID="chip" />)
		expect(flat(byId(on, 'chip')).backgroundColor).toBe(tint(theme, 'primary'))
		expect(flat(on.root.findByType(Text)).color).toBe(theme.colors.primaryInk)
	})

	test('renders the count', async () => {
		const tree = await render(<QPChip label="Todas" count={12} onPress={jest.fn()} />)
		expect(texts(tree)).toEqual(['Todas', 12])
	})
})

describe('QPNotice', () => {
	test.each([
		['info', 'circle-info'], ['success', 'circle-check'], ['warning', 'triangle-exclamation'], ['danger', 'circle-xmark'],
	])('%s uses its default icon', async (tone, icon) => {
		const tree = await render(<QPNotice tone={tone}>Texto</QPNotice>)
		expect(tree.root.findByType('QPIcon').props.name).toBe(icon)
	})

	test('radius 8 and the tone tint; icon={null} hides the icon', async () => {
		const tree = await render(<QPNotice tone="warning" icon={null} testID="n">Ojo</QPNotice>)
		expect(flat(byId(tree, 'n'))).toMatchObject({ borderRadius: 8, backgroundColor: tint(theme, 'warning') })
		expect(tree.root.findAllByType('QPIcon')).toHaveLength(0)
	})
})

describe('QPKeyValueRow', () => {
	test('label and value, hairline below except on the last row', async () => {
		const tree = await render(<QPKeyValueRow label="Comisión" value="$1.00" testID="r" />)
		expect(texts(tree)).toEqual(['Comisión', '$1.00'])
		expect(flat(byId(tree, 'r')).borderBottomColor).toBe(theme.colors.line)
		const last = await render(<QPKeyValueRow label="Total" value="$9" last testID="r" />)
		expect(flat(byId(last, 'r')).borderBottomWidth ?? 0).toBe(0)
	})

	test('copy: tapping the row copies the value', async () => {
		const tree = await render(<QPKeyValueRow label="Hash" value="0xabc" copy />)
		expect(tree.root.findByType('QPIcon').props.name).toBe('copy')
		await tap(pressables(tree)[0])
		expect(copyTextToClipboard).toHaveBeenCalledWith('0xabc', {})
	})

	test('copyMessage reaches the toast; onPress wins over copy and shows a chevron', async () => {
		const tree = await render(<QPKeyValueRow label="Hash" value="0xabc" copy copyMessage="Hash copiado" />)
		await tap(pressables(tree)[0])
		expect(copyTextToClipboard).toHaveBeenLastCalledWith('0xabc', { message: 'Hash copiado' })
		const onPress = jest.fn()
		const link = await render(<QPKeyValueRow label="Explorador" value="Tronscan" copy onPress={onPress} />)
		expect(link.root.findByType('QPIcon').props.name).toBe('chevron-right')
		await tap(pressables(link)[0])
		expect(onPress).toHaveBeenCalledTimes(1)
	})

	test('missing value renders an em dash', async () => {
		const tree = await render(<QPKeyValueRow label="Nota" value={null} />)
		expect(texts(tree)).toEqual(['Nota', '—'])
	})
})

describe('QPEmptyState', () => {
	test('title, body and a retry button when onRetry is given', async () => {
		const onRetry = jest.fn()
		const tree = await render(<QPEmptyState icon="inbox" title="Sin compras" body="Aún no compraste nada" onRetry={onRetry} />)
		expect(texts(tree)).toEqual(expect.arrayContaining(['Sin compras', 'Aún no compraste nada', 'Reintentar']))
		await tap(pressables(tree)[0])
		expect(onRetry).toHaveBeenCalledTimes(1)
	})
})

describe('QPSegmented', () => {
	const options = [{ value: 'buy', label: 'Comprar' }, { value: 'sell', label: 'Vender' }]

	test('calls onChange with the tapped value and marks the selected tab', async () => {
		const onChange = jest.fn()
		const tree = await render(<QPSegmented options={options} value="buy" onChange={onChange} />)
		const tabs = pressables(tree)
		expect(tabs[0].props.accessibilityState).toEqual({ selected: true })
		await tap(tabs[1])
		expect(onChange).toHaveBeenCalledWith('sell')
	})
})

describe('QPQuantityStepper', () => {
	test('− is disabled at the minimum unless onRemove turns it into a trash', async () => {
		const onChange = jest.fn()
		const tree = await render(<QPQuantityStepper value={1} onChange={onChange} />)
		expect(pressables(tree)[0].props.onStartShouldSetResponder()).toBe(false)
		await tap(pressables(tree)[1])
		expect(onChange).toHaveBeenCalledWith(2)
		const onRemove = jest.fn()
		const removable = await render(<QPQuantityStepper value={1} onChange={onChange} onRemove={onRemove} />)
		expect(removable.root.findAllByType('QPIcon')[0].props.name).toBe('trash')
		await tap(pressables(removable)[0])
		expect(onRemove).toHaveBeenCalledTimes(1)
	})
})

describe('QPResultHero, QPCtaCard, QPQRCode, QPIconButton, lists', () => {
	test('result hero: 64px circle tinted by tone', async () => {
		const tree = await render(<QPResultHero icon="check" tone="success" title="Enviado" body="Llegará en minutos" />)
		expect(texts(tree)).toEqual(['Enviado', 'Llegará en minutos'])
		expect(tree.root.findByType('QPIcon').props.color).toBe(theme.colors.successText)
	})

	test('cta card: chevron by default, xmark when dismissable', async () => {
		const plain = await render(<QPCtaCard icon="id-card" title="Verifícate" onPress={jest.fn()} />)
		expect(plain.root.findAllByType('QPIcon').map(n => n.props.name)).toEqual(['id-card', 'chevron-right'])
		const onDismiss = jest.fn()
		const dismissable = await render(<QPCtaCard icon="id-card" title="Verifícate" onPress={jest.fn()} onDismiss={onDismiss} dismissLabel="Cerrar" />)
		expect(dismissable.root.findAllByType('QPIcon').map(n => n.props.name)).toEqual(['id-card', 'xmark'])
	})

	test('QR passes the data and keeps a white card in both modes', async () => {
		const tree = await render(<QPQRCode data="qvapay://pay/1" size={200} testID="qr" />)
		expect(tree.root.findByType('QRCodeStyled').props.data).toBe('qvapay://pay/1')
		expect(flat(byId(tree, 'qr')).backgroundColor).toBe('#FFFFFF')
	})

	test('icon button carries its accessibility label', async () => {
		const tree = await render(<QPIconButton icon="xmark" label="Cerrar" onPress={jest.fn()} />)
		expect(pressables(tree)[0].props.accessibilityLabel).toBe('Cerrar')
	})

	test('step list numbers its steps; bullet list uses a check by default', async () => {
		const steps = await render(<QPStepList steps={['Uno', { title: 'Dos', body: 'detalle' }]} />)
		expect(texts(steps)).toEqual([1, 'Uno', 2, 'Dos', 'detalle'])
		const bullets = await render(<QPBulletList items={['Rápido', 'Seguro']} />)
		expect(bullets.root.findAllByType('QPIcon').map(n => n.props.name)).toEqual(['check', 'check'])
	})
})

describe('QPRadio', () => {
	test('rest: lineStrong ring and no dot; selected: brand ring with the dot', async () => {
		const off = await render(<QPRadio selected={false} testID="r" />)
		expect(flat(byId(off, 'r')).borderColor).toBe(theme.colors.lineStrong)
		expect(byId(off, 'r').children).toHaveLength(0)
		const on = await render(<QPRadio selected testID="r" />)
		expect(flat(byId(on, 'r')).borderColor).toBe(theme.colors.primary)
		expect(byId(on, 'r').children).toHaveLength(1)
	})
})

describe('QPSelectField', () => {
	test('placeholder when empty; value, label and a11y when chosen; tap opens the list', async () => {
		const onPress = jest.fn()
		const empty = await render(<QPSelectField value="" placeholder="Provincia" onPress={onPress} testID="s" />)
		expect(texts(empty)).toEqual(['Provincia'])
		expect(byId(empty, 's').props.accessibilityLabel).toBe('Provincia')
		await tap(pressables(empty)[0])
		expect(onPress).toHaveBeenCalledTimes(1)

		const chosen = await render(<QPSelectField label="Provincia" value="La Habana" placeholder="Elige" onPress={onPress} testID="s" />)
		expect(texts(chosen)).toEqual(['Provincia', 'La Habana'])
		expect(byId(chosen, 's').props.accessibilityValue).toEqual({ text: 'La Habana' })
		// Campo como QPInput: radio de control y borde lineStrong en claro
		expect(flat(byId(chosen, 's'))).toMatchObject({ borderRadius: theme.borderRadius.control, borderWidth: 1, borderColor: theme.colors.lineStrong, height: 50 })
	})

	test('disabled does not open the list', async () => {
		const onPress = jest.fn()
		const tree = await render(<QPSelectField value="" placeholder="Municipio" disabled onPress={onPress} testID="s" />)
		expect(byId(tree, 's').props.accessibilityState).toEqual({ disabled: true })
		await tap(pressables(tree)[0])
		expect(onPress).not.toHaveBeenCalled()
	})
})
