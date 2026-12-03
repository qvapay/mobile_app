import { useMemo, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { isValidMnemonic } from '../../../wallet/seed'
import useSecureScreen from '../../../hooks/useSecureScreen'
import QPSecureView from '../../../ui/QPSecureView'
import { useAuth } from '../../../auth/AuthContext'
import { finishWalletSetup } from './finishWalletSetup'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPKeyboardAvoidingView from '../../../ui/QPKeyboardAvoidingView'

// Navigation
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletImport'>

/**
 * Importa un mnemonic BIP-39 existente (12/24 palabras). La frase solo pasa
 * por el estado local; el autocorrector/autocapitalización van apagados para
 * no ensuciar palabras ni filtrarlas a diccionarios del teclado.
 *
 * Con una wallet en `recovery` (sus llaves no se pueden usar en este teléfono)
 * la misma pantalla RESTAURA: `restoreWallet` solo acepta la frase que da las
 * direcciones de esa wallet, porque escribirla pisa la seed que hay y con otra
 * frase se perdería una wallet que quizá solo falla ahora.
 */
const WalletImport = ({ navigation }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)

	const { importWallet, restoreWallet, recovery } = useWallet()
	// Fijado al entrar: restaurar bien quita `recovery` y no debe cambiar la pantalla a medias
	const [restoring] = useState(recovery !== null)
	useSecureScreen(true)
	const { isAuthenticated } = useAuth()

	const [phrase, setPhrase] = useState('')
	const [importing, setImporting] = useState(false)

	const valid = useMemo(() => isValidMnemonic(phrase), [phrase])
	const wordCount = phrase.trim() ? phrase.trim().split(/\s+/).length : 0

	const handleImport = async () => {
		if (!valid || importing) return
		setImporting(true)
		if (restoring) {
			const result = await restoreWallet(phrase)
			setImporting(false)
			if (result !== 'ok') {
				toast.error(t(result === 'mismatch' ? 'crypto.wallet.import.mismatch' : result === 'unverifiable' ? 'crypto.wallet.import.unverifiable' : result === 'invalid' ? 'crypto.wallet.import.invalid' : 'crypto.wallet.import.failed'))
				return
			}
			toast.success(t('crypto.wallet.import.restored'))
			finishWalletSetup(navigation, isAuthenticated)
			return
		}
		const ok = await importWallet(phrase)
		setImporting(false)
		if (!ok) {
			toast.error(t('crypto.wallet.import.failed'))
			return
		}
		toast.success(t('crypto.wallet.import.done'))
		finishWalletSetup(navigation, isAuthenticated)
	}

	return (
		<QPKeyboardAvoidingView style={containerStyles.subContainer}>
			<View style={styles.content}>
				<Text style={textStyles.h1}>{t(restoring ? 'crypto.wallet.import.restoreTitle' : 'crypto.wallet.import.title')}</Text>
				<Text style={[textStyles.h4, { color: theme.colors.secondaryText }]}>{t(restoring ? 'crypto.wallet.import.restoreSubtitle' : 'crypto.wallet.import.subtitle')}</Text>

				<QPSecureView>
					<TextInput
						testID="wallet-import-input"
						style={[styles.input, textStyles.h4, { backgroundColor: theme.colors.surface, color: theme.colors.primaryText }, inputBorder(theme)]}
						multiline
						autoCapitalize="none"
						autoCorrect={false}
						autoComplete="off"
						spellCheck={false}
						secureTextEntry={false}
						importantForAutofill="no"
						placeholder={t('crypto.wallet.import.placeholder')}
						placeholderTextColor={theme.colors.secondaryText}
						value={phrase}
						onChangeText={setPhrase}
					/>
				</QPSecureView>

				<View style={styles.hintRow}>
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{wordCount > 0 ? `${wordCount}/12` : ''}</Text>
					{wordCount >= 12 && !valid && (
						<Text style={[textStyles.h6, { color: theme.colors.dangerText }]}>{t('crypto.wallet.import.invalid')}</Text>
					)}
				</View>

				<QPButton testID="wallet-import-submit" title={t(restoring ? 'crypto.wallet.import.restoreCta' : 'crypto.wallet.import.cta')} onPress={handleImport} disabled={!valid} loading={importing} />
			</View>
		</QPKeyboardAvoidingView>
	)
}

const inputBorder = (theme: ReturnType<typeof useTheme>['theme']) =>
	!theme.isDark ? { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: theme.colors.lineStrong } : null

const styles = StyleSheet.create({
	content: { gap: 12, paddingBottom: 30 },
	input: { minHeight: 110, borderRadius: 12, padding: 16, textAlignVertical: 'top' },
	hintRow: { flexDirection: 'row', justifyContent: 'space-between', minHeight: 16 },
})

export default WalletImport
