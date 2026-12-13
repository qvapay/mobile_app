/**
 * Navegador de dApps: abre una app de cripto DENTRO de QvaPay y hace de wallet para ella.
 * La página encuentra `window.ethereum` y el anuncio EIP-6963 (`wallet/dapp/browser.ts`),
 * así que «Conectar» enseña QvaPay sin QR ni enlaces; lo que pida (ver la cuenta, firmar)
 * sale en la misma pantalla que las solicitudes de WalletConnect.
 *
 * - El dominio de la barra es SIEMPRE el de la página que está cargada, y es el que se le
 *   enseña al usuario al conectar y al firmar.
 * - Solo https. Un enlace a otra wallet que lleve un `wc:` se trata como «conectar por
 *   WalletConnect con esta»; cualquier otro esquema no se abre.
 * - La conexión de una página dura lo que esté abierta aquí: al salir de su dominio o
 *   cerrar el navegador se olvida.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BackHandler, Linking, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useIsFocused } from '@react-navigation/native'
import { WebView } from 'react-native-webview'
import type { WebViewMessageEvent, WebViewNavigation } from 'react-native-webview'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { toast } from 'sonner-native'

import { useTheme } from '../../../../theme/ThemeContext'
import { useTextStyles } from '../../../../theme/themeUtils'
import type { RootStackParamList } from '../../../../types/navigation'
import QPEmptyState from '../../../../ui/particles/QPEmptyState'
import QPIcon from '../../../../ui/particles/QPIcon'
import QPIconButton from '../../../../ui/particles/QPIconButton'
import { buildDelivery, buildProviderScript, originOfUrl, parseBrowserMessage, wcUriOfUrl } from '../../../../wallet/dapp/browser'
import { PROVIDER_ICON } from '../../../../wallet/dapp/providerIcon'
import { useEffectiveRegistry } from '../../../../wallet/registry/appRpcRouter'
import { hostOf, isDomainBlocked, policyOfRegistry } from '../../../../wallet/walletconnect/policy'
import { handleBrowserCall, leaveBrowserOrigin, type BrowserEmit } from './dappBrowserStore'
import { wcConnectErrorKey } from './WalletConnectHost'
import { connectWcUri } from './wcStore'

type Props = NativeStackScreenProps<RootStackParamList, 'DappBrowser'>

/** Testigo de la sesión: lo conoce solo el guion inyectado en el marco principal. */
const newToken = (): string => {
	const bytes = new Uint8Array(16)
	crypto.getRandomValues(bytes)
	return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

const DappBrowser = ({ navigation, route }: Props) => {
	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const insets = useSafeAreaInsets()
	const focused = useIsFocused()
	const registry = useEffectiveRegistry()
	const policy = useMemo(() => policyOfRegistry(registry), [registry])

	const startUrl = route.params.url
	const webViewRef = useRef<WebView<object>>(null)
	const token = useMemo(newToken, [])
	const script = useMemo(() => buildProviderScript(token, PROVIDER_ICON), [token])
	const [pageUrl, setPageUrl] = useState(startUrl)
	const [canGoBack, setCanGoBack] = useState(false)
	const [progress, setProgress] = useState(0)
	const [loadError, setLoadError] = useState(false)
	const [webViewKey, setWebViewKey] = useState(0)
	/** Origen de la página cargada: al cambiar, lo del anterior se olvida. */
	const originRef = useRef<string | null>(originOfUrl(startUrl))

	const host = hostOf(pageUrl)
	const startBlocked = !originOfUrl(startUrl) || isDomainBlocked(hostOf(startUrl), policy)

	const close = useCallback(() => navigation.goBack(), [navigation])

	const trackOrigin = useCallback((url: string) => {
		const next = originOfUrl(url)
		if (next === originRef.current) return
		if (originRef.current) leaveBrowserOrigin(originRef.current)
		originRef.current = next
	}, [])

	// Al cerrar: la página deja de estar conectada y lo que esperaba se rechaza
	useEffect(() => () => {
		if (originRef.current) leaveBrowserOrigin(originRef.current)
	}, [])

	// Atrás en Android: historial de la página y, sin él, cerrar. Solo con el navegador delante
	useEffect(() => {
		if (!focused) return
		const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
			if (canGoBack) webViewRef.current?.goBack()
			else close()
			return true
		})
		return () => subscription.remove()
	}, [focused, canGoBack, close])

	const deliver = useCallback((delivery: Parameters<typeof buildDelivery>[0]) => {
		webViewRef.current?.injectJavaScript(buildDelivery(delivery))
	}, [])

	const onMessage = useCallback((event: WebViewMessageEvent) => {
		const parsed = parseBrowserMessage(event.nativeEvent.data, token, event.nativeEvent.url)
		if (!parsed) return
		const { origin, call } = parsed
		trackOrigin(event.nativeEvent.url)
		// Un evento solo llega a la página si sigue en el origen que lo provocó
		const emit: BrowserEmit = (name, data) => { if (originRef.current === origin) deliver({ event: name, data }) }
		handleBrowserCall(origin, call, emit).then(answer => {
			if (originRef.current !== origin) return
			deliver('error' in answer ? { id: call.id, error: answer.error } : { id: call.id, result: answer.result })
		})
	}, [token, trackOrigin, deliver])

	const onNavigationStateChange = useCallback((state: WebViewNavigation) => {
		setCanGoBack(state.canGoBack)
		if (state.url) {
			setPageUrl(state.url)
			trackOrigin(state.url)
		}
	}, [trackOrigin])

	const onShouldStartLoadWithRequest = useCallback((request: { url: string, isTopFrame?: boolean }) => {
		const { url } = request
		// «Abrir en MetaMask/Trust…» dentro del navegador = conectar por WalletConnect con esta wallet
		// (su esquema propio, o su enlace universal `https://…/wc?uri=`)
		const wc = wcUriOfUrl(url)
		if (wc && (!/^https:/i.test(url) || /^https:\/\/[^/?#]+\/wc\/?\?/i.test(url))) {
			connectWcUri(wc).then(result => { if (result !== 'ok') toast.error(t(wcConnectErrorKey(result))) })
			return false
		}
		if (/^(about:blank|about:srcdoc)/i.test(url)) return true
		if (request.isTopFrame === false) return /^(https:|blob:|data:)/i.test(url)
		if (!originOfUrl(url)) return false
		if (isDomainBlocked(hostOf(url), policy)) {
			toast.error(t('crypto.apps.browser.blocked'))
			return false
		}
		return true
	}, [policy, t])

	const reload = () => {
		if (loadError) {
			setLoadError(false)
			setWebViewKey(key => key + 1)
		} else webViewRef.current?.reload()
	}

	return (
		<View style={[styles.flex, { backgroundColor: theme.colors.background, paddingTop: insets.top }]} testID="dapp-browser">
			<View style={styles.bar}>
				<QPIconButton icon="xmark" label={t('common.actions.close')} testID="dapp-browser-close" onPress={close} />
				{canGoBack && <QPIconButton icon="chevron-left" label={t('common.actions.back')} testID="dapp-browser-back" onPress={() => webViewRef.current?.goBack()} />}
				<View style={[styles.address, { backgroundColor: theme.colors.surface }]}>
					<QPIcon name="lock" size={12} color={theme.colors.tertiaryText} />
					<Text style={[textStyles.h6, styles.host, { color: theme.colors.primaryText }]} numberOfLines={1} ellipsizeMode="head" testID="dapp-browser-host">{host ?? t('crypto.apps.browser.noSite')}</Text>
				</View>
				<QPIconButton icon="refresh" label={t('crypto.apps.browser.reload')} testID="dapp-browser-reload" onPress={reload} />
				<QPIconButton icon="arrow-up-right-from-square" label={t('crypto.apps.browser.openOutside')} testID="dapp-browser-outside" onPress={() => { Linking.openURL(originOfUrl(pageUrl) ? pageUrl : startUrl).catch(() => {}) }} />
			</View>
			{progress > 0 && progress < 1 ? <View style={[styles.progress, { width: `${Math.round(progress * 100)}%`, backgroundColor: theme.colors.primary }]} /> : <View style={styles.progress} />}

			{startBlocked || loadError ? (
				<View style={styles.center}>
					<QPEmptyState icon="globe" title={t(startBlocked ? 'crypto.apps.browser.blocked' : 'crypto.apps.browser.loadFailed')} testID="dapp-browser-error" />
				</View>
			) : (
				<WebView
					key={webViewKey}
					ref={webViewRef}
					source={{ uri: startUrl }}
					style={[styles.flex, { backgroundColor: theme.colors.background }]}
					injectedJavaScriptBeforeContentLoaded={script}
					injectedJavaScriptBeforeContentLoadedForMainFrameOnly
					onMessage={onMessage}
					onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
					onNavigationStateChange={onNavigationStateChange}
					onLoadProgress={({ nativeEvent }) => setProgress(nativeEvent.progress)}
					onError={() => setLoadError(true)}
					// Todo pasa por `onShouldStartLoadWithRequest`: con una lista más corta, la librería
					// abriría por su cuenta en otra app lo que no encaje (`metamask://…`)
					originWhitelist={['*']}
					applicationNameForUserAgent="QvaPay"
					sharedCookiesEnabled={false}
					thirdPartyCookiesEnabled={false}
					allowFileAccess={false}
					allowFileAccessFromFileURLs={false}
					allowUniversalAccessFromFileURLs={false}
					mixedContentMode="never"
					setSupportMultipleWindows={false}
					javaScriptCanOpenWindowsAutomatically={false}
					allowsLinkPreview={false}
					allowsBackForwardNavigationGestures
					webviewDebuggingEnabled={__DEV__}
					allowsInlineMediaPlayback
					mediaPlaybackRequiresUserAction
					domStorageEnabled
				/>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	flex: { flex: 1 },
	bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
	address: { flex: 1, height: 40, borderRadius: 12, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12 },
	host: { flexShrink: 1 },
	progress: { height: 2 },
	center: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
})

export default DappBrowser
