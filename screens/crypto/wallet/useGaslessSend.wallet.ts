import type { AssetView } from '../../../wallet/assets'
import type { GaslessIneligibleReason, SponsorChain, SponsorGrant } from '../../../types/domain'

// Mismos tipos que la edición completa (useGaslessSend.ts)
export type GaslessPhase =
	| 'off'
	/** Pidiendo permiso. */
	| 'quoting'
	/** Hay permiso: el envío sale gratis. */
	| 'eligible'
	/** No hay, y el motivo decide qué se le cuenta al usuario. */
	| 'ineligible'
	/** Difundida sin confirmar todavía. */
	| 'pending'
	/** Falló sin gastar nada: se devolvió el permiso y el envío pasa a pagarse. */
	| 'failed'

export type GaslessState = {
	phase: GaslessPhase
	grant: SponsorGrant | null
	reason: GaslessIneligibleReason | null
	remainingToday: number | null
	renewsAt: string | null
}

/** Lo que el motor de envío necesita saber del patrocinio. */
export type SponsorBridge = {
	chain: SponsorChain
	/** Solana: pagador de QvaPay para el hueco 0. BSC: null (la tx va con gasPrice 0). */
	feePayer: string | null
	/** Base64 en Solana, raw hex `0x…` en BSC. */
	submit: (tx: string) => Promise<{ txid: string } | { rebuild: true }>
}

const OFF: GaslessState = { phase: 'off', grant: null, reason: null, remainingToday: null, renewsAt: null }
const DISABLED: { state: GaslessState, bridge: SponsorBridge | null, resolver: null } = { state: OFF, bridge: null, resolver: null }

/** Los envíos patrocinados son de GOLD: en la edición wallet-only cada envío paga su comisión. */
export const useGaslessSend = (_input: { asset: AssetView | undefined, to: string, amount: string, enabled?: boolean }) => DISABLED

export default useGaslessSend
