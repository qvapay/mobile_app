import type { EnergyDuration, EnergyPriceRow, EnergyPricesPayload } from '../../../types/domain'

// El alquiler de energía se cobra del saldo QvaPay: en la edición wallet-only no existe
export const useEnergyPricesQuery = (_enabled = true): { data: EnergyPricesPayload | null } => ({ data: null })
export const estimatePrice = (_rows: EnergyPriceRow[] | undefined, _volume: number, _duration: EnergyDuration): number | null => null
