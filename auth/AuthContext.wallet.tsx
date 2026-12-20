import { createContext, use } from 'react'
import type { ReactNode } from 'react'
import type useAuthState from './useAuthState'

/** Mismo contrato que la edición completa: los consumidores no cambian. */
export type AuthContextValue = ReturnType<typeof useAuthState>

const unavailable = async () => ({ success: false as const, error: 'unavailable' })

/**
 * La edición wallet-only no tiene cuenta: siempre «sin sesión». No lee ni borra el token
 * que la app completa (TestFlight, mismo bundle id) pudo dejar en el Keychain, así que
 * volver a instalarla conserva su sesión.
 */
const NO_SESSION = {
	isAuthenticated: false,
	user: null,
	token: null,
	isLoading: false,
	error: null,
	login: unavailable,
	loginWithPasskey: unavailable,
	logout: unavailable,
	register: unavailable,
	updateUser: unavailable,
	clearError: () => {},
	requestPin: unavailable,
	confirmRegistration: unavailable,
	completeSession: unavailable,
} as unknown as AuthContextValue

const AuthContext = createContext<AuthContextValue>(NO_SESSION)

export const AuthProvider = ({ children }: { children: ReactNode }) => <AuthContext.Provider value={NO_SESSION}>{children}</AuthContext.Provider>

export const useAuth = (): AuthContextValue => use(AuthContext)

export { AuthContext }
