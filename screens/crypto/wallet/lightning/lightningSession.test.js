/**
 * La clave que lleva la primera consulta de `config`: la guardada, solo si es de ESTA wallet, y
 * sin abrir la seed (esa consulta se hace en todo arranque, exista o no la función).
 * @jest-environment node
 */
jest.mock('../../../../api/walletLightningApi', () => ({ walletLightningApi: {} }))
jest.mock('../../../../wallet/keystore', () => ({ getLightningIdentity: jest.fn(), setLightningIdentity: jest.fn() }))
jest.mock('../walletSendActions', () => ({ withLightningKey: jest.fn() }))

import { getLightningIdentity } from '../../../../wallet/keystore'
import { withLightningKey } from '../walletSendActions'
import { getStoredLightningKey } from './lightningSession'

afterEach(() => { expect(withLightningKey).not.toHaveBeenCalled() })

test('la de esta wallet, sin importar mayúsculas', async () => {
	getLightningIdentity.mockResolvedValue({ evm: '0xAbC', key: '03aa', token: null, expiresAt: null })
	expect(await getStoredLightningKey('0xabc')).toBe('03aa')
})

test('la de otra wallet que quedó en el Keychain no vale', async () => {
	getLightningIdentity.mockResolvedValue({ evm: '0xdef', key: '03bb', token: null, expiresAt: null })
	expect(await getStoredLightningKey('0xabc')).toBeNull()
})

test('sin nada guardado, o con el Keychain ilegible, es null', async () => {
	getLightningIdentity.mockResolvedValue(null)
	expect(await getStoredLightningKey('0xabc')).toBeNull()
})
