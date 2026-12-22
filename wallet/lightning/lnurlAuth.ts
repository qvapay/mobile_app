/**
 * Identidad de la Lightning de la wallet: LNURL-auth (LUD-04 + LUD-05). Módulo PURO.
 *
 * El saldo Lightning lo custodia QvaPay, pero su DUEÑO no es una cuenta: es una clave que
 * sale de las 12 palabras. Así, quien restaura la frase en otro teléfono recupera la misma
 * dirección `nombre@qvpay.me` y el mismo saldo, sin cuenta ni KYC en la app. El ID de wallet
 * (`com.qvapay.walletid`) no sirve para esto: es aleatorio y no se puede recuperar.
 *
 * LUD-05 (la derivación que usan todas las wallets con LNURL-auth):
 *   hashingKey = clave privada de m/138'/0
 *   material   = HMAC-SHA256(clave = hashingKey, mensaje = dominio)
 *   linkingKey = m/138'/<a>/<b>/<c>/<d>, con a..d = los 16 primeros bytes del material
 *                leídos como cuatro uint32 big-endian. Un índice ≥ 2^31 cuenta como
 *                endurecido (lo mismo que hacen bitcoinjs y las implementaciones de LUD-05):
 *                por eso se deriva hijo a hijo y no con una ruta de texto, que @scure/bip32
 *                no admite con índices tan altos.
 *
 * LUD-04: la firma de `k1` (32 bytes aleatorios del servidor) es ECDSA secp256k1 en DER,
 * con `k1` como resumen tal cual (sin volver a hacer hash).
 *
 * Las operaciones que mueven dinero o cambian adónde va (pagar, convertir, cambiar el
 * destino del auto-convert, renombrar) se firman aparte con la MISMA clave sobre un texto
 * canónico (`signableOperation`): un token de sesión robado no basta para desviar fondos.
 */
import { HDKey } from '@scure/bip32'
import { secp256k1 } from '@noble/curves/secp256k1.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { hmac } from '@noble/hashes/hmac.js'
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js'

/**
 * Dominio fijo de la derivación. NO es el host al que se llama (en desarrollo es una IP de
 * la LAN): si cambiara con el entorno, la misma frase daría otra identidad. Cambiarlo es
 * perder el acceso a todas las cuentas existentes.
 */
export const LIGHTNING_AUTH_DOMAIN = 'qvapay.com'

/** Versión del texto canónico de las operaciones firmadas (contrato con qpweb). */
export const SIGNED_OPERATION_PREFIX = 'qvapay-ln:v1'

const HASHING_KEY_PATH = "m/138'/0"
const LNURL_AUTH_PURPOSE = "m/138'"

export type LinkingKey = {
	/** 32 bytes. Quien la recibe la pone a cero al acabar (`withLightningKey`). */
	privateKey: Uint8Array
	/** 33 bytes, comprimida: lo que viaja como `key`. */
	publicKey: Uint8Array
}

const K1_RE = /^[0-9a-f]{64}$/i

export const isValidK1 = (k1: unknown): k1 is string => typeof k1 === 'string' && K1_RE.test(k1)

/** Pública comprimida en hex (66 caracteres): la identidad que ve el servidor. */
export const linkingKeyHex = (publicKey: Uint8Array): string => bytesToHex(publicKey)

/** Índices de LUD-05 para un dominio (expuestos para los tests). */
export const lud05Indexes = (hashingKey: Uint8Array, domain: string): [number, number, number, number] => {
	const material = hmac(sha256, hashingKey, utf8ToBytes(domain))
	const view = new DataView(material.buffer, material.byteOffset, 16)
	return [view.getUint32(0), view.getUint32(4), view.getUint32(8), view.getUint32(12)]
}

/**
 * Clave de enlace LUD-05 de `domain` a partir de la seed BIP-39 (64 bytes). Los nodos
 * intermedios se borran antes de volver; solo sobrevive la copia que se devuelve.
 */
export const deriveLinkingKey = (seed: Uint8Array, domain: string = LIGHTNING_AUTH_DOMAIN): LinkingKey => {
	const master = HDKey.fromMasterSeed(seed)
	const hashingNode = master.derive(HASHING_KEY_PATH)
	const purposeNode = master.derive(LNURL_AUTH_PURPOSE)
	try {
		if (!hashingNode.privateKey) throw new Error('lnurl-auth: sin clave de hash')
		let node = purposeNode
		for (const index of lud05Indexes(hashingNode.privateKey, domain)) {
			const child = node.deriveChild(index)
			if (node !== purposeNode) node.wipePrivateData()
			node = child
		}
		if (!node.privateKey || !node.publicKey) throw new Error('lnurl-auth: nodo sin claves')
		const key = { privateKey: Uint8Array.from(node.privateKey), publicKey: Uint8Array.from(node.publicKey) }
		node.wipePrivateData()
		return key
	} finally {
		hashingNode.wipePrivateData()
		purposeNode.wipePrivateData()
		master.wipePrivateData()
	}
}

/** Firma LUD-04 de `k1` (hex de 32 bytes) → DER en hex. */
export const signK1 = (k1: string, privateKey: Uint8Array): string => {
	if (!isValidK1(k1)) throw new Error('lnurl-auth: k1 inválido')
	return bytesToHex(secp256k1.sign(hexToBytes(k1), privateKey, { prehash: false, format: 'der', lowS: true }))
}

/** Comprueba una firma LUD-04 (lo que hará el servidor; aquí, para los tests). */
export const verifyK1 = (k1: string, signatureHex: string, publicKeyHex: string): boolean => {
	try {
		return secp256k1.verify(hexToBytes(signatureHex), hexToBytes(k1), hexToBytes(publicKeyHex), { prehash: false, format: 'der', lowS: true })
	} catch {
		return false
	}
}

/** Acciones que se firman aparte. Añadir una = contrato con qpweb. */
export type SignedAction = 'pay' | 'convert' | 'mode' | 'rename'

type Field = string | number | null | undefined

const canonicalField = (value: Field): string => {
	const text = value === null || value === undefined ? '' : String(value)
	// El separador no puede aparecer dentro de un campo: dos operaciones distintas
	// darían el mismo texto firmado
	if (text.includes('|') || /[\r\n]/.test(text)) throw new Error('lnurl-auth: campo con separador')
	return text
}

/**
 * El comentario de un pago, listo para firmar y enviar: `|` y los saltos de línea separan
 * campos en el texto firmado y no pueden ir dentro, así que se cambian por un espacio. Vacío =
 * null. El servidor firma EXACTAMENTE el comentario que recibe: el mismo valor va a la firma y
 * al cuerpo de la petición.
 */
export const cleanComment = (raw: string | null | undefined): string | null =>
	(raw ?? '').replace(/\s*[|\r\n]+\s*/g, ' ').trim() || null

/**
 * Texto canónico de una operación: `qvapay-ln:v1|<acción>|<nonce>|<campo1>|…`. El nonce es
 * un `k1` recién pedido (de un solo uso): una firma no sirve dos veces. Los campos van en
 * el orden que fija el contrato; un campo ausente es la cadena vacía.
 */
export const signableOperation = (action: SignedAction, nonce: string, fields: Field[]): string => {
	if (!isValidK1(nonce)) throw new Error('lnurl-auth: nonce inválido')
	return [SIGNED_OPERATION_PREFIX, action, nonce.toLowerCase(), ...fields.map(canonicalField)].join('|')
}

/** Firma ECDSA (DER, hex) de sha256(texto canónico). */
export const signOperation = (payload: string, privateKey: Uint8Array): string =>
	bytesToHex(secp256k1.sign(utf8ToBytes(payload), privateKey, { prehash: true, format: 'der', lowS: true }))

export const verifyOperation = (payload: string, signatureHex: string, publicKeyHex: string): boolean => {
	try {
		return secp256k1.verify(hexToBytes(signatureHex), utf8ToBytes(payload), hexToBytes(publicKeyHex), { prehash: true, format: 'der', lowS: true })
	} catch {
		return false
	}
}
