/**
 * Manifiesto de Novedades por versión. Cada entrada es lo que se enseña UNA vez
 * tras actualizar a esa versión (`screens/whatsnew/WhatsNew`); `whatsNewGate`
 * elige cuál. Copy en i18n (`whatsnew.<versión>.<slide>.*`, los 3 idiomas); el
 * héroe es una clave que resuelve `whatsnew/heroes` (nada de componentes aquí:
 * este módulo es puro y lo importa la reconciliación de navegación).
 *
 * Añadir una versión = una entrada aquí + sus claves en `whatsnew.json`. Sin
 * entrada, la versión no enseña nada.
 */
import { ROUTES } from '../routes'
import type { IconName } from '../ui/icons/map'

export type WhatsNewHero =
	| { kind: 'lightning' }
	| { kind: 'icon', icon: IconName, tint?: string }

export type WhatsNewSlide = {
	key: string
	hero: WhatsNewHero
	titleKey: string
	bodyKey: string
	/** Botón de la última slide: abre la función (ruta raíz + params). */
	cta?: { labelKey: string, target: { route: string, params?: Record<string, unknown> } }
}

export type WhatsNewRelease = { version: string, slides: WhatsNewSlide[] }

export const RELEASES: WhatsNewRelease[] = [
	{
		version: '4.3.0',
		slides: [
			{
				key: 'walletLightning',
				hero: { kind: 'lightning' },
				titleKey: 'whatsnew.v4_3_0.walletLightning.title',
				bodyKey: 'whatsnew.v4_3_0.walletLightning.body',
				// A la pestaña y no a la pantalla de Lightning: quien aún no tiene wallet la crea ahí
				cta: { labelKey: 'whatsnew.v4_3_0.walletLightning.cta', target: { route: ROUTES.MAIN_STACK, params: { screen: ROUTES.CRYPTO_SCREEN } } },
			},
		],
	},
	{
		version: '4.2.0',
		slides: [
			{
				key: 'esim',
				hero: { kind: 'icon', icon: 'globe' },
				titleKey: 'whatsnew.v4_2_0.esim.title',
				bodyKey: 'whatsnew.v4_2_0.esim.body',
			},
			{
				key: 'guestStore',
				hero: { kind: 'icon', icon: 'store' },
				titleKey: 'whatsnew.v4_2_0.guestStore.title',
				bodyKey: 'whatsnew.v4_2_0.guestStore.body',
				cta: { labelKey: 'whatsnew.v4_2_0.guestStore.cta', target: { route: ROUTES.ESIM_INDEX } },
			},
		],
	},
	{
		version: '3.13.0',
		slides: [
			{
				key: 'tradeProofs',
				hero: { kind: 'icon', icon: 'paperclip' },
				titleKey: 'whatsnew.v3_13_0.tradeProofs.title',
				bodyKey: 'whatsnew.v3_13_0.tradeProofs.body',
			},
		],
	},
	{
		version: '3.10.0',
		slides: [
			{
				key: 'ssnDeposit',
				hero: { kind: 'icon', icon: 'id-card-clip' },
				titleKey: 'whatsnew.v3_10_0.ssnDeposit.title',
				bodyKey: 'whatsnew.v3_10_0.ssnDeposit.body',
				cta: { labelKey: 'whatsnew.v3_10_0.ssnDeposit.cta', target: { route: ROUTES.SETTINGS_STACK, params: { screen: ROUTES.USERDATA, initial: false } } },
			},
		],
	},
	{
		version: '3.9.0',
		slides: [
			{
				key: 'viaP2P',
				hero: { kind: 'icon', icon: 'arrow-right-arrow-left' },
				titleKey: 'whatsnew.v3_9_0.viaP2P.title',
				bodyKey: 'whatsnew.v3_9_0.viaP2P.body',
				cta: { labelKey: 'whatsnew.v3_9_0.viaP2P.cta', target: { route: ROUTES.ADD, params: { preselectedCoin: 'ETECSA' } } },
			},
		],
	},
	{
		version: '3.8.0',
		slides: [
			{
				key: 'lightningAddress',
				hero: { kind: 'lightning' },
				titleKey: 'whatsnew.v3_8_0.lightningAddress.title',
				bodyKey: 'whatsnew.v3_8_0.lightningAddress.body',
			},
			{
				key: 'receiveAnywhere',
				hero: { kind: 'icon', icon: 'qrcode' },
				titleKey: 'whatsnew.v3_8_0.receiveAnywhere.title',
				bodyKey: 'whatsnew.v3_8_0.receiveAnywhere.body',
			},
			{
				key: 'satsOrUsd',
				hero: { kind: 'icon', icon: 'arrows-rotate', tint: '#F7931A' },
				titleKey: 'whatsnew.v3_8_0.satsOrUsd.title',
				bodyKey: 'whatsnew.v3_8_0.satsOrUsd.body',
				cta: { labelKey: 'whatsnew.v3_8_0.satsOrUsd.cta', target: { route: ROUTES.SETTINGS_STACK, params: { screen: ROUTES.LIGHTNING_ADDRESS, initial: false } } },
			},
		],
	},
]
