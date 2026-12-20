import { useEffect, useState } from 'react'
import { View, Text, ScrollView, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import Clipboard from '@react-native-clipboard/clipboard'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'
import { useNavigation } from '@react-navigation/native'

import { getDateLocale } from '../../../i18n'
import { ROUTES } from '../../../routes'
import { useTheme } from '../../../theme/ThemeContext'
import { useTextStyles, useContainerStyles } from '../../../theme/themeUtils'
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPIcon from '../../../ui/particles/QPIcon'
import QPNotice from '../../../ui/particles/QPNotice'
import { chainKeyOfCaip } from '../../../wallet/walletconnect/caip'
import type { SessionView } from '../../../wallet/walletconnect/sessions'
import useWalletConnect from '../../crypto/wallet/walletconnect/useWalletConnect'
import { wcConnectErrorKey } from '../../crypto/wallet/walletconnect/WalletConnectHost'
import { connectWcUri, disconnectWcSession, ensureWcStarted, getWcContext } from '../../crypto/wallet/walletconnect/wcStore'

/**
 * Ajustes → Wallet → Conexiones: las dApps conectadas por WalletConnect. Abrir esta
 * pantalla arranca el SDK (no se carga al abrir la app si no hay sesiones). Desconectar
 * avisa a la dApp; lo que ya se firmó no se deshace.
 */
const WalletConnections = () => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const insets = useSafeAreaInsets()
	const navigation = useNavigation()
	const { status, sessions } = useWalletConnect()
	const [closing, setClosing] = useState<string | null>(null)
	const [pasting, setPasting] = useState(false)

	useEffect(() => { ensureWcStarted() }, [])

	const disconnect = async (session: SessionView) => {
		if (closing) return
		setClosing(session.topic)
		await disconnectWcSession(session.topic)
		setClosing(null)
		toast.success(t('crypto.walletconnect.connections.disconnected', { name: session.peer.host ?? session.peer.name }))
	}

	const paste = async () => {
		if (pasting) return
		setPasting(true)
		const text = (await Clipboard.getString().catch(() => '')).trim()
		const result = text ? await connectWcUri(text) : 'not-wc'
		setPasting(false)
		// Con 'ok' no se dice nada: la propuesta llega y su pantalla se abre sola
		if (result !== 'ok') toast.error(t(wcConnectErrorKey(result)))
	}

	const registry = getWcContext()?.registry
	const chainNames = (session: SessionView) => session.chains.map(caip => {
		const key = registry ? chainKeyOfCaip(registry, caip) : null
		return (key && registry?.chains[key]?.name) || caip
	}).join(' · ')

	return (
		<View style={containerStyles.subContainer}>
			<ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false}>

				<Text style={textStyles.h1}>{t('crypto.walletconnect.connections.title')}</Text>
				<Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>{t('crypto.walletconnect.connections.subtitle')}</Text>

				<View style={styles.list}>
					{status === 'starting' && <ActivityIndicator color={theme.colors.secondaryText} />}
					{status === 'failed' && <QPNotice tone="warning" action={t('crypto.walletconnect.connections.retry')} onPress={() => { ensureWcStarted() }}>{t('crypto.walletconnect.errors.unavailable')}</QPNotice>}
					{status === 'ready' && sessions.length === 0 && (
						<QPEmptyState variant="card" icon="link" title={t('crypto.walletconnect.connections.empty')} body={t('crypto.walletconnect.connections.emptyHint')} />
					)}
					{sessions.map(session => (
						<QPCard key={session.topic} style={styles.row} testID="wc-session">
							<View style={[styles.badge, { backgroundColor: theme.colors.elevation }]}>
								<QPIcon name="globe" size={16} color={theme.colors.secondaryText} />
							</View>
							<View style={styles.texts}>
								<Text style={[textStyles.body, { fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>{session.peer.host ?? session.peer.name}</Text>
								<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]} numberOfLines={2}>
									{chainNames(session)}
									{session.expiresAt ? ` · ${t('crypto.walletconnect.connections.expires', { date: new Date(session.expiresAt).toLocaleDateString(getDateLocale(), { day: 'numeric', month: 'short' }) })}` : ''}
								</Text>
							</View>
							<Pressable onPress={() => disconnect(session)} hitSlop={10} disabled={!!closing} accessibilityRole="button" testID="wc-session-disconnect">
								{closing === session.topic
									? <ActivityIndicator size="small" color={theme.colors.dangerText} />
									: <Text style={[textStyles.h6, { color: theme.colors.dangerText }]}>{t('crypto.walletconnect.connections.disconnect')}</Text>}
							</Pressable>
						</QPCard>
					))}
				</View>
			</ScrollView>

			<View style={[styles.footer, { paddingBottom: insets.bottom + theme.spacing.md }]}>
				<QPButton title={t('crypto.walletconnect.connections.scan')} icon="qrcode" onPress={() => navigation.navigate(ROUTES.SCAN_SCREEN)} testID="wc-scan" />
				<QPButton title={t('crypto.walletconnect.connections.paste')} icon="paste" variant="secondary" onPress={paste} loading={pasting} testID="wc-paste" />
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	list: { marginTop: 16, gap: 8 },
	row: { flexDirection: 'row', alignItems: 'center' },
	badge: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
	texts: { flex: 1, marginHorizontal: 12 },
	// Sin margen lateral propio: ya lo pone containerStyles.subContainer
	footer: { paddingTop: 12, gap: 8 },
})

export default WalletConnections
