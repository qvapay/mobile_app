import { useCallback } from 'react'
import { StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import { useQueryClient } from '@tanstack/react-query'

import { copyTextToClipboard } from '../../../../helpers'
import { useWallet } from '../../../../wallet/WalletContext'
import QPCard from '../../../../ui/particles/QPCard'
import WalletSettingsRow from '../../../settings/subpanels/WalletSettingsRow'
import { SATS_COLOR } from '../../../settings/subpanels/lightning/satsColor'
import { lnConfigKey } from './lightningQueries'
import { getLightningKeyFor } from './lightningSession'

/**
 * SOLO en builds de desarrollo: copia la clave pública de esta wallet, la que hay que apuntar en
 * `WALLET_LN_BETA_KEYS` de qpweb para que la beta le enseñe Lightning. Sale siempre, también con la
 * función apagada, porque es justo cuando hace falta. En una wallet anterior a Lightning la deriva
 * y la guarda aquí, y desde entonces `config` ya la lleva: por eso se vuelve a preguntar.
 */
const LightningTestKeyRow = () => {
	const { t } = useTranslation()
	const queryClient = useQueryClient()
	const evm = useWallet().addresses?.evm ?? ''

	const copy = useCallback(async () => {
		const key = await getLightningKeyFor(evm)
		if (!key) { toast.error(t('crypto.lightning.testKey.failed')); return }
		copyTextToClipboard(key, { message: t('crypto.lightning.testKey.copied'), description: key })
		queryClient.invalidateQueries({ queryKey: lnConfigKey(evm) })
	}, [evm, queryClient, t])

	if (!__DEV__ || !evm) return null
	return (
		<QPCard flush style={styles.card}>
			<WalletSettingsRow icon="copy" color={SATS_COLOR} title={t('crypto.lightning.testKey.title')} hint={t('crypto.lightning.testKey.hint')} last testID="wallet-settings-ln-key" onPress={copy} />
		</QPCard>
	)
}

// Las medidas de las tarjetas de WalletSettings (`card` + `cardStacked`)
const styles = StyleSheet.create({
	card: { paddingHorizontal: 12, marginTop: 12 },
})

export default LightningTestKeyRow
