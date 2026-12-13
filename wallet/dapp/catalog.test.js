/** @jest-environment node */
import { DAPP_CATALOG, DAPP_CATEGORIES, dappCatalogView, dappsOfCategory } from './catalog'
import { OPEN_POLICY } from '../walletconnect/policy'
import bundled from '../registry/bundled.json'
import fs from 'fs'
import path from 'path'

const EVM = ['ethereum', 'bsc', 'polygon', 'base']

describe('catálogo de dApps', () => {
	it('cada entrada es https a secas, de una categoría conocida y con redes del registro', () => {
		const ids = new Set()
		for (const entry of DAPP_CATALOG) {
			expect(ids.has(entry.id)).toBe(false)
			ids.add(entry.id)
			const url = new URL(entry.url)
			expect(url.protocol).toBe('https:')
			expect(url.username + url.password + url.search + url.hash).toBe('')
			expect(url.pathname).toBe('/')
			expect(DAPP_CATEGORIES).toContain(entry.category)
			expect(entry.chains.length).toBeGreaterThan(0)
			for (const key of entry.chains) expect(bundled.chains[key]).toBeDefined()
		}
	})

	it('cada dApp tiene su logo empaquetado y registrado', () => {
		const icons = fs.readFileSync(path.join(__dirname, '../../screens/guest/dappIcons.ts'), 'utf8')
		for (const entry of DAPP_CATALOG) {
			expect(fs.existsSync(path.join(__dirname, `../../assets/images/dapps/${entry.id}.png`))).toBe(true)
			expect(icons).toContain(`'${entry.id}': require('../../assets/images/dapps/${entry.id}.png')`)
		}
	})

	it('sin dominios repetidos', () => {
		const hosts = DAPP_CATALOG.map(entry => new URL(entry.url).host)
		expect(new Set(hosts).size).toBe(hosts.length)
	})

	it('enseña solo las redes que la wallet conecta, y esconde la dApp que se queda sin ninguna', () => {
		const view = dappCatalogView(['base'], OPEN_POLICY)
		expect(view.apps.every(entry => entry.chains.join() === 'base')).toBe(true)
		expect(view.apps.find(entry => entry.id === 'lido')).toBeUndefined()
		expect(view.apps.find(entry => entry.id === 'aerodrome')).toBeDefined()
		expect(dappCatalogView([], OPEN_POLICY).apps).toEqual([])
	})

	it('un dominio bloqueado desaparece (también por subdominio), y uno parecido no', () => {
		const view = dappCatalogView(EVM, { ...OPEN_POLICY, blockedDomains: ['uniswap.org', 'sea.io'] })
		expect(view.apps.find(entry => entry.id === 'uniswap')).toBeUndefined()
		expect(view.apps.find(entry => entry.id === 'opensea')).toBeDefined()
	})

	it('las destacadas van aparte y las categorías vacías no salen', () => {
		const catalog = [
			{ id: 'a', name: 'A', url: 'https://a.example', category: 'nft', chains: ['base'], featured: true },
			{ id: 'b', name: 'B', url: 'https://b.example', category: 'swap', chains: ['base'] },
		]
		const view = dappCatalogView(EVM, OPEN_POLICY, catalog)
		expect(view.featured.map(entry => entry.id)).toEqual(['a'])
		expect(view.apps.map(entry => entry.id)).toEqual(['b'])
		expect(view.categories).toEqual(['swap', 'nft'])
		expect(dappsOfCategory(view.apps, 'nft')).toEqual([])
		expect(dappsOfCategory(view.apps, null)).toHaveLength(1)
	})
})
