#!/usr/bin/env node
// Comprueba la app de iOS (solo wallet) sin compilar nada: tipa el árbol con los `X.wallet.*`
// en el sitio de `X.*`, como los resuelve Metro para iOS, y falla si el código que de verdad
// se ejecuta (imports de valor, desde index.js) alcanza algo excluido en config.js. Es lo que
// corre CI; al empaquetar, Metro se niega a lo mismo (metro.config.js).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import edition from './config.js'

const { INCLUDE, isExcluded, REMOVED_PACKAGES, ROOT, UNREACHABLE_KEYS } = edition

const overlayOf = path => {
	if (path.includes('/node_modules/')) return null
	const overlay = path.replace(/(\.[jt]sx?)$/, '.wallet$1')
	return overlay !== path && existsSync(overlay) ? overlay : null
}

const { config } = ts.readConfigFile(join(ROOT, 'tsconfig.json'), ts.sys.readFile)
const { options } = ts.parseJsonConfigFileContent({ ...config, include: [], files: ['App.tsx', 'index.js', 'declarations.d.ts', 'types/navigation.ts', 'types/axios.d.ts'] }, ts.sys, ROOT)
options.noEmit = true
const host = ts.createCompilerHost(options)
const readFile = host.readFile.bind(host)
host.readFile = path => readFile(overlayOf(path) ?? path)
const getSourceFile = host.getSourceFile.bind(host)
host.getSourceFile = (path, target, onError, force) => {
	const overlay = overlayOf(path)
	if (!overlay) return getSourceFile(path, target, onError, force)
	return ts.createSourceFile(path, readFile(overlay), target, true)
}
const program = ts.createProgram(['App.tsx', 'index.js', 'declarations.d.ts', 'types/navigation.ts', 'types/axios.d.ts'].map(name => join(ROOT, name)), options, host)

const diagnostics = ts.getPreEmitDiagnostics(program)
if (diagnostics.length) console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCanonicalFileName: name => name, getCurrentDirectory: () => ROOT, getNewLine: () => '\n' }))

// ── Alcance por imports de valor
const isTypeOnly = node => {
	if (ts.isExportDeclaration(node)) return node.isTypeOnly
	const clause = node.importClause
	if (!clause) return false
	if (clause.isTypeOnly) return true
	const named = clause.namedBindings
	return !clause.name && !!named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every(element => element.isTypeOnly)
}
const valueImports = source => {
	const found = []
	const visit = node => {
		if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && !isTypeOnly(node)) found.push(node.moduleSpecifier.text)
		else if (ts.isCallExpression(node) && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(source) === 'require')) found.push(node.arguments[0].text)
		ts.forEachChild(node, visit)
	}
	visit(source)
	return found
}

const entry = join(ROOT, 'index.js')
const parents = new Map([[entry, null]])
const queue = [entry]
const problems = []
const trail = path => {
	const steps = []
	for (let at = path; at; at = parents.get(at)) steps.unshift(relative(ROOT, at))
	return steps.slice(-4).join(' → ')
}
while (queue.length) {
	const path = queue.shift()
	const source = program.getSourceFile(path)
	if (!source) continue
	for (const specifier of valueImports(source)) {
		const removed = REMOVED_PACKAGES.find(name => specifier === name || specifier.startsWith(`${name}/`))
		if (removed) { problems.push(`${trail(path)} → ${removed}`); continue }
		const resolved = ts.resolveModuleName(specifier, path, options, host).resolvedModule?.resolvedFileName
		if (!resolved || resolved.includes('/node_modules/') || parents.has(resolved)) continue
		parents.set(resolved, path)
		const name = relative(ROOT, resolved)
		if (!INCLUDE.some(re => re.test(name)) || (!overlayOf(resolved) && isExcluded(name))) problems.push(trail(resolved))
		else if (/\.[jt]sx?$/.test(resolved)) queue.push(resolved)
	}
}
// ── Toda clave literal que usa ese código tiene que estar en los dominios que se empaquetan
const bundled = new Set([...readFileSync(join(ROOT, 'i18n/resources.wallet.ts'), 'utf8').matchAll(/locales\/es\/(\w+)\.json/g)].map(match => match[1]))
const domains = new Set(readdirSync(join(ROOT, 'i18n/locales/es')).map(name => name.replace('.json', '')))
for (const path of parents.keys()) {
	if (!/\.tsx?$/.test(path)) continue
	for (const [, domain, rest] of (host.readFile(path) ?? '').matchAll(/['"`]([a-zA-Z]+)\.([a-zA-Z0-9_]+\.[\w.$]*)/g)) {
		if (domains.has(domain) && !bundled.has(domain) && !UNREACHABLE_KEYS.test(`${domain}.${rest}`)) problems.push(`${relative(ROOT, path)}: la clave ${domain}.${rest} no se empaqueta`)
	}
}

if (process.argv.includes('--list')) console.log([...parents.keys()].map(path => relative(ROOT, path)).sort().join('\n'))
if (problems.length) console.error(`✖ iOS (solo wallet) alcanza código excluido:\n  ${problems.join('\n  ')}`)
if (diagnostics.length || problems.length) process.exit(1)
console.log(`✓ iOS, solo wallet: ${parents.size} módulos propios, sin código excluido`)
