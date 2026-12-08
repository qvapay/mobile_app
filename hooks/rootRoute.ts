// Ruta raíz de la app según sesión, onboarding y wallet self-custody. PURO
// (sin react-native): la comparten el initialRouteName de AppNavigator y la
// reconciliación de useAppNavigation, y se testea en el entorno node.
import { ROUTES } from '../routes'

export type RootRoute =
	| typeof ROUTES.ONBOARD_SCREEN
	| typeof ROUTES.MAIN_STACK
	| typeof ROUTES.GUEST_TABS
	| typeof ROUTES.WELCOME_SCREEN

type RootRouteInput = { firstTime: boolean, isAuthenticated: boolean, hasWallet: boolean }

/**
 * Decide la raíz del stack. Sin sesión pero con wallet en el teléfono se entra
 * en las pestañas sin sesión (GuestTabs: Wallet y Tienda): la seed no es de la
 * cuenta, así que ni crearla sin registrarse ni cerrar sesión deben esconderla
 * tras el Welcome.
 *
 * @param input - Flags ya hidratados (splash, settings y wallet listos).
 * @returns Nombre de la ruta raíz.
 */
export const resolveRootRoute = ({ firstTime, isAuthenticated, hasWallet }: RootRouteInput): RootRoute => {
	if (firstTime) return ROUTES.ONBOARD_SCREEN
	if (isAuthenticated) return ROUTES.MAIN_STACK
	return hasWallet ? ROUTES.GUEST_TABS : ROUTES.WELCOME_SCREEN
}

/**
 * ¿Esa raíz ya vale sin sesión? Las pestañas sin sesión sirven también sin wallet (quien
 * entró a la tienda desde Welcome): la reconciliación no las cambia por Welcome.
 *
 * @param current - Ruta raíz actual.
 * @param target - La que daría `resolveRootRoute`.
 * @returns Si no hay que resetear.
 */
export const isSettledGuestRoot = (current: string | undefined, target: RootRoute): boolean => current === target || current === ROUTES.GUEST_TABS
