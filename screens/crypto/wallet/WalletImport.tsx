import { useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import type { ScrollViewInstance } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, hexToRgba, monoFont } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import type { AddWalletResult } from '../../../wallet/WalletContext'
import { isValidMnemonic } from '../../../wallet/seed'
import { addressesFromPrivateKey, walletScope } from '../../../wallet/derive'
import type { KeyFamily } from '../../../wallet/derive'
import { KEY_FAMILIES, parsePrivateKey } from '../../../wallet/privateKey'
import type { KeyProblem } from '../../../wallet/privateKey'
import { MAX_WALLETS } from '../../../wallet/walletList'
import useSecureScreen from '../../../hooks/useSecureScreen'
import QPSecureView from '../../../ui/QPSecureView'
import { useAuth } from '../../../auth/AuthContext'
import { finishWalletSetup } from './finishWalletSetup'
import { keyPlaceholder, PHRASE_PLACEHOLDER } from './walletFormat'

// UI
import QPAddress from '../../../ui/particles/QPAddress'
import QPButton from '../../../ui/particles/QPButton'
import QPChip from '../../../ui/particles/QPChip'
import QPSegmented from '../../../ui/particles/QPSegmented'
import QPKeyboardAvoidingView from '../../../ui/QPKeyboardAvoidingView'

// Navigation
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletImport'>

type Mode = 'phrase' | 'key'

/** Una clave más corta que esto está a medio escribir: aún no se dice que no vale. */
const MIN_KEY_LENGTH = 40

/** La cuenta que abre una clave, para reconocerla ANTES de importarla. */
const readKey = (family: KeyFamily, input: string): { address: string } | { problem: KeyProblem } => {
	const parsed = parsePrivateKey(family, input)
	if (!parsed.ok) return { problem: parsed.problem }
	try { return { address: walletScope(addressesFromPrivateKey(family, parsed.key)) } } finally { parsed.key.fill(0) }
}

/**
 * Importa una wallet que ya existe: su frase BIP-39 (12/24 palabras) o la clave privada de UNA
 * red, que elige el usuario (los mismos bytes dan cuentas distintas en cada una; por eso se
 * enseña la dirección que sale). El secreto solo pasa
 * por el estado local; el autocorrector/autocapitalización van apagados para
 * no ensuciar palabras ni filtrarlas a diccionarios del teclado.
 *
 * Con una wallet en `recovery` (sus llaves no se pueden usar en este teléfono)
 * la misma pantalla RESTAURA: `restoreWallet` solo acepta la frase que da las
 * direcciones de esa wallet, porque escribirla pisa la seed que hay y con otra
 * frase se perdería una wallet que quizá solo falla ahora. Una de clave privada pide su clave.
 *
 * Con `add` ya hay otras wallets: esta se añade en su propio hueco y queda en uso.
 */
const WalletImport = ({ navigation, route }: Props) => {

	const add = !!route.params?.add

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)

	const { importWallet, addWallet, restoreWallet, recovery, keyFamily } = useWallet()
	// Fijado al entrar: restaurar bien quita `recovery` y no debe cambiar la pantalla a medias
	const [restoring] = useState(!add && recovery !== null)
	const [mode, setMode] = useState<Mode>(restoring && keyFamily ? 'key' : 'phrase')
	const [family, setFamily] = useState<KeyFamily>((restoring && keyFamily) || 'evm')
	useSecureScreen(true)
	const { isAuthenticated } = useAuth()

	const [phrase, setPhrase] = useState('')
	const [privateKey, setPrivateKey] = useState('')
	const [importing, setImporting] = useState(false)

	const byKey = mode === 'key'
	const account = useMemo(() => (byKey && privateKey.trim() ? readKey(family, privateKey) : null), [byKey, family, privateKey])
	const address = account && 'address' in account ? account.address : null
	// Que sea de otra red se sabe con la clave entera; que no sea una clave, solo si ya es larga
	const problem = account && 'problem' in account && (account.problem !== 'format' || privateKey.trim().length >= MIN_KEY_LENGTH) ? account.problem : null
	const phraseValid = useMemo(() => isValidMnemonic(phrase), [phrase])
	const valid = byKey ? address !== null : phraseValid
	// La cuenta que abre la clave (o por qué no vale) sale debajo del campo, donde un teclado alto
	// la tapa: en un Samsung quedaba escondida justo lo que hay que mirar antes de importar
	const scrollRef = useRef<ScrollViewInstance>(null)
	useEffect(() => {
		if (!address && !problem) return
		const frame = requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }))
		return () => cancelAnimationFrame(frame)
	}, [address, problem])
	const wordCount = phrase.trim() ? phrase.trim().split(/\s+/).length : 0

	const failure = (result: Extract<AddWalletResult, { ok: false }>): string => {
		if (result.reason === 'duplicate') return t('crypto.wallet.import.duplicate', { name: result.name })
		if (result.reason === 'limit') return t('crypto.wallet.list.limit', { max: MAX_WALLETS })
		return t('crypto.wallet.import.failed')
	}

	const handleImport = async () => {
		if (!valid || importing) return
		setImporting(true)
		if (restoring) {
			const result = await restoreWallet(byKey ? privateKey : phrase)
			setImporting(false)
			if (result !== 'ok') {
				toast.error(t(result === 'mismatch' ? (byKey ? 'crypto.wallet.import.keyMismatch' : 'crypto.wallet.import.mismatch') : result === 'unverifiable' ? 'crypto.wallet.import.unverifiable' : result === 'invalid' ? 'crypto.wallet.import.invalid' : 'crypto.wallet.import.failed'))
				return
			}
			toast.success(t('crypto.wallet.import.restored'))
			finishWalletSetup(navigation, isAuthenticated)
			return
		}
		// La primera frase va al hueco de siempre; una clave, o cualquiera con otras ya puestas, se añade
		let error: string | null = null
		if (byKey || add) {
			const result = await addWallet(byKey ? { kind: 'privateKey', family, key: privateKey } : { kind: 'mnemonic', phrase })
			if (!result.ok) error = failure(result)
		} else if (!(await importWallet(phrase))) error = t('crypto.wallet.import.failed')
		setImporting(false)
		if (error) {
			toast.error(error)
			return
		}
		toast.success(t('crypto.wallet.import.done'))
		finishWalletSetup(navigation, isAuthenticated)
	}

	return (
		<QPKeyboardAvoidingView style={containerStyles.subContainer}>
			<ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
				<Text style={textStyles.h1}>{t(restoring ? 'crypto.wallet.import.restoreTitle' : 'crypto.wallet.import.title')}</Text>
				<Text style={[textStyles.h4, { color: theme.colors.secondaryText }]}>{t(restoring
					? (byKey ? 'crypto.wallet.import.restoreKeySubtitle' : 'crypto.wallet.import.restoreSubtitle')
					: (byKey ? 'crypto.wallet.import.keySubtitle' : 'crypto.wallet.import.subtitle'))}</Text>

				{!restoring && (
					<QPSegmented<Mode>
						options={[
							{ value: 'phrase', label: t('crypto.wallet.import.modePhrase'), testID: 'wallet-import-mode-phrase' },
							{ value: 'key', label: t('crypto.wallet.import.modeKey'), testID: 'wallet-import-mode-key' },
						]}
						value={mode}
						onChange={setMode}
					/>
				)}
				{!restoring && byKey && (
					<View style={styles.families}>
						{KEY_FAMILIES.map(item => (
							<QPChip key={item} size="md" label={t(`crypto.wallet.settings.families.${item}`)} selected={family === item} onPress={() => setFamily(item)} testID={`wallet-import-family-${item}`} />
						))}
					</View>
				)}

				<QPSecureView>
					<TextInput
						testID="wallet-import-input"
						style={[styles.input, textStyles.h4, { backgroundColor: theme.colors.surface, color: theme.colors.primaryText }, byKey && monoFont(theme, textStyles.h4), inputBorder(theme)]}
						multiline
						autoCapitalize="none"
						autoCorrect={false}
						autoComplete="off"
						spellCheck={false}
						secureTextEntry={false}
						importantForAutofill="no"
						accessibilityLabel={t(byKey ? 'crypto.wallet.import.modeKey' : 'crypto.wallet.import.modePhrase')}
						placeholder={byKey ? keyPlaceholder(family) : PHRASE_PLACEHOLDER}
						placeholderTextColor={hexToRgba(theme.colors.placeholder, 0.4)}
						value={byKey ? privateKey : phrase}
						onChangeText={byKey ? setPrivateKey : setPhrase}
					/>
				</QPSecureView>

				{byKey ? (
					<View style={styles.account}>
						{!!address && (
							<>
								<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.import.keyAccount')}</Text>
								<QPAddress testID="wallet-import-address" address={address} style={[textStyles.h5, { color: theme.colors.primaryText }]} />
							</>
						)}
						{!!problem && <Text testID="wallet-import-problem" style={[textStyles.h6, { color: theme.colors.dangerText }]}>{t(`crypto.wallet.import.keyProblem.${problem}`)}</Text>}
					</View>
				) : <View style={styles.hintRow}>
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{wordCount > 0 ? `${wordCount}/12` : ''}</Text>
					{wordCount >= 12 && !valid && (
						<Text style={[textStyles.h6, { color: theme.colors.dangerText }]}>{t('crypto.wallet.import.invalid')}</Text>
					)}
				</View>}

			</ScrollView>
			{/* Fuera del scroll: el botón queda siempre a la vista, encima del teclado */}
			<View style={styles.footer}>
				<QPButton testID="wallet-import-submit" title={t(restoring ? 'crypto.wallet.import.restoreCta' : 'crypto.wallet.import.cta')} onPress={handleImport} disabled={!valid} loading={importing} />
			</View>
		</QPKeyboardAvoidingView>
	)
}

const inputBorder = (theme: ReturnType<typeof useTheme>['theme']) =>
	!theme.isDark ? { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: theme.colors.lineStrong } : null

const styles = StyleSheet.create({
	scroll: { flex: 1 },
	content: { gap: 12, paddingBottom: 12 },
	footer: { paddingTop: 8, paddingBottom: 16 },
	input: { minHeight: 110, borderRadius: 12, padding: 16, textAlignVertical: 'top' },
	families: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
	account: { gap: 4, minHeight: 16 },
	hintRow: { flexDirection: 'row', justifyContent: 'space-between', minHeight: 16 },
})

export default WalletImport
