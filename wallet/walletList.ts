/**
 * La lista de wallets del teléfono. Módulo PURO.
 *
 * Cada wallet tiene SUS llaves (una frase, o una clave privada de una sola red): no son cuentas
 * de una misma frase, así que perder o eliminar una no afecta a las demás.
 *
 * La primera conserva su metadata donde siempre (`@qpwallet:meta`, ver `walletHydration`). Aquí
 * va lo demás, en `@qpwallet:wallets`: cuál está en uso, cómo se llama la primera y la ficha de
 * las otras. Es todo público; perderlo no pierde llaves (`listExtraWalletIds` las reencuentra).
 */
import { MAIN_WALLET_ID } from './activeWallet'
import type { WalletSource } from './activeWallet'
import { hexToKey, KEY_FAMILIES } from './privateKey'
import { addressesFromPrivateKey, deriveAddresses, NO_ADDRESSES, walletScope } from './derive'
import type { WalletAddresses } from './derive'
import { isValidMnemonic, mnemonicToSeed } from './seed'
import { hasEveryAddress } from './walletHydration'
import type { WalletMeta, WalletRecovery } from './walletHydration'

export const MAX_WALLETS = 20
export const MAX_WALLET_NAME = 24

/** Una wallet tal como la conoce el contexto: usable (`meta`) o con las llaves ilegibles (`recovery`). */
export type WalletSlot = {
	id: string
	name: string
	source: WalletSource
	meta: WalletMeta | null
	recovery: WalletRecovery | null
}

export type StoredWallet = { id: string, name: string, source: WalletSource, addresses: WalletAddresses, backedUp: boolean }
export type StoredList = { activeId: string | null, mainName: string | null, extras: StoredWallet[] }

export const EMPTY_LIST: StoredList = { activeId: null, mainName: null, extras: [] }

const ID = /^[0-9a-f]{16}$/
export const isWalletId = (id: unknown): id is string => typeof id === 'string' && ID.test(id)

const isSource = (value: unknown): value is WalletSource => value === 'mnemonic' || KEY_FAMILIES.some(family => family === value)

/** Una línea, sin espacios de sobra y con tope. Vacío = el nombre no vale. */
export const cleanWalletName = (raw: string): string => [...raw.replace(/\s+/g, ' ').trim()].slice(0, MAX_WALLET_NAME).join('').trim()

/** «Wallet N», con el primer número que no use otra. «Wallet» se dice igual en los tres idiomas. */
export const nextWalletName = (names: readonly string[]): string => {
	const used = new Set(names.map(name => name.toLowerCase()))
	let n = 1
	while (used.has(`wallet ${n}`)) n++
	return `Wallet ${n}`
}

/** Lo guardado puede estar corrupto: cada ficha se valida y la que no sirve se ignora (sus llaves se reencuentran). */
export const parseWalletList = (raw: string | null): StoredList => {
	if (!raw) return EMPTY_LIST
	try {
		const parsed = JSON.parse(raw) as { activeId?: unknown, mainName?: unknown, extras?: unknown } | null
		const seen = new Set<string>()
		const extras = (Array.isArray(parsed?.extras) ? parsed.extras : []).flatMap((entry: Partial<StoredWallet> | null): StoredWallet[] => {
			if (!entry || !isWalletId(entry.id) || seen.has(entry.id) || !isSource(entry.source)) return []
			seen.add(entry.id)
			const addresses = { ...NO_ADDRESSES }
			for (const field of Object.keys(NO_ADDRESSES) as (keyof WalletAddresses)[]) {
				const value = entry.addresses?.[field]
				if (typeof value === 'string') addresses[field] = value
			}
			return [{ id: entry.id, name: cleanWalletName(String(entry.name ?? '')), source: entry.source, addresses, backedUp: entry.backedUp !== false }]
		})
		return {
			activeId: typeof parsed?.activeId === 'string' ? parsed.activeId : null,
			mainName: typeof parsed?.mainName === 'string' ? cleanWalletName(parsed.mainName) || null : null,
			extras,
		}
	} catch {
		return EMPTY_LIST
	}
}

export const serializeWalletList = (slots: readonly WalletSlot[], activeId: string | null): string => JSON.stringify({
	activeId,
	mainName: slots.find(slot => slot.id === MAIN_WALLET_ID)?.name ?? null,
	extras: slots.filter(slot => slot.id !== MAIN_WALLET_ID).map((slot): StoredWallet => ({
		id: slot.id,
		name: slot.name,
		source: slot.source,
		// Con las llaves ilegibles, las direcciones que se conocían: son las que permiten restaurarla
		addresses: slot.meta?.addresses ?? slot.recovery?.addresses ?? NO_ADDRESSES,
		backedUp: slot.meta?.backedUp ?? true,
	})),
})

/** Direcciones de unas llaves guardadas. */
export const addressesOf = (source: WalletSource, secret: string): WalletAddresses => {
	if (source === 'mnemonic') return deriveAddresses(mnemonicToSeed(secret))
	const key = hexToKey(secret)
	if (!key) throw new Error('walletList: clave guardada inválida')
	try { return addressesFromPrivateKey(source, key) } finally { key.fill(0) }
}

export const isValidSecret = (source: WalletSource, secret: string): boolean =>
	source === 'mnemonic' ? isValidMnemonic(secret) : /^[0-9a-f]{64}$/.test(secret)

/** ¿Trae todas las direcciones que le tocan? (`HydrationDeps.isComplete`) */
export const isCompleteFor = (source: WalletSource) => (addresses: WalletAddresses): boolean =>
	source === 'mnemonic' ? hasEveryAddress(addresses) : walletScope(addresses).length > 0

const knownAddresses = (slot: WalletSlot): WalletAddresses | null => slot.meta?.addresses ?? slot.recovery?.addresses ?? null

/**
 * La wallet que ya tiene estas llaves. Una frase solo repite otra frase: tener suelta la clave
 * de una de sus cuentas no impide importar la frase entera, que da más. Una clave privada sobra
 * si su cuenta ya está en cualquier wallet.
 */
export const findDuplicate = (slots: readonly WalletSlot[], source: WalletSource, addresses: WalletAddresses): WalletSlot | null => {
	const mine = walletScope(addresses).toLowerCase()
	return slots.find(slot => {
		const theirs = knownAddresses(slot)
		if (!theirs) return false
		if (source === 'mnemonic') return slot.source === 'mnemonic' && walletScope(theirs).toLowerCase() === mine
		const field = source === 'stacks' ? 'stx' : source === 'solana' ? 'sol' : source
		return (theirs[field] ?? '').toLowerCase() === mine
	}) ?? null
}

/** La que queda en uso: la pedida si existe y, si no, la primera usable (o la primera, sin más). */
export const pickActive = (slots: readonly WalletSlot[], wanted: string | null): string | null =>
	(slots.find(slot => slot.id === wanted) ?? slots.find(slot => slot.meta) ?? slots[0])?.id ?? null
