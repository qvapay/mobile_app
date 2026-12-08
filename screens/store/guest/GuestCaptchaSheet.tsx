import { useCallback, useEffect, useState } from 'react'
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { WebView } from 'react-native-webview'
import type { ShouldStartLoadRequest, WebViewMessageEvent } from 'react-native-webview/lib/WebViewTypes'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../../theme/themeUtils'
import QPModalCard from '../../../ui/QPModalCard'
import QPButton from '../../../ui/particles/QPButton'
import QPLoader from '../../../ui/particles/QPLoader'
import { useModalGate } from '../../../ui/useModalGate'
import type { ModalGate } from '../../../ui/useModalGate'

import { CAPTCHA_TIMEOUT_MS, captchaNavigation, captchaUrl, parseCaptchaMessage } from './guestCaptcha'
import { guestLangOf } from './guestRules'

type Props = {
	open: boolean
	onToken: (token: string) => void
	onCancel: () => void
	/** Salida a la web si el captcha no carga en la app. */
	webUrl: string
}

/**
 * Comprobación anti-bots de la compra sin cuenta: la página `/captcha` de qpweb en un WebView
 * (Turnstile no corre en nativo), que devuelve el token por `postMessage`. Pasa por
 * `useModalGate`: el token suele llegar en menos de lo que dura el fundido de entrada, y en
 * iOS un `<Modal>` cerrado antes de presentarse bloquea todos los demás.
 */
const GuestCaptchaSheet = (props: Props) => {
	const gate = useModalGate(props.open)
	return gate.mounted ? <CaptchaCard key={gate.generation} gate={gate} {...props} /> : null
}

const CaptchaCard = ({ gate, onToken, onCancel, webUrl }: Props & { gate: ModalGate }) => {
	const { t, i18n } = useTranslation()
	const { theme } = useTheme()
	const containerStyles = useContainerStyles(theme)
	const textStyles = useTextStyles(theme)

	// Reintentar = otro WebView desde cero (Turnstile no se reinicia solo)
	const [attempt, setAttempt] = useState(0)
	const [loaded, setLoaded] = useState(false)
	const [failed, setFailed] = useState(false)
	const [done, setDone] = useState(false)

	// La página no avisa si el widget se cuelga o caduca: el reloj es nuestro
	useEffect(() => {
		if (failed || done) return undefined
		const timer = setTimeout(() => setFailed(true), CAPTCHA_TIMEOUT_MS)
		return () => clearTimeout(timer)
	}, [attempt, failed, done])

	const retry = () => { setLoaded(false); setFailed(false); setAttempt(a => a + 1) }

	const onMessage = useCallback(({ nativeEvent }: WebViewMessageEvent) => {
		const message = parseCaptchaMessage(nativeEvent.data, nativeEvent.url)
		if (!message) return
		if (message.type === 'token') { setDone(true); onToken(message.token) } else { setFailed(true) }
	}, [onToken])

	const onShouldStartLoadWithRequest = useCallback((request: ShouldStartLoadRequest) => {
		const decision = captchaNavigation(request)
		if (decision === 'external') Linking.openURL(request.url).catch(() => {})
		return decision === 'allow'
	}, [])

	const openWeb = () => { Linking.openURL(webUrl).catch(() => {}); onCancel() }

	return (
		<Modal visible={gate.visible} onShow={gate.onShow} onDismiss={gate.onDismiss} transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
			<Pressable style={[containerStyles.modalOverlay, { padding: theme.spacing.md }]} onPress={onCancel}>
				<QPModalCard style={[styles.card, { paddingHorizontal: theme.spacing.sm }]} testID="guest-captcha">
					{failed ? (
						<View style={[styles.failed, { paddingHorizontal: theme.spacing.md }]}>
							<Text style={[textStyles.h4, styles.centered, { color: theme.colors.primaryText }]}>{t('store.guest.captcha.timeout')}</Text>
							<QPButton title={t('store.guest.captcha.retry')} onPress={retry} testID="guest-captcha-retry" />
							<QPButton title={t('store.guest.captcha.openWeb')} onPress={openWeb} variant="secondary" testID="guest-captcha-web" />
						</View>
					) : (
						<View style={[styles.frame, { borderRadius: theme.borderRadius.card }]}>
							<WebView
								key={attempt}
								source={{ uri: captchaUrl({ dark: theme.isDark, lang: guestLangOf(i18n.language) }) }}
								style={[styles.flex, { backgroundColor: theme.colors.surface }]}
								onMessage={onMessage}
								onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
								onLoadEnd={() => setLoaded(true)}
								onError={() => setFailed(true)}
								onHttpError={({ nativeEvent }) => { if (nativeEvent.statusCode >= 400) setFailed(true) }}
								originWhitelist={['https://*', 'about:*']}
								javaScriptEnabled
								domStorageEnabled
								sharedCookiesEnabled={false}
								allowFileAccess={false}
								allowFileAccessFromFileURLs={false}
								allowUniversalAccessFromFileURLs={false}
								mixedContentMode="never"
								setSupportMultipleWindows={false}
								javaScriptCanOpenWindowsAutomatically={false}
								allowsLinkPreview={false}
								webviewDebuggingEnabled={__DEV__}
								scrollEnabled={false}
								bounces={false}
							/>
							{!loaded && (
								<View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.colors.surface }]} pointerEvents="none">
									<QPLoader />
									<Text style={[textStyles.caption, { color: theme.colors.secondaryText, marginTop: theme.spacing.sm }]}>{t('store.guest.captcha.body')}</Text>
								</View>
							)}
						</View>
					)}
					<View style={{ paddingHorizontal: theme.spacing.md }}>
						<QPButton title={t('common.actions.cancel')} onPress={onCancel} variant="ghost" size="md" testID="guest-captcha-cancel" />
					</View>
				</QPModalCard>
			</Pressable>
		</Modal>
	)
}

const styles = StyleSheet.create({
	centered: { textAlign: 'center' },
	flex: { flex: 1 },
	card: { gap: 8 },
	// La página trae su título, su texto y el widget de Turnstile (300 de ancho)
	frame: { height: 240, overflow: 'hidden' },
	center: { alignItems: 'center', justifyContent: 'center' },
	failed: { gap: 12, paddingVertical: 12 },
})

export default GuestCaptchaSheet
