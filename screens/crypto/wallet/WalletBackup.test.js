/**
 * Alta de otra wallet: una visita a la pantalla crea UNA, aunque React repita el efecto.
 * @jest-environment node
 */
jest.mock('../../../theme/ThemeContext', () => {
	const { createTheme } = jest.requireActual('../../../theme/themeTokens')
	return { useTheme: () => ({ theme: createTheme(true) }) }
})
jest.mock('sonner-native', () => ({ toast: { error: jest.fn(), success: jest.fn() } }))
jest.mock('../../../wallet/WalletContext', () => ({ useWallet: jest.fn() }))
jest.mock('../../../auth/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false }) }))
jest.mock('../../../hooks/useSecureScreen', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('../../../ui/QPSecureView', () => 'QPSecureView')
jest.mock('../../../ui/particles/QPButton', () => 'QPButton')
jest.mock('../../../ui/particles/QPLoader', () => 'QPLoader')
jest.mock('./components/WalletAuthModal', () => 'WalletAuthModal')
jest.mock('./finishWalletSetup', () => ({ finishWalletSetup: jest.fn() }))

import React, { StrictMode } from 'react'
import { act, create } from 'react-test-renderer'
import { useWallet } from '../../../wallet/WalletContext'
import WalletBackup from './WalletBackup'

const PHRASE = 'legal winner thank year wave sausage worth useful legal winner thank yellow'

test('añadir otra wallet la crea una sola vez', async () => {
	const addWallet = jest.fn().mockResolvedValue({ ok: true, mnemonic: PHRASE })
	useWallet.mockReturnValue({ hasWallet: true, isBackedUp: true, addWallet, createWallet: jest.fn(), revealMnemonic: jest.fn(), markBackedUp: jest.fn() })
	let tree
	// StrictMode ejecuta dos veces los efectos del montaje
	await act(async () => { tree = create(<StrictMode><WalletBackup navigation={{ goBack: jest.fn() }} route={{ params: { add: true } }} /></StrictMode>) })
	expect(addWallet).toHaveBeenCalledTimes(1)
	act(() => { tree.unmount() })
})
