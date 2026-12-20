const path = require('node:path')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const { isBundled, removedPackageOf } = require('./scripts/ios-wallet/config')

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaultConfig = getDefaultConfig(__dirname)
const { assetExts, sourceExts } = defaultConfig.resolver
const allSourceExts = [...sourceExts, 'svg']
/** En iOS un `X.wallet.ts(x)` ocupa el sitio de `X.ts(x)`: se prueba antes. */
const walletSourceExts = ['wallet.tsx', 'wallet.ts', 'wallet.js', ...allSourceExts]
const ownFile = file => !file.includes(`${path.sep}node_modules${path.sep}`)

/**
 * iOS es solo la wallet, sin cuenta (scripts/ios-wallet/README.md); Android, la app completa.
 * Se decide aquí, al empaquetar: iOS toma los `.wallet` y falla si un import alcanza código o
 * paquetes de la cuenta, así que el binario de iOS no puede llevarlos ni escondidos.
 */
const resolveRequest = (context, moduleName, platform) => {
	if (platform !== 'ios') return context.resolveRequest(context, moduleName, platform)
	const fromOwnCode = ownFile(context.originModulePath)
	if (fromOwnCode) {
		const removed = removedPackageOf(moduleName)
		if (removed) throw new Error(`iOS no lleva ${removed} (scripts/ios-wallet/config.js): lo importa ${path.relative(__dirname, context.originModulePath)}`)
	}
	const resolution = context.resolveRequest(fromOwnCode ? { ...context, sourceExts: walletSourceExts } : context, moduleName, platform)
	if (resolution.type === 'sourceFile' && ownFile(resolution.filePath)) {
		const file = path.relative(__dirname, resolution.filePath)
		if (!file.startsWith('..') && !isBundled(file)) {
			throw new Error(`iOS no lleva ${file} (scripts/ios-wallet/config.js): lo importa ${path.relative(__dirname, context.originModulePath)}. Sustitúyelo con un .wallet`)
		}
	}
	return resolution
}

const config = {
	transformer: {
		babelTransformerPath: require.resolve('react-native-svg-transformer'),
	},
	resolver: {
		assetExts: assetExts.filter((ext) => ext !== 'svg'),
		sourceExts: allSourceExts,
		resolveRequest,
	},
}

module.exports = mergeConfig(defaultConfig, config)
