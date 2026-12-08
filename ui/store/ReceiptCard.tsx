import { Linking } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import QPCard from '../particles/QPCard'
import QPKeyValueRow from '../particles/QPKeyValueRow'

/** Una fila del recibo: lo que se copia (códigos) y lo que se abre (el enlace de canje). */
export type ReceiptRow = {
	key: string
	label: string
	value: string
	/** Se copia con un toque (voucher, PIN, confirmación). */
	copy?: boolean
	/** Es un enlace: un toque lo abre en el navegador. */
	link?: boolean
}

const isWebLink = (text: string): boolean => /^https?:\/\/\S+$/i.test(text.trim())

/**
 * Lo entregado de una compra de la tienda: los códigos de una gift card, la confirmación de una
 * recarga. La usan el detalle de una compra con cuenta y la entrega de un pedido sin cuenta.
 * Sin filas no pinta nada.
 */
const ReceiptCard = ({ title, rows, style, testID }: { title: string, rows: ReceiptRow[], style?: StyleProp<ViewStyle>, testID?: string }) => {
	if (rows.length === 0) return null
	return (
		<QPCard icon="receipt" iconTone="success" title={title} style={style} testID={testID}>
			{rows.map((row, index) => {
				const link = row.link && isWebLink(row.value)
				return (
					<QPKeyValueRow
						key={row.key}
						label={row.label}
						value={row.value}
						last={index === rows.length - 1}
						copy={row.copy || undefined}
						onPress={link ? () => { Linking.openURL(row.value.trim()).catch(() => {}) } : undefined}
						tone={link ? 'primary' : undefined}
						testID={`receipt-${row.key}`}
					/>
				)
			})}
		</QPCard>
	)
}

export default ReceiptCard
