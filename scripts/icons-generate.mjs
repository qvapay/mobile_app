// Iconos de la app: copia a ui/icons/glyphs.ts los glifos de Lineicons que pide ui/icons/map.ts.
// Espejo de qpweb scripts/build/icons-generate.mjs (la web y la app usan la misma familia).
//
//   node scripts/icons-generate.mjs          escribe glyphs.ts con EXACTAMENTE los que pide el mapa
//   node scripts/icons-generate.mjs --check  sale con 1 si el mapa pide un glifo que no está (CI)
//
// El paquete (@lineiconshq/free-icons, MIT, ~4 MB) es devDependency: no entra en el bundle,
// solo hace falta para regenerar. Se busca en LINEICONS_DIST, en node_modules o en
// ~/webs/qpweb/node_modules.
//
// Cada icono de Lineicons es un <svg> de 24 × 24 hecho de <path> RELLENOS (los «outlined» ya
// vienen convertidos a contorno). Se guarda solo lo que pinta QPIcon: `d`, si la regla de
// relleno es evenodd y la opacidad. Sin parsear SVG en el teléfono.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const MAP = join(ROOT, 'ui/icons/map.ts')
const OUT = join(ROOT, 'ui/icons/glyphs.ts')
const CHECK = process.argv.includes('--check')

const mapSrc = readFileSync(MAP, 'utf8')
const values = [...mapSrc.matchAll(/^\s*'[^']+':\s*'([^']+)',/gm)].map(m => m[1])
const wanted = [...new Set(values)].sort()
// Sin glifos dibujados a mano: todo icono sale de Lineicons
const handDrawn = values.filter(v => !/^[A-Z][A-Za-z0-9]*$/.test(v))
if (handDrawn.length) { console.error(`El mapa pide algo que no es un nombre de Lineicons: ${[...new Set(handDrawn)].join(', ')}`); process.exit(1) }

const fullName = (n) => (n.endsWith('Solid') ? n : `${n}Outlined`)

if (CHECK) {
	const out = existsSync(OUT) ? readFileSync(OUT, 'utf8') : ''
	const have = new Set([...out.matchAll(/^\t([A-Za-z0-9]+): \{/gm)].map(m => m[1]))
	const missing = wanted.filter(n => !have.has(n))
	const extra = [...have].filter(n => !wanted.includes(n))
	if (missing.length || extra.length) {
		if (missing.length) console.error(`Faltan en glyphs.ts: ${missing.join(', ')}`)
		if (extra.length) console.error(`Sobran en glyphs.ts: ${extra.join(', ')}`)
		console.error('Corre: node scripts/icons-generate.mjs')
		process.exit(1)
	}
	console.log(`${wanted.length} glifos de Lineicons, todos en su sitio`)
	process.exit(0)
}

const candidates = [
	process.env.LINEICONS_DIST,
	join(ROOT, 'node_modules/@lineiconshq/free-icons/dist/index.esm.js'),
	join(homedir(), 'webs/qpweb/node_modules/@lineiconshq/free-icons/dist/index.esm.js'),
].filter(Boolean)
const pkg = candidates.find(p => existsSync(p))
if (!pkg) { console.error('No encuentro @lineiconshq/free-icons. Ver la cabecera de este script.'); process.exit(1) }

const source = readFileSync(pkg, 'utf8')
const defs = new Map()
for (const m of source.matchAll(/\{name:"(\w+)",svg:'([^']*)'([^{}]*)\}/g)) defs.set(m[1], { svg: m[2], rest: m[3] })

const attr = (tag, name) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1]
const lines = []
const missing = []
for (const n of wanted) {
	const def = defs.get(fullName(n))
	if (!def) { missing.push(fullName(n)); continue }
	const viewBox = def.rest.match(/viewBox:"([^"]+)"/)?.[1] ?? '0 0 24 24'
	// Fuera lo que está dentro de <defs> (máscaras/recortes): QPIcon pinta solo las formas
	const svg = def.svg.replace(/<defs>[\s\S]*?<\/defs>/g, '')
	const paths = [...svg.matchAll(/<path\b[^>]*>/g)].map(([tag]) => {
		const d = attr(tag, 'd')
		const even = attr(tag, 'fill-rule') === 'evenodd' ? 1 : 0
		const op = attr(tag, 'opacity')
		const row = [JSON.stringify(d), even]
		if (op && op !== '1') row.push(Number(op))
		return `[${row.join(', ')}]`
	})
	if (/<(rect|circle|ellipse|line|polyline|polygon)\b/.test(svg)) { console.error(`${n}: usa formas que no son <path>`); process.exit(1) }
	const v = viewBox === '0 0 24 24' ? '' : ` v: '${viewBox}',`
	lines.push(`\t${n}: {${v} p: [${paths.join(', ')}] },`)
}
if (missing.length) { console.error(`No existen en Lineicons: ${missing.join(', ')}`); process.exit(1) }

writeFileSync(OUT, `// Generado por scripts/icons-generate.mjs desde @lineiconshq/free-icons (MIT). No lo edites:
// cambia ui/icons/map.ts y vuelve a correr el script.
//
// Cada glifo es una lista de trazados RELLENOS (p: [d, evenodd, opacidad?]) en su caja
// (v, 0 0 24 24 si falta).
export type GlyphPath = readonly [d: string, evenOdd: 0 | 1, opacity?: number]
export type Glyph = { readonly v?: string, readonly p: readonly GlyphPath[] }

export const GLYPHS: Record<string, Glyph> = {
${lines.join('\n')}
}
`)
console.log(`${wanted.length} glifos de Lineicons escritos en ui/icons/glyphs.ts`)
