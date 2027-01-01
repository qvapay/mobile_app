import { useWallet } from '../../../../wallet/WalletContext'

/**
 * De qué wallet es la Lightning: la dirección EVM de la que está en uso, o '' si no puede
 * tenerla. Su dueño es una FRASE (LUD-05), así que una wallet de clave privada no tiene.
 */
export const useLightningOwner = (): string => {
	const { addresses, keyFamily } = useWallet()
	return keyFamily ? '' : addresses?.evm ?? ''
}
