/**
 * Firmar un resumen de 32 bytes con la clave EVM. Módulo PURO.
 *
 * Es la pieza común de `personal_sign` y de los datos tipados (EIP-712): los dos acaban en
 * un keccak de 32 bytes, y quien llama ya ha decidido QUÉ resumen es. Esta función no se
 * exporta fuera de `wallet/evm`: firmar un resumen que trae una dApp es `eth_sign`, que no
 * se soporta.
 *
 * La clave llega y se queda como bytes (viem la pediría en hexadecimal, una cadena que no
 * se puede borrar de memoria).
 */
import { secp256k1 } from '@noble/curves/secp256k1.js'
import { bytesToHex, hexToBytes, recoverAddress } from 'viem'

/** Lo firmado no lo recupera la dirección de la wallet: no se devuelve. */
export class EvmSignatureError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'EvmSignatureError'
	}
}

/**
 * @param digest 32 bytes (`0x…`).
 * @param owner  Dirección que TIENE que recuperarse de la firma.
 * @returns `0x` r‖s‖v, con v = 27 o 28 (lo que esperan `ecrecover` y las dApps).
 */
export const signDigest = async (digest: `0x${string}`, privateKey: Uint8Array, owner: string): Promise<`0x${string}`> => {
	const hash = hexToBytes(digest)
	if (hash.length !== 32) throw new EvmSignatureError('el resumen no mide 32 bytes')
	const recovered = secp256k1.sign(hash, privateKey, { prehash: false, format: 'recovered' })
	const signature = new Uint8Array(65)
	signature.set(recovered.slice(1), 0)
	signature[64] = 27 + recovered[0]
	const hex = bytesToHex(signature)
	// Se comprueba con otra implementación (viem) que la firma es de esta wallet y de este resumen
	const signer = await recoverAddress({ hash: digest, signature: hex })
	if (signer.toLowerCase() !== owner.toLowerCase()) throw new EvmSignatureError('la firma no es de esta wallet')
	return hex
}
