/**
 * Estado y aritmética del formulario de retiro: catálogo de monedas, moneda
 * elegida, el par de montos QUSD↔coin que se derivan el uno del otro, los
 * campos dinámicos de `working_data` y la vista previa del fee.
 *
 * Se extrajo de `Withdraw.tsx` (que rondaba las 480 líneas de cuerpo) para que
 * la pantalla se quede con la composición y este módulo con las cuentas. El
 * paso de PIN vive aparte en `useWithdrawSubmit`.
 *
 * Las fórmulas NO cambian: `calculateFee`/`grossFromNet` siguen siendo la
 * misma tarifa que cobra el servidor (`withdrawFees.ts`).
 */

import { useEffect, useEffectEvent, useMemo, useRef, useState, useReducer } from 'react'

import { isCryptoCoin } from './withdrawDestination'
import type { WithdrawDestination } from './withdrawDestination'
import { amountLimitIssue, calculateFee, cheaperCryptoCoin, feeParts, grossFromNet, getSelectFeePct, isAllowedFieldValue, isHighFee, keyFromFieldName, satsRedeemable } from './withdrawFees'
import { classifyLightningInput, stripLightningScheme } from '../../helpers/lightningAddress'
import type { WorkingForm } from './withdrawFees'
import { calculateCashFee, cashZoneModeFor, findZone, grossFromNetCash, hasCashZoneFields, meetsZoneMinimum, savedCashPlace } from './cashZones'
import type { CashFeeBreakdown } from './cashZones'
import { useCashZonesQuery } from './withdrawQueries'
import { detailsToForm, methodsForCoin } from './paymentMethodDetails'
import type { SavedPaymentMethod } from './paymentMethodDetails'
import useCoins from '../../hooks/useCoins'
import { usePaymentMethodsQuery } from '../../hooks/usePaymentMethodsQuery'

// API
import { withdrawApi } from '../../api/withdrawApi'
import type { LightningDecodePayload } from '../../api/withdrawApi'

// User Context
import { useAuth } from '../../auth/AuthContext'

// Types
import type { Coin, CoinWorkingField } from '../../types/domain'

/** Mínimo de sats por redención (espejo de MIN_SATS_REDEEM en el backend). */
export const MIN_SATS_REDEEM = 100

// USD (neto) -> cantidad en coin
const usdToCoin = (usdNet: number, coin: Coin | null | undefined): number => {
	if (!coin) return 0
	const price = Number(coin.price)
	if (!coin.stable && price > 0) return usdNet / price
	return usdNet
}

// Cantidad en coin -> USD (neto)
const coinToUsd = (coinAmount: number, coin: Coin | null | undefined): number => {
	if (!coin) return 0
	const price = Number(coin.price)
	if (!coin.stable && price > 0) return coinAmount * price
	return coinAmount
}

/** Acción del reducer genérico: `field` y `value` correlacionados por clave. */
type SetFieldAction<S> = { [K in keyof S]: { type: 'set', field: K, value: S[K] } }[keyof S]

/** Slices de estado relacionados que comparten el reducer de abajo. */
type AmountState = { amountQUSD: string, amountCoin: string }
type CoinState = { availableCoins: Coin[], selectedCoin: Coin | null, showCoinPicker: boolean }

// Generic field setter for the related-state slices below
function setFieldReducer<S extends object>(state: S, action: SetFieldAction<S>): S {
	switch (action.type) {
		case 'set':
			// La clave computada ensancha el tipo del literal: se reafirma S
			return { ...state, [action.field]: action.value } as S
		default:
			return state
	}
}

/** Params de navegación que prellenan el formulario. */
type WithdrawFormParams = {
	/** Moneda preseleccionada (p. ej. USDCASH desde CashDeliveryCard). */
	preselectedCoin?: string
	/** Importe en USD con el que se llega (del intercambio); se aplica una sola vez. */
	prefillAmount?: string
	/** Dirección de destino ya conocida (la wallet self-custody del usuario): rellena `Wallet` y marca destino 'personal'. */
	prefillAddress?: string
	/** Factura Lightning escaneada (Scan → parseLightningQR). */
	lnInvoice?: string
	/** Monto en sats que trae la factura (0 = factura sin monto). */
	lnAmountSats?: number
}

/** Lo que respondió el decode y para qué destino: solo vale mientras ese destino siga en el campo. */
type LnDecoded = {
	value: string
	info?: LightningDecodePayload
	/** Fallo del decode (`code: 'LN_SELF_PAY'` = dirección de QvaPay). */
	error?: { code?: string, message: string }
}

/**
 * Formulario de retiro: monedas, montos, campos dinámicos y fees.
 *
 * @param params - `route.params` relevantes (preselección y factura Lightning).
 * @returns Estado del formulario, handlers y derivados de validación.
 */
export default function useWithdrawForm({ preselectedCoin, prefillAddress, lnInvoice, lnAmountSats = 0, prefillAmount }: WithdrawFormParams) {

	const { user } = useAuth()
	const { coins: coinCatalog, isLoading: loadingCoins } = useCoins('out')

	// GOLD paga fee_out_gold en el servidor — la vista previa debe usar la misma tarifa
	const isGold = !!user?.golden_check

	// Amount swap (same-named setters keep every call site unchanged)
	const [amountState, dispatchAmount] = useReducer(setFieldReducer<AmountState>, { amountQUSD: '', amountCoin: '' })
	const { amountQUSD, amountCoin } = amountState
	const setAmountQUSD = (value: string) => dispatchAmount({ type: 'set', field: 'amountQUSD', value })
	const setAmountCoin = (value: string) => dispatchAmount({ type: 'set', field: 'amountCoin', value })

	// Coin selection
	const [coinState, dispatchCoin] = useReducer(setFieldReducer<CoinState>, { availableCoins: [], selectedCoin: null, showCoinPicker: false })
	const { availableCoins, selectedCoin, showCoinPicker } = coinState
	const setAvailableCoins = (value: Coin[]) => dispatchCoin({ type: 'set', field: 'availableCoins', value })
	const setSelectedCoin = (value: Coin | null) => dispatchCoin({ type: 'set', field: 'selectedCoin', value })
	const setShowCoinPicker = (value: boolean) => dispatchCoin({ type: 'set', field: 'showCoinPicker', value })

	const [workingForm, setWorkingForm] = useState<WorkingForm>({})
	const [balance] = useState(user?.balance || 0)

	// Origen de fondos para BTCLN: balance USD o redención de sats de cashback
	const [source, setSource] = useState<'balance' | 'satoshis'>('balance')
	const [amountSats, setAmountSats] = useState(lnAmountSats > 0 ? String(lnAmountSats) : '')
	const [lnDecoded, setLnDecoded] = useState<LnDecoded | null>(null)
	// Último destino pedido al decode: el mismo valor nunca se vuelve a pedir (5 decodes/min por usuario)
	const lastDecodedRef = useRef<string | null>(null)
	const lnDecodeRequestRef = useRef(0)

	// Crypto destination gate (own wallet vs third parties)
	const [destination, setDestination] = useState<WithdrawDestination | null>(null)
	const isCrypto = isCryptoCoin(selectedCoin)

	const isBTCLN = selectedCoin?.tick === 'BTCLN'
	const sourceSats = isBTCLN && source === 'satoshis'
	const availableSats = Number(user?.satoshis) || 0
	// Los sats solo salen por Lightning: el selector «Saldo | sats» se enseña con CUALQUIER moneda
	// si hay sats redimibles, y elegir sats fija BTCLN él solo (volver a Saldo recupera la moneda)
	const btclnCoin = useMemo(() => coinCatalog.find(c => c.tick === 'BTCLN') ?? null, [coinCatalog])
	const canRedeemSats = satsRedeemable(availableSats, btclnCoin, MIN_SATS_REDEEM)
	const coinBeforeSatsRef = useRef<Coin | null>(null)
	// Una factura con monto fijo manda: ambos modos quedan bloqueados en ese monto
	const amountLocked = isBTCLN && lnAmountSats > 0

	// Fetch available coins enabled_out
	// El catálogo llega de useCoins (caché compartida): la lista se pinta al
	// instante en vez de esperar un viaje a la red cada vez que se entra
	// La preselección se aplica UNA vez: el catálogo cambia de identidad al
	// hidratar desde disco y otra vez al llegar el de red, y sin esta guarda el
	// segundo pase revertía la moneda que el usuario ya hubiera elegido
	const didPreselectRef = useRef(false)
	useEffect(() => {
		if (!coinCatalog.length) return
		setAvailableCoins(coinCatalog)

		if (preselectedCoin && !didPreselectRef.current) {
			const coin = coinCatalog.find(c => c.tick === preselectedCoin)
			if (coin) {
				didPreselectRef.current = true
				setSelectedCoin(coin)
				return
			}
		}

	}, [coinCatalog, preselectedCoin])

	/**
	 * Importe con el que se llega desde el intercambio.
	 *
	 * Corre DESPUÉS de que la moneda esté puesta —el cálculo necesita su precio y su
	 * comisión— y pasa por el mismo `handleChangeQUSD` que teclearlo a mano, así que la
	 * conversión y la comisión salen solas. Una sola vez: después manda el usuario.
	 */
	const didPrefillAmountRef = useRef(false)
	useEffect(() => {
		if (didPrefillAmountRef.current || !prefillAmount || !selectedCoin) { return }
		const value = Number(prefillAmount)
		if (!Number.isFinite(value) || value <= 0) { return }
		didPrefillAmountRef.current = true
		handleChangeQUSDRef(String(value))
	}, [prefillAmount, selectedCoin])

	// La moneda elegida es un objeto capturado: al llegar el catálogo fresco el
	// selector mostraba el precio nuevo mientras el formulario seguía
	// calculando comisión y conversión con el viejo. Se refresca en su sitio,
	// sin tocar la elección del usuario, y solo cuando el precio cambió (si no,
	// cada revalidación provocaría un render de más)
	useEffect(() => {
		if (!selectedCoin || !coinCatalog.length) return
		const fresh = coinCatalog.find(c => c.tick === selectedCoin.tick)
		if (fresh && fresh.price !== selectedCoin.price) { setSelectedCoin(fresh) }
	}, [coinCatalog, selectedCoin]) // eslint-disable-line react-hooks/exhaustive-deps

	// Decimals to render for the coin amount input
	const coinDecimals = useMemo(() => {
		const d = Number(selectedCoin?.decimals)
		return Number.isFinite(d) && d >= 0 ? d : 2
	}, [selectedCoin])

	// Prefill de la factura escaneada una vez que BTCLN resuelve del fetch de coins:
	// destino al campo `wallet` del working_data, monto derivado de la factura (si trae),
	// y decode del destino, igual que lo escrito a mano (un QR de una dirección de QvaPay
	// también se transfiere).
	const applyLnPrefill = useEffectEvent(() => {
		// Los casts de `lnInvoice`: el efecto de abajo solo dispara este evento con la factura presente
		const walletField = workingFields.find((field) => (field.name || '').toLowerCase() === 'wallet')
		if (walletField) { setWorkingForm((prev) => ({ ...prev, [keyFromFieldName(walletField.name)]: lnInvoice as string })) }
		if (lnAmountSats > 0) { handleChangeAmountCoin((lnAmountSats / 1e8).toFixed(8)) }
		decodeLnDestination(stripLightningScheme(lnInvoice))
	})
	useEffect(() => {
		if (lnInvoice && selectedCoin?.tick === 'BTCLN') { applyLnPrefill() }
	}, [lnInvoice, selectedCoin])



	// QUSD bruto -> cantidad en coin (descontando fee)
	const handleChangeQUSDRef = useEffectEvent((value: string) => { handleChangeQUSD(value) })

	const handleChangeQUSD = (value: string) => {
		setAmountQUSD(value)
		const num = Number(value)
		if (selectedCoin && !isNaN(num) && num > 0) {
			const totalFee = calculateCashFee(num, selectedCoin, feeOptions).total
			const netUsd = num - totalFee
			const netInCoin = usdToCoin(netUsd, selectedCoin)
			setAmountCoin(netInCoin > 0 ? netInCoin.toFixed(coinDecimals) : '')
		} else {
			setAmountCoin('')
		}
	}

	// Cantidad en coin -> QUSD bruto requerido (sumando fee)
	const handleChangeAmountCoin = (value: string) => {
		setAmountCoin(value)
		const coinAmt = Number(value)
		if (selectedCoin && !isNaN(coinAmt) && coinAmt > 0) {
			const netUsd = coinToUsd(coinAmt, selectedCoin)
			// Con zona de efectivo el tramo fijo rompe la fórmula cerrada: bisección (como la web)
			const requiredQUSD = cashZone ? grossFromNetCash(netUsd, selectedCoin, feeOptions) : grossFromNet(netUsd, selectedCoin, { isGold, selectFeePct })
			setAmountQUSD(requiredQUSD > 0 ? String(Math.round(requiredQUSD * 100) / 100) : '')
		} else {
			setAmountQUSD('')
		}
	}

	// Working data parsing
	const workingFields = useMemo<CoinWorkingField[]>(() => {
		if (!selectedCoin || !selectedCoin.working_data) { return [] }
		try {
			// La columna Json puede llegar ya parseada o como string JSON
			const raw: unknown = typeof selectedCoin.working_data === 'string' ? JSON.parse(selectedCoin.working_data) : selectedCoin.working_data
			return Array.isArray(raw) ? raw as CoinWorkingField[] : []
		} catch (e) {
			return []
		}
	}, [selectedCoin])

	// Recargo % por opción elegida en campos `select` (p. ej. logística por
	// provincia de USDCASH) — el servidor lo suma al fee, la vista previa también
	// Retiro hacia la propia wallet self-custody: dirección en el campo `Wallet`
	// y destino 'personal' (es suya), una sola vez, cuando la moneda
	// preseleccionada ya resolvió sus campos
	const didPrefillAddressRef = useRef(false)
	useEffect(() => {
		if (!prefillAddress || didPrefillAddressRef.current) return
		if (!selectedCoin || (preselectedCoin && selectedCoin.tick !== preselectedCoin)) return
		const walletField = workingFields.find((field) => (field.name || '').toLowerCase() === 'wallet')
		if (!walletField) return
		didPrefillAddressRef.current = true
		setWorkingForm((prev) => ({ ...prev, [keyFromFieldName(walletField.name)]: prefillAddress }))
		setDestination('personal')
	}, [prefillAddress, preselectedCoin, selectedCoin, workingFields])

	// Entrega de efectivo por zonas (USDCASH…): solo si el servidor tiene zonas para la
	// moneda Y su formulario tiene provincia (primer select) + municipio. Si no, todo sigue
	// como antes (fee_pct del select de provincia). Mientras la tarifa no llega, o si falla,
	// no se puede continuar: el servidor cobraría por zona un fee que no se ha enseñado
	const { payload: cashPayload, status: cashZonesStatus, refetch: retryCashZones } = useCashZonesQuery(selectedCoin?.tick, hasCashZoneFields(workingFields))
	const cashZonesPending = cashZonesStatus === 'loading' || cashZonesStatus === 'error'
	const cashMode = useMemo(() => cashZoneModeFor(cashPayload, workingFields), [cashPayload, workingFields])
	const provinceKey = cashMode ? keyFromFieldName(cashMode.provinceField) : null
	const municipalityKey = cashMode ? keyFromFieldName(cashMode.municipalityField) : null
	const provinceValue = provinceKey ? workingForm[provinceKey] : undefined
	const municipalityValue = municipalityKey ? workingForm[municipalityKey] : undefined
	const cashZone = useMemo(() => cashMode ? findZone(cashMode.zones, { province: provinceValue, municipality: municipalityValue }) : null, [cashMode, provinceValue, municipalityValue])

	// En modo zonas el fee_pct del select de provincia NO cuenta (lo sustituye el cargo de zona)
	const selectFeePct = useMemo(() => getSelectFeePct(workingFields, workingForm, cashMode?.provinceField ?? null), [workingFields, workingForm, cashMode])
	const feeOptions = { isGold, selectFeePct, zone: cashZone, globalMarginPct: cashMode?.globalMarginPct }

	// Desglose del fee de la vista previa (base + cargo de zona) — misma suma que el servidor
	const feeBreakdown = useMemo<CashFeeBreakdown | null>(() => {
		const num = Number(amountQUSD)
		if (!selectedCoin || isNaN(num) || num <= 0) return null
		return calculateCashFee(num, selectedCoin, { isGold, selectFeePct, zone: cashZone, globalMarginPct: cashMode?.globalMarginPct })
	}, [amountQUSD, selectedCoin, isGold, selectFeePct, cashZone, cashMode])
	const previewFee = feeBreakdown?.total ?? 0

	// Lo que se ENTREGA en USD (el mínimo de la zona se mide sobre esto)
	const receiveUsd = feeBreakdown ? Math.round((Number(amountQUSD) - feeBreakdown.total) * 100) / 100 : 0
	const belowZoneMin = !!cashZone && !!feeBreakdown && !meetsZoneMinimum(cashZone, receiveUsd)

	// De qué está hecha la comisión de la moneda (% + fijo + logística). Con zona de efectivo
	// no se desglosa aquí: su resumen ya separa la comisión base del cargo de entrega
	const baseFeeParts = useMemo(() => (feeBreakdown && !cashZone ? feeParts(amountQUSD, selectedCoin, { isGold, selectFeePct }) : null), [feeBreakdown, cashZone, amountQUSD, selectedCoin, isGold, selectFeePct])

	// Comisión del 20 % o más de lo retirado: se avisa y, si hay una cripto más barata, se nombra
	const highFee = !sourceSats && isHighFee(previewFee, amountQUSD)
	const cheaperCoin = useMemo(() => (highFee ? cheaperCryptoCoin(amountQUSD, coinCatalog, selectedCoin?.tick, previewFee, { isGold }) : null), [highFee, amountQUSD, coinCatalog, selectedCoin, previewFee, isGold])

	// El «librito»: los métodos de pago guardados de la moneda elegida (paridad con el
	// retiro de la web). Solo rellenan el formulario — `POST /withdraw` no sabe de ids
	// de método — así que un fallo de la petición es silencio: se teclea a mano como antes
	const { data: savedMethods } = usePaymentMethodsQuery(!!selectedCoin)
	const savedForCoin = useMemo(() => methodsForCoin(savedMethods, selectedCoin?.tick), [savedMethods, selectedCoin])

	/** Vuelca un método guardado en los campos (sustituye lo tecleado). */
	const applySavedMethod = (method: SavedPaymentMethod) => {
		const form = detailsToForm(method?.details ?? method?.Details, workingFields)
		if (cashMode && provinceKey && municipalityKey) {
			// Un método del formulario viejo trae el código de provincia o una ciudad: se traduce al tarifario
			const place = savedCashPlace(cashMode.zones, { province: form[provinceKey], municipality: form[municipalityKey] })
			form[provinceKey] = place.province
			form[municipalityKey] = place.municipality
		}
		setWorkingForm(form)
		if (isCrypto) setDestination('personal')
	}

	// Mínimo y máximo de la moneda sobre el bruto: el servidor los mira después del PIN
	const amountLimit = useMemo(() => (sourceSats ? null : amountLimitIssue(amountQUSD, selectedCoin)), [sourceSats, amountQUSD, selectedCoin])

	// Elegir provincia (o refrescar el precio de la coin) cambia el fee después
	// de tecleado el monto: se re-deriva el lado "Recibir" desde el bruto vigente
	const resyncReceiveAmount = useEffectEvent(() => {
		const num = Number(amountQUSD)
		if (!selectedCoin || isNaN(num) || num <= 0) return
		const totalFee = calculateCashFee(num, selectedCoin, feeOptions).total
		const netInCoin = usdToCoin(num - totalFee, selectedCoin)
		setAmountCoin(netInCoin > 0 ? netInCoin.toFixed(coinDecimals) : '')
	})
	useEffect(() => { resyncReceiveAmount() }, [selectFeePct, selectedCoin, cashZone, cashMode])

	// Lo que se ESCRIBE o pega en el campo de destino BTCLN (Lightning Address,
	// factura o LNURL) se decodifica para enseñar a quién se paga y entre qué
	// montos, y para cazar una dirección de QvaPay (`LN_SELF_PAY`: se transfiere,
	// no se retira). Solo cuando el patrón casa entero, tras 500 ms de reposo y
	// nunca dos veces el mismo valor: el decode tiene cupo de 5 por minuto
	const walletFieldKey = useMemo(() => {
		const walletField = workingFields.find((field) => (field.name || '').toLowerCase() === 'wallet')
		return walletField ? keyFromFieldName(walletField.name) : null
	}, [workingFields])
	const walletValue = walletFieldKey ? String(workingForm[walletFieldKey] ?? '') : ''
	const lnDestination = isBTCLN ? stripLightningScheme(walletValue) : ''
	// Se deriva del destino vigente: con otra moneda u otro valor en el campo no aplica, y
	// si el mismo valor vuelve, vuelve con su respuesta (no se pide dos veces)
	const lnResult = lnDecoded?.value === lnDestination ? lnDecoded : null
	const lnInfo = lnResult?.info ?? null
	const lnError = lnResult?.error ?? null
	const decodeLnDestination = useEffectEvent((value: string) => {
		lastDecodedRef.current = value
		lnDecodeRequestRef.current += 1
		const request = lnDecodeRequestRef.current
		withdrawApi.decodeLightning(value).then((res) => {
			// Solo cuenta la última petición: una anterior puede llegar tarde aunque sea del
			// mismo destino (A → B → A y el primer A agota el tiempo)
			if (request !== lnDecodeRequestRef.current) return
			if (res.success) {
				setLnDecoded({ value, info: res.data as LightningDecodePayload })
				return
			}
			setLnDecoded({ value, error: { code: (res.details as { code?: string } | undefined)?.code, message: res.error || '' } })
			// Sin red, cupo agotado o 5xx no dicen nada del destino: si vuelve, se pregunta otra vez
			if (!res.status || res.status === 429 || res.status >= 500) { lastDecodedRef.current = null }
		}).catch(() => { })
	})
	useEffect(() => {
		if (lnDestination === lastDecodedRef.current || !classifyLightningInput(lnDestination)) return
		const timer = setTimeout(() => decodeLnDestination(lnDestination), 500)
		return () => clearTimeout(timer)
	}, [lnDestination])

	const isFormValid = useMemo(() => {
		// Una Lightning Address de QvaPay no se retira: se transfiere (el backend la rechaza con LN_SELF_PAY)
		if (lnError?.code === 'LN_SELF_PAY') return false
		if (!selectedCoin) { return false }
		if (isCrypto && destination !== 'personal') { return false }
		if (sourceSats) {
			const sats = Number(amountSats)
			if (!Number.isInteger(sats) || sats < MIN_SATS_REDEEM || sats > availableSats) { return false }
		} else {
			const amount = Number(amountQUSD)
			if (!amount || isNaN(amount) || amountLimit) { return false }
		}
		// Modo zonas: tarifa cargada, municipio cubierto y lo entregado ≥ mínimo de la zona (si no, 400 del servidor)
		if (cashZonesPending) { return false }
		if (cashMode && (!cashZone || belowZoneMin)) { return false }
		return workingFields.every((field) => {
			const key = keyFromFieldName(field.name)
			const value = (workingForm[key] ?? '').toString().trim()
			// Provincia y municipio del modo zonas no son chips: los valida `cashZone`
			const zoneField = key === provinceKey || key === municipalityKey
			return value.length > 0 && (zoneField || isAllowedFieldValue(field, workingForm[key]))
		})
	}, [selectedCoin, isCrypto, destination, sourceSats, amountSats, availableSats, amountQUSD, amountLimit, workingFields, workingForm, cashZonesPending, cashMode, cashZone, belowZoneMin, provinceKey, municipalityKey, lnError])

	const handleCoinSelect = (coin: Coin) => {
		setSelectedCoin(coin)
		setShowCoinPicker(false)
		setDestination(null)
		if (coin?.tick !== 'BTCLN') { setSource('balance'); coinBeforeSatsRef.current = null }
		if (amountQUSD) {
			const num = Number(amountQUSD)
			if (!isNaN(num) && num > 0) {
				// El form se resetea con la moneda nueva — sin recargo de select aún
				const totalFee = calculateFee(num, coin, { isGold })
				const netUsd = num - totalFee
				const netInCoin = usdToCoin(netUsd, coin)
				const decimals = Number.isFinite(Number(coin?.decimals)) && Number(coin?.decimals) >= 0 ? Number(coin.decimals) : 2
				setAmountCoin(netInCoin > 0 ? netInCoin.toFixed(decimals) : '')
			}
		}
		setWorkingForm({})
	}

	/** Limpia montos y campos dinámicos tras un retiro confirmado. */
	const resetAmounts = () => {
		setAmountQUSD('')
		setAmountCoin('')
		setAmountSats('')
		setWorkingForm({})
	}

	/** Origen de fondos: «sats» fuerza BTCLN (recordando la moneda anterior); «Saldo» la devuelve si fue el selector quien la cambió. */
	const chooseSource = (next: 'balance' | 'satoshis') => {
		if (next === 'satoshis') {
			if (!btclnCoin) return
			if (selectedCoin?.tick !== 'BTCLN') { coinBeforeSatsRef.current = selectedCoin; handleCoinSelect(btclnCoin) }
			setSource('satoshis')
			return
		}
		setSource('balance')
		const previous = coinBeforeSatsRef.current
		coinBeforeSatsRef.current = null
		if (previous) handleCoinSelect(previous)
	}

	return {
		// Catálogo y selección
		availableCoins, selectedCoin, showCoinPicker, setShowCoinPicker, handleCoinSelect, loadingCoins,
		// Montos
		amountQUSD, amountCoin, handleChangeQUSD, handleChangeAmountCoin, balance, amountLocked, amountLimit,
		// Origen de fondos (BTCLN)
		source, setSource: chooseSource, amountSats, setAmountSats, sourceSats, availableSats, canRedeemSats, isBTCLN, lnInfo, lnError,
		// Destino crypto
		isCrypto, destination, setDestination,
		// Campos dinámicos y fees
		workingFields, workingForm, setWorkingForm, selectFeePct, previewFee, baseFeeParts, highFee, cheaperCoin,
		// Entrega de efectivo por zonas
		cashMode, cashZone, provinceKey, municipalityKey, feeBreakdown, receiveUsd, belowZoneMin, cashZonesStatus, retryCashZones,
		// Métodos de pago guardados
		savedForCoin, applySavedMethod,
		// Validación y limpieza
		isFormValid, resetAmounts,
	}
}
