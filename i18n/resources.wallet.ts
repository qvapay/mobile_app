// Edición wallet-only: solo los dominios cuyas claves usan sus pantallas (lo comprueba typecheck.mjs)
import esApi from './locales/es/api.json'
import esCommon from './locales/es/common.json'
import esCrypto from './locales/es/crypto.json'
import esErrors from './locales/es/errors.json'
import esHooks from './locales/es/hooks.json'
import esKeypad from './locales/es/keypad.json'
import esMisc from './locales/es/misc.json'
import esNavigation from './locales/es/navigation.json'
import esSettings from './locales/es/settings.json'
import esStore from './locales/es/store.json'
import esUi from './locales/es/ui.json'
import esWelcome from './locales/es/welcome.json'

import enApi from './locales/en/api.json'
import enCommon from './locales/en/common.json'
import enCrypto from './locales/en/crypto.json'
import enErrors from './locales/en/errors.json'
import enHooks from './locales/en/hooks.json'
import enKeypad from './locales/en/keypad.json'
import enMisc from './locales/en/misc.json'
import enNavigation from './locales/en/navigation.json'
import enSettings from './locales/en/settings.json'
import enStore from './locales/en/store.json'
import enUi from './locales/en/ui.json'
import enWelcome from './locales/en/welcome.json'

import ptApi from './locales/pt/api.json'
import ptCommon from './locales/pt/common.json'
import ptCrypto from './locales/pt/crypto.json'
import ptErrors from './locales/pt/errors.json'
import ptHooks from './locales/pt/hooks.json'
import ptKeypad from './locales/pt/keypad.json'
import ptMisc from './locales/pt/misc.json'
import ptNavigation from './locales/pt/navigation.json'
import ptSettings from './locales/pt/settings.json'
import ptStore from './locales/pt/store.json'
import ptUi from './locales/pt/ui.json'
import ptWelcome from './locales/pt/welcome.json'

const resources = {
	es: { translation: { api: esApi, common: esCommon, crypto: esCrypto, errors: esErrors, hooks: esHooks, keypad: esKeypad, misc: esMisc, navigation: esNavigation, settings: esSettings, store: esStore, ui: esUi, welcome: esWelcome } },
	en: { translation: { api: enApi, common: enCommon, crypto: enCrypto, errors: enErrors, hooks: enHooks, keypad: enKeypad, misc: enMisc, navigation: enNavigation, settings: enSettings, store: enStore, ui: enUi, welcome: enWelcome } },
	pt: { translation: { api: ptApi, common: ptCommon, crypto: ptCrypto, errors: ptErrors, hooks: ptHooks, keypad: ptKeypad, misc: ptMisc, navigation: ptNavigation, settings: ptSettings, store: ptStore, ui: ptUi, welcome: ptWelcome } },
}

export default resources
