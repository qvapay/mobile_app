import type { Theme } from '../../../theme/ThemeContext'
import { toneInk } from '../../../theme/themeUtils'
import type { Tone } from '../../../theme/themeUtils'
import type { EnergyOrderStatus } from '../../../types/domain'

/**
 * Tono del estado de una compra de energía: entregada en verde, reembolsada en rojo, en
 * revisión en ámbar y el resto (en curso) neutro. Propio y no de `helpers/statusTone`: allí
 * `refunded` y `needs_review` son neutros, y aquí un reembolso es que la compra no salió.
 */
export const statusToneOf = (status: EnergyOrderStatus): Tone =>
	status === 'completed' ? 'success'
		: status === 'refunded' ? 'danger'
			: status === 'needs_review' ? 'warning'
				: 'neutral'

/** Tinta del estado (texto sobre la superficie). */
export const statusTint = (status: EnergyOrderStatus, theme: Theme): string => toneInk(theme, statusToneOf(status))
