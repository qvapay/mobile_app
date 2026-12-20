import type { User } from '../types/domain'

const refresh = async (): Promise<User | null> => null

/** Sin cuenta no hay perfil que releer. */
export default function useProfileRefresh() { return refresh }
