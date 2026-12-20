import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View, type TextInputInstance } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// Auth / settings / wallet
import { useAuth } from '../../../auth/AuthContext'
import { useSettings } from '../../../settings/SettingsContext'
import { useWallet } from '../../../wallet/WalletContext'
import { useEffectiveRegistry } from '../../../wallet/registry/appRpcRouter'
import { buildSwapForm, isInUnsupported, percentAmount, sanitizeAmountInput } from './swapModel'
import { estimateNativeReserve, maxSendableUnits, percentOfUnits, TRX_MAX_RESERVE_SUN } from './walletSendActions'
import { floatSafeUnits, parseAmountSafe } from './exchangeModel'
import { formatUnits } from '../../../wallet/chains/units'
import { buildSwapView } from './swapView'
import type { SwapSide } from './swapView'
import { assetIdOf, directionFor, flip, isBalance, railAmountUsd, routeFor } from './swapRouting'
import { formatUsd } from './walletFormat'
import type { SwapSideRef } from './swapRouting'
import useSwapPairs from './useSwapPairs'
import useSwapFlow from './useSwapFlow'
import { usePriceMap, useTronChainParamsQuery, useTronForeignControl, useTronResourcesQuery, useWalletAssets } from './walletQueries'
import { tronSendCost } from './sourceSendCost'
import useCoins from '../../../hooks/useCoins'
import { addressForKind, assetPrice, findAssetForCoin } from '../../../wallet/assets'

// Intercambio cripto↔cripto
import { buildExchangeView } from './exchangeView'
import useExchangeFlow from './useExchangeFlow'
import type { ApiError } from '../../../api/unwrap'
import { useExchangeCatalogQuery } from './exchangeQueries'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPKeyboardAvoidingView from '../../../ui/QPKeyboardAvoidingView'
import PinConfirmStep from '../../transaction/PinConfirmStep'
import WalletAuthModal from './components/WalletAuthModal'
import QPAmountCard from '../../../ui/QPAmountCard'
import QPAssetSheet from '../../../ui/QPAssetSheet'
import type { QPAssetOption } from '../../../ui/QPAssetSheet'
import SwapDetails from './components/swap/SwapDetails'
import QPFlipButton, { FLIP_BUTTON_SIZE } from '../../../ui/particles/QPFlipButton'
import SwapNotices from './components/swap/SwapNotices'
import SwapReviewSheet from './components/swap/SwapReviewSheet'
import SwapRouteRow from './components/swap/SwapRouteRow'
import SwapRoutesSheet from './components/swap/SwapRoutesSheet'
import TronControlWarning from './components/TronControlWarning'
import useCipGate from '../../../hooks/useCipGate'
import CipRequiredNotice from '../../../ui/CipRequiredNotice'

// Navigation
import { ROUTES } from '../../../routes'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../../types/navigation'
import type { AssetView } from '../../../wallet/assets'
import type { Coin, ExchangeOrder, ExchangeRoute, Swap } from '../../../types/domain'

type Props = NativeStackScreenProps<RootStackParamList, 'WalletSwap'>

export { SWAP_PAIRS_KEY } from './useSwapPairs'
const PERCENT_CHIPS = [25, 50, 100] as const
const BALANCE_SIDE: SwapSideRef = { kind: 'balance' }

/**
 * UNA pantalla de intercambio para dos motores.
 *
 * El usuario elige qué entrega y qué quiere recibir; cada lado puede ser el saldo QvaPay o
 * cualquier activo de la wallet. De esa combinación se deriva el motor (`swapRouting.ts`),
 * que el usuario no ve:
 *
 *   saldo ↔ QUSD          → motor custodial, con PIN de cuenta (`useSwapFlow`)
 *   activo ↔ activo       → agregador de proveedores, modelo de dirección de depósito
 *                           (`useExchangeFlow`): el envío posterior es un envío NORMAL de la
 *                           wallet, con la verificación de firma intacta
 *   saldo ↔ otro activo   → no soportado, y el selector dice por qué
 *
 * Las dos ramas pintan los MISMOS componentes (`QPAmountCard`, `SwapDetails`,
 * `SwapNotices`, `SwapReviewSheet`) alimentados por su propio modelo de vista, así que la
 * pantalla sigue siendo cableado: `swapModel`/`swapView` para el motor custodial y
 * `exchangeModel`/`exchangeView` para el agregador.
 */
const WalletSwap = ({ navigation, route }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const { user, isAuthenticated } = useAuth()
	const { addresses } = useWallet()
	const { getSetting } = useSettings()
	const showBalance = getSetting('privacy', 'showBalance', true) as boolean
	const amountRef = useRef<TextInputInstance>(null)

	const [amountText, setAmountText] = useState('')
	const [sheet, setSheet] = useState<'pay' | 'receive' | null>(null)
	const [routesOpen, setRoutesOpen] = useState(false)

	const { query: pairs, enabledPairs, pair, asset, assetFor, setPairId, registered, walletReady, limitAvailable } = useSwapPairs()
	const { all } = useWalletAssets()
	const prices = usePriceMap()
	const catalog = useExchangeCatalogQuery()

	// assetIds que el BACKEND publica como pares custodiales; de ahí sale el enrutado
	const pairAssetIds = useMemo(
		() => enabledPairs.map(p => assetFor(p)?.id).filter((id): id is string => !!id),
		[enabledPairs, assetFor],
	)

	// Rieles propios de QvaPay: el catálogo de monedas ya cubre casi toda la wallet en los dos
	// sentidos, así que saldo ↔ activo no tiene por qué morir en un "solo QUSD". Es NUESTRO
	// riel: comisión nuestra y sin ventana de custodia ajena, al contrario que el agregador.
	const { coins: coinsOut } = useCoins('out')
	const { coins: coinsIn } = useCoins('in')
	const railOutCoin = useRailMap(coinsOut, all)
	const railInCoin = useRailMap(coinsIn, all)
	const railOut = useMemo(() => Object.keys(railOutCoin), [railOutCoin])
	const railIn = useMemo(() => Object.keys(railInCoin), [railInCoin])

	// Selección inicial: el sentido que pidió quien navegó hasta aquí, contra el par por defecto.
	//
	// Solo rellena los HUECOS (`prev ?? …`). El par tarda en llegar —depende de `GET /swap/pairs`
	// y del catálogo de activos—, así que este efecto corre DESPUÉS de que la pantalla ya sea
	// usable: con un `setPay` a secas, elegir un activo antes de que cargara el par lo borraba
	// y devolvía el lado de arriba a "Saldo QvaPay".
	const [pay, setPay] = useState<SwapSideRef | null>(null)
	const [receive, setReceive] = useState<SwapSideRef | null>(null)
	const incomingAssetId = route.params?.assetId
	useEffect(() => {
		// Llegando desde la pantalla de un activo, ese activo ES lo que se entrega y el saldo
		// el destino por defecto: es lo que se quiere el 90% de las veces, y cambiarlo cuesta
		// un toque. Sin esto, tocar "Intercambiar" en USDT-TRON aterrizaba en saldo → QUSD.
		//
		// Sin sesión no hay saldo QvaPay: solo wallet ↔ wallet, y el destino lo elige el usuario
		if (incomingAssetId) {
			setPay(prev => prev ?? { kind: 'asset', id: incomingAssetId })
			if (isAuthenticated) { setReceive(prev => prev ?? BALANCE_SIDE) }
			return
		}
		if (!asset || !isAuthenticated) { return }
		const wallet: SwapSideRef = { kind: 'asset', id: asset.id }
		const out = (route.params?.direction ?? 'out') === 'out'
		setPay(prev => prev ?? (out ? BALANCE_SIDE : wallet))
		setReceive(prev => prev ?? (out ? wallet : BALANCE_SIDE))
	}, [asset, incomingAssetId, route.params?.direction, isAuthenticated])

	const routed = routeFor({ pay, receive, pairAssetIds, railOut, railIn })
	const isExchange = routed.mode === 'exchange'

	// El motor custodial trabaja sobre un par; mantener `pairId` en sintonía con el lado que
	// sea activo de wallet es lo que deja `useSwapPairs` intacto bajo el selector nuevo.
	const custodialAssetId = isBalance(pay) ? assetIdOf(receive) : assetIdOf(pay)
	useEffect(() => {
		if (isExchange || !custodialAssetId) { return }
		const match = enabledPairs.find(p => assetFor(p)?.id === custodialAssetId)
		if (match && match.id !== pair?.id) { setPairId(match.id) }
	}, [isExchange, custodialAssetId, enabledPairs, assetFor, pair?.id, setPairId])

	const findAsset = useCallback((side: SwapSideRef | null): AssetView | null =>
		(side?.kind === 'asset' ? all.find(a => a.id === side.id) ?? null : null), [all])

	const payAsset = findAsset(pay)
	const receiveAsset = findAsset(receive)

	const onFlip = useCallback(() => {
		setPay(prev => { const [, nextPay] = flip(receive, prev); return nextPay })
		setReceive(prev => { const [nextReceive] = flip(prev, pay); return nextReceive })
		setAmountText('')
	}, [pay, receive])

	// ── Motor custodial (saldo ↔ QUSD) ──────────────────────────────────────
	const direction = directionFor(routed.mode) ?? 'out'
	const custodial = Number(user?.balance || 0)
	const form = buildSwapForm({
		direction, amountText, pair, walletReady, limitAvailable,
		payBalance: direction === 'out' ? custodial : Number(asset?.amount ?? 0),
		loading: pairs.isLoading,
	})

	const onSwapCreated = useCallback((swap: Swap) => {
		navigation.replace(ROUTES.WALLET_SWAP_STATUS, { uuid: swap.uuid })
	}, [navigation])

	const inUnsupported = isInUnsupported(direction, pair)
	// Saldo → wallet es una salida de valor de la cuenta: exige la ficha CIP completa (403 CIP_REQUIRED).
	// Solo ese sentido y solo con sesión: nada de la cuenta decide en el resto de la wallet
	const cipGate = useCipGate('swap_out', { enabled: isAuthenticated && routed.mode === 'qusd-out' })
	const swapFlow = useSwapFlow({ direction, form, pair, asset, registered, inUnsupported, onCreated: onSwapCreated, onCipRejected: cipGate.handleRejection })

	// ── Agregador (activo ↔ activo) ─────────────────────────────────────────
	const balances = useMemo(
		() => Object.fromEntries(all.filter(a => a.hasBalance).map(a => [a.id, a.amount])),
		[all],
	)
	/**
	 * El 503 del catálogo —y SOLO el 503— significa que el producto está apagado, por
	 * interruptor o porque no hay proveedor. Cualquier otro fallo (red, 401, límite de tasa)
	 * es pasajero y no debe bloquear nada: tratarlos todos igual convertía un tropiezo de una
	 * petición en un "Swap no disponible" pegado, con la cotización apagada de paso.
	 */
	const unsupportedReason = useMemo(() => {
		if ((catalog.error as ApiError | null)?.status === 503) { return t('crypto.wallet.swap.disabled') }
		const unsupported = catalog.data?.unsupported ?? {}
		return unsupported[payAsset?.id ?? ''] ?? unsupported[receiveAsset?.id ?? ''] ?? null
	}, [catalog.error, catalog.data, payAsset?.id, receiveAsset?.id, t])

	const onExchangeOpened = useCallback((order: ExchangeOrder) => {
		navigation.replace(ROUTES.WALLET_EXCHANGE_STATUS, { uuid: order.uuid })
	}, [navigation])

	const onOnchainRoute = useCallback((selected: ExchangeRoute, amount: number) => {
		if (!payAsset || !receiveAsset || !selected.quote_id) { return }
		navigation.navigate(ROUTES.WALLET_ONCHAIN_SWAP, {
			quoteId: selected.quote_id,
			fromAssetId: payAsset.id,
			toAssetId: receiveAsset.id,
			amount,
			expectedOut: selected.amount_out,
			providerLabel: selected.provider_label || selected.provider,
			serviceFeeBps: selected.service_fee_bps,
		})
	}, [navigation, payAsset, receiveAsset])

	const exchangeFlow = useExchangeFlow({
		from: isExchange ? payAsset : null,
		to: isExchange ? receiveAsset : null,
		amountText, addresses, balances, unsupportedReason,
		onOpened: onExchangeOpened,
		onOnchainRoute,
	})

	// Coste del envío al depósito (ruta custodial desde TRON): en las on-chain el envío ES el
	// swap y su coste se ve al firmar
	const tronSource = isExchange && payAsset?.kind === 'tron' && exchangeFlow.selectedRoute?.custody === 'custodial'
	const tronResources = useTronResourcesQuery(tronSource ? addresses?.tron : null)
	const tronParams = useTronChainParamsQuery(tronSource)
	const sendCost = tronSource
		? tronSendCost({ isToken: payAsset.contract !== null, resources: tronResources.data, params: tronParams.data })
		: null

	// ── Vista, según el motor ───────────────────────────────────────────────
	const exchangeView = buildExchangeView({
		t, from: payAsset, to: receiveAsset, amountText,
		check: exchangeFlow.check,
		quote: exchangeFlow.quote,
		advice: exchangeFlow.advice,
		minAmount: exchangeFlow.minAmount,
		cheaper: exchangeFlow.cheaper,
		unsupportedReason,
		quoteError: exchangeFlow.quoteError,
		showBalance,
		quoting: exchangeFlow.quoting,
		busy: exchangeFlow.busy,
		loading: catalog.isLoading,
		pickFrom: () => setSheet('pay'),
		pickTo: () => setSheet('receive'),
		routes: exchangeFlow.routes,
		selectedProvider: exchangeFlow.selectedRoute?.provider ?? null,
		sendCost,
	})

	const swapView = buildSwapView({
		t, direction, form, pair, asset, registered, limitAvailable, custodial, showBalance,
		busy: swapFlow.busy,
		// Se conserva por compatibilidad con la vista; los pulsadores reales los pone
		// `withPickers`, porque aquí los DOS lados se eligen
		pickAsset: () => setSheet('pay'),
		retrying: swapFlow.retrying,
		inError: swapFlow.inError,
		pairsLoaded: pairs.isSuccess,
		pairsFailed: pairs.isError && !pairs.data,
	})

	// ── Rieles propios: el intercambio no ocurre aquí, se entrega al flujo que ya existe ──
	const isRail = routed.mode === 'withdraw' || routed.mode === 'deposit'
	const railAsset = routed.mode === 'withdraw' ? receiveAsset : payAsset
	const railCoin = railAsset ? (routed.mode === 'withdraw' ? railOutCoin[railAsset.id] : railInCoin[railAsset.id]) : null

	const railAmount = useMemo(() => railAmountUsd({
		typed: Number(amountText),
		mode: routed.mode,
		price: payAsset ? assetPrice(payAsset, prices) : null,
	}), [amountText, routed.mode, payAsset, prices])

	const goToRail = useCallback(() => {
		if (!railCoin || !railAsset) { return }
		if (routed.mode === 'withdraw') {
			// El destino se prellena con la wallet del propio usuario: es exactamente lo que
			// pidió al elegir ese activo, y evita que copie una dirección a mano
			navigation.navigate(ROUTES.WITHDRAW, {
				preselectedCoin: railCoin.tick,
				...(addresses ? { prefillAddress: addressForKind(addresses, railAsset.kind) } : {}),
				...(railAmount ? { amount: railAmount } : {}),
			})
			return
		}
		navigation.navigate(ROUTES.ADD, {
			preselectedCoin: railCoin.tick,
			...(railAmount ? { amount: railAmount } : {}),
		})
	}, [navigation, railCoin, railAsset, routed.mode, addresses, railAmount])

	/**
	 * Vista que pinta LO QUE EL USUARIO ELIGIÓ, sin motor detrás.
	 *
	 * La usan el riel y las combinaciones imposibles. Es necesaria porque `swapView` habla
	 * siempre del par QUSD: dejar que pintara una selección que no es suya hacía que elegir,
	 * por ejemplo, BNB devolviera la tarjeta de arriba a "Saldo QvaPay" — la pantalla ignoraba
	 * la elección en vez de reflejarla.
	 *
	 * Sin importe estimado a propósito: en el riel la comisión y el mínimo los calcula la
	 * pantalla de retiro/depósito, y adelantar aquí un número que luego no cuadre es peor que
	 * no enseñar ninguno.
	 */
	const selectionView = useMemo(() => {
		const sideOf = (side: SwapSideRef | null, view: AssetView | null): SwapSide => (
			isBalance(side)
				? { symbol: 'USD', icon: { kind: 'balance' }, balance: showBalance ? formatUsd(custodial) : '••••' }
				: { symbol: view?.symbol ?? '—', icon: { kind: 'wallet', logoTick: view?.logoTick ?? '', networkTick: view?.networkTick ?? null }, balance: view ? (showBalance ? view.amountLabel : '••••') : '' }
		)
		return {
			pay: sideOf(pay, payAsset),
			receive: sideOf(receive, receiveAsset),
			receiveAmount: '',
			receiveHint: '',
			rate: '',
			rows: [],
			// El aviso explica el camino solo cuando hay uno; una combinación imposible ya lo
			// dice en el botón, y repetirlo abajo sería regañar dos veces
			notices: routed.mode === 'withdraw' || routed.mode === 'deposit'
				? [{
					key: 'rail',
					icon: 'wallet' as const,
					tone: 'primary' as const,
					text: t(routed.mode === 'withdraw' ? 'crypto.wallet.exchange.viaWithdraw' : 'crypto.wallet.exchange.viaDeposit'),
				}]
				: [],
		}
	}, [t, pay, receive, payAsset, receiveAsset, showBalance, custodial, routed.mode])

	// Una combinación imposible se dice AQUÍ, con su motivo, y deshabilita el botón: es mejor
	// que enseñar una cotización que fallaría al confirmar.
	// Sin sesión no hay par por defecto: hasta elegir los dos lados no hay nada que cotizar
	const choosing = !isAuthenticated && (!pay || !receive)
	const blocked = routed.mode === 'unsupported' && !!routed.reasonKey && !!pay && !!receive
	// Cuenta TRON con dueño ajeno en CUALQUIER lado: pagar desde ella no se puede firmar, y
	// recibir en ella (swap, o retiro del saldo QvaPay por el riel) es regalárselo a quien la controla
	const tronControllers = useTronForeignControl()
	const tronBlocked = !!tronControllers && [payAsset, receiveAsset].some(side => side?.kind === 'tron')
	/**
	 * Cada tarjeta abre SU propio selector.
	 *
	 * El motor QUSD venía de una pantalla donde solo se elegía un lado (el otro era siempre el
	 * saldo), así que dejaba la tarjeta del saldo sin pulsador y mandaba las dos al mismo sitio.
	 * Aquí los dos lados se eligen, y tocar arriba tiene que abrir arriba.
	 */
	const withPickers = useCallback(<V extends { pay: SwapSide, receive: SwapSide }>(v: V): V => ({
		...v,
		pay: { ...v.pay, onPress: () => setSheet('pay') },
		receive: { ...v.receive, onPress: () => setSheet('receive') },
	}), [])

	// `view` alimenta solo las tarjetas de arriba. El CTA y la hoja de revisión salen del
	// MOTOR: en el riel esa hoja no se abre nunca, porque la confirmación vive en la pantalla
	// de retiro/depósito a la que se navega.
	// Solo los dos modos QUSD tienen derecho a pintar `swapView`; lo demás refleja la selección
	const isQusd = routed.mode === 'qusd-out' || routed.mode === 'qusd-in'
	const view = withPickers(isQusd ? swapView : isExchange ? exchangeView : selectionView)
	const engineView = isExchange ? exchangeView : swapView
	const busy = isExchange ? exchangeFlow.busy : swapFlow.busy
	const ctaEnabled = !tronBlocked && !cipGate.blocking && (isRail ? !!railCoin : !blocked && engineView.ctaEnabled)
	const ctaLabel = tronBlocked ? t('crypto.wallet.tronControl.blocked')
		: choosing ? t('crypto.wallet.swap.cta.choose')
		: blocked ? t(routed.reasonKey!)
		: isRail ? t(routed.mode === 'withdraw' ? 'crypto.wallet.exchange.ctaWithdraw' : 'crypto.wallet.exchange.ctaDeposit')
			: engineView.ctaLabel

	const onCta = isRail ? goToRail : isExchange ? exchangeFlow.openReview : swapFlow.onCta
	const reviewOpen = !isRail && (isExchange ? exchangeFlow.review : swapFlow.review)
	const closeReview = isExchange ? exchangeFlow.closeReview : swapFlow.closeReview
	const onConfirm = isExchange ? exchangeFlow.confirm : swapFlow.onConfirm
	// Intercambio: Confirmar espera a que la cotización sea la del importe tecleado
	const confirmDisabled = isExchange ? exchangeFlow.busy || !exchangeFlow.ready : swapFlow.confirmDisabled

	/**
	 * El máximo movible, según de dónde salga el dinero.
	 *
	 * En los modos QUSD manda `form.max`, que ya cruza saldo, topes del par y cupo del día;
	 * en el retiro, el saldo QvaPay; en lo demás, el saldo del activo que paga.
	 */
	const maxAmount = useMemo(() => {
		if (isQusd) { return form.max }
		if (routed.mode === 'withdraw') { return custodial }
		return Number(payAsset?.amount ?? 0)
	}, [isQusd, form.max, routed.mode, custodial, payAsset?.amount])

	/**
	 * MÁX en un nativo NO es el saldo entero: es lo más que se puede enviar de verdad, con
	 * la reserva de gas que exige su cadena descontada — la misma cuenta que hace la
	 * pantalla de enviar. Esconder el botón, que es lo que hacía antes, era la salida
	 * perezosa: el usuario lo echa de menos y no entiende por qué falta.
	 */
	const nativeReserve = useNativeReserve(payAsset, isQusd, addresses?.btc ?? null)

	/**
	 * Decimales que admite el campo. Los modos con saldo QvaPay son dólares; cuando paga un
	 * activo de la wallet manda el activo, o el campo se comería lo tecleado: 0.00123456 BTC
	 * quedaba en 0.00 y no había forma de escribir un importe real.
	 */
	const amountDecimals = isQusd || routed.mode === 'withdraw' ? 2 : payAsset?.decimals ?? 2

	const chips = useMemo(() => {
		if (!(maxAmount > 0)) { return undefined }
		/**
		 * Los porcentajes se calculan en UNIDADES MÍNIMAS cuando paga un activo de la wallet.
		 * El helper de dólares redondea a dos decimales, y eso aquí no es un detalle de
		 * formato: "MÁX" sobre 5,436789 USDC escribía 5,44 —más de lo que hay— y la pantalla
		 * se quedaba muda porque el importe no pasaba la validación de saldo.
		 */
		const pct = (p: number) => {
			if (!payAsset || isQusd || routed.mode === 'withdraw') { return percentAmount(maxAmount, p) }
			const isNative = payAsset.contract === null
			const balance = parseAmountSafe(payAsset.amount, payAsset.decimals)
			// En el nativo el techo no es el saldo: hay que dejar la reserva de gas de su cadena
			// `exact`: lo que se cotiza es lo que hay que depositar tal cual. En Bitcoin MÁX no es
			// «todo» (la comisión saldría de lo enviado y llegaría menos de lo acordado)
			const ceiling = isNative
				? maxSendableUnits({ balance, isNative: true, kind: payAsset.kind, reserve: nativeReserve, exact: true })
				: balance
			// Y con las cifras que sobreviven al viaje como número: con más, MÁX pedía de más
			const units = floatSafeUnits(percentOfUnits(ceiling, p), payAsset.decimals)
			return units > 0n ? formatUnits(units, payAsset.decimals) : ''
		}
		return PERCENT_CHIPS.map(p => ({
			key: String(p),
			label: p === 100 ? t('crypto.wallet.swap.max') : `${p}%`,
			onPress: () => setAmountText(pct(p)),
		}))
	}, [maxAmount, payAsset, isQusd, routed.mode, nativeReserve, t])

	const sheetOptions = useSideOptions({ t, all, enabledPairs, assetFor, catalog: catalog.data, showBalance, custodial, withBalance: isAuthenticated, side: sheet, other: sheet === 'pay' ? receive : pay, railOut, railIn })

	const onPickSide = useCallback((id: string) => {
		const next: SwapSideRef = id === 'balance' ? BALANCE_SIDE : { kind: 'asset', id }
		if (sheet === 'pay') { setPay(next) } else { setReceive(next) }
		setAmountText('')
	}, [sheet])

	const { out } = swapFlow

	return (
		<QPKeyboardAvoidingView style={containerStyles.subContainer}>
			<ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

				<View>
					<QPAmountCard
						ref={amountRef}
						label={t('crypto.wallet.swap.pay')}
						token={view.pay}
						amount={amountText}
						onChangeAmount={(text) => setAmountText(sanitizeAmountInput(text, amountDecimals))}
						placeholder="0.00"
						fiatLabel={isExchange ? '' : swapView.payFiat}
						balanceLabel={view.pay.balance}
						chips={chips}
						disabled={busy}
						accessibilityLabel={t('crypto.wallet.swap.pay')}
					/>
					{/* En flujo con márgenes negativos: monta sobre la junta de las dos tarjetas sin medirlas */}
					<View style={styles.flipWrap} pointerEvents="box-none">
						<QPFlipButton onPress={onFlip} loading={isExchange && exchangeFlow.quoting} disabled={busy} accessibilityLabel={t('crypto.wallet.swap.flip')} />
					</View>
					<QPAmountCard
						label={t('crypto.wallet.swap.receive')}
						hint={view.receiveHint}
						token={view.receive}
						amount={view.receiveAmount}
						loading={isExchange && exchangeFlow.quoting}
						placeholder="0.00"
						fiatLabel={isExchange ? '' : swapView.receiveFiat}
						balanceLabel={view.receive.balance}
					/>
				</View>

				{/* Qué proveedor hace el cambio, a la vista y elegible: varios compiten por él */}
				{isExchange && !!exchangeView.route && (
					<SwapRouteRow route={exchangeView.route} onPress={() => setRoutesOpen(true)} />
				)}

				{!choosing && <SwapDetails rate={view.rate} badge={isExchange ? undefined : swapView.badge} rows={view.rows} />}

				<SwapNotices notices={view.notices} />

				{tronBlocked && <TronControlWarning controllers={tronControllers} />}

				<CipRequiredNotice requirement={cipGate.requirement} action="swap_out" onPress={cipGate.openCip} style={styles.cipNotice} />

			</ScrollView>

			{/* Fuera del scroll: siempre abajo y sube con el teclado */}
			<View style={styles.footer}>
				<QPButton title={ctaLabel} onPress={onCta} disabled={!ctaEnabled} loading={busy || (isExchange ? catalog.isLoading : pairs.isLoading)} />
			</View>

			<QPAssetSheet
				visible={sheet !== null}
				title={t(sheet === 'pay' ? 'crypto.wallet.exchange.pickPay' : 'crypto.wallet.exchange.pickReceive')}
				selectedId={(sheet === 'pay' ? pay : receive)?.kind === 'asset' ? assetIdOf(sheet === 'pay' ? pay : receive) : 'balance'}
				onSelect={onPickSide}
				onClose={() => setSheet(null)}
				options={sheetOptions}
			/>

			<SwapRoutesSheet
				visible={isExchange && routesOpen}
				items={exchangeView.routeItems}
				onSelect={exchangeFlow.selectRoute}
				onClose={() => setRoutesOpen(false)}
			/>

			<SwapReviewSheet
				visible={reviewOpen}
				title={t('crypto.wallet.swap.reviewTitle')}
				from={engineView.reviewFrom}
				to={engineView.reviewTo}
				rate={engineView.rate}
				badge={isExchange ? undefined : swapView.badge}
				rows={engineView.rows}
				notice={engineView.reviewNotice}
				confirmLabel={engineView.confirmLabel}
				onConfirm={onConfirm}
				confirmDisabled={confirmDisabled}
				busy={busy}
				onClose={closeReview}
			>
				{!isExchange && swapFlow.showPinStep && (
					<PinConfirmStep
						pin={out.pin}
						onChangePin={out.setPin}
						codeLength={out.codeLength}
						twoFactorMethod={out.twoFactorMethod}
						hasOTP={out.hasOTP}
						sendingPin={out.sendingPin}
						onMethodToggle={out.handleMethodToggle}
						onRequestPin={out.handleRequestPin}
						codeInputRef={out.codeInputRef}
						theme={theme}
						textStyles={textStyles}
						containerStyles={containerStyles}
					/>
				)}
			</SwapReviewSheet>

			<WalletAuthModal
				visible={swapFlow.authVisible}
				subtitle={swapView.authSubtitle}
				onClose={swapFlow.closeAuth}
				onAuthorized={swapFlow.onAuthorized}
			/>
		</QPKeyboardAvoidingView>
	)
}

/**
 * La reserva de gas del nativo que entrega, pedida a su nodo.
 *
 * Solo hace falta para el chip de MÁX, así que se pide cuando de verdad hay un nativo en el
 * lado que paga: un token no reserva nada y el saldo QvaPay tampoco. Mientras llega vale 0,
 * y entonces MÁX ofrece el saldo entero — lo mismo que ofrecía la pantalla de enviar antes
 * de que su reserva cargara.
 */
const useNativeReserve = (asset: AssetView | null, skip: boolean, btcAddress: string | null): bigint => {

	const registry = useEffectiveRegistry()
	const [reserve, setReserve] = useState(0n)
	const isNative = !!asset && asset.contract === null && !skip

	useEffect(() => {
		if (!isNative || !asset) { setReserve(0n); return }
		if (asset.kind === 'tron') { setReserve(TRX_MAX_RESERVE_SUN); return }
		let cancelled = false
		const chain = registry.chains[asset.chainKey]
		if (!chain) { return }
		// Bitcoin: la comisión de gastar sus UTXOs. Aquí lo que se cotiza se deposita por el
		// importe exacto, así que MÁX tiene que dejarla fuera. `swap`: lo que sale puede ser un
		// swap firmado desde la wallet, que gasta mucho más gas que un envío
		estimateNativeReserve(chain, asset.chainKey, asset.kind === 'btc' ? btcAddress : null, 'swap')
			.then(value => { if (!cancelled) { setReserve(value) } })
			// Sin reserva conocida, MÁX ofrece el saldo entero y el envío avisará: es lo
			// mismo que hace la pantalla de enviar, y mejor que quedarse sin botón
			.catch(() => { if (!cancelled) { setReserve(0n) } })
		return () => { cancelled = true }
	}, [isNative, asset, registry, btcAddress])

	return reserve
}

/**
 * assetId → moneda del catálogo que lo mueve por el riel de QvaPay.
 *
 * El puente lo hace `findAssetForCoin` (red + símbolo), que ya existía para prellenar
 * retiros hacia la wallet. Se invierte aquí para poder preguntar en el otro sentido: dado un
 * activo, ¿qué moneda lo saca o lo mete?
 */
const useRailMap = (coins: Coin[], catalog: AssetView[]): Record<string, Coin> => useMemo(() => {
	const map: Record<string, Coin> = {}
	for (const coin of coins) {
		const asset = findAssetForCoin(catalog, coin)
		// La primera gana: el catálogo puede traer varias monedas para el mismo activo
		if (asset && !map[asset.id]) { map[asset.id] = coin }
	}
	return map
}, [coins, catalog])

/**
 * Opciones del selector de un lado: el saldo QvaPay más todos los activos de la wallet.
 *
 * Lo que NO se puede elegir se pinta apagado CON SU MOTIVO en vez de desaparecer: un activo
 * que falta sin explicación se lee como un fallo de la app, y el motivo real —el proveedor
 * no lista ese token en esa red, o desde el saldo solo se va a QUSD— es información útil.
 */
const useSideOptions = ({ t, all, enabledPairs, assetFor, catalog, showBalance, custodial, withBalance, side, other, railOut, railIn }: {
	t: (key: string, params?: Record<string, unknown>) => string
	all: AssetView[]
	enabledPairs: ReturnType<typeof useSwapPairs>['enabledPairs']
	assetFor: ReturnType<typeof useSwapPairs>['assetFor']
	catalog: { supported: string[], unsupported: Record<string, string> } | null | undefined
	showBalance: boolean
	/** Saldo QvaPay en USD, para que su fila también diga cuánto hay. */
	custodial: number
	/** Hay sesión: el saldo QvaPay es elegible. Sin ella, solo activos de la wallet. */
	withBalance: boolean
	side: 'pay' | 'receive' | null
	other: SwapSideRef | null
	/** assetIds con riel de retiro y de depósito: abren las combinaciones con el saldo. */
	railOut: string[]
	railIn: string[]
}): QPAssetOption[] => useMemo(() => {
	if (!side) { return [] }

	const pairIds = new Set(enabledPairs.map(p => assetFor(p)?.id).filter(Boolean))
	const otherIsBalance = isBalance(other)
	const otherAssetId = assetIdOf(other)
	const supported = catalog?.supported ?? []
	const unsupported = catalog?.unsupported ?? {}

	const balanceOption: QPAssetOption = {
		id: 'balance',
		title: 'USD',
		subtitle: t('crypto.wallet.swap.balanceQvaPay'),
		logoTick: null,
		networkTick: null,
		value: showBalance ? formatUsd(custodial) : '••••',
		// El saldo contra el saldo no es nada. Contra un activo, vale si hay par publicado o
		// riel: el sentido importa, porque el otro activo estaría PAGANDO y eso es un depósito.
		disabledReason: otherIsBalance
			? t('crypto.wallet.exchange.sameSide')
			: otherAssetId && !pairIds.has(otherAssetId) && !(side === 'receive' ? railIn : railOut).includes(otherAssetId)
				? t(side === 'receive' ? 'crypto.wallet.exchange.noRailIn' : 'crypto.wallet.exchange.noRailOut')
				: null,
	}

	const assetOptions: QPAssetOption[] = all.map(asset => ({
		id: asset.id,
		title: asset.symbol,
		subtitle: asset.chainName,
		logoTick: asset.logoTick,
		networkTick: asset.networkTick,
		value: showBalance ? asset.amountLabel : '••••',
		// Lo que vale ese saldo: es el dato que faltaba para poder decidir
		valueCaption: showBalance && asset.usd !== null ? formatUsd(asset.usd) : undefined,
		keywords: `${asset.chainKey} ${asset.chainName}`,
		disabledReason: asset.id === otherAssetId
			? t('crypto.wallet.exchange.sameAsset')
			// Contra el saldo: par publicado o riel propio en el sentido que toca. Este activo
			// está en `side`, así que 'pay' significa que SALE de la wallet → es un depósito.
			: otherIsBalance && !pairIds.has(asset.id) && !(side === 'pay' ? railIn : railOut).includes(asset.id)
				? t(side === 'pay' ? 'crypto.wallet.exchange.noRailIn' : 'crypto.wallet.exchange.noRailOut')
				// Contra otro activo, manda lo que el proveedor liste
				: !otherIsBalance && !supported.includes(asset.id) ? (unsupported[asset.id] ?? t('crypto.wallet.exchange.unsupportedAsset'))
					: null,
	}))

	// Lo utilizable primero: un selector que abre en filas apagadas parece roto
	const usable = (o: QPAssetOption) => (o.disabledReason ? 1 : 0)
	return [...(withBalance ? [balanceOption] : []), ...assetOptions].sort((a, b) => usable(a) - usable(b))
}, [t, all, enabledPairs, assetFor, catalog, showBalance, custodial, withBalance, side, other, railOut, railIn])

const styles = StyleSheet.create({
	scroll: { flex: 1 },
	content: { paddingTop: 8, paddingBottom: 16, gap: 10 },
	footer: { paddingTop: 8, paddingBottom: 24 },
	// `content` ya separa con gap
	cipNotice: { marginBottom: 0 },
	// Botón de invertir a caballo entre las dos tarjetas (deja 6 px de junta entre ellas)
	flipWrap: { alignItems: 'center', marginVertical: -(FLIP_BUTTON_SIZE / 2) + 3, zIndex: 2, elevation: 2 },
})

export default WalletSwap
