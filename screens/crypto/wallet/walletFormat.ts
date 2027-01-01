/**
 * Formateo de dinero de la wallet. PURO (Intl de Hermes, sin react-native):
 * USD siempre con símbolo y agrupación en-US, igual que el resto de la app
 * cripto (ExploreRow, CoinDetail).
 */

import type { KeyFamily } from '../../../wallet/derive'
import type { ChainKind } from '../../../wallet/registry/types'

/** USD con 2 decimales; con `compactSmall`, precios < $1 con 4 cifras (TRX $0.3405). */
export const formatUsd = (value: number, { compactSmall = false }: { compactSmall?: boolean } = {}): string => {
	const digits = compactSmall && Math.abs(value) > 0 && Math.abs(value) < 1 ? 4 : 2
	return `$${value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

/**
 * Placeholder del campo de destino con la FORMA de una dirección de la red
 * (prefijo incluido): enseña qué pegar mejor que "Dirección en Tron". Ceros a
 * propósito — no es una dirección real y no se confunde con una.
 */
const ADDRESS_PLACEHOLDERS: Record<ChainKind, string> = {
	evm: '0x00000…000000',
	tron: 'T00000…000000',
	btc: 'bc1q0000…000000',
	stacks: 'SP0000…000000',
	solana: '000000…000000',
}

export const addressPlaceholder = (kind: ChainKind): string => ADDRESS_PLACEHOLDERS[kind]

/** Lo mismo para una clave privada: la forma en que la exportan las wallets de cada red. */
const KEY_PLACEHOLDERS: Record<KeyFamily, string> = {
	evm: '0x00000…000000',
	tron: '000000…000000',
	btc: 'K00000…000000',
	stacks: '000000…000001',
	solana: '000000…000000',
}

export const keyPlaceholder = (family: KeyFamily): string => KEY_PLACEHOLDERS[family]

/** Forma de una frase BIP-39. No se traduce: la wallet solo usa la lista de palabras en inglés. */
export const PHRASE_PLACEHOLDER = 'ocean velvet ladder sunny piano river…'

/** Dirección larga recortada por el centro: `TUEZSd…hGWYdH`. */
export const shortAddress = (address: string | null | undefined, head = 6, tail = 6): string => {
	if (!address) return ''
	return address.length <= head + tail + 1 ? address : `${address.slice(0, head)}…${address.slice(-tail)}`
}
