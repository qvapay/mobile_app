import { useTranslation } from 'react-i18next'

import QPBadge from '../../../ui/particles/QPBadge'
import { ORDER_STATUS } from './assistedConstants'
import type { AssistedOrderStatus } from './assistedConstants'

type Props = {
	/** Estado del pedido; cualquier valor desconocido cae en `pending`. */
	status?: AssistedOrderStatus | string
}

/**
 * Insignia del estado de un pedido asistido
 * (paid | purchased | delivered | cancelled | pending).
 */
const FulfillmentBadge = ({ status }: Props) => {

	const { t } = useTranslation()
	// El status llega del backend como string libre: el cast solo permite el
	// índice, el `||` sigue cubriendo los valores fuera del catálogo.
	const meta = ORDER_STATUS[status as AssistedOrderStatus] || ORDER_STATUS.pending

	return <QPBadge label={t(meta.labelKey)} tone={meta.tone} size="sm" />
}

export default FulfillmentBadge
