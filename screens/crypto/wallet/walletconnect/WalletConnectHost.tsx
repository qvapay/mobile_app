/**
 * El anfitrión de WalletConnect: no pinta nada. Vive junto al navegador raíz y hace cuatro cosas:
 *
 * 1. Mantiene al día lo que el almacén necesita para decidir (registro, política, direcciones).
 * 2. Arranca el SDK al abrir la app SOLO si quedaron sesiones abiertas; lo apaga y lo vacía
 *    si la wallet desaparece o la función se apaga desde el registro.
 * 3. Recibe los enlaces `qvapay://wc` (React Navigation los ignora: ver `linking.ts`).
 * 4. Pone delante la pantalla de la solicitud cuando se puede (`present.ts`).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Linking } from 'react-native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'
import { useNavigation } from '@react-navigation/native'

import { useAppLock } from '../../../../lock/AppLockContext'
import { ROUTES } from '../../../../routes'
import { useAnyModalPresented } from '../../../../ui/modalPresence'
import { useWallet } from '../../../../wallet/WalletContext'
import { useEffectiveRegistry } from '../../../../wallet/registry/appRpcRouter'
import { hasWalletConnect, PROPOSAL_WAIT_MS } from '../../../../wallet/walletconnect/config'
import { parseWalletConnectLink } from '../../../../wallet/walletconnect/links'
import { policyOfRegistry } from '../../../../wallet/walletconnect/policy'
import { canPresent } from '../../../../wallet/walletconnect/present'
import { queueHead } from '../../../../wallet/walletconnect/queue'
import useWalletConnect from './useWalletConnect'
import { readWcMarkers } from './wcStorageBackend'
import { connectWcUri, dropBlockedWcSessions, dropOrphanWcSessions, ensureWcStarted, pauseWc, resumeWc, setWcContext, shutdownWc, switchWcWallet, type WcConnectResult } from './wcStore'

type Props = {
	/** El aviso de actualización está delante. */
	updatePrompt: boolean
}

/** Toast para lo que salió mal al emparejar. Compartido con Conexiones. */
export const wcConnectErrorKey = (result: Exclude<WcConnectResult, 'ok'>): string => {
	switch (result) {
		case 'expired': return 'crypto.walletconnect.errors.expired'
		case 'v1': return 'crypto.walletconnect.errors.v1'
		case 'unavailable': return 'crypto.walletconnect.errors.unavailable'
		case 'failed': return 'crypto.walletconnect.errors.pairFailed'
		default: return 'crypto.walletconnect.errors.invalid'
	}
}

const WalletConnectHost = ({ updatePrompt }: Props) => {
	// Fuera de toda pantalla: es el navegador del contenedor raíz
	const navigation = useNavigation()
	const { t } = useTranslation()
	const { hasWallet, isReady, recovery, addresses, wallets } = useWallet()
	const { isLocked, isCovered, isReady: lockReady } = useAppLock()
	const modal = useAnyModalPresented()
	const registry = useEffectiveRegistry()
	const { queue } = useWalletConnect()
	const [active, setActive] = useState(AppState.currentState === 'active')
	/** Sube con cada cambio de navegación: vuelve a evaluar si se puede presentar. */
	const [navTick, setNavTick] = useState(0)
	const notifiedRef = useRef<string | null>(null)

	const policy = policyOfRegistry(registry)
	const enabled = hasWalletConnect() && policy.enabled
	const usable = isReady && hasWallet && !!addresses
	const evm = addresses?.evm || null
	// Las de todo el teléfono. Con una wallet cuyas direcciones no se conocen no se da a nadie por ido
	const owners = wallets.some(wallet => !wallet.addresses) ? null : wallets.flatMap(wallet => wallet.addresses?.evm || [])
	const ownersKey = owners?.join(',') ?? null

	// 1. Contexto del almacén. Síncrono en el render a propósito: un evento del SDK que
	// llegue entre el render y un efecto leería el contexto anterior
	setWcContext({ registry, policy, addresses: { evm, sol: addresses?.sol || null, tron: addresses?.tron || null }, owners, usable: usable && enabled })

	// 2a. Arranque en frío: solo si quedaron sesiones
	useEffect(() => {
		if (!usable || !enabled) return
		let cancelled = false
		readWcMarkers().then(markers => {
			if (!cancelled && markers.hasSessions) ensureWcStarted()
		})
		return () => { cancelled = true }
	}, [usable, enabled, evm])

	// 2b. La wallet se fue o la función se apagó: fuera todo. En recuperación se conserva
	// (la wallet puede volver con la misma frase), pero nada se contesta
	const hadWalletRef = useRef(false)
	useEffect(() => {
		if (!isReady) return
		if (recovery) { pauseWc(); return }
		if (usable && enabled) { hadWalletRef.current = true; return }
		if (hadWalletRef.current || !enabled) {
			hadWalletRef.current = false
			shutdownWc()
		}
	}, [isReady, usable, enabled, recovery])

	// 2b'. Otra wallet en uso: lo que esperaba era de la anterior. Y si alguna se eliminó, sus
	// sesiones se cierran (las de las demás se conservan)
	const servedRef = useRef<string | null>(null)
	useEffect(() => {
		if (!usable) return
		const served = evm ?? 'none'
		if (servedRef.current && servedRef.current !== served) switchWcWallet()
		servedRef.current = served
	}, [usable, evm])
	useEffect(() => {
		if (usable && ownersKey) dropOrphanWcSessions()
	}, [usable, evm, ownersKey])

	// 2c. Dominios bloqueados desde el registro: sus sesiones se cierran
	const blockedKey = policy.blockedDomains.join(',')
	useEffect(() => {
		if (blockedKey) dropBlockedWcSessions()
	}, [blockedKey])

	// Al volver al frente: reabrir el transporte y releer lo pendiente
	useEffect(() => {
		const subscription = AppState.addEventListener('change', state => {
			setActive(state === 'active')
			if (state === 'active') resumeWc()
		})
		return () => subscription.remove()
	}, [])

	// 3. Enlaces
	const handleLink = useCallback(async (url: string | null | undefined) => {
		const link = parseWalletConnectLink(url)
		if (!link) return
		if (!enabled) { toast.error(t('crypto.walletconnect.errors.unavailable')); return }
		if (!usable) { toast.info(t('crypto.walletconnect.errors.noWallet')); return }
		if (link.kind === 'wake') { ensureWcStarted(); return }
		const result = await connectWcUri(link.uri)
		if (result !== 'ok') toast.error(t(wcConnectErrorKey(result)))
	}, [enabled, usable, t])

	// El enlace de arranque se trata UNA vez, cuando la wallet ya se sabe si existe
	const initialDoneRef = useRef(false)
	useEffect(() => {
		if (!isReady || initialDoneRef.current) return
		initialDoneRef.current = true
		Linking.getInitialURL().then(handleLink).catch(() => {})
	}, [isReady, handleLink])

	useEffect(() => {
		const subscription = Linking.addEventListener('url', ({ url }) => { handleLink(url) })
		return () => subscription.remove()
	}, [handleLink])

	// 4. Presentar la cabeza de la cola
	useEffect(() => navigation.addListener('state', () => setNavTick(tick => tick + 1)), [navigation])

	const head = queueHead(queue)
	const headKey = head?.key ?? null
	useEffect(() => {
		if (!headKey) { notifiedRef.current = null; return }
		const routes = navigation.getState()?.routes ?? []
		const verdict = canPresent({
			active, usable, locked: !lockReady || isLocked, covered: isCovered, modal, updatePrompt,
			rootRoute: routes[0]?.name, topRoute: routes[routes.length - 1]?.name,
		})
		if (verdict === 'present') navigation.navigate(ROUTES.WALLETCONNECT_PROMPT)
		else if (verdict === 'notify' && notifiedRef.current !== headKey) {
			// Un aviso por solicitud: al salir de la pantalla que no se interrumpe, se presenta sola
			notifiedRef.current = headKey
			toast.info(t('crypto.walletconnect.waiting'), { duration: PROPOSAL_WAIT_MS })
		}
	}, [headKey, active, usable, lockReady, isLocked, isCovered, modal, updatePrompt, navTick, navigation, t])

	return null
}

export default WalletConnectHost
