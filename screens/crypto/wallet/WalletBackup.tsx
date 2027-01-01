import { useCallback, useEffect, useMemo, useState, useRef } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { MAX_WALLETS } from '../../../wallet/walletList'
import useSecureScreen from '../../../hooks/useSecureScreen'
import QPSecureView from '../../../ui/QPSecureView'
import { useAuth } from '../../../auth/AuthContext'
import { finishWalletSetup } from './finishWalletSetup'
import { buildQuiz, QUIZ_QUESTIONS } from '../../../wallet/seed'
import type { QuizQuestion } from '../../../wallet/seed'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPNotice from '../../../ui/particles/QPNotice'
import QPPressable from '../../../ui/particles/QPPressable'
import QPLoader from '../../../ui/particles/QPLoader'
import WalletAuthModal from './components/WalletAuthModal'

// Navigation
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletBackup'>

/**
 * Crea la wallet (o retoma un backup pendiente) y verifica el respaldo con
 * un quiz de 4 palabras ANTES de desbloquear el resto de la wallet. El
 * mnemonic vive solo en el estado local de esta pantalla: no viaja por
 * params de navegación ni queda en ningún contexto.
 */
const WalletBackup = ({ navigation, route }: Props) => {

	const resume = !!route.params?.resume
	// Otra wallet además de las que hay: se crea siempre, sin mirar la que está en uso
	const add = !!route.params?.add

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)

	// Interlineado derivado del tipo (h5 = fontSize.md) para que escale con el
	// ajuste de tamaño de fuente; la caja del icono usa el mismo alto.

	const { hasWallet, isBackedUp, createWallet, addWallet, revealMnemonic, markBackedUp } = useWallet()
	const { isAuthenticated } = useAuth()

	const [mnemonic, setMnemonic] = useState<string | null>(null)
	// Sin capturas mientras las palabras estén en pantalla (también durante el quiz)
	useSecureScreen(mnemonic !== null)
	const [revealed, setRevealed] = useState(false)
	const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null)
	const [quizIndex, setQuizIndex] = useState(0)

	// Retomar un backup relee una seed que YA existe: pasa por el gate de
	// PIN/biometría (regla dura 2). Crear una nueva no lo necesita: no hay
	// nada que proteger todavía.
	const [authVisible, setAuthVisible] = useState(false)

	const load = useCallback(async () => {
		let value: string | null
		let limit = false
		if (add) {
			const result = await addWallet({ kind: 'create' })
			value = result.ok ? result.mnemonic : null
			limit = !result.ok && result.reason === 'limit'
		} else value = hasWallet ? await revealMnemonic() : await createWallet()
		if (!value) {
			toast.error(limit ? t('crypto.wallet.list.limit', { max: MAX_WALLETS }) : t('crypto.wallet.backup.createFailed'))
			navigation.goBack()
			return
		}
		setMnemonic(value)
		// Solo al montar: hasWallet cambia en cuanto createWallet persiste y
		// re-disparar recrearía el flujo con la wallet ya existente.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	// Una visita crea UNA wallet: si React repitiera este efecto, quedaría otra sin respaldar y la
	// frase en pantalla podría no ser la de la que está en uso
	const startedRef = useRef(false)
	useEffect(() => {
		if (startedRef.current) return
		startedRef.current = true
		if (isBackedUp && !add) return
		if (hasWallet && !add) setAuthVisible(true)
		else load()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	const words = useMemo(() => mnemonic?.split(' ') ?? [], [mnemonic])

	const startQuiz = useCallback(() => {
		setQuiz(buildQuiz(words))
		setQuizIndex(0)
	}, [words])

	const answer = useCallback(async (word: string) => {
		if (!quiz) return
		const question = quiz[quizIndex]
		if (word !== words[question.position]) {
			toast.error(t('crypto.wallet.backup.quizError'))
			setQuiz(null)
			setQuizIndex(0)
			return
		}
		if (quizIndex + 1 < quiz.length) {
			setQuizIndex(quizIndex + 1)
			return
		}
		await markBackedUp()
		toast.success(t('crypto.wallet.backup.done'))
		// Lo pidió una pantalla a medio hacer (activar Lightning): se vuelve a ella
		if (resume && navigation.canGoBack()) { navigation.goBack(); return }
		finishWalletSetup(navigation, isAuthenticated)
	}, [quiz, quizIndex, words, markBackedUp, resume, navigation, isAuthenticated, t])

	if (!mnemonic) {
		return (
			<View style={[containerStyles.subContainer, styles.loading]}>
				{!authVisible && <QPLoader />}
				<WalletAuthModal
					visible={authVisible}
					subtitle={t('crypto.wallet.auth.revealSubtitle')}
					onClose={() => { setAuthVisible(false); navigation.goBack() }}
					onAuthorized={() => { setAuthVisible(false); load() }}
				/>
			</View>
		)
	}

	const question = quiz?.[quizIndex]

	return (
		<ScrollView style={containerStyles.subContainer} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

			{!question ? (
				<>
					<Text style={textStyles.h1}>{t('crypto.wallet.backup.title')}</Text>
					<QPNotice tone="danger" icon="triangle-exclamation">{t('crypto.wallet.backup.warning')}</QPNotice>

					<QPSecureView style={styles.grid}>
						{words.map((word, index) => (
							<View key={index} style={[styles.wordChip, { backgroundColor: theme.colors.surface }, wordBorder(theme)]}>
								<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{index + 1}</Text>
								<Text testID={`wallet-seed-word-${index + 1}`} style={[textStyles.h5, { color: theme.colors.primaryText }]}>{revealed ? word : '••••••'}</Text>
							</View>
						))}
					</QPSecureView>

					{!revealed
						? <QPButton testID="wallet-backup-reveal" title={t('crypto.wallet.backup.reveal')} icon="eye" onPress={() => setRevealed(true)} />
						: <QPButton testID="wallet-backup-continue" title={t('crypto.wallet.backup.continue')} onPress={startQuiz} />}
				</>
			) : (
				<>
					<Text style={textStyles.h1}>{t('crypto.wallet.backup.quizTitle')}</Text>
					{/* E2E: la posición viaja también en el testID (el texto va traducido) */}
					<Text testID={`wallet-quiz-position-${question.position + 1}`} style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
						{t('crypto.wallet.backup.quizSubtitle', { position: question.position + 1 })}
					</Text>
					<QPSecureView style={styles.options}>
						{question.options.map(option => (
							<QPPressable key={option} testID={`wallet-quiz-option-${option}`} onPress={() => answer(option)} style={[styles.option, { backgroundColor: theme.colors.surface }, wordBorder(theme)]}>
								<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{option}</Text>
							</QPPressable>
						))}
					</QPSecureView>
					<Text style={[textStyles.h6, styles.progress, { color: theme.colors.secondaryText }]}>{quizIndex + 1}/{QUIZ_QUESTIONS}</Text>
				</>
			)}
		</ScrollView>
	)
}

const wordBorder = (theme: ReturnType<typeof useTheme>['theme']) =>
	!theme.isDark ? { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: theme.colors.line } : null

const styles = StyleSheet.create({
	loading: { alignItems: 'center', justifyContent: 'center' },
	content: { gap: 16, paddingBottom: 40 },
	grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
	wordChip: { flexDirection: 'row', gap: 6, alignItems: 'center', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12, flexBasis: '31%', flexGrow: 1 },
	options: { gap: 8, marginTop: 8 },
	option: { borderRadius: 12, padding: 16, alignItems: 'center' },
	progress: { textAlign: 'center', marginTop: 6 },
})

export default WalletBackup
