import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import QPDialog from '../../../ui/QPDialog'
import QPButton from '../../../ui/particles/QPButton'
import QPInput from '../../../ui/particles/QPInput'
import { cleanWalletName, MAX_WALLET_NAME } from '../../../wallet/walletList'

type Props = {
	visible: boolean
	name: string
	onClose: () => void
	onSave: (name: string) => Promise<boolean>
}

/** Cambia el nombre de la wallet en uso. Solo vive en este teléfono. */
const WalletRenameDialog = ({ visible, name, onClose, onSave }: Props) => {
	const { t } = useTranslation()
	const [draft, setDraft] = useState(name)
	useEffect(() => { if (visible) setDraft(name) }, [visible, name])
	const save = async () => { if (await onSave(draft)) onClose() }
	return (
		<QPDialog
			visible={visible}
			onClose={onClose}
			align="left"
			title={t('crypto.wallet.settings.rename')}
			actions={(
				<>
					<QPButton testID="wallet-rename-save" title={t('common.actions.save')} disabled={!cleanWalletName(draft)} onPress={save} />
					<QPButton title={t('common.actions.cancel')} variant="secondary" onPress={onClose} />
				</>
			)}
		>
			<QPInput testID="wallet-rename-input" value={draft} onChangeText={setDraft} maxLength={MAX_WALLET_NAME} autoFocus returnKeyType="done" onSubmitEditing={save} accessibilityLabel={t('crypto.wallet.settings.name')} />
		</QPDialog>
	)
}

export default WalletRenameDialog
