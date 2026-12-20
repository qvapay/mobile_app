#!/usr/bin/env node
// Prepara la copia de compilación de la edición wallet-only: el código sin lo excluido, los
// `X.wallet.*` en el sitio de `X.*`, los paquetes que no van borrados y el proyecto de Xcode
// recortado. El repo no se toca. Uso: node scripts/ios-wallet/stage.mjs [--js-only]
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { INCLUDE, isExcluded, REMOVED_PACKAGES, ROOT, STAGE } from './config.mjs'

const jsOnly = process.argv.includes('--js-only')
const WALLET_RE = /\.wallet(\.[jt]sx?)$/
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...options })

if (STAGE === ROOT || ROOT.startsWith(`${STAGE}/`) || STAGE.startsWith(`${ROOT}/`)) throw new Error(`La copia no puede estar en el repo: ${STAGE}`)
mkdirSync(STAGE, { recursive: true })
const marker = join(STAGE, '.qvapay-ios-wallet')
if (!existsSync(marker) && readdirSync(STAGE).length) throw new Error(`${STAGE} no está vacía y no la creó este script`)
writeFileSync(marker, '')

// ── node_modules: clon APFS (no ocupa), rehecho al cambiar el lock o la lista de paquetes
const lock = readFileSync(join(ROOT, 'package-lock.json'))
const patches = readdirSync(join(ROOT, 'patches')).map(name => readFileSync(join(ROOT, 'patches', name)))
const modulesKey = createHash('sha256').update(Buffer.concat([lock, ...patches, readFileSync(import.meta.filename)])).update(REMOVED_PACKAGES.join()).digest('hex')
const keyFile = join(STAGE, '.modules-key')
if (!existsSync(join(STAGE, 'node_modules')) || !existsSync(keyFile) || readFileSync(keyFile, 'utf8') !== modulesKey) {
	console.log('▸ Clonando node_modules')
	rmSync(keyFile, { force: true })
	rmSync(join(STAGE, 'node_modules'), { recursive: true, force: true })
	run('cp', ['-Rc', join(ROOT, 'node_modules'), join(STAGE, 'node_modules')])
	for (const name of REMOVED_PACKAGES) rmSync(join(STAGE, 'node_modules', name), { recursive: true, force: true })
	// device-info consulta si la ubicación está activa; la app no lo usa, y Apple rechaza un
	// binario que nombra esa API sin declarar el permiso
	const deviceInfo = join(STAGE, 'node_modules/react-native-device-info/ios/RNDeviceInfo/RNDeviceInfo.m')
	const source = readFileSync(deviceInfo, 'utf8')
	const patched = source.replace(/\[CLLocationManager \w+\]/g, 'NO').replace('#import <CoreLocation/CoreLocation.h>\n', '')
	if (patched === source || patched.includes('CLLocationManager')) throw new Error('device-info cambió: revisa el recorte de la ubicación')
	writeFileSync(deviceInfo, patched)
	writeFileSync(keyFile, modulesKey)
}

// ── Código
const listed = execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { cwd: ROOT, maxBuffer: 64 << 20 }).toString().split('\0').filter(Boolean)
const files = new Map()
for (const file of listed) {
	if (!INCLUDE.some(re => re.test(file)) || isExcluded(file) || !existsSync(join(ROOT, file))) continue
	const target = file.replace(WALLET_RE, '$1')
	// La sustituta manda, llegue antes o después que la original
	if (target !== file || !files.has(target)) files.set(target, file)
}

/** Solo reescribe lo que cambió: así Xcode y Metro no recompilan de más. */
const put = (target, content, mode) => {
	const path = join(STAGE, target)
	if (existsSync(path) && readFileSync(path).equals(content)) return
	mkdirSync(dirname(path), { recursive: true })
	writeFileSync(path, content)
	if (mode) chmodSync(path, mode)
}

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
for (const name of REMOVED_PACKAGES) {
	if (!pkg.dependencies[name]) throw new Error(`${name} ya no es dependencia directa: quítalo de config.mjs`)
	delete pkg.dependencies[name]
}
delete pkg.scripts
delete pkg.overrides

const pbxproj = 'ios/QvaPay.xcodeproj/project.pbxproj'
const podLock = 'ios/Podfile.lock'
/** Los edita trim-xcode.rb: se comparan aparte para no pisar el resultado en cada pasada. */
const nativeInputs = new Map()
for (const [target, source] of files) {
	const path = join(ROOT, source)
	let content = readFileSync(path)
	if (target === 'package.json') content = Buffer.from(`${JSON.stringify(pkg, null, '\t')}\n`)
	if (target === 'ios/Podfile') {
		const podfile = content.toString()
		const trimmed = podfile.replace(/^.*pod 'DiditSDK\/Core'.*\n/m, '')
		if (trimmed === podfile) throw new Error('El Podfile ya no tiene la línea de DiditSDK: revisa stage.mjs')
		content = Buffer.from(trimmed)
	}
	// Run de Xcode en Release: en Debug pediría el JS a Metro, que sirve la app completa
	if (target.endsWith('xcschemes/QvaPay.xcscheme')) {
		const scheme = content.toString()
		const release = scheme.replace(/(<LaunchAction\s+buildConfiguration = )"Debug"/, '$1"Release"')
		if (release === scheme) throw new Error('El esquema de Xcode cambió: revisa stage.mjs')
		content = Buffer.from(release)
	}
	if (target === podLock) continue
	if (target === pbxproj || /^ios\/QvaPay\/(Info\.plist|QvaPay\.entitlements|PrivacyInfo\.xcprivacy|[^/]+\.lproj\/InfoPlist\.strings)$/.test(target)) { nativeInputs.set(target, content); continue }
	put(target, content, statSync(path).mode)
}

// Lo que ya no está en el repo (o pasó a estar excluido) sale de la copia
const KEEP = new Set(['node_modules', 'ios/Pods', 'ios/build', podLock, '.modules-key', '.qvapay-ios-wallet', '.native-key', '.pods-key', 'ios/.xcode.env.local', 'out'])
const sweep = directory => {
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name)
		const name = relative(STAGE, path)
		if (KEEP.has(name) || name.startsWith('ios/QvaPay.xcworkspace')) continue
		if (entry.isDirectory()) sweep(path)
		else if (!files.has(name)) rmSync(path)
	}
}
sweep(STAGE)
console.log(`▸ Copia lista en ${STAGE} (${files.size} ficheros)`)
if (jsOnly) process.exit(0)

// ── Proyecto de Xcode, Info.plist y entitlements
const trim = join(import.meta.dirname, 'trim-xcode.rb')
const version = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8'))
const nativeHash = createHash('sha256').update(readFileSync(trim)).update(`${version.version}:${version.versionCode}`)
for (const content of nativeInputs.values()) nativeHash.update(content)
const nativeKey = nativeHash.digest('hex')
const nativeKeyFile = join(STAGE, '.native-key')
let projectChanged = false
if (!existsSync(nativeKeyFile) || readFileSync(nativeKeyFile, 'utf8') !== nativeKey) {
	console.log('▸ Recortando el proyecto de Xcode')
	rmSync(nativeKeyFile, { force: true })
	for (const [target, content] of nativeInputs) put(target, content)
	// xcodeproj viene con CocoaPods: su Ruby y sus gemas son los que hay seguro
	const podBin = readFileSync(execFileSync('which', ['pod']).toString().trim(), 'utf8')
	const gemHome = podBin.match(/GEM_HOME="([^"]+)"/)?.[1]
	run('ruby', [trim, STAGE, version.version, `${version.versionCode}.1`], gemHome ? { env: { ...process.env, GEM_HOME: gemHome, PATH: `/opt/homebrew/opt/ruby/bin:${process.env.PATH}` } } : {})
	writeFileSync(nativeKeyFile, nativeKey)
	projectChanged = true
}

// ── Pods: solo si cambió algo de lo que los decide
const podsKey = createHash('sha256').update(modulesKey).update(readFileSync(join(STAGE, 'ios/Podfile'))).update(JSON.stringify(pkg.dependencies)).digest('hex')
const podsKeyFile = join(STAGE, '.pods-key')
if (projectChanged || !existsSync(join(STAGE, 'ios/Pods')) || !existsSync(podsKeyFile) || readFileSync(podsKeyFile, 'utf8') !== podsKey) {
	console.log('▸ pod install')
	rmSync(podsKeyFile, { force: true })
	run('pod', ['install'], { cwd: join(STAGE, 'ios') })
	writeFileSync(podsKeyFile, podsKey)
}
