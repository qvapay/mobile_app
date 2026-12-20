// Edición de la app. La completa (TestFlight y Android) es esta; la wallet-only de la
// App Store sustituye este módulo por `edition.wallet.ts` al compilar
// (scripts/ios-wallet/build.sh). Se decide AL COMPILAR: no hay interruptor remoto ni
// ajuste que la cambie en un teléfono.
export const WALLET_ONLY: boolean = false
