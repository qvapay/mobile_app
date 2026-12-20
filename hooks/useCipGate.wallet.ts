import type { CipWithdrawRequirement } from '../types/domain'

const OPEN: { requirement: CipWithdrawRequirement | null, blocking: boolean, openCip: () => void, handleRejection: (details: unknown) => boolean } = {
	requirement: null, blocking: false, openCip: () => {}, handleRejection: () => false,
}

/** La ficha CIP es de la cuenta QvaPay: sin ella no hay salida de saldo que frenar. */
export default function useCipGate(_action: string, _options?: { enabled?: boolean }) { return OPEN }
