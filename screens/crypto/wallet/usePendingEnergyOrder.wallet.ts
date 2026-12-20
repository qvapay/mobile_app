import type { EnergyOrder } from '../../../types/domain'

/** Sin cuenta no hay órdenes de energía. */
export const usePendingEnergyOrder = (_userKey: string | null | undefined): EnergyOrder | null => null

export default usePendingEnergyOrder
