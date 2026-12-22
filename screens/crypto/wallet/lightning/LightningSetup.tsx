import { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { getDateLocale } from '../../../../i18n'
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import { tint, useContainerStyles, useTextStyles } from '../../../../theme/themeUtils'

// UI
import QPButton from '../../../../ui/particles/QPButton'
import QPIcon from '../../../../ui/particles/QPIcon'
import QPNotice from '../../../../ui/particles/QPNotice'
import QPKeyboardView from '../../../../ui/QPKeyboardView'
import LnNameField from '../../../settings/subpanels/lightning/LnNameField'
import { SATS_COLOR } from '../../../settings/subpanels/lightning/satsColor'

// Datos
import { normalizeLnName } from '../../../../helpers/lightningAddress'
import { formatPercent, errorCodeOf } from '../../../../wallet/lightning/lightningModel'
import { useNameAvailability, useSuggestName } from './lightningQueries'
import { useLightningActions } from './useLightningActions'
import { lightningErrorText } from './lightningErrors'
import type { WalletLnConfig } from '../../../../types/domain'

/**
 * Activar la dirección Lightning de la wallet. Propone un nombre al azar (el servidor lo da
 * libre) y comprueba el que se escriba mientras se teclea. Antes de nada se dice la verdad:
 * el saldo lo guarda QvaPay, y lo que lo recupera son las 12 palabras, no una cuenta. Por eso
 * no se activa sin haberlas respaldado (la misma regla que Recibir en la home de la wallet).
 */
const LightningSetup = ({ config, isBackedUp, onBackup }: { config: WalletLnConfig, isBackedUp: boolean, onBackup: () => void }) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const { activate } = useLightningActions()
	const suggest = useSuggestName()

	const [name, setName] = useState('')
	const [busy, setBusy] = useState(false)
	const [suggesting, setSuggesting] = useState(false)
	const [serverError, setServerError] = useState<string | null>(null)
	const availability = useNameAvailability(name)

	const suggestRef = useRef(suggest)
	suggestRef.current = suggest
	const propose = async () => {
		setSuggesting(true)
		const next = await suggestRef.current()
		setSuggesting(false)
		if (next) { setName(next); setServerError(null) }
		else toast.error(t('crypto.lightning.setup.suggestFailed'))
	}

	// Un nombre propuesto desde el primer momento: activar no debería exigir inventarse uno
	useEffect(() => {
		let alive = true
		suggestRef.current().then(next => { if (alive && next) setName(current => current || next) })
		return () => { alive = false }
	}, [])

	const onChange = (value: string) => { setName(value); setServerError(null) }

	const submit = async () => {
		const normalized = normalizeLnName(name)
		if (availability.status !== 'available' || busy) return
		setBusy(true)
		const result = await activate(normalized)
		setBusy(false)
		if (result.success) {
			toast.success(t('crypto.lightning.setup.done'))
			return
		}
		const code = errorCodeOf(result)
		if (code === 'LN_NAME_TAKEN' || code === 'LN_NAME_INVALID' || code === 'LN_NAME_RESERVED') setServerError(lightningErrorText(t, result))
		else toast.error(lightningErrorText(t, result))
	}

	const status = serverError ? null : availability.status === 'checking'
		? { text: t('crypto.lightning.setup.checking'), color: theme.colors.tertiaryText }
		: availability.status === 'available'
			? { text: t('crypto.lightning.setup.available'), color: theme.colors.successText }
			: availability.status === 'taken'
				? { text: t('crypto.lightning.errors.nameTaken'), color: theme.colors.dangerText }
				: availability.status === 'error'
					? { text: t('crypto.lightning.setup.checkFailed'), color: theme.colors.warningText }
					: null

	return (
		<QPKeyboardView
			scrollViewProps={{ contentContainerStyle: [containerStyles.scrollContainer, styles.content] }}
			actions={isBackedUp
				? (
					<QPButton
						title={t('crypto.lightning.setup.activate')}
						onPress={submit}
						disabled={availability.status !== 'available'}
						loading={busy}
						testID="ln-activate"
					/>
				)
				: <QPButton title={t('crypto.lightning.setup.backupCta')} icon="key" onPress={onBackup} testID="ln-backup" />}
		>
			<View style={styles.hero}>
				<View style={[styles.heroIcon, { backgroundColor: tint(theme, 'warning'), borderRadius: theme.borderRadius.full }]}>
					<QPIcon name="bolt" size={26} color={SATS_COLOR} />
				</View>
				<Text style={[textStyles.h2, styles.center, { color: theme.colors.primaryText }]}>{t('crypto.lightning.setup.title')}</Text>
				<Text style={[textStyles.body, styles.center, { color: theme.colors.secondaryText }]}>
					{config.targets.length > 0
						? t('crypto.lightning.setup.body', { fee: formatPercent(config.fee_bps, getDateLocale()) })
						: t('crypto.lightning.setup.bodySats')}
				</Text>
			</View>

			<View style={styles.field}>
				<LnNameField value={name} onChange={onChange} domain={config.domain} label={t('crypto.lightning.setup.nameLabel')} serverError={serverError} testID="ln-name" />
				<View style={styles.statusRow}>
					<Text testID={`ln-name-${availability.status}`} style={[styles.flex, { color: status?.color ?? theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }]}>
						{status?.text ?? ''}
					</Text>
					<QPButton title={t('crypto.lightning.setup.suggest')} icon="wand-magic-sparkles" variant="ghost" size="sm" onPress={propose} loading={suggesting} style={styles.suggest} testID="ln-suggest" />
				</View>
			</View>

			{isBackedUp
				? (
					<QPNotice tone="neutral" icon="shield-halved" title={t('crypto.lightning.setup.custodyTitle')}>
						{t('crypto.lightning.setup.custodyBody')}
					</QPNotice>
				)
				: (
					<QPNotice tone="warning" title={t('crypto.lightning.setup.backupTitle')}>
						{t('crypto.lightning.setup.backupBody')}
					</QPNotice>
				)}
		</QPKeyboardView>
	)
}

const styles = StyleSheet.create({
	content: { gap: 16, paddingTop: 8 },
	hero: { alignItems: 'center', gap: 8, paddingVertical: 8 },
	heroIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
	center: { textAlign: 'center' },
	field: { gap: 4 },
	statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
	flex: { flex: 1 },
	suggest: { width: 'auto', marginVertical: 0 },
})

export default LightningSetup
