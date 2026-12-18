#!/usr/bin/env node
/**
 * Guardarraíl del sistema de diseño (ui/DESIGN.md). Cuenta, por fichero de UI, lo que el sistema
 * prohíbe y lo compara con una línea base que SOLO puede bajar:
 *
 *   fontWeight      `fontWeight` (el peso es la familia Rubik: medium/semiBold)
 *   radius          `borderRadius: N` fuera de 6/8/10/12/14/16/999 que no sea un círculo
 *                   (la mitad de un width/height del mismo bloque)
 *   hexTint         tinte por concatenación (`color + '20'`, `${color}1A`): usar tint()
 *   vectorIcons     imports de @react-native-vector-icons (usar QPIcon)
 *   emoji           emojis en el código (las banderas, que son datos, no cuentan)
 *   entering        `entering` de Reanimated sin mirar useReducedMotion: con las animaciones del
 *                   sistema quitadas, en Android la vista puede quedarse invisible
 *
 * Uso: `node scripts/check-design-tokens.mjs` (CI) · `--update` reescribe la línea base tras limpiar
 * · `--report` lista los ficheros con más deuda.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const BASELINE = join(ROOT, 'scripts/design-tokens-baseline.json')
const DIRS = ['screens', 'ui', 'auth', 'lock', 'whatsnew', 'settings', 'loading', 'App.tsx']
const SKIP = [/\.test\./, /^ui\/icons\//, /^theme\//, /\.d\.ts$/]
const ALLOWED_RADII = new Set([0, 6, 8, 10, 12, 14, 16, 999])

const files = []
const walk = (path) => {
	if (!existsSync(path)) return
	if (statSync(path).isDirectory()) { for (const entry of readdirSync(path)) walk(join(path, entry)); return }
	const rel = relative(ROOT, path)
	if (!/\.(tsx?|jsx?)$/.test(rel) || SKIP.some(re => re.test(rel))) return
	files.push(rel)
}
DIRS.forEach(dir => walk(join(ROOT, dir)))

// Emojis de pictograma (no banderas: los indicadores regionales quedan fuera del rango)
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B55}]/gu

const countRadius = (src) => {
	let n = 0
	for (const match of src.matchAll(/borderRadius\s*:\s*(\d+(?:\.\d+)?)/g)) {
		const r = Number(match[1])
		if (ALLOWED_RADII.has(r)) continue
		const around = src.slice(Math.max(0, match.index - 240), match.index + 240)
		const d = r * 2
		if (new RegExp(`(?:width|height|size)\\s*[:=]\\s*${d}\\b`).test(around)) continue // círculo
		n++
	}
	return n
}

const measure = (src) => ({
	fontWeight: (src.match(/fontWeight\s*:/g) || []).length,
	radius: countRadius(src),
	hexTint: (src.match(/\+\s*['"][0-9A-Fa-f]{2}['"]|\}[0-9A-Fa-f]{2}`/g) || []).length,
	vectorIcons: (src.match(/@react-native-vector-icons\//g) || []).length,
	emoji: (src.match(EMOJI) || []).length,
	entering: (src.match(/\bentering=\{(?!reducedMotion \? undefined :|makeStepEnter\()/g) || []).length,
})

const current = {}
for (const file of files) {
	const counts = measure(readFileSync(join(ROOT, file), 'utf8'))
	const nonZero = Object.fromEntries(Object.entries(counts).filter(([, v]) => v > 0))
	if (Object.keys(nonZero).length) current[file] = nonZero
}

const totals = (map) => Object.values(map).reduce((acc, counts) => {
	for (const [k, v] of Object.entries(counts)) acc[k] = (acc[k] || 0) + v
	return acc
}, {})

const args = new Set(process.argv.slice(2))
if (args.has('--update')) {
	writeFileSync(BASELINE, JSON.stringify(current, null, '\t') + '\n')
	console.log('Línea base actualizada:', totals(current))
	process.exit(0)
}
if (args.has('--report')) {
	const rows = Object.entries(current).map(([f, c]) => [f, Object.values(c).reduce((a, b) => a + b, 0), c]).sort((a, b) => b[1] - a[1])
	for (const [f, n, c] of rows.slice(0, 60)) console.log(String(n).padStart(4), f, JSON.stringify(c))
	console.log('Total:', totals(current))
	process.exit(0)
}

const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {}
const regressions = []
for (const [file, counts] of Object.entries(current)) {
	for (const [rule, n] of Object.entries(counts)) {
		const allowed = baseline[file]?.[rule] ?? 0
		if (n > allowed) regressions.push(`${file}: ${rule} ${allowed} → ${n}`)
	}
}
if (regressions.length) {
	console.error('El sistema de diseño retrocede (ver ui/DESIGN.md):\n  ' + regressions.join('\n  '))
	process.exit(1)
}
const now = totals(current)
const before = totals(baseline)
console.log('Tokens de diseño OK.', now, JSON.stringify(now) !== JSON.stringify(before) ? '(la deuda bajó: `--update` para fijarla)' : '')
