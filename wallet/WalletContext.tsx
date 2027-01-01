/**
 * Estado de la wallet self-custody: existencia, direcciones públicas y
 * estado de backup. Vive BAJO AuthProvider pero es independiente de la
 * sesión: la seed y este metadata sobreviven al logout (solo el flujo
 * explícito "Eliminar wallet" los borra).
 *
 * Aquí NUNCA se retiene el mnemonic: `createWallet` lo devuelve una vez para
 * el flujo de backup (la pantalla lo descarta al salir) y todo lo demás son
 * datos públicos (direcciones derivadas), persistidos en AsyncStorage.
 *
 * Tres estados, no dos (reglas en `walletHydration.ts`): sin wallet, wallet
 * usable (`hasWallet`) y `recovery` — en el teléfono hay una wallet cuyas
 * llaves no se pueden usar (la seed no se deja leer, o no se pudo comprobar).
 * En `recovery`, `hasWallet` es false a propósito: ni saldos, ni Recibir, ni
 * firmas; y tampoco se puede crear o importar otra encima. Se sale restaurando
 * con la frase de ESA wallet, reintentando la lectura o eliminándola.
 *
 * Varias wallets (2026-12-31): el teléfono guarda una LISTA (`walletList.ts`),
 * cada una con sus llaves en su propia entrada del Keychain, y todo lo de
 * arriba (`hasWallet`, `addresses`, `recovery`…) habla de la que está EN USO.
 * El resto de la app no sabe que hay más: cambiar de wallet es cambiar de
 * direcciones. Una con las llaves ilegibles no impide usar las otras. Todo lo
 * que escribe la lista pasa por una cola (`enqueue`), o una hidratación lenta
 * borraría de la lista una wallet recién añadida.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'

import { createMnemonic, isValidMnemonic, mnemonicToSeed, normalizeMnemonic } from './seed'
import { addressesFromPrivateKey, deriveAddresses, walletScope } from './derive'
import type { KeyFamily, WalletAddresses } from './derive'
import { MAIN_WALLET_ID, setActiveWallet } from './activeWallet'
import type { WalletSource } from './activeWallet'
import { keyToHex, parsePrivateKey } from './privateKey'
import { addressesOf, cleanWalletName, EMPTY_LIST, findDuplicate, isCompleteFor, isValidSecret, MAX_WALLETS, nextWalletName, parseWalletList, pickActive, serializeWalletList } from './walletList'
import type { StoredWallet, WalletSlot } from './walletList'
import { getWalletCheck, getWalletMnemonic, listExtraWalletIds, readWalletSecret, removeLightningIdentity, removeWalletCheck, removeWalletId, removeWalletMnemonic, setLightningIdentity, setWalletCheck, setWalletMnemonic, setWalletPrivateKey, walletSeedEntry } from './keystore'
import type { WalletSecret } from './keystore'
import { deriveLinkingKey, linkingKeyHex } from './lightning/lnurlAuth'
import { hydrateWallet, sameWallet } from './walletHydration'
import type { Hydration, HydrationDeps, WalletMeta, WalletRecovery } from './walletHydration'
import { useAppRpcRouter } from './registry/appRpcRouter'
import { BACKGROUND_PROBE_TOP } from './registry/rpcRouter'
import { walletApi } from '../api/walletApi'
import { useAuth } from '../auth/AuthContext'

/** Metadata pública (direcciones + backup, `WalletMeta`); el secreto vive solo en Keychain. */
const WALLET_META_KEY = '@qpwallet:meta'
/** Las demás wallets, cuál está en uso y los nombres (`walletList`). Solo existe si hace falta. */
const WALLET_LIST_KEY = '@qpwallet:wallets'

/** Cadencia del probe de RPCs con la app en foreground (plan crypto, Fase 1). */
const PROBE_INTERVAL_MS = 10 * 60_000
/** El primer probe espera: al arrancar la red ya va cargada con saldos, precios y el perfil. */
const STARTUP_PROBE_DELAY_MS = 8_000

/**
 * Resultado de restaurar una wallet en `recovery` con su frase.
 * - `mismatch`: la frase es válida pero de OTRA wallet (no da las direcciones de esta).
 * - `unverifiable`: no se conocen las direcciones de la que hay, así que no hay con qué
 *   comprobar la frase; pisar la seed a ciegas podría ser perder otra wallet.
 */
export type RestoreResult = 'ok' | 'invalid' | 'mismatch' | 'unverifiable' | 'failed'

/** Lo que se enseña de cada wallet en el selector. `null` en `addresses`: no se conocen. */
export type WalletSummary = {
	id: string
	name: string
	/** Red de la clave privada, o null si la wallet es una frase (todas las redes). */
	keyFamily: KeyFamily | null
	addresses: WalletAddresses | null
	isBackedUp: boolean
	/** Sus llaves no se dejan leer en este teléfono. */
	needsRecovery: boolean
}

export type NewWallet =
	| { kind: 'create' }
	| { kind: 'mnemonic', phrase: string }
	| { kind: 'privateKey', family: KeyFamily, key: string }

export type AddWalletResult =
	/** `mnemonic`: solo al crear, UNA vez, para el flujo de backup. */
	| { ok: true, id: string, mnemonic: string | null }
	/** `duplicate`: esas llaves ya están en el teléfono (`name`). */
	| { ok: false, reason: 'invalid' | 'limit' | 'failed' }
	| { ok: false, reason: 'duplicate', name: string }

export type WalletContextValue = {
	/** Todas las wallets del teléfono, en el orden en que se añadieron. */
	wallets: WalletSummary[]
	/** La que está en uso (de ella habla todo lo demás). null = no hay ninguna. */
	activeId: string | null
	/** Red de la clave privada en uso; null con una frase. Una clave privada no tiene Lightning ni frase. */
	keyFamily: KeyFamily | null
	/** Añade una wallet a las que haya y la deja en uso. */
	addWallet: (input: NewWallet) => Promise<AddWalletResult>
	switchWallet: (id: string) => Promise<void>
	/** @returns false si el nombre queda vacío. */
	renameWallet: (id: string, name: string) => Promise<boolean>
	/** false hasta hidratar Keychain+AsyncStorage: no decidir UI antes. */
	isReady: boolean
	/** Hay una wallet USABLE: direcciones conocidas y seed legible. */
	hasWallet: boolean
	/**
	 * En el teléfono hay una wallet cuyas llaves no se pueden usar ahora. Mientras no sea
	 * null, `hasWallet` es false y crear/importar se niegan: se restaura, se reintenta o se elimina.
	 */
	recovery: WalletRecovery | null
	/** Vuelve a mirar el Keychain (un fallo de lectura puede ser pasajero). @returns true si la wallet ya es usable. */
	recheckKeys: () => Promise<boolean>
	/** Devuelve las llaves a la wallet en `recovery`. Solo acepta la frase (o la clave) que da sus mismas direcciones. */
	restoreWallet: (secret: string) => Promise<RestoreResult>
	/** false = aún no pasó el quiz de backup (la UI no muestra Receive hasta entonces). */
	isBackedUp: boolean
	addresses: WalletAddresses | null
	/** Crea la PRIMERA wallet (con otra ya puesta no hace nada: ver `addWallet`) y devuelve el mnemonic UNA vez para el flujo de backup. */
	createWallet: () => Promise<string | null>
	/** Importa un mnemonic como PRIMERA wallet (queda marcado como respaldado). */
	importWallet: (mnemonic: string) => Promise<boolean>
	/** El quiz de backup pasó: desbloquea el resto de la wallet. */
	markBackedUp: () => Promise<void>
	/** Lee el mnemonic para mostrar/exportar. Llamar SOLO tras el gate de AppLock. */
	revealMnemonic: () => Promise<string | null>
	/** La frase, o la clave privada en hex, de la wallet en uso. Llamar SOLO tras el gate de AppLock. */
	revealSecret: () => Promise<WalletSecret | null>
	/**
	 * Borrado explícito de seed + metadata de la wallet EN USO; si quedan otras, pasa a la
	 * siguiente. Irreversible sin el backup.
	 *
	 * @returns false si el Keychain no confirma que la seed ya no está: en ese caso no se
	 * borra nada más y la wallet sigue ahí.
	 */
	deleteWallet: () => Promise<boolean>
}

const WalletContext = createContext<WalletContextValue | null>(null)

export const useWallet = (): WalletContextValue => {
	const context = useContext(WalletContext)
	if (!context) throw new Error('useWallet must be used within a WalletProvider')
	return context
}

/**
 * Ejecuta `tick` cada `ms` mientras la app está en foreground (se pausa al ir a
 * segundo plano y se rearma al volver). Devuelve `dispose`. Vive fuera del
 * componente a propósito: react-doctor no empareja un timer armado dentro de un
 * helper del efecto con su limpieza, y lo daba como timer sin limpiar.
 */
const startForegroundLoop = (tick: () => void, ms: number): (() => void) => {
	let interval: ReturnType<typeof setInterval> | null = null
	const arm = () => { if (!interval) interval = setInterval(tick, ms) }
	const disarm = () => { if (interval) { clearInterval(interval); interval = null } }
	arm()
	const sub = AppState.addEventListener('change', state => { state === 'active' ? arm() : disarm() })
	return () => { disarm(); sub.remove() }
}

/** Lecturas reales que alimentan `hydrateWallet` (puro) para la primera wallet. */
const MAIN_DEPS: HydrationDeps = {
	readMeta: () => AsyncStorage.getItem(WALLET_META_KEY),
	seedEntry: () => walletSeedEntry(),
	readCheck: () => getWalletCheck(),
	readMnemonic: () => getWalletMnemonic(),
	isValidMnemonic,
	derive: mnemonic => deriveAddresses(mnemonicToSeed(mnemonic)),
}

/**
 * Una wallet añadida después, con las mismas reglas que la primera. `stored` es su ficha, o
 * null si solo se sabe de ella por el Keychain. @returns null si el Keychain confirma que no está.
 */
const hydrateExtra = async (id: string, stored: StoredWallet | null): Promise<{ slot: WalletSlot, verified: boolean } | null> => {
	let source: WalletSource = stored?.source ?? 'mnemonic'
	const result = await hydrateWallet({
		readMeta: async () => (stored ? JSON.stringify({ addresses: stored.addresses, backedUp: stored.backedUp }) : null),
		seedEntry: () => walletSeedEntry(id),
		readCheck: () => getWalletCheck(id),
		readMnemonic: async () => {
			const secret = await readWalletSecret(id)
			if (secret) source = secret.source // manda lo que hay guardado, no la ficha
			return secret?.secret ?? null
		},
		isValidMnemonic: secret => isValidSecret(source, secret),
		derive: secret => addressesOf(source, secret),
		isComplete: addresses => isCompleteFor(source)(addresses),
	}).catch((): Hydration => ({ kind: 'recovery', recovery: { addresses: stored?.addresses ?? null, reason: 'unknown' } }))
	if (result.kind === 'none') return null
	return {
		slot: { id, name: stored?.name ?? '', source, meta: result.kind === 'ready' ? result.meta : null, recovery: result.kind === 'recovery' ? result.recovery : null },
		verified: result.kind === 'ready' && result.verified,
	}
}

type WalletsHydration = {
	slots: WalletSlot[]
	activeId: string | null
	/** Ids cuya seed se llegó a leer: toca guardar su metadata y renovar su testigo. */
	verified: string[]
}

/** Todas las wallets del teléfono: las de la lista y las que solo constan en el Keychain. */
const hydrateWallets = async (): Promise<WalletsHydration> => {
	const list = await AsyncStorage.getItem(WALLET_LIST_KEY).then(parseWalletList).catch(() => EMPTY_LIST)
	const listed = new Map(list.extras.map(entry => [entry.id, entry]))
	const [main, found] = await Promise.all([hydrateWallet(MAIN_DEPS).catch((): Hydration => UNKNOWN), listExtraWalletIds()])
	const ids = [...new Set([...listed.keys(), ...(found ?? [])])]
	const extras = await Promise.all(ids.map(id => hydrateExtra(id, listed.get(id) ?? null)))

	const slots: WalletSlot[] = []
	const verified: string[] = []
	if (main.kind !== 'none') {
		slots.push({
			id: MAIN_WALLET_ID,
			name: list.mainName ?? '',
			source: 'mnemonic',
			meta: main.kind === 'ready' ? main.meta : null,
			recovery: main.kind === 'recovery' ? main.recovery : null,
		})
		if (main.kind === 'ready' && main.verified) verified.push(MAIN_WALLET_ID)
	}
	for (const extra of extras) {
		if (!extra) continue
		slots.push(extra.slot)
		if (extra.verified) verified.push(extra.slot.id)
	}
	// Las que llegan sin nombre (la primera de siempre, o una reencontrada) lo reciben aquí
	for (const slot of slots) if (!slot.name) slot.name = nextWalletName(slots.map(other => other.name))
	return { slots, activeId: pickActive(slots, list.activeId), verified }
}

const NO_RESULT: WalletsHydration = { slots: [], activeId: null, verified: [] }

/** 8 bytes aleatorios en hex: el id de una wallet nueva (forma parte del nombre de su entrada del Keychain). */
const newWalletId = (): string => keyToHex(globalThis.crypto.getRandomValues(new Uint8Array(8)))

/**
 * Guarda la identidad Lightning (pública LUD-05) con la seed que ya está en memoria: así la
 * Lightning de la wallet no tiene que volver a pasar por PBKDF2 para saber si esta frase ya
 * tiene una dirección. La privada se borra aquí mismo; firmar pasa por `withLightningKey`.
 * Un fallo no impide crear la wallet: la identidad se deriva más tarde, al abrir Lightning.
 */
const rememberLightningIdentity = async (seed: Uint8Array, addresses: WalletAddresses, id: string): Promise<void> => {
	try {
		const key = deriveLinkingKey(seed)
		key.privateKey.fill(0)
		await setLightningIdentity({ evm: addresses.evm, key: linkingKeyHex(key.publicKey), token: null, expiresAt: null }, id)
	} catch { }
}

/** Si la propia hidratación revienta no se sabe nada: jamás «sin wallet». */
const UNKNOWN: Hydration = { kind: 'recovery', recovery: { addresses: null, reason: 'unknown' } }

export const WalletProvider = ({ children }: { children: React.ReactNode }) => {

	const [isReady, setIsReady] = useState(false)
	const [state, setState] = useState<{ slots: WalletSlot[], activeId: string | null }>(NO_RESULT)
	const stateRef = useRef(state)
	const active = state.slots.find(slot => slot.id === state.activeId) ?? null
	const meta = active?.meta ?? null
	const recovery = active?.recovery ?? null
	const keyFamily = active && active.source !== 'mnemonic' ? active.source : null

	const activeSlot = useCallback((): WalletSlot | null => stateRef.current.slots.find(slot => slot.id === stateRef.current.activeId) ?? null, [])

	/** El único sitio que cambia el estado. Quien firma fuera de React lo ve en el mismo instante. */
	const commit = useCallback((slots: WalletSlot[], wanted: string | null) => {
		const activeId = pickActive(slots, wanted)
		const current = slots.find(slot => slot.id === activeId)
		setActiveWallet(current ? { id: current.id, source: current.source } : null)
		stateRef.current = { slots, activeId }
		setState(stateRef.current)
	}, [])

	/** Las altas, bajas y lecturas de la lista, de una en una. */
	const queueRef = useRef<Promise<unknown>>(Promise.resolve())
	const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
		const run = queueRef.current.then(task, task)
		queueRef.current = run.catch(() => {})
		return run
	}, [])

	const persistMainMeta = useCallback(async (next: WalletMeta | null) => {
		if (next) await AsyncStorage.setItem(WALLET_META_KEY, JSON.stringify(next)).catch(() => {})
		else await AsyncStorage.removeItem(WALLET_META_KEY).catch(() => {})
	}, [])

	/** Con una sola wallet y sin renombrar no hay lista que guardar. */
	const persistList = useCallback(async () => {
		const { slots, activeId } = stateRef.current
		const plain = slots.every(slot => slot.id === MAIN_WALLET_ID && slot.name === nextWalletName([]))
		if (plain) await AsyncStorage.removeItem(WALLET_LIST_KEY).catch(() => {})
		else await AsyncStorage.setItem(WALLET_LIST_KEY, serializeWalletList(slots, activeId)).catch(() => {})
	}, [])

	/** Vuelca en el estado lo que se leyó. Lo que no se pudo leer conserva su metadata en disco. */
	const applyHydration = useCallback(async ({ slots, activeId, verified }: WalletsHydration) => {
		commit(slots, activeId)
		if (!verified.length) return
		// Se leyó la seed: la metadata se guarda (pudo corregirse) y el testigo se renueva
		for (const id of verified) {
			const slot = slots.find(candidate => candidate.id === id)
			if (!slot?.meta) continue
			if (id === MAIN_WALLET_ID) await persistMainMeta(slot.meta)
			await setWalletCheck(walletScope(slot.meta.addresses), id)
		}
		if (verified.some(id => id !== MAIN_WALLET_ID)) await persistList()
	}, [commit, persistMainMeta, persistList])

	/** Relee el teléfono. Dentro de la cola: la llaman `rehydrate` y quien ya tiene el turno. */
	const reload = useCallback(async () => {
		const wanted = stateRef.current.activeId
		const result = await hydrateWallets()
		await applyHydration({ ...result, activeId: wanted ?? result.activeId })
	}, [applyHydration])

	const hydratingRef = useRef<Promise<void> | null>(null)
	/** Una hidratación a la vez (la del arranque, un reintento y la vuelta al frente pueden coincidir). */
	const rehydrate = useCallback((): Promise<void> => {
		hydratingRef.current ??= enqueue(reload).finally(() => { hydratingRef.current = null })
		return hydratingRef.current
	}, [enqueue, reload])

	// Hidratación al arrancar
	useEffect(() => {
		let cancelled = false
		let waiting: { remove: () => void } | null = null
		const run = () => enqueue(async () => {
			const result = await hydrateWallets()
			if (cancelled) return
			// Proceso arrancado en segundo plano con el teléfono bloqueado: el Keychain aún no
			// se deja leer, y eso no es una wallet sin llaves. Se decide cuando la app salga
			// al frente (hasta entonces nadie está mirando)
			if (result.slots.some(slot => slot.recovery) && AppState.currentState === 'background') {
				waiting = AppState.addEventListener('change', next => {
					if (next !== 'active') return
					waiting?.remove()
					waiting = null
					run()
				})
				return
			}
			await applyHydration(result)
			if (!cancelled) setIsReady(true)
		})
		run()
		return () => { cancelled = true; waiting?.remove() }
	}, [applyHydration, enqueue])

	// En `recovery`, cada vuelta al frente lo reintenta: un Keychain que no respondió suele
	// ser pasajero y la wallet tiene que volver sola, sin que el usuario haga nada
	const anyRecovery = state.slots.some(slot => slot.recovery)
	useEffect(() => {
		if (!anyRecovery) return
		const sub = AppState.addEventListener('change', state => { if (state === 'active') rehydrate().catch(() => {}) })
		return () => sub.remove()
	}, [anyRecovery, rehydrate])

	const recheckKeys = useCallback(async (): Promise<boolean> => {
		await rehydrate()
		return !!activeSlot()?.meta
	}, [rehydrate, activeSlot])

	// El singleton del router sigue el registro efectivo (remoto + nodos del
	// usuario) desde aquí, que vive toda la sesión — no solo desde la pantalla
	// Nodos, o la wallet hablaría con el bundled hasta que alguien la abriera.
	const router = useAppRpcRouter()

	// Probe de RPCs: poco después de armar la wallet y cada 10 min en foreground. Solo con
	// wallet creada — sin ella no hay tráfico on-chain que optimizar. Y solo los nodos que
	// el router usaría (los del usuario y los primeros de cada cadena): medirlos todos eran
	// ~120 peticiones a la vez en cada arranque. La pantalla Nodos sí los mide todos
	const usable = meta !== null
	useEffect(() => {
		if (!usable) return
		const probe = () => { router.probe(undefined, { top: BACKGROUND_PROBE_TOP }).catch(() => {}) }
		const first = setTimeout(probe, STARTUP_PROBE_DELAY_MS)
		const stop = startForegroundLoop(probe, PROBE_INTERVAL_MS)
		return () => { clearTimeout(first); stop() }
	}, [usable, router])

	// Registro de direcciones públicas una vez por cuenta y sesión: cubre las
	// wallets creadas antes de que el endpoint existiera (el POST inicial dio
	// 404) y el cambio de cuenta en el mismo teléfono. Upsert idempotente. Al cambiar de
	// wallet se repite aunque ya se registrara: para el backend «la actual» es la última.
	const { isAuthenticated, user } = useAuth()
	const registeredForRef = useRef<string | null>(null)
	useEffect(() => {
		const userKey = user?.uuid ?? null
		// Una clave privada no trae las tres direcciones que pide el endpoint: no se registra
		if (!isAuthenticated || !userKey || !meta || keyFamily) return
		const registrationKey = `${userKey}:${meta.addresses.evm}`
		if (registeredForRef.current === registrationKey) return
		registeredForRef.current = registrationKey
		walletApi.registerAddresses(meta.addresses).catch(() => {})
	}, [isAuthenticated, user?.uuid, meta, keyFamily])

	/** Pone (o sustituye) una wallet en la lista, la deja en uso y lo guarda. */
	const putSlot = useCallback(async (next: WalletSlot) => {
		const { slots } = stateRef.current
		const known = slots.some(slot => slot.id === next.id)
		commit(known ? slots.map(slot => (slot.id === next.id ? next : slot)) : [...slots, next], next.id)
		if (next.id === MAIN_WALLET_ID) await persistMainMeta(next.meta)
		await persistList()
	}, [commit, persistMainMeta, persistList])

	/**
	 * Guarda unas llaves nuevas en un hueco LIBRE. Una frase usa el de siempre si está libre
	 * (el Keychain tiene que confirmarlo); lo demás, una entrada nueva con su id.
	 */
	const storeNew = useCallback(async (input: NewWallet): Promise<AddWalletResult> => {
		const { slots } = stateRef.current
		if (slots.length >= MAX_WALLETS) return { ok: false, reason: 'limit' }

		const duplicateOf = (source: WalletSource, addresses: WalletAddresses): AddWalletResult | null => {
			const twin = findDuplicate(slots, source, addresses)
			return twin && { ok: false, reason: 'duplicate', name: twin.name }
		}

		if (input.kind === 'privateKey') {
			const parsed = parsePrivateKey(input.family, input.key)
			if (!parsed.ok) return { ok: false, reason: 'invalid' }
			try {
				const addresses = addressesFromPrivateKey(input.family, parsed.key)
				const twin = duplicateOf(input.family, addresses)
				if (twin) return twin
				const id = newWalletId()
				if (!(await setWalletPrivateKey(keyToHex(parsed.key), input.family, { id }))) return { ok: false, reason: 'failed' }
				await setWalletCheck(walletScope(addresses), id)
				// Quien trae la clave ya la tiene fuera de aquí: cuenta como respaldada
				await putSlot({ id, name: nextWalletName(slots.map(slot => slot.name)), source: input.family, meta: { addresses, backedUp: true }, recovery: null })
				return { ok: true, id, mnemonic: null }
			} finally { parsed.key.fill(0) }
		}

		if (input.kind === 'mnemonic' && !isValidMnemonic(input.phrase)) return { ok: false, reason: 'invalid' }
		const mnemonic = input.kind === 'mnemonic' ? normalizeMnemonic(input.phrase) : createMnemonic()
		const seed = mnemonicToSeed(mnemonic)
		const addresses = deriveAddresses(seed)
		const twin = duplicateOf('mnemonic', addresses)
		if (twin) return twin
		const mainFree = !slots.some(slot => slot.id === MAIN_WALLET_ID) && (await walletSeedEntry()) === 'absent'
		const id = mainFree ? MAIN_WALLET_ID : newWalletId()
		if (!(await setWalletMnemonic(mnemonic, { id }))) return { ok: false, reason: 'failed' }
		await setWalletCheck(addresses.evm, id)
		await rememberLightningIdentity(seed, addresses, id)
		await putSlot({ id, name: nextWalletName(slots.map(slot => slot.name)), source: 'mnemonic', meta: { addresses, backedUp: input.kind === 'mnemonic' }, recovery: null })
		return { ok: true, id, mnemonic: input.kind === 'create' ? mnemonic : null }
	}, [putSlot])

	const addWallet = useCallback((input: NewWallet) => enqueue(() => storeNew(input)), [enqueue, storeNew])

	/**
	 * ¿Se puede guardar la PRIMERA wallet? Solo si el Keychain CONFIRMA que no hay ninguna. No
	 * basta con lo que este contexto cree: si hay una seed que la hidratación no vio, se
	 * recoge (y la pantalla pasa a enseñarla) en vez de añadir otra a su lado.
	 */
	const canStoreFirst = useCallback(async (): Promise<boolean> => {
		if (stateRef.current.slots.length) return false
		if ((await walletSeedEntry()) === 'absent') return true
		await reload().catch(() => {})
		return false
	}, [reload])

	const createWallet = useCallback((): Promise<string | null> => enqueue(async () => {
		if (!(await canStoreFirst())) return null // ya hay wallet (usable o no): jamás pisarla
		const result = await storeNew({ kind: 'create' })
		return result.ok ? result.mnemonic : null
	}), [enqueue, canStoreFirst, storeNew])

	const importWallet = useCallback((phrase: string): Promise<boolean> => enqueue(async () => {
		if (!isValidMnemonic(phrase) || !(await canStoreFirst())) return false
		return (await storeNew({ kind: 'mnemonic', phrase })).ok
	}), [enqueue, canStoreFirst, storeNew])

	const restoreWallet = useCallback((input: string): Promise<RestoreResult> => enqueue(async () => {
		const slot = activeSlot()
		if (!slot?.recovery) return 'failed'
		const { id, source } = slot
		const parsed = source === 'mnemonic' ? null : parsePrivateKey(source, input)
		if (parsed ? !parsed.ok : !isValidMnemonic(input)) return 'invalid'
		// Sin las direcciones de la wallet que hay no se puede comprobar que la frase sea la
		// suya, y pisar una seed que quizá solo falla ahora sería perder OTRA wallet
		if (!slot.recovery.addresses || !walletScope(slot.recovery.addresses)) return 'unverifiable'
		const secret = parsed?.ok ? keyToHex(parsed.key) : normalizeMnemonic(input)
		const seed = source === 'mnemonic' ? mnemonicToSeed(secret) : null
		const addresses = seed ? deriveAddresses(seed) : addressesOf(source, secret)
		if (!sameWallet(addresses, slot.recovery.addresses)) return 'mismatch'
		// Es la misma wallet: sobrescribir la entrada ilegible no pierde nada
		const stored = source === 'mnemonic'
			? await setWalletMnemonic(secret, { overwrite: true, id })
			: await setWalletPrivateKey(secret, source, { overwrite: true, id })
		if (!stored) return 'failed'
		await setWalletCheck(walletScope(addresses), id)
		if (seed) await rememberLightningIdentity(seed, addresses, id)
		await putSlot({ ...slot, meta: { addresses, backedUp: true }, recovery: null })
		return 'ok'
	}), [enqueue, activeSlot, putSlot])

	const markBackedUp = useCallback((): Promise<void> => enqueue(async () => {
		const slot = activeSlot()
		if (slot?.meta && !slot.meta.backedUp) await putSlot({ ...slot, meta: { ...slot.meta, backedUp: true } })
	}), [enqueue, activeSlot, putSlot])

	const switchWallet = useCallback((id: string): Promise<void> => enqueue(async () => {
		const { slots, activeId } = stateRef.current
		if (id === activeId || !slots.some(slot => slot.id === id)) return
		commit(slots, id)
		await persistList()
	}), [enqueue, commit, persistList])

	const renameWallet = useCallback((id: string, raw: string): Promise<boolean> => enqueue(async () => {
		const name = cleanWalletName(raw)
		if (!name) return false
		const { slots, activeId } = stateRef.current
		commit(slots.map(slot => (slot.id === id ? { ...slot, name } : slot)), activeId)
		await persistList()
		return true
	}), [enqueue, commit, persistList])

	const revealMnemonic = useCallback(async (): Promise<string | null> => {
		const slot = activeSlot()
		return slot ? getWalletMnemonic(slot.id) : null
	}, [activeSlot])

	const revealSecret = useCallback(async (): Promise<WalletSecret | null> => {
		const slot = activeSlot()
		return slot ? readWalletSecret(slot.id) : null
	}, [activeSlot])

	const deleteWallet = useCallback((): Promise<boolean> => enqueue(async () => {
		const id = activeSlot()?.id ?? MAIN_WALLET_ID
		// Si el Keychain no confirma que la seed ya no está, la wallet NO está eliminada:
		// decir que sí la dejaría ahí, sin metadata y sin que nadie lo supiera
		if (!(await removeWalletMnemonic(id))) return false
		await removeWalletCheck(id)
		await removeWalletId(id)
		await removeLightningIdentity(id)
		commit(stateRef.current.slots.filter(slot => slot.id !== id), null)
		if (id === MAIN_WALLET_ID) await persistMainMeta(null)
		await persistList()
		return true
	}), [enqueue, activeSlot, commit, persistMainMeta, persistList])

	const wallets = useMemo<WalletSummary[]>(() => state.slots.map(slot => ({
		id: slot.id,
		name: slot.name,
		keyFamily: slot.source === 'mnemonic' ? null : slot.source,
		addresses: slot.meta?.addresses ?? slot.recovery?.addresses ?? null,
		isBackedUp: slot.meta?.backedUp ?? true,
		needsRecovery: slot.recovery !== null,
	})), [state.slots])

	const value = useMemo<WalletContextValue>(() => ({
		wallets,
		activeId: state.activeId,
		keyFamily,
		addWallet,
		switchWallet,
		renameWallet,
		isReady,
		hasWallet: meta != null,
		recovery,
		recheckKeys,
		restoreWallet,
		isBackedUp: meta?.backedUp ?? false,
		addresses: meta?.addresses ?? null,
		createWallet,
		importWallet,
		markBackedUp,
		revealMnemonic,
		revealSecret,
		deleteWallet,
	}), [wallets, state.activeId, keyFamily, addWallet, switchWallet, renameWallet, revealSecret, isReady, meta, recovery, recheckKeys, restoreWallet, createWallet, importWallet, markBackedUp, revealMnemonic, deleteWallet])

	return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}
