import { useSyncExternalStore } from 'react'

import { getWcSnapshot, subscribeWc, type WcSnapshot } from './wcStore'

/** El estado de WalletConnect (cola y sesiones), reactivo. */
const useWalletConnect = (): WcSnapshot => useSyncExternalStore(subscribeWc, getWcSnapshot, getWcSnapshot)

export default useWalletConnect
