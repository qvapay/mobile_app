import type { ImageSourcePropType } from 'react-native'

/**
 * Logo empaquetado de cada dApp del catálogo (`wallet/dapp/catalog.ts`), por `id`. Son los
 * iconos oficiales de cada proyecto, a 144 px. Van en el binario a propósito: no se piden a
 * la web de la dApp (no sabe quién abre la pestaña) y se ven sin red. Una dApp sin logo aquí
 * cae a su inicial; `catalog.test.js` exige que todas lo tengan.
 */
export const DAPP_ICONS: Record<string, ImageSourcePropType> = {
	'uniswap': require('../../assets/images/dapps/uniswap.png'),
	'pancakeswap': require('../../assets/images/dapps/pancakeswap.png'),
	'1inch': require('../../assets/images/dapps/1inch.png'),
	'aerodrome': require('../../assets/images/dapps/aerodrome.png'),
	'quickswap': require('../../assets/images/dapps/quickswap.png'),
	'aave': require('../../assets/images/dapps/aave.png'),
	'morpho': require('../../assets/images/dapps/morpho.png'),
	'lido': require('../../assets/images/dapps/lido.png'),
	'opensea': require('../../assets/images/dapps/opensea.png'),
	'ens': require('../../assets/images/dapps/ens.png'),
}
