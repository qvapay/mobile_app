import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useFocusEffect } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner-native'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { rowDivider, useContainerStyles, useTextStyles } from '../../../theme/themeUtils'

// UI
import QPButton from '../../../ui/particles/QPButton'
import QPCard from '../../../ui/particles/QPCard'
import QPEmptyState from '../../../ui/particles/QPEmptyState'
import QPIconButton from '../../../ui/particles/QPIconButton'
import QPInput from '../../../ui/particles/QPInput'
import QPPressable from '../../../ui/particles/QPPressable'
import { QPStatusBadge } from '../../../ui/particles/QPBadge'
import QPConfirmDialog from '../../../ui/QPConfirmDialog'
import QPKeyboardAvoidingView from '../../../ui/QPKeyboardAvoidingView'

// Data
import { guestApi } from '../../../api/guestApi'
import useContentPadding from '../../../hooks/useContentPadding'
import { getShortDateTime } from '../../../helpers'
import { ROUTES } from '../../../routes'
import { classifyGuestError, guestBadgeStatus, guestErrorText, isPlausibleEmail, normalizeOrderCode } from './guestRules'
import { openGuestOrders } from './guestOrdersModel'
import type { GuestOrderEntry } from './guestOrdersModel'
import { getGuestOrdersState, hydrate, noteGuestOrderStatus } from './guestOrdersStore'
import useGuestOrders from './useGuestOrders'
import type { RootStackParamList } from '../../../types/navigation'

/** Cuántos pedidos abiertos se vuelven a consultar al entrar, y con qué pausa (30 consultas/min por IP). */
const REFRESH_MAX = 6
const REFRESH_GAP_MS = 2000

const sleep = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms) })
const parseTime = (text: string | null | undefined): number | null => {
	const ms = text ? Date.parse(text) : NaN
	return Number.isFinite(ms) ? ms : null
}

/**
 * «Mis pedidos» sin cuenta: los que se hicieron en este teléfono (el servidor no tiene una lista
 * para quien no tiene cuenta) y «Seguir un pedido» con el código y el correo. Al entrar se
 * vuelven a consultar los que aún pueden cambiar, de uno en uno.
 */
const GuestOrders = ({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'GuestOrders'>) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const containerStyles = useContainerStyles(theme)
	const contentPadding = useContentPadding(24)

	const guestOrders = useGuestOrders()
	const { orders, hydrated, lastEmail, forget, save } = guestOrders

	// Seguir un pedido
	const [tracking, setTracking] = useState(route.params?.track === true)
	const [codeText, setCodeText] = useState('')
	const [emailText, setEmailText] = useState('')
	const [submitted, setSubmitted] = useState(false)
	const [searching, setSearching] = useState(false)
	const inFlight = useRef(false)
	useEffect(() => {
		if (route.params?.track) { setTracking(true) }
	}, [route.params?.track])
	// El último correo usado llega al leer el Keychain
	useEffect(() => {
		if (lastEmail) { setEmailText(current => current || lastEmail) }
	}, [lastEmail])

	const normalizedCode = normalizeOrderCode(codeText)
	const codeProblem = (submitted || codeText.length >= 12) && !normalizedCode
	const emailProblem = submitted && !isPlausibleEmail(emailText)

	const track = async () => {
		setSubmitted(true)
		if (!normalizedCode || !isPlausibleEmail(emailText) || inFlight.current) { return }
		inFlight.current = true
		setSearching(true)
		const result = await guestApi.getOrder(normalizedCode)
		inFlight.current = false
		setSearching(false)
		if (!result.success || !result.data) {
			toast.error(guestErrorText(classifyGuestError(result), t))
			return
		}
		const order = result.data
		save({
			code: normalizedCode,
			email: emailText.trim().toLowerCase(),
			source: order.source,
			country: order.country,
			brand: order.brand,
			offerKey: null,
			description: order.description,
			payTick: order.pay.tick,
			totalUsd: order.total_usd,
			createdAt: parseTime(order.created_at) ?? Date.now(),
			expiresAt: parseTime(order.pay.expires_at),
			lastStatus: order.status,
		})
		setCodeText('')
		setSubmitted(false)
		setTracking(false)
		navigation.navigate(ROUTES.GUEST_CHECKOUT, { code: normalizedCode })
	}

	// Al entrar, los que aún pueden cambiar se consultan en fila: sin ráfagas contra el límite por IP
	useFocusEffect(useCallback(() => {
		let cancelled = false
		const run = async () => {
			await hydrate()
			const open = openGuestOrders(getGuestOrdersState()).slice(0, REFRESH_MAX)
			for (let i = 0; i < open.length; i += 1) {
				if (i > 0) { await sleep(REFRESH_GAP_MS) }
				if (cancelled) { return }
				const result = await guestApi.getOrder(open[i].code)
				if (cancelled) { return }
				if (result.success && result.data?.status) {
					const expires = parseTime(result.data.pay.expires_at)
					noteGuestOrderStatus(open[i].code, result.data.status, expires != null ? { expiresAt: expires } : {})
				}
			}
		}
		run()
		return () => { cancelled = true }
	}, []))

	const [forgetting, setForgetting] = useState<GuestOrderEntry | null>(null)

	const trackCard = (
		<QPCard title={t('store.guest.orders.track')} style={styles.card} testID="guest-track">
			<View style={styles.stack}>
				<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>{t('store.guest.orders.trackBody')}</Text>
				<QPInput
					prelabel={t('store.guest.orders.codeLabel')}
					value={codeText}
					onChangeText={setCodeText}
					placeholder={t('store.guest.orders.codePlaceholder')}
					autoCapitalize="characters"
					autoCorrect={false}
					maxLength={24}
					editable={!searching}
					testID="guest-track-code"
				/>
				{codeProblem && <Text style={[textStyles.caption, { color: theme.colors.dangerText }]}>{t('store.guest.orders.codeInvalid')}</Text>}
				<QPInput
					prelabel={t('store.guest.purchase.emailLabel')}
					value={emailText}
					onChangeText={setEmailText}
					placeholder={t('store.guest.purchase.emailPlaceholder')}
					keyboardType="email-address"
					autoCapitalize="none"
					autoCorrect={false}
					autoComplete="email"
					maxLength={191}
					editable={!searching}
					testID="guest-track-email"
				/>
				{emailProblem && <Text style={[textStyles.caption, { color: theme.colors.dangerText }]}>{t('store.guest.purchase.emailInvalid')}</Text>}
				<QPButton title={t('store.guest.orders.trackCta')} onPress={track} loading={searching} disabled={searching} testID="guest-track-submit" />
			</View>
		</QPCard>
	)

	return (
		<QPKeyboardAvoidingView style={containerStyles.subContainer}>
			<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={contentPadding} keyboardShouldPersistTaps="handled" testID="guest-orders">

				{hydrated && orders.length === 0 && !tracking && (
					<QPEmptyState
						icon="receipt"
						title={t('store.guest.orders.empty.title')}
						body={t('store.guest.orders.empty.body')}
						action={<QPButton title={t('store.guest.orders.track')} size="md" variant="secondary" onPress={() => setTracking(true)} testID="guest-track-open" />}
						testID="guest-orders-empty"
					/>
				)}

				{tracking && trackCard}

				{orders.length > 0 && (
					<QPCard flush style={styles.card} testID="guest-orders-list">
						{orders.map((order, index) => (
							<QPPressable
								key={order.code}
								onPress={() => navigation.navigate(ROUTES.GUEST_CHECKOUT, { code: order.code })}
								onLongPress={() => setForgetting(order)}
								style={[styles.row, index < orders.length - 1 && rowDivider(theme)]}
								accessibilityRole="button"
								testID={`guest-order-${index}`}
							>
								<View style={styles.rowTexts}>
									<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>
										{order.description || order.brand || order.code}
									</Text>
									<Text style={[textStyles.caption, { color: theme.colors.tertiaryText, fontFamily: theme.typography.fontFamily.mono }]} numberOfLines={1}>{order.code}</Text>
									<Text style={[textStyles.caption, { color: theme.colors.tertiaryText }]} numberOfLines={1}>
										{getShortDateTime(order.createdAt)}{order.totalUsd != null ? ` · $${order.totalUsd.toFixed(2)}` : ''}
									</Text>
								</View>
								<View style={styles.rowAside}>
									<QPStatusBadge status={guestBadgeStatus(order.lastStatus)} label={t(`store.guest.orders.statuses.${order.lastStatus ?? 'pending'}`)} size="sm" />
									<QPIconButton icon="trash" label={t('store.guest.orders.forget')} size={28} variant="plain" onPress={() => setForgetting(order)} testID={`guest-order-forget-${index}`} />
								</View>
							</QPPressable>
						))}
					</QPCard>
				)}

				{orders.length > 0 && !tracking && (
					<QPButton title={t('store.guest.orders.track')} variant="ghost" size="md" icon="magnifying-glass" onPress={() => setTracking(true)} style={styles.trackLink} testID="guest-track-open" />
				)}
			</ScrollView>

			<QPConfirmDialog
				visible={forgetting !== null}
				onClose={() => setForgetting(null)}
				onConfirm={() => { if (forgetting) { forget(forgetting.code) } setForgetting(null) }}
				title={t('store.guest.orders.forget')}
				body={t('store.guest.orders.forgetBody')}
				icon="trash"
				tone="danger"
				confirmLabel={t('store.guest.orders.forget')}
				testID="guest-order-forget-dialog"
			/>
		</QPKeyboardAvoidingView>
	)
}

const styles = StyleSheet.create({
	card: { marginTop: 12 },
	stack: { gap: 12 },
	row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
	rowTexts: { flex: 1, gap: 2 },
	rowAside: { alignItems: 'flex-end', gap: 4 },
	trackLink: { marginTop: 12, alignSelf: 'center' },
})

export default GuestOrders
