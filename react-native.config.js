const { REMOVED_PACKAGES } = require('./scripts/ios-wallet/config')

module.exports = {
    project: {
        ios: {},
        android: {},
    },
    assets: ['./assets/fonts', './assets/sounds'],
    // iOS es solo la wallet, sin cuenta: los paquetes nativos de la cuenta no se enlazan ahí
    // (ni pods, ni codegen). La lista vive en scripts/ios-wallet/config.js, que también hace
    // que Metro se niegue a empaquetarlos para iOS. Firebase es solo de Android.
    dependencies: Object.fromEntries(REMOVED_PACKAGES.map(name => [name, { platforms: { ios: null } }])),
};
