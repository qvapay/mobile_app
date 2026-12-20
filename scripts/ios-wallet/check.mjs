#!/usr/bin/env node
// Revisa el .app de iOS ya compilado (solo wallet): lo que Apple va a mirar. Falla si lleva
// un SDK, un permiso, una capacidad, una extensión o código de la cuenta.
// Uso: node scripts/ios-wallet/check.mjs <ruta/QvaPay.app>
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import edition from './config.js'

const { ROOT } = edition

const app = process.argv[2]
if (!app || !existsSync(join(app, 'Info.plist'))) { console.error('Uso: check.mjs <ruta/QvaPay.app>'); process.exit(2) }

const problems = []
const read = (command, args) => execFileSync(command, args, { maxBuffer: 512 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).toString()
const plist = JSON.parse(read('plutil', ['-convert', 'json', '-o', '-', join(app, 'Info.plist')]))

// Permisos: solo cámara (QR) y Face ID
const ALLOWED_USAGE = ['NSCameraUsageDescription', 'NSFaceIDUsageDescription']
for (const key of Object.keys(plist)) if (key.endsWith('UsageDescription') && !ALLOWED_USAGE.includes(key)) problems.push(`Info.plist pide un permiso de más: ${key}`)
// Avisos de permisos traducidos: los tres idiomas, y solo los dos permisos de la wallet
for (const lang of ['es', 'en', 'pt-BR']) {
	const strings = join(app, `${lang}.lproj/InfoPlist.strings`)
	if (!existsSync(strings)) { problems.push(`Falta ${lang}.lproj/InfoPlist.strings`); continue }
	const keys = Object.keys(JSON.parse(read('plutil', ['-convert', 'json', '-o', '-', strings])))
	for (const key of ALLOWED_USAGE) if (!keys.includes(key)) problems.push(`${lang}: falta el texto de ${key}`)
	for (const key of keys) if (!ALLOWED_USAGE.includes(key)) problems.push(`${lang}: texto de un permiso que iOS no pide: ${key}`)
}
// Manifiesto de privacidad: la tienda recoge correo y teléfono, tiene que constar
const privacy = JSON.parse(read('plutil', ['-convert', 'json', '-o', '-', join(app, 'PrivacyInfo.xcprivacy')]))
if (!(privacy.NSPrivacyCollectedDataTypes ?? []).some(item => item.NSPrivacyCollectedDataType === 'NSPrivacyCollectedDataTypeEmailAddress')) problems.push('PrivacyInfo.xcprivacy no declara el correo que pide la tienda')
for (const key of ['UIBackgroundModes', 'NSBonjourServices', 'LSApplicationQueriesSchemes']) if (plist[key]) problems.push(`Info.plist lleva ${key}`)
const schemes = (plist.CFBundleURLTypes ?? []).flatMap(type => type.CFBundleURLSchemes ?? [])
if (schemes.join() !== 'qvapay') problems.push(`Esquemas de URL: ${schemes.join(', ') || 'ninguno'} (solo qvapay, para volver de las dApps)`)
if (!/^\d+\.1$/.test(plist.CFBundleVersion)) problems.push(`El build ${plist.CFBundleVersion} no es el de iOS (tiene que acabar en .1)`)
if (Object.keys(plist.CFBundleIcons?.CFBundleAlternateIcons ?? {}).length) problems.push('Lleva iconos alternativos')

// El JS empaquetado: ninguna ruta de la API de la cuenta
const bundle = join(app, 'main.jsbundle')
if (!existsSync(bundle)) problems.push('No lleva main.jsbundle (¿build de Debug?)')
else {
	const code = readFileSync(bundle).toString('latin1')
	if (!code.includes('/wallet/exchange')) problems.push('main.jsbundle no parece el de la wallet')
	for (const route of ['/auth/login', '/p2p/index', '/transaction/transfer', '/user/kyc', 'push/tokens']) if (code.includes(route)) problems.push(`main.jsbundle lleva la ruta ${route}`)
}

// Extensiones
if (existsSync(join(app, 'PlugIns'))) problems.push(`Lleva extensiones: ${readdirSync(join(app, 'PlugIns')).join(', ')}`)

// Binarios: ni SDK ajenos ni las API de sistema que exigen un permiso que no se pide
const FORBIDDEN_NAMES = /didit|stripe|mlkit|googlemlkit|nitroiap|openiap|munimbluetooth|firebase|rncontacts|passkey/i
const FORBIDDEN_CLASSES = ['CLLocationManager', 'CBCentralManager', 'CBPeripheralManager', 'CNContactStore', 'PHPhotoLibrary', 'MCNearbyServiceBrowser', 'ASIdentifierManager', 'ATTrackingManager', 'PKPaymentAuthorizationController', 'SKPaymentQueue']
const FORBIDDEN_OWN = /QPPush|MiniAppShortcuts|SharedStorageBridge|AppIconChanger/
const frameworks = existsSync(join(app, 'Frameworks')) ? readdirSync(join(app, 'Frameworks')) : []
for (const name of [...readdirSync(app), ...frameworks]) if (FORBIDDEN_NAMES.test(name)) problems.push(`Lleva ${name}`)
const binaries = [join(app, basename(app, '.app')), ...frameworks.filter(name => name.endsWith('.framework')).map(name => join(app, 'Frameworks', name, basename(name, '.framework')))]
for (const binary of binaries.filter(existsSync)) {
	const name = basename(binary)
	const imported = read('nm', ['-u', binary])
	for (const symbol of FORBIDDEN_CLASSES) if (imported.includes(`_OBJC_CLASS_$_${symbol}`)) problems.push(`${name} usa ${symbol}`)
	const classes = read('otool', ['-ov', binary]).match(/^\s+name\s+0x\w+ .+$/gm) ?? []
	const bad = new Set(classes.map(line => line.trim().split(' ').pop()).filter(value => FORBIDDEN_OWN.test(value) || /^(Stripe|STP|Didit|GMLK|MLK)/.test(value)))
	if (bad.size) problems.push(`${name} define ${[...bad].slice(0, 5).join(', ')}`)
}

// Capacidades firmadas
let signed = ''
try { signed = read('codesign', ['-d', '--entitlements', '-', '--xml', app]) } catch { /* sin firmar */ }
for (const key of ['aps-environment', 'associated-domains', 'application-groups']) if (signed.includes(key)) problems.push(`Firmada con ${key}`)

// Solo en un binario de dispositivo: símbolos de iOS 18+ enlazados en firme
if ((plist.CFBundleSupportedPlatforms ?? []).includes('iPhoneOS')) {
	try { execFileSync(join(ROOT, 'scripts/check-ios-min-os-symbols.sh'), [app], { stdio: 'inherit' }) } catch { problems.push('Enlaza símbolos de iOS 18+ (ver arriba)') }
}

if (problems.length) { console.error(`✖ ${problems.length} problemas en ${basename(app)}:\n  ${problems.join('\n  ')}`); process.exit(1) }
console.log(`✓ ${basename(app)} ${plist.CFBundleShortVersionString} (${plist.CFBundleVersion}): solo wallet`)
