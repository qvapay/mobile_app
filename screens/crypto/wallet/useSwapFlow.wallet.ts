import type { Swap } from '../../../types/domain'

const noop = () => {}

// Ejecuta saldo ↔ QUSD, que es de la cuenta QvaPay: en esta edición nunca arranca
const IDLE = {
	out: { pin: '', setPin: noop, codeLength: 4, twoFactorMethod: 'pin', hasOTP: false, sendingPin: false, handleMethodToggle: noop, handleRequestPin: noop, codeInputRef: undefined, submitting: false },
	review: false, busy: false, retrying: false, inError: null, showPinStep: false, confirmDisabled: true,
	onCta: noop, closeReview: noop, onConfirm: noop, authVisible: false, closeAuth: noop, onAuthorized: noop,
}

export const useSwapFlow = (_args: { onCreated: (swap: Swap) => void } & Record<string, unknown>) => IDLE

export default useSwapFlow
