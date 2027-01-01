import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { AppState, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import { copyTextToClipboard } from '../../../helpers'
import QPIcon from '../../../ui/particles/QPIcon'
import { useNavigation, useNavigationState } from '@react-navigation/native'
import type { CompositeNavigationProp } from '@react-navigation/native'

// Routes
import { hasWalletConnect } from '../../../wallet/walletconnect/config'
import { ROUTES } from '../../../routes'
import { WALLET_ONLY } from '../../../edition'

// Tipos
import QPAddress from '../../../ui/particles/QPAddress'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RootStackParamList, SettingsStackParamList } from '../../../types/navigation'
import { useQueryClient } from '@tanstack/react-query'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, monoFont, rowDivider, tint } from '../../../theme/themeUtils'

// Wallet
import { useWallet } from '../../../wallet/WalletContext'
import { walletScope } from '../../../wallet/derive'
import { exportPrivateKey } from '../../../wallet/privateKey'
import { disableWalletBiometrics, enableWalletBiometrics } from '../../../wallet/keystore'
import { getSupportedBiometryType } from '../../../api/client'
import { useSettings } from '../../../settings/SettingsContext'
import { useAuth } from '../../../auth/AuthContext'
import { useAppLock } from '../../../lock/AppLockContext'
import { confirmDeviceOwner, ownerProofPasses } from '../../../helpers/deviceOwnerProof'
import useSecureScreen from '../../../hooks/useSecureScreen'
import QPSecureView from '../../../ui/QPSecureView'
import AppVersionFooter from '../AppVersionFooter'
import { clearHistoryCaches } from '../../crypto/wallet/historyCache'
import { clearWalletSnapshot, clearWalletSnapshots } from '../../crypto/wallet/walletDiskCache'
import { clearLightningQueries, useLightningOverview } from '../../crypto/wallet/lightning/lightningQueries'
import LightningTestKeyRow from '../../crypto/wallet/lightning/LightningTestKeyRow'
import { SATS_COLOR } from './lightning/satsColor'
import { formatSat, lightningTotalSat } from '../../../wallet/lightning/lightningModel'
import { getDateLocale } from '../../../i18n'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPPressable from '../../../ui/particles/QPPressable'
import QPCard from '../../../ui/particles/QPCard'
import QPNotice from '../../../ui/particles/QPNotice'
import QPSectionHeader from '../../../ui/particles/QPSectionHeader'
import WalletSettingsExtras from './WalletSettingsExtras'
import WalletSettingsRow from './WalletSettingsRow'
import WalletRenameDialog from './WalletRenameDialog'
import WalletAuthModal from '../../crypto/wallet/components/WalletAuthModal'

const FAMILIES = [
	{ key: 'tron', labelKey: 'crypto.wallet.settings.families.tron' },
	{ key: 'evm', labelKey: 'crypto.wallet.settings.families.evm' },
	{ key: 'btc', labelKey: 'crypto.wallet.settings.families.btc' },
	{ key: 'stx', labelKey: 'crypto.wallet.settings.families.stacks' },
	{ key: 'sol', labelKey: 'crypto.wallet.settings.families.solana' },
] as const

/** La frase revelada se oculta sola pasado esto (y al irse la app a segundo plano). */
const REVEAL_TIMEOUT_MS = 60_000

type Pending = 'reveal' | 'delete' | 'biometrics' | null

/** Volver propio cuando el panel es la raíz del stack de Ajustes (modo wallet). */
const renderStackRootBack = (onPress: () => void, color: string, label: string) => () => (
	<Pressable onPress={onPress} testID="wallet-settings-back" hitSlop={12} accessibilityRole="button" accessibilityLabel={label}>
		<QPIcon name="chevron-left" size={20} color={color} />
	</Pressable>
)

/**
 * Ajustes → Wallet → Mi wallet: direcciones públicas, ver la frase secreta,
 * los nodos RPC y eliminar la wallet. Las dos acciones sensibles pasan por el gate de
 * PIN/biometría (WalletAuthModal) ANTES de tocar el Keychain. La frase vive
 * solo en el estado local mientras se muestra, se oculta sola a los 60s y al
 * ir la app a segundo plano. Eliminar exige además confirmar que se tiene el
 * respaldo: es irreversible y el logout NO borra la seed (regla 3), así que
 * este es el único camino para quitarla del teléfono.
 *
 * Con una wallet en `recovery` (sus llaves no se pueden usar aquí) no hay
 * direcciones ni frase que enseñar: solo se explica y se deja eliminarla. Ahí
 * el PIN no sirve de gate (puede que tampoco se deje leer), así que lo
 * sustituye la prueba de dueño del dispositivo. Y eliminar solo se da por
 * hecho si el Keychain confirma que la seed ya no está.
 */
const WalletSettings = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = createTextStyles(theme)
	const containerStyles = createContainerStyles(theme)
	const navigation = useNavigation<CompositeNavigationProp<NativeStackNavigationProp<SettingsStackParamList>, NativeStackNavigationProp<RootStackParamList>>>()
	const queryClient = useQueryClient()

	// Modo wallet (sin sesión): se entra aquí como PRIMERA pantalla del stack
	// de Ajustes (el menú de debajo es el de la cuenta) y native-stack no pinta
	// volver en la raíz de un stack anidado — se pone uno propio que sale del stack
	const isStackRoot = useNavigationState(state => state.index === 0)
	useLayoutEffect(() => {
		if (!isStackRoot) return
		navigation.setOptions({ headerLeft: renderStackRootBack(() => navigation.goBack(), theme.colors.primaryText, t('common.actions.back')) })
	}, [isStackRoot, navigation, theme, t])

	const { hasWallet, isBackedUp, addresses, recovery, revealSecret, deleteWallet, wallets = [], activeId, keyFamily, renameWallet } = useWallet()
	const name = wallets.find(wallet => wallet.id === activeId)?.name ?? null
	const [renaming, setRenaming] = useState(false)
	// Con otras wallets en el teléfono, eliminar esta no toca nada de las demás
	const others = wallets.length > 1
	const { releaseUnusedAppLock } = useAppLock()
	const { isAuthenticated } = useAuth()
	// Lightning: su saldo lo guarda QvaPay y solo las 12 palabras lo recuperan, así que
	// borrar la wallet con saldo se avisa aparte
	const lightning = useLightningOverview()
	const lightningSats = lightningTotalSat(lightning.state)
	const { getSetting, updateSetting } = useSettings()
	const walletBiometrics = getSetting('crypto', 'walletBiometrics', true) as boolean
	const [biometryType, setBiometryType] = useState<string | null>(null)
	useEffect(() => { getSupportedBiometryType().then(setBiometryType) }, [])

	const [pending, setPending] = useState<Pending>(null)
	/** La frase, o la clave privada ya en el formato de su red. */
	const [secret, setSecret] = useState<string | null>(null)
	const [confirmDelete, setConfirmDelete] = useState(false)
	const [acknowledged, setAcknowledged] = useState(false)
	const [deleting, setDeleting] = useState(false)

	const hide = useCallback(() => setSecret(null), [])
	useSecureScreen(secret !== null)

	// La frase no se queda en pantalla: timeout y ocultado al perder el foreground
	useEffect(() => {
		if (!secret) return
		const timer = setTimeout(hide, REVEAL_TIMEOUT_MS)
		const sub = AppState.addEventListener('change', state => { if (state !== 'active') hide() })
		return () => { clearTimeout(timer); sub.remove() }
	}, [secret, hide])

	const onAuthorized = useCallback(async () => {
		const action = pending
		setPending(null)
		if (action === 'reveal') {
			const stored = await revealSecret()
			if (!stored) { toast.error(t(keyFamily ? 'crypto.wallet.settings.revealKeyFailed' : 'crypto.wallet.settings.revealFailed')); return }
			setSecret(stored.source === 'mnemonic' ? stored.secret : exportPrivateKey(stored.source, stored.secret))
		} else if (action === 'delete') {
			setAcknowledged(false)
			setConfirmDelete(true)
		} else if (action === 'biometrics') {
			// Encender exige el PIN (si no, un teléfono desbloqueado bastaría para armarla)
			if (await enableWalletBiometrics()) updateSetting('crypto', 'walletBiometrics', true)
			else toast.error(t('crypto.wallet.settings.biometricsFailed'))
		}
	}, [pending, revealSecret, keyFamily, updateSetting, t])

	const toggleBiometrics = useCallback((value: boolean) => {
		if (value) { setPending('biometrics'); return }
		updateSetting('crypto', 'walletBiometrics', false)
		disableWalletBiometrics()
	}, [updateSetting])

	const performDelete = useCallback(async () => {
		if (!acknowledged || deleting) return
		setDeleting(true)
		try {
			// Si la seed sigue en el Keychain la wallet NO se eliminó: no se limpia nada más
			// ni se dice que sí (quedaría ahí, sin metadata y sin que nadie lo supiera)
			if (!(await deleteWallet())) { toast.error(t('crypto.wallet.settings.deleteFailed')); return }
			// El marcador biométrico es de las wallets: sin ninguna, no debe armar la siguiente
			if (!others) await disableWalletBiometrics()
			// Sin cuenta, el PIN de bloqueo existía solo para la wallet: si sobreviviera, la
			// próxima alta se saltaría "Crea tu PIN". Con cuenta protege la sesión, y si la
			// seed no llegó a borrarse sigue protegiéndola: eso lo decide el propio bloqueo
			await releaseUnusedAppLock()
			if (others) {
				// Solo lo de ESTA: lo que lleve en la clave alguna de sus direcciones
				const known = addresses ?? recovery?.addresses ?? null
				const own = known ? Object.values(known).filter(Boolean) : []
				await clearHistoryCaches(own)
				if (known) await clearWalletSnapshot(walletScope(known))
				queryClient.removeQueries({ predicate: query => (query.queryKey[0] === 'wallet' || query.queryKey[0] === 'exchange') && query.queryKey.some(part => typeof part === 'string' && own.includes(part)) })
				setConfirmDelete(false)
				toast.success(t('crypto.wallet.settings.deleted'))
				navigation.goBack()
				return
			}
			await clearHistoryCaches()
			await clearWalletSnapshots()
			// Saldos/historial/staking de la wallet borrada no deben sobrevivir en memoria
			queryClient.removeQueries({ queryKey: ['wallet', 'balances'] })
			queryClient.removeQueries({ queryKey: ['wallet', 'history'] })
			queryClient.removeQueries({ queryKey: ['wallet', 'staking'] })
			// Los swaps sin sesión son del ID de wallet, que se borra con ella: la nueva no
			// hereda sus órdenes (con sesión se vuelven a pedir, son de la cuenta)
			queryClient.removeQueries({ queryKey: ['exchange', 'orders'] })
			queryClient.removeQueries({ queryKey: ['exchange', 'order'] })
			queryClient.removeQueries({ queryKey: ['exchange', 'quote'] })
			// La identidad Lightning se borra con la seed (deleteWallet); sus datos tampoco quedan
			clearLightningQueries(queryClient)
			setConfirmDelete(false)
			toast.success(t('crypto.wallet.settings.deleted'))
			navigation.goBack()
		} finally {
			setDeleting(false)
		}
	}, [acknowledged, deleting, deleteWallet, others, addresses, recovery, releaseUnusedAppLock, queryClient, t, navigation])

	// Wallet sin llaves: el gate es la prueba de dueño del dispositivo, no el PIN
	const startUnreadableDelete = useCallback(async () => {
		const proof = await confirmDeviceOwner(t('misc.lock.ownerProof.title'), t('crypto.wallet.settings.deleteProofSubtitle'))
		if (!ownerProofPasses(proof)) {
			if (proof !== 'cancelled') toast.error(t('misc.lock.errors.ownerProofFailed'))
			return
		}
		setAcknowledged(false)
		setConfirmDelete(true)
	}, [t])

	const copy = (value: string) => copyTextToClipboard(value, { message: t('crypto.wallet.card.copied') })

	const deleteHint = t(keyFamily ? 'crypto.wallet.settings.deleteHintKey' : WALLET_ONLY ? 'crypto.wallet.walletOnly.deleteHint' : 'crypto.wallet.settings.deleteHint')

	// Fila de Nodos: ajuste de RED, no de la wallet — se pinta con y sin wallet
	// creada, porque elegir a qué nodo se pregunta el saldo no exige tener seed.
	const nodesSection = (
		<>
			<QPSectionHeader title={t('crypto.wallet.settings.network')} variant="kicker" style={styles.sectionTitle} />
			<QPCard flush style={styles.card}>
				<QPPressable onPress={() => navigation.navigate(ROUTES.RPC_NODES)} style={styles.row}>
					<View style={[styles.rowIcon, { backgroundColor: '#64748B' }]}>
						<QPIcon name="server" size={13} color="#FFFFFF" />
					</View>
					<View style={styles.rowTexts}>
						<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('settings.menu.items.nodes')}</Text>
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.settings.nodesHint')}</Text>
					</View>
					<QPIcon name="chevron-right" size={13} color={theme.colors.tertiaryText} />
				</QPPressable>
				{/* Una dApp habla con una cuenta EVM: una clave de otra red no tiene */}
				{hasWalletConnect() && !(addresses && !addresses.evm) && (
					<QPPressable onPress={() => navigation.navigate(ROUTES.WALLET_CONNECTIONS)} style={styles.row} testID="wallet-settings-connections">
						<View style={[styles.rowIcon, { backgroundColor: '#3B82F6' }]}>
							<QPIcon name="link" size={13} color="#FFFFFF" />
						</View>
						<View style={styles.rowTexts}>
							<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('crypto.walletconnect.connections.title')}</Text>
							<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.walletconnect.connections.hint')}</Text>
						</View>
						<QPIcon name="chevron-right" size={13} color={theme.colors.tertiaryText} />
					</QPPressable>
				)}
			</QPCard>
		</>
	)

	// Sin sesión esta pantalla es el menú entero: la versión va al final, como en los Ajustes
	// con cuenta (que ya la enseñan)
	const versionFooter = isAuthenticated ? null : <AppVersionFooter />

	// Segunda confirmación de borrado: hay que reconocer que se tiene la frase
	const deleteModal = (
		<Modal visible={confirmDelete} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setConfirmDelete(false)}>
			{/* accessible={false}: sin él la tarjeta funde a sus hijos en UN elemento
			    (iOS) y VoiceOver/E2E no llegan al interruptor ni a los botones */}
			<Pressable style={containerStyles.modalOverlay} onPress={() => !deleting && setConfirmDelete(false)} accessible={false}>
				<Pressable style={[containerStyles.modalCard, styles.modalCard]} onPress={() => {}} accessible={false}>
					<View style={[styles.modalIcon, { backgroundColor: tint(theme, 'danger') }]}>
						<QPIcon name="trash" size={22} color={theme.colors.dangerText} />
					</View>
					<Text style={[textStyles.h4, styles.centered, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{others && name ? t('crypto.wallet.settings.confirmTitleNamed', { name }) : t('crypto.wallet.settings.confirmTitle')}</Text>
					<Text style={[textStyles.body, styles.centered, { color: theme.colors.secondaryText }]}>{t(keyFamily ? 'crypto.wallet.settings.confirmBodyKey' : 'crypto.wallet.settings.confirmBody')}</Text>
					{lightningSats > 0 && (
						<QPNotice tone="danger" size="sm" testID="wallet-delete-lightning">
							{t(isBackedUp ? 'crypto.lightning.deleteWarning' : 'crypto.lightning.deleteWarningNoBackup', { amount: formatSat(lightningSats, getDateLocale()) })}
						</QPNotice>
					)}
					<Pressable onPress={() => setAcknowledged(v => !v)} testID="wallet-delete-ack" style={styles.ackRow} accessibilityRole="switch" accessibilityState={{ checked: acknowledged }}>
						<Text style={[textStyles.h5, styles.ackText, { color: theme.colors.primaryText }]}>{t(keyFamily ? 'crypto.wallet.settings.confirmAckKey' : 'crypto.wallet.settings.confirmAck')}</Text>
						<Switch value={acknowledged} onValueChange={setAcknowledged} trackColor={{ false: theme.colors.tertiaryText, true: theme.colors.danger }} />
					</Pressable>
					<QPButton testID="wallet-delete-confirm" title={t('crypto.wallet.settings.confirmDelete')} variant="danger" disabled={!acknowledged} loading={deleting} onPress={performDelete} />
					<QPButton title={t('common.actions.cancel')} variant="secondary" disabled={deleting} onPress={() => setConfirmDelete(false)} />
				</Pressable>
			</Pressable>
		</Modal>
	)

	if (!hasWallet || !addresses) {
		return (
			<ScrollView style={containerStyles.subContainer} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
				<View style={styles.header}>
					<Text style={textStyles.h1}>{t('crypto.wallet.settings.title')}</Text>
					<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.settings.subtitle')}</Text>
				</View>
				{recovery ? (
					<QPCard testID="wallet-settings-recovery" style={styles.cardPadded}>
						<QPNotice tone="warning" size="sm">{t(keyFamily ? 'crypto.wallet.settings.unreadableKey' : 'crypto.wallet.settings.unreadable')}</QPNotice>
						<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{deleteHint}</Text>
						<QPButton testID="wallet-settings-delete" title={t('crypto.wallet.settings.delete')} icon="trash" variant="dangerOutline" onPress={startUnreadableDelete} />
					</QPCard>
				) : (
					<QPCard style={[styles.cardPadded, styles.emptyCard]}>
						<QPIcon name="wallet" size={28} color={theme.colors.tertiaryText} />
						<Text style={[textStyles.h5, styles.centered, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.settings.noWallet')}</Text>
					</QPCard>
				)}
				{nodesSection}
				<WalletSettingsExtras />
				{versionFooter}
				{recovery && deleteModal}
			</ScrollView>
		)
	}

	const words = keyFamily ? [] : secret?.split(' ') ?? []
	const families = FAMILIES.filter(family => addresses[family.key])
	const authSubtitle = pending === 'delete' ? t('crypto.wallet.auth.deleteSubtitle') : pending === 'biometrics' ? t('crypto.wallet.auth.biometricsSubtitle') : t(keyFamily ? 'crypto.wallet.auth.revealKeySubtitle' : 'crypto.wallet.auth.revealSubtitle')

	return (
		// `handled`: los diálogos de abajo son hijos suyos para React, y con el teclado abierto (cambiar
		// el nombre) el ScrollView se quedaba con el primer toque de «Guardar» para cerrar el teclado
		<ScrollView keyboardShouldPersistTaps="handled" style={containerStyles.subContainer} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>

			<View style={styles.header}>
				<Text style={textStyles.h1}>{t('crypto.wallet.settings.title')}</Text>
				<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.settings.subtitle')}</Text>
			</View>

			{/* Su nombre en este teléfono */}
			{name !== null && (
				<QPCard flush style={styles.card}>
					<QPPressable testID="wallet-settings-rename" onPress={() => setRenaming(true)} style={styles.row} accessibilityRole="button" accessibilityLabel={t('crypto.wallet.settings.rename')}>
						<View style={styles.rowTexts}>
							<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.settings.name')}</Text>
							<Text style={[textStyles.h4, { color: theme.colors.primaryText }]} numberOfLines={1}>{name}</Text>
						</View>
						<QPIcon name="pen" size={14} color={theme.colors.secondaryText} />
					</QPPressable>
				</QPCard>
			)}

			{/* Direcciones públicas */}
			<QPSectionHeader title={t('crypto.wallet.settings.addresses')} variant="kicker" style={styles.sectionTitle} />
			<QPCard flush style={styles.card}>
				{families.map((family, index) => (
					<QPPressable key={family.key} onPress={() => copy(addresses[family.key])} style={[styles.row, rowDivider(theme, index === families.length - 1)]}>
						<Text style={[textStyles.h6, styles.familyLabel, { color: theme.colors.secondaryText }]}>{t(family.labelKey)}</Text>
						<QPAddress address={addresses[family.key]} visible={{ head: 10, tail: 8 }} style={[textStyles.h5, styles.address, { color: theme.colors.primaryText }]} numberOfLines={1} />
						<QPIcon name="copy" size={14} color={theme.colors.secondaryText} />
					</QPPressable>
				))}
			</QPCard>

			{/* Frase secreta, o la clave privada importada */}
			<QPSectionHeader title={t(keyFamily ? 'crypto.wallet.settings.privateKey' : 'crypto.wallet.settings.phrase')} variant="kicker" style={styles.sectionTitle} />
			<QPCard style={styles.cardPadded}>
				{!isBackedUp && (
					<QPNotice tone="warning" size="sm">{t(WALLET_ONLY ? 'crypto.wallet.walletOnly.notBackedUp' : 'crypto.wallet.settings.notBackedUp')}</QPNotice>
				)}
				{secret ? (
					<>
						<QPSecureView style={keyFamily ? undefined : styles.grid}>
							{!!keyFamily && <Text testID="wallet-settings-private-key" style={[textStyles.h5, monoFont(theme), { color: theme.colors.primaryText }]}>{secret}</Text>}
							{words.map((word, index) => (
								<View key={index} style={[styles.wordChip, { backgroundColor: theme.colors.elevation }]}>
									<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{index + 1}</Text>
									<Text style={[textStyles.h5, { color: theme.colors.primaryText }]}>{word}</Text>
								</View>
							))}
						</QPSecureView>
						<Text style={[textStyles.h6, styles.hint, { color: theme.colors.tertiaryText }]}>{t('crypto.wallet.settings.revealHint')}</Text>
						<QPButton title={t('crypto.wallet.settings.hide')} icon="eye-slash" variant="secondary" onPress={hide} />
					</>
				) : (
					<>
						<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{t(keyFamily ? 'crypto.wallet.settings.privateKeyHint' : 'crypto.wallet.settings.phraseHint')}</Text>
						<QPButton testID="wallet-settings-reveal" title={t(keyFamily ? 'crypto.wallet.settings.revealKey' : 'crypto.wallet.settings.reveal')} icon="eye" onPress={() => setPending('reveal')} />
					</>
				)}
			</QPCard>

			{/* Seguridad: el PIN (el del bloqueo de app, que no se puede quitar mientras haya wallet) y la biometría propia */}
			<QPSectionHeader title={t('crypto.wallet.settings.security')} variant="kicker" style={styles.sectionTitle} />
			<QPCard flush style={styles.card}>
				<QPPressable testID="wallet-settings-pin" onPress={() => navigation.navigate(ROUTES.APP_LOCK)} style={styles.row}>
					<View style={[styles.rowIcon, { backgroundColor: theme.colors.primary }]}>
						<QPIcon name="lock" size={13} color="#FFFFFF" />
					</View>
					<View style={styles.rowTexts}>
						<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t('crypto.wallet.settings.pin')}</Text>
						<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.settings.pinHint')}</Text>
					</View>
					<QPIcon name="chevron-right" size={13} color={theme.colors.tertiaryText} />
				</QPPressable>
			</QPCard>
			{!!biometryType && (
				<>
					<QPCard style={[styles.cardPadded, styles.switchRow, styles.cardStacked]}>
						<View style={styles.switchTexts}>
							<Text style={[textStyles.h4, { color: theme.colors.primaryText }]}>{t(biometryType === 'FaceID' ? 'crypto.wallet.settings.biometricsFaceId' : 'crypto.wallet.settings.biometricsTouchId')}</Text>
							<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('crypto.wallet.settings.biometricsHint')}</Text>
						</View>
						<Switch value={walletBiometrics} onValueChange={toggleBiometrics} trackColor={{ false: theme.colors.tertiaryText, true: theme.colors.primary }} />
					</QPCard>
				</>
			)}

			{/* Lightning: la dirección y su modo viven en su propia pantalla */}
			{lightning.available && (lightning.state !== null || lightning.registered === false) && (
				<>
					<QPSectionHeader title={t('crypto.lightning.title')} variant="kicker" style={styles.sectionTitle} />
					<QPCard flush style={styles.card}>
						<WalletSettingsRow
							testID="wallet-settings-lightning"
							icon="bolt"
							color={SATS_COLOR}
							title={lightning.state ? lightning.state.address.address : t('crypto.lightning.row.activate')}
							hint={t('crypto.lightning.settingsHint')}
							last
							onPress={() => navigation.navigate(ROUTES.WALLET_LIGHTNING)}
						/>
					</QPCard>
				</>
			)}
			<LightningTestKeyRow />

			{nodesSection}

			<WalletSettingsExtras />

			{/* Eliminar */}
			<QPSectionHeader title={t('crypto.wallet.settings.dangerZone')} variant="kicker" style={styles.sectionTitle} />
			<QPCard style={styles.cardPadded}>
				<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{deleteHint}</Text>
				<QPButton testID="wallet-settings-delete" title={t('crypto.wallet.settings.delete')} icon="trash" variant="dangerOutline" onPress={() => setPending('delete')} />
			</QPCard>

			{name !== null && activeId && <WalletRenameDialog visible={renaming} name={name} onClose={() => setRenaming(false)} onSave={value => renameWallet(activeId, value)} />}

			<WalletAuthModal visible={pending !== null} subtitle={authSubtitle} onClose={() => setPending(null)} onAuthorized={onAuthorized} />

			{versionFooter}

			{deleteModal}
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	content: { paddingBottom: 40 },
	emptyCard: { alignItems: 'center' },
	header: { gap: 4, marginBottom: 16 },
	sectionTitle: { marginLeft: 4, marginBottom: 8, marginTop: 16 },
	card: { paddingHorizontal: 12 },
	cardPadded: { gap: 12 },
	switchRow: { flexDirection: 'row', alignItems: 'center' },
	cardStacked: { marginTop: 12 },
	switchTexts: { flex: 1, gap: 2 },
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	rowIcon: { width: 26, height: 26, borderRadius: 8, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
	rowTexts: { flex: 1, gap: 2 },
	familyLabel: { width: 96 },
	address: { flex: 1 },
	grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
	wordChip: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12, flexBasis: '31%', flexGrow: 1 },
	hint: { textAlign: 'center' },
	modalCard: { gap: 12 },
	modalIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
	centered: { textAlign: 'center' },
	ackRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
	ackText: { flex: 1 },
})

export default WalletSettings
