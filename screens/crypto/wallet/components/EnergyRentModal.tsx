import { useMemo } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../../../../ui/particles/QPIcon'

// Theme
import { useTheme } from '../../../../theme/ThemeContext'
import type { Theme } from '../../../../theme/ThemeContext'
import { tint, toneInk, useTextStyles } from '../../../../theme/themeUtils'
import type { Tone } from '../../../../theme/themeUtils'

// Auth (el alquiler sale del saldo QvaPay)
import { useAuth } from '../../../../auth/AuthContext'

// Lógica
import useEnergyRent from '../useEnergyRent'
import type { RentPhase } from '../energyRentMachine'
import { formatUsd } from '../walletFormat'

// UI
import QPButton from '../../../../ui/particles/QPButton'
import QPKeyValueRow from '../../../../ui/particles/QPKeyValueRow'
import QPNotice from '../../../../ui/particles/QPNotice'
import QPDialog from '../../../../ui/QPDialog'

import type { EnergyDuration, EnergyOrder } from '../../../../types/domain'

type Props = {
	visible: boolean
	/** Dirección que recibe la delegación: la que FIRMA el envío. */
	targetAddress: string
	volume: number
	duration: EnergyDuration
	/** Precio publicado o estimado; también fija el techo que se manda al backend. */
	estimatedUsd: number | null
	/** Congelar el precio con `/quote` antes de comprar (pantalla de recursos). */
	freezePrice?: boolean
	onClose: () => void
	onRented?: (order: EnergyOrder) => void
	/** Se cobró algo, esté entregado o no: quien ofrece la compra deja de ofrecerla aquí. */
	onCharged?: (order: EnergyOrder) => void
	/** Enlace al historial, para la orden que se quedó en curso. */
	onSeeOrders?: () => void
}

/** Fases en las que la compra sigue viva y cerrar sería perder de vista un cobro. */
const BUSY: RentPhase[] = ['quoting', 'renting', 'polling']

/**
 * Confirmar y ejecutar un alquiler de energía TRON. `QPDialog` (pasa por `useModalGate`), sin PIN
 * —el backend tampoco lo pide para esto—: la fricción es ver el precio, el
 * destino y el saldo que queda.
 *
 * Es la MISMA pieza en los dos sitios donde se compra energía: la pantalla de
 * recursos (que congela el precio con una cotización) y el aviso de confirmar
 * envío (que compra un preset al precio vivo con techo). Ahí no se navega a
 * ninguna parte: salir de la pantalla de envío perdería la transacción ya
 * construida, que además caduca en ~60 s.
 */
const EnergyRentModal = ({ visible, targetAddress, volume, duration, estimatedUsd, freezePrice = false, onClose, onRented, onCharged, onSeeOrders }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const { user } = useAuth()

	const { state, priceUsd, quoteSecondsLeft, confirm, retry } = useEnergyRent({
		targetAddress, volume, duration, estimatedUsd, freezePrice, active: visible, onRented, onCharged,
	})

	const busy = BUSY.includes(state.phase)

	const balanceAfter = useMemo(() => {
		const balance = Number(user?.balance || 0)
		return typeof priceUsd === 'number' ? balance - priceUsd : balance
	}, [user?.balance, priceUsd])

	// Con una orden en la mano se enseña lo que dice ELLA: la que aclara un intento en duda
	// puede ser de un pedido anterior, con otro volumen o duración que el de ahora
	const shown = state.order ?? { volume, duration, target_address: targetAddress }
	const volumeLabel = Number(shown.volume).toLocaleString()
	const durationLabel = t(`crypto.energy.buy.durations.${shown.duration}`)

	return (
		<QPDialog
			visible={visible}
			onClose={onClose}
			dismissable={!busy}
			testID="energy-rent"
			actions={(
				<>
					{state.phase === 'done' && <QPButton title={t('crypto.energy.confirm.close')} onPress={onClose} size="lg" />}

					{state.phase === 'slow' && (
						<>
							{!!onSeeOrders && <QPButton title={t('crypto.energy.confirm.seeOrders')} onPress={onSeeOrders} size="lg" />}
							<QPButton title={t('crypto.energy.confirm.close')} onPress={onClose} variant="secondary" size="lg" />
						</>
					)}

					{state.phase === 'failed' && (
						<>
							<QPButton title={t('crypto.energy.confirm.retry')} onPress={retry} size="lg" hold />
							<QPButton title={t('crypto.energy.confirm.close')} onPress={onClose} variant="secondary" size="lg" />
						</>
					)}

					{(state.phase === 'idle' || state.phase === 'quoting' || state.phase === 'confirming' || state.phase === 'renting' || state.phase === 'polling') && (
						<>
							<QPButton
								title={t(CTA[state.phase] ?? 'crypto.energy.confirm.cta')}
								onPress={confirm}
								disabled={state.phase !== 'confirming' || typeof priceUsd !== 'number'}
								hold
								loading={busy}
								size="lg"
								testID="energy-rent-confirm"
							/>
							<QPButton title={t('crypto.energy.confirm.cancel')} onPress={onClose} variant="secondary" disabled={busy} size="lg" testID="energy-rent-cancel" />
						</>
					)}
				</>
			)}
		>
			<Head phase={state.phase} theme={theme} />

			<Text style={[textStyles.h4, styles.title, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.semiBold }]}>{t(TITLE[state.phase] ?? 'crypto.energy.confirm.title')}</Text>

			{state.phase === 'done' && (
				<Text style={[textStyles.body, styles.hint, { color: theme.colors.secondaryText }]}>
					{t('crypto.energy.confirm.doneHint', { volume: volumeLabel, duration: durationLabel })}
				</Text>
			)}
			{state.phase === 'polling' && (
				<Text style={[textStyles.body, styles.hint, { color: theme.colors.secondaryText }]}>{t('crypto.energy.confirm.waitingHint')}</Text>
			)}
			{state.phase === 'slow' && (
				<Text style={[textStyles.body, styles.hint, { color: theme.colors.secondaryText }]}>{t('crypto.energy.confirm.slowHint')}</Text>
			)}

			{state.phase !== 'slow' && (
				<View style={styles.rows}>
					<QPKeyValueRow label={t('crypto.energy.confirm.volume')} value={volumeLabel} numeric />
					<QPKeyValueRow label={t('crypto.energy.confirm.duration')} value={durationLabel} />
					<QPKeyValueRow label={t('crypto.energy.confirm.target')} value={shown.target_address} address />
					<QPKeyValueRow label={t('crypto.energy.confirm.price')} value={state.phase === 'quoting' ? '…' : typeof priceUsd === 'number' ? formatUsd(priceUsd) : '—'} numeric last={state.phase === 'done'} />
					{state.phase !== 'done' && <QPKeyValueRow label={t('crypto.energy.confirm.balanceAfter')} value={formatUsd(balanceAfter)} numeric last />}
				</View>
			)}

			{state.phase === 'confirming' && quoteSecondsLeft !== null && (
				<Text style={[textStyles.caption, styles.hint, { color: theme.colors.tertiaryText }]}>
					{t('crypto.energy.confirm.priceHeld', { seconds: quoteSecondsLeft })}
				</Text>
			)}

			{state.phase === 'failed' && (
				<QPNotice tone="danger" style={styles.error}>
					<Text style={[textStyles.body, { color: toneInk(theme, 'danger') }]}>{errorCopy(state.errorCode, state.errorMessage, !!user?.kyc, t)}</Text>
					{/* La compra se quedó sin respuesta: pudo cobrarse. Reintentar es seguro, y hay que decirlo */}
					{state.doubt && <Text style={[textStyles.caption, styles.doubt, { color: theme.colors.secondaryText }]}>{t('crypto.energy.errors.doubt')}</Text>}
				</QPNotice>
			)}
		</QPDialog>
	)
}

const TITLE: Partial<Record<RentPhase, string>> = {
	quoting: 'crypto.energy.confirm.quoting',
	renting: 'crypto.energy.confirm.renting',
	polling: 'crypto.energy.confirm.waiting',
	done: 'crypto.energy.confirm.done',
	slow: 'crypto.energy.confirm.slow',
}

const CTA: Partial<Record<RentPhase, string>> = {
	renting: 'crypto.energy.confirm.renting',
	polling: 'crypto.energy.confirm.waiting',
}

/**
 * Icono de cabecera según en qué punto está la compra: el círculo de 48 del `QPDialog`, con
 * el spinner dentro mientras algo está en vuelo (el `icon` del diálogo no admite uno).
 */
const Head = ({ phase, theme }: { phase: RentPhase, theme: Theme }) => {
	const busy = phase === 'renting' || phase === 'polling' || phase === 'quoting'
	const tone: Tone = phase === 'done' ? 'success' : phase === 'failed' ? 'danger' : 'primary'
	const icon = phase === 'done' ? 'circle-check' : phase === 'failed' ? 'triangle-exclamation' : phase === 'slow' ? 'clock' : 'bolt'
	return (
		<View style={[styles.head, { backgroundColor: tint(theme, tone) }]}>
			{busy ? <ActivityIndicator color={toneInk(theme, tone)} /> : <QPIcon name={icon} size={22} color={toneInk(theme, tone)} />}
		</View>
	)
}

/**
 * Copy del fallo por código del backend. La prosa cruda del servidor solo se
 * usa cuando el código es desconocido: los mensajes conocidos se traducen,
 * y el del tope diario cambia según haya KYC (sin él el límite es $50, que
 * casi cualquier compra seria supera).
 */
const errorCopy = (code: string | null, message: string | null, hasKyc: boolean, t: (key: string, opts?: Record<string, unknown>) => string): string => {
	if (code === 'LIMIT_EXCEEDED') { return t(hasKyc ? 'crypto.energy.errors.LIMIT_EXCEEDED' : 'crypto.energy.errors.LIMIT_EXCEEDED_KYC') }
	if (code && KNOWN_CODES.includes(code)) { return t(`crypto.energy.errors.${code}`) }
	return message || t('crypto.energy.errors.generic')
}

const KNOWN_CODES = [
	'INSUFFICIENT_BALANCE', 'ADDRESS_NOT_ACTIVATED', 'INVALID_ADDRESS', 'INVALID_VOLUME', 'INVALID_DURATION',
	'SANCTIONS_BLOCKED', 'QUOTE_EXPIRED', 'PRICE_ABOVE_MAX', 'DELIVERY_FAILED', 'REFUNDED',
	'PROVIDER_UNAVAILABLE', 'RATE_LIMITED',
]

const styles = StyleSheet.create({
	head: { width: 48, height: 48, borderRadius: 24, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
	title: { textAlign: 'center' },
	hint: { textAlign: 'center', marginTop: 8 },
	rows: { marginTop: 8 },
	error: { marginTop: 12 },
	doubt: { marginTop: 4 },
})

export default EnergyRentModal
