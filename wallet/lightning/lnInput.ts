/**
 * Qué se ha escrito o escaneado en «Enviar» de la Lightning de la wallet. Módulo PURO.
 *
 * Reconoce una factura BOLT11 de mainnet, una LNURL (`lnurl1…`) y una Lightning Address
 * (`nombre@dominio`), con o sin esquema (`lightning:`, `lnurl:`, `lnurlp:`) y dentro de un
 * QR unificado BIP-21 (`bitcoin:…?lightning=…`). Es la misma lectura que `parseLightningQR`
 * de `helpers.ts`, que no se puede importar aquí (arrastra react-native).
 *
 * Una dirección `alguien@dominio` ESCANEADA solo cuenta con un esquema Lightning delante: un
 * QR con un correo cualquiera no es un pago. Escrita a mano en el campo de Lightning, sí.
 *
 * El importe que se saca de la factura es solo una pista para pintar; quien decide es el
 * servidor al decodificarla (`POST /wallet/lightning/decode`).
 */
import { classifyLightningInput, stripLightningScheme } from '../../helpers/lightningAddress'
import type { LightningInputKind } from '../../helpers/lightningAddress'

export type LightningInput = {
	kind: LightningInputKind
	/** Sin esquema y, si es factura o LNURL, en minúsculas (bech32 no distingue). */
	value: string
	/** Solo facturas con importe; null en el resto. */
	amountSat: number | null
}

/** msat por unidad de cada multiplicador de BOLT11 (1 BTC = 10^11 msat). */
const MSAT_PER_UNIT: Record<string, bigint> = { '': 100_000_000_000n, m: 100_000_000n, u: 100_000n, n: 100n }

/**
 * Importe en sats de la parte legible de una factura (`lnbc<cifra><multiplicador>1…`), o null
 * si no lleva importe. En msat y con enteros: nada de coma flotante con dinero. El
 * multiplicador `p` (pico) exige que la cifra acabe en 0 (BOLT11); se redondea hacia abajo.
 */
export const bolt11AmountSat = (invoice: string): number | null => {
	const match = invoice.toLowerCase().match(/^lnbc(\d+)?([munp])?1[02-9ac-hj-np-z]+$/)
	if (!match || !match[1]) return null
	const digits = BigInt(match[1])
	const msat = match[2] === 'p' ? digits / 10n : digits * MSAT_PER_UNIT[match[2] ?? '']
	const sat = msat / 1000n
	return sat > 0n && sat <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(sat) : null
}

/** Saca el destino Lightning de un QR unificado BIP-21; null si no lleva `lightning=`. */
const fromBip21 = (raw: string): string | null => {
	const query = raw.indexOf('?')
	if (query === -1) return null
	const param = raw.slice(query + 1).split('&').find(p => /^lightning=/i.test(p))
	if (!param) return null
	try {
		return decodeURIComponent(param.slice('lightning='.length)).trim()
	} catch {
		return null
	}
}

/**
 * @param source `scan` exige esquema para tomar `alguien@dominio` como pago; `typed` no.
 * @returns El destino, o null si lo escrito no es (todavía) un destino Lightning completo.
 */
export const parseLightningInput = (raw: unknown, { source = 'typed' }: { source?: 'typed' | 'scan' } = {}): LightningInput | null => {
	if (typeof raw !== 'string') return null
	let text = raw.trim()
	if (!text) return null

	let hadScheme = false
	if (/^bitcoin:/i.test(text)) {
		const inner = fromBip21(text)
		if (!inner) return null
		text = inner
		hadScheme = true
	}
	const value = stripLightningScheme(text)
	if (value !== text) hadScheme = true

	const kind = classifyLightningInput(value)
	if (!kind) return null
	if (kind === 'lnaddress') {
		if (source === 'scan' && !hadScheme) return null
		return { kind, value: value.toLowerCase(), amountSat: null }
	}
	const lower = value.toLowerCase()
	return { kind, value: lower, amountSat: kind === 'bolt11' ? bolt11AmountSat(lower) : null }
}
