/**
 * Qué wallet está en uso, para quien no es un componente (firmar, el ID de los intercambios,
 * la identidad Lightning). Módulo PURO: lo escribe solo `WalletContext`, a la vez que su
 * estado, y nadie más.
 */
import type { KeyFamily } from './derive'

/** De dónde salen las llaves: una frase (todas las redes) o la clave privada de UNA familia. */
export type WalletSource = 'mnemonic' | KeyFamily

/** La primera wallet del teléfono: conserva las entradas del Keychain de cuando solo había una. */
export const MAIN_WALLET_ID = 'main'

export type ActiveWallet = { id: string, source: WalletSource }

const DEFAULT: ActiveWallet = { id: MAIN_WALLET_ID, source: 'mnemonic' }
let active: ActiveWallet = DEFAULT

export const getActiveWallet = (): ActiveWallet => active
export const setActiveWallet = (next: ActiveWallet | null): void => { active = next ?? DEFAULT }
