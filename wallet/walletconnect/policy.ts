/**
 * Interruptor y lista negra de WalletConnect. Módulo PURO.
 *
 * La wallet no tiene apagado remoto, y WalletConnect es la excepción: es la única parte en
 * la que firma cosas que no construyó, así que si aparece una dApp que engaña a lo que la
 * app sabe leer hace falta poder cortarla sin esperar a una versión nueva.
 *
 * Por eso el registro remoto puede traer un bloque `walletconnect`, y la regla es que solo
 * RESTRINGE: apagar la función, apagar una red o un método, bloquear un dominio. Nunca
 * enciende nada ni añade redes o métodos. Quien publicase en el registro lo más que
 * consigue es que WalletConnect deje de funcionar.
 */

export type WcPolicy = {
	/** `false` = WalletConnect apagado: no se arranca, y lo conectado se desconecta. */
	enabled: boolean
	/** Claves de red del registro (`bsc`) en las que no se aceptan solicitudes. */
	disabledChains: string[]
	/** Métodos (`eth_signTypedData_v4`) que se rechazan y dejan de anunciarse. */
	disabledMethods: string[]
	/** Dominios de dApps (`evil.com`, que cubre sus subdominios) con los que no se conecta. */
	blockedDomains: string[]
}

export const OPEN_POLICY: WcPolicy = { enabled: true, disabledChains: [], disabledMethods: [], blockedDomains: [] }

const MAX_CHAINS = 32
const MAX_METHODS = 50
const MAX_DOMAINS = 2000

const CHAIN_KEY = /^[a-z0-9-]{1,32}$/
const METHOD = /^[A-Za-z0-9_]{1,64}$/
/** Un nombre de host: etiquetas de letras, cifras y guiones (punycode incluido), con al menos un punto. */
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

const cleanList = (raw: unknown, pattern: RegExp, max: number, normalize: (value: string) => string = value => value): string[] => {
	if (!Array.isArray(raw)) return []
	const out = new Set<string>()
	for (const entry of raw) {
		if (typeof entry !== 'string') continue
		const value = normalize(entry.trim())
		if (pattern.test(value)) out.add(value)
		if (out.size === max) break
	}
	return [...out]
}

/** `*.evil.com` y `evil.com` dicen lo mismo: el dominio y todo lo que cuelga de él. */
const normalizeDomain = (value: string): string => value.toLowerCase().replace(/^\*\./, '').replace(/\.$/, '')

/**
 * El bloque `walletconnect` de un registro, pieza a pieza. Nunca lanza: lo que no tenga la
 * forma exacta se descarta, y sin bloque (o sin forma de bloque) no hay restricción alguna.
 */
export const cleanPolicy = (raw: unknown): WcPolicy => {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return OPEN_POLICY
	const block = raw as Record<string, unknown>
	return {
		// Solo `false` literal apaga: un valor raro no puede ni apagar ni encender
		enabled: block.enabled !== false,
		disabledChains: cleanList(block.disabledChains, CHAIN_KEY, MAX_CHAINS),
		disabledMethods: cleanList(block.disabledMethods, METHOD, MAX_METHODS),
		blockedDomains: cleanList(block.blockedDomains, DOMAIN, MAX_DOMAINS, normalizeDomain),
	}
}

const union = (a: string[], b: string[], max: number): string[] => [...new Set([...a, ...b])].slice(0, max)

/**
 * La política que vale: la del registro EMPAQUETADO más lo que el remoto restrinja.
 * El remoto no puede quitar una restricción de la app (ni reencender lo que esta apaga).
 */
export const restrictPolicy = (bundled: WcPolicy, remoteRaw: unknown): WcPolicy => {
	const remote = cleanPolicy(remoteRaw)
	return {
		enabled: bundled.enabled && remote.enabled,
		disabledChains: union(bundled.disabledChains, remote.disabledChains, MAX_CHAINS),
		disabledMethods: union(bundled.disabledMethods, remote.disabledMethods, MAX_METHODS),
		blockedDomains: union(bundled.blockedDomains, remote.blockedDomains, MAX_DOMAINS),
	}
}

/**
 * El host de una URL https, en minúsculas, o null. Sin `URL`: el de React Native no valida
 * como el de Node, y esto decide a quién se bloquea. Lo que va antes de una `@` es usuario,
 * no host (`https://uniswap.org@evil.com` es evil.com).
 */
export const hostOf = (url: unknown): string | null => {
	if (typeof url !== 'string') return null
	const match = /^https:\/\/([^/?#]+)/i.exec(url.trim())
	if (!match) return null
	const authority = match[1]
	const host = authority.slice(authority.lastIndexOf('@') + 1).replace(/:\d{1,5}$/, '').replace(/\.$/, '').toLowerCase()
	return DOMAIN.test(host) ? host : null
}

/** ¿Está el host en la lista negra? Coincide el dominio exacto o un subdominio suyo, nunca un parecido (`notevil.com`). */
export const isDomainBlocked = (host: string | null, policy: WcPolicy): boolean => {
	if (!host) return false
	const name = host.toLowerCase()
	return policy.blockedDomains.some(domain => name === domain || name.endsWith(`.${domain}`))
}

export const isChainDisabled = (chainKey: string, policy: WcPolicy): boolean => policy.disabledChains.includes(chainKey)

export const isMethodDisabled = (method: string, policy: WcPolicy): boolean => policy.disabledMethods.includes(method)

/** La política de un registro ya resuelto (empaquetado o remoto pasado por `pinRegistry`). */
export const policyOfRegistry = (registry: { walletconnect?: unknown } | null | undefined): WcPolicy => cleanPolicy(registry?.walletconnect)
