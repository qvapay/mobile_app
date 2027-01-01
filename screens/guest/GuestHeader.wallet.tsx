import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@react-navigation/native'

import QPRootBar from '../../ui/QPRootBar'
import { ROUTES } from '../../routes'

type Props = { actions?: ReactNode, center?: ReactNode, signInTestID?: string, signIn?: boolean }

/** Cabecera de las pestañas en la edición sin cuenta: sin enlace para iniciar sesión. */
const GuestHeader = ({ actions, center }: Props) => {
	const { t } = useTranslation()
	const navigation = useNavigation()
	return (
		<QPRootBar
			onLogoPress={() => navigation.navigate(ROUTES.SETTINGS_STACK, { screen: ROUTES.WALLET_SETTINGS, initial: true })}
			logoTestID="guest-header-menu"
			logoLabel={t('crypto.wallet.settings.title')}
			center={center}
		>
			{actions}
		</QPRootBar>
	)
}

export default GuestHeader
