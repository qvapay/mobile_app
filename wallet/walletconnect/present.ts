/**
 * ¿Se puede poner delante la pantalla de una solicitud AHORA? Módulo PURO.
 *
 * Una dApp pide cosas cuando quiere, y la pantalla que lo enseña no puede aparecer encima de
 * cualquier cosa: ni del bloqueo, ni de un `<Modal>` (en iOS dos presentaciones a la vez
 * dejan una colgada), ni en mitad de otra firma. Si no se puede, la solicitud espera en la
 * cola y el anfitrión avisa con un toast.
 */

/** Pantallas que no se interrumpen: hay una firma o un alta a medias. */
export const NO_INTERRUPT_ROUTES: readonly string[] = [
	'WalletSendConfirm', 'WalletOnchainSwap', 'WalletStakeAction', 'WalletOnboarding', 'WalletBackup', 'WalletImport', 'WhatsNew', 'Pay', 'MiniAppHost', 'Scan',
]

export const PROMPT_ROUTE = 'WalletConnectPrompt'

/** Raíces sobre las que tiene sentido abrirla: la app con cuenta o el modo wallet. */
const ROOTS: readonly string[] = ['MainStack', 'GuestTabs']

export type PresentState = {
	/** La app está al frente. */
	active: boolean
	/** Hay wallet legible. */
	usable: boolean
	locked: boolean
	covered: boolean
	/** Hay algún `<Modal>` presentado. */
	modal: boolean
	/** El aviso de actualización está delante. */
	updatePrompt: boolean
	/** Primera ruta del stack raíz. */
	rootRoute: string | undefined
	/** Ruta de arriba del stack raíz. */
	topRoute: string | undefined
}

export type PresentVerdict = 'present' | 'already' | 'wait' | 'notify'

/**
 * - `present`: navegar a la pantalla.
 * - `already`: ya está delante.
 * - `wait`: algo pasajero lo impide (bloqueo, modal, app en segundo plano): se reintenta solo.
 * - `notify`: el usuario está en algo que no se interrumpe: avisar y esperar a que salga.
 */
export const canPresent = (state: PresentState): PresentVerdict => {
	if (!state.active || !state.usable || state.locked || state.covered || state.modal || state.updatePrompt) return 'wait'
	if (!state.rootRoute || !ROOTS.includes(state.rootRoute)) return 'wait'
	if (state.topRoute === PROMPT_ROUTE) return 'already'
	if (state.topRoute && NO_INTERRUPT_ROUTES.includes(state.topRoute)) return 'notify'
	return 'present'
}
