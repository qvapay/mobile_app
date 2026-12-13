/**
 * Datos fijos de WalletConnect. Módulo PURO.
 *
 * El `projectId` identifica a QvaPay ante el relé de WalletConnect. Es PÚBLICO (viaja en el
 * bundle de cualquier wallet): lo que lo protege es la lista de apps permitidas del panel
 * de WalletConnect (`com.qvapay`), no su secreto.
 */

/** Proyecto de tipo Wallet en dashboard.walletconnect.com. Vacío = la función no aparece. */
export const WC_PROJECT_ID = '32493a41435df217698ceaaf24fedefa'

export const hasWalletConnect = (): boolean => WC_PROJECT_ID.length === 32

/** Cómo se presenta la wallet a las dApps. `redirect.native` es a donde vuelven tras pedir algo. */
export const WC_METADATA = {
	name: 'QvaPay',
	description: 'QvaPay Wallet',
	url: 'https://www.qvapay.com',
	icons: ['https://www.qvapay.com/android-chrome-512x512.png'],
	redirect: { native: 'qvapay://' },
} as const

/** No se firma una solicitud a la que le queda menos que esto: la respuesta llegaría caducada. */
export const SIGN_EXPIRY_MARGIN_MS = 10_000

/** Tras emparejar, lo que se espera a que llegue la propuesta antes de decir «genera un QR nuevo». */
export const PROPOSAL_WAIT_MS = 15_000

/** Lo que se espera a cada desconexión al eliminar la wallet o apagarse la función. */
export const DISCONNECT_TIMEOUT_MS = 3_000

/** Un enlace sin `uri` «despierta» la app; durante este rato lo que se conteste vuelve a la dApp. */
export const WAKE_REDIRECT_WINDOW_MS = 60_000
