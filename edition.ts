// Qué app es esta. Android es la completa (este módulo); en iOS, que es solo la wallet, Metro
// lo sustituye por `edition.wallet.ts` (metro.config.js). Se decide AL EMPAQUETAR: no hay
// interruptor remoto ni ajuste que lo cambie en un teléfono.
export const WALLET_ONLY: boolean = false
