import QPIcon from '../ui/particles/QPIcon'

import FaceIDIcon from '../ui/particles/FaceIDIcon'

type Props = {
	biometryType: string | null
	biometricsAvailable: boolean
	color: string
	/** 48 en el héroe; la tecla biométrica del teclado lo usa más pequeño. */
	size?: number
}

/** El glifo del bloqueo: el de la biometría si la hay (Face ID o huella), un candado si no. */
const LockHeroIcon = ({ biometryType, biometricsAvailable, color, size = 48 }: Props) => {
	// El candado es un glifo más macizo: a igual tamaño pesa más que la huella
	if (!biometricsAvailable) { return <QPIcon name="lock" size={Math.round(size * 5 / 6)} color={color} /> }
	if (biometryType === 'FaceID') { return <FaceIDIcon size={size} color={color} /> }
	return <QPIcon name="fingerprint" size={size} color={color} />
}

export default LockHeroIcon
