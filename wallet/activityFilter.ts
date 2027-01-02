/**
 * Filtros de la actividad de un activo: sentido (entradas / salidas) y tipo de movimiento. El
 * importe mínimo es cosa de `dust.ts`. Módulo PURO.
 */
import { isZeroTransfer } from './dust'
import { isNeutralStakeActivity } from './staking/activity'
import type { StakeActivity } from './staking/activity'
import type { WalletTx } from '../types/domain'

export type ActivityDirection = 'all' | 'in' | 'out'
export type ActivityType = 'transfer' | 'fee' | 'staking'

/** Importes (USD) bajo los que se puede esconder una entrada. */
export const DUST_OPTIONS = [0.01, 0.1, 1] as const

type Tx = Pick<WalletTx, 'kind' | 'direction' | 'amount'>

export const activityTypeOf = (tx: Tx, activity: StakeActivity | null): ActivityType =>
	activity ? 'staking' : tx.kind === 'fee' ? 'fee' : 'transfer'

// Siempre las mismas listas: el activo es otro objeto en cada lectura de saldo y la pantalla las usa
// como dependencia
const TOKEN_TYPES: readonly ActivityType[] = []
const NATIVE_TYPES: readonly ActivityType[] = ['transfer', 'fee']
const STAKING_TYPES: readonly ActivityType[] = ['transfer', 'fee', 'staking']

/** Tipos que puede tener la actividad de un activo. Un token solo tiene transferencias: nada que elegir. */
export const activityTypesFor = (asset: { contract: string | null, kind: string } | undefined): readonly ActivityType[] => {
	if (!asset || asset.contract !== null) return TOKEN_TYPES
	return asset.kind === 'solana' || asset.kind === 'tron' ? STAKING_TYPES : NATIVE_TYPES
}

/** Lo que se pinta sin signo (congelar, votar, una suplantación de importe 0) no es entrada ni salida. */
const matchesDirection = (tx: Tx, activity: StakeActivity | null, direction: ActivityDirection): boolean =>
	direction === 'all' || (tx.direction === direction && !isNeutralStakeActivity(activity) && !isZeroTransfer(tx))

export const filterActivity = <T extends Tx>(
	items: T[],
	{ direction, hiddenTypes, activityOf }: { direction: ActivityDirection, hiddenTypes: readonly ActivityType[], activityOf: (tx: T) => StakeActivity | null },
): T[] => {
	if (direction === 'all' && hiddenTypes.length === 0) return items
	return items.filter(tx => {
		const activity = activityOf(tx)
		return matchesDirection(tx, activity, direction) && !hiddenTypes.includes(activityTypeOf(tx, activity))
	})
}
