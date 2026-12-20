import type { EnergyDuration, EnergyOrder } from '../../../../types/domain'

type Props = {
	visible: boolean
	targetAddress: string
	volume: number
	duration: EnergyDuration
	estimatedUsd: number | null
	onClose: () => void
	onRented?: (order: EnergyOrder) => void
	onCharged?: (order: EnergyOrder) => void
	onSeeOrders?: () => void
}

/** El alquiler de energía se cobra del saldo QvaPay: en la edición wallet-only no existe. */
const EnergyRentModal = (_props: Props) => null

export default EnergyRentModal
