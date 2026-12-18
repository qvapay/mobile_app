import { useRef } from 'react'
import { View, Text, TextInput, Pressable, Switch, StyleSheet } from 'react-native'
import { SurfaceHost } from '../../ui/SurfaceContext'
import QPIcon from '../../ui/particles/QPIcon'
import { useTranslation } from 'react-i18next'

import QPAmountCard from '../../ui/QPAmountCard'
import QPFlipButton, { FLIP_BUTTON_SIZE } from '../../ui/particles/QPFlipButton'
import QPInput from '../../ui/particles/QPInput'
import QPSwitch from '../../ui/particles/QPSwitch'
import QPBadge from '../../ui/particles/QPBadge'
import QPSectionHeader from '../../ui/particles/QPSectionHeader'
import P2PApplicantRequirementsPicker from './P2PApplicantRequirementsPicker'
import P2PCashPlaceFields from './P2PCashPlaceFields'
import type { CashPlaceKeys } from './p2pCashPlace'
import { activeRequirementsCount, P2P_MESSAGE_MAX } from './p2pApplicantRequirements'
import { applyAmount, applyRate, applyReceive, receiveDecimals } from './p2pCreateRate'
import type { RateFields } from './p2pCreateRate'
import { scaleType, tint } from '../../theme/themeUtils'

import { isWalletFieldName } from '../../helpers/addressHighlight'
import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles, ContainerStyles } from '../../theme/themeUtils'
import type { Coin, CoinWorkingField, User } from '../../types/domain'
import type { P2PCreateFormState, SetP2PCreateField } from './P2PCreate'

type P2PCreateFormProps = {
	form: P2PCreateFormState
	onField: SetP2PCreateField
	selectedCoin: Coin | null
	/** Campos de destino de la moneda (`working_data`), ya parseados por la pantalla. */
	workingFields: CoinWorkingField[]
	/** Valores tecleados, indexados por la clave normalizada del nombre del campo. */
	workingForm: Record<string, string>
	onChangeWorkingField: (key: string, value: string) => void
	/**
	 * Moneda de efectivo: claves de Provincia y Municipio, que se eligen del catálogo del país
	 * (`P2PCashPlaceFields`) en vez de escribirse. null = todos los campos de texto, como siempre.
	 */
	cashPlace?: CashPlaceKeys | null
	onOpenCoinPicker: () => void
	onLaunchSavedMethods: () => void
	/** Puede publicar por rango (KYC aprobado, mismo gate que `canCreateFlexibleOffers` de qpweb). */
	canCreateFlexible: boolean
	/** Al abrir las opciones avanzadas: `y` de su tarjeta dentro del scroll, ya con el alto nuevo. */
	onRevealAdvanced?: (y: number) => void
	user: User
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

const keyFromFieldName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
import { percentAmount, sanitizeAmountInput } from '../../helpers/amountInput'
import { displayTick } from '../../helpers/displayTick'

// Create-offer form body: type switch, QUSD⇄coin amounts, live ratio, per-coin
// account fields, advanced options and the optional GOLD custom message.
const PERCENT_CHIPS = [25, 50, 100] as const

const P2PCreateForm = ({ form, onField, selectedCoin, workingFields, workingForm, onChangeWorkingField, cashPlace = null, onOpenCoinPicker, onLaunchSavedMethods, canCreateFlexible, onRevealAdvanced, user, theme, textStyles, containerStyles }: P2PCreateFormProps) => {

	const { t } = useTranslation()
	const { type, amount, receive, rate, rateFrom, message, advancedOpen, onlyVIP, privateOffer, flexible, orderMin, orderMax, requirements } = form
	const isGold = !!user?.golden_check
	const advancedCount = [onlyVIP, privateOffer, isGold && !!message.trim()].filter(Boolean).length + activeRequirementsCount(requirements)

	// Abrir el acordeón lo sube a la vista: su contenido nace debajo del botón de publicar y,
	// sin esto, tocar la cabecera parecía no hacer nada. Se avisa desde `onLayout` (ya con
	// el alto nuevo) y no al tocar, cuando el scroll aún no tiene sitio al que ir
	const revealPending = useRef(false)

	const balance = Number(user?.balance) || 0

	// Posición del primero de los campos de lugar (efectivo): ahí van los dos selectores
	const cashPlaceAt = cashPlace
		? workingFields.findIndex(f => [cashPlace.provinceKey, cashPlace.municipalityKey].includes(keyFromFieldName(f.name)))
		: -1

	// Importe, recibido y tasa se mueven juntos (reglas en p2pCreateRate): solo se
	// escribe lo que cambió
	const decimals = receiveDecimals(selectedCoin)
	const fields: RateFields = { amount, receive, rate, rateFrom }
	const setRateFields = (next: RateFields) => {
		if (next.amount !== amount) onField('amount', next.amount)
		if (next.receive !== receive) onField('receive', next.receive)
		if (next.rate !== rate) onField('rate', next.rate)
		if ((next.rateFrom ?? '') !== rateFrom) onField('rateFrom', next.rateFrom ?? '')
	}
	const onAmount = (v: string) => setRateFields(applyAmount(fields, v, decimals))

	/**
	 * Porcentajes del saldo, solo al VENDER: comprando se entrega moneda, no saldo, así que
	 * un chip sobre el saldo QvaPay no significaría nada.
	 */
	const chips = type === 'sell' && balance > 0
		? PERCENT_CHIPS.map(percent => ({
			key: String(percent),
			label: percent === 100 ? t('p2p.create.form.max') : `${percent}%`,
			onPress: () => onAmount(percentAmount(balance, percent)),
		}))
		: undefined

	// La tasa ocupa el sitio del saldo en la segunda tarjeta, que es donde se mira
	// mientras se teclea, y se EDITA ahí (como en la web): quien publica varias ofertas
	// pone su tasa una vez y cada importe calcula lo que recibe
	const rateField = selectedCoin ? (
		<View style={styles.rateRow}>
			<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>1 QUSD =</Text>
			<TextInput
				value={rate}
				onChangeText={(v) => setRateFields(applyRate(fields, sanitizeAmountInput(v, 8), decimals))}
				placeholder="0"
				placeholderTextColor={theme.colors.placeholder}
				keyboardType="decimal-pad"
				maxLength={16}
				selectTextOnFocus
				accessibilityLabel={t('p2p.create.form.rate', { tick: displayTick(selectedCoin.tick) })}
				style={[styles.rateInput, {
					height: scaleType(theme, 26),
					backgroundColor: tint(theme, 'primary'),
					color: theme.colors.primaryInk,
					borderRadius: theme.borderRadius.control,
					fontFamily: theme.typography.fontFamily.semiBold,
					fontSize: theme.typography.fontSize.sm,
				}]}
			/>
			<Text style={[textStyles.h6, styles.rateTick, { color: theme.colors.secondaryText }]} numberOfLines={1}>{displayTick(selectedCoin.tick)}</Text>
		</View>
	) : undefined

	return (
		<>
			{/* Type Selector */}
			<QPSwitch
				value={type === 'buy' ? 'left' : 'right'}
				onChange={(side) => onField('type', side === 'left' ? 'buy' : 'sell')}
				leftText={t('p2p.common.buy')}
				rightText={t('p2p.common.sell')}
				leftColor={theme.colors.danger}
				rightColor={theme.colors.successFill}
				rightTextColor={theme.colors.successFillText}
			/>

			{/* Las dos tarjetas: las MISMAS del swap de la wallet y del retiro. Una oferta P2P
			    es una conversión, y leerla igual que las otras es lo que evita tener que
			    aprender tres pantallas para la misma operación. */}
			<View style={styles.cards}>
				<QPAmountCard
					label={type === 'buy' ? t('p2p.common.buy') : t('p2p.common.sell')}
					token={{
						symbol: 'QUSD',
						icon: { kind: 'wallet', logoTick: 'qusd', networkTick: null },
					}}
					amount={amount}
					onChangeAmount={(v: string) => onAmount(sanitizeAmountInput(v))}
					chips={chips}
					fiatLabel=""
					balanceLabel={`$${user?.balance || 0}`}
					accessibilityLabel={type === 'buy' ? t('p2p.common.buy') : t('p2p.common.sell')}
				/>

				{/* En flujo con márgenes negativos: monta sobre la junta sin medir las tarjetas */}
				<View style={styles.flipWrap} pointerEvents="box-none">
					<QPFlipButton accessibilityLabel={type === 'buy' ? t('p2p.create.form.send') : t('p2p.create.form.receive')} />
				</View>

				<QPAmountCard
					label={type === 'buy' ? t('p2p.create.form.send') : t('p2p.create.form.receive')}
					hint={selectedCoin?.network ?? undefined}
					token={{
						symbol: selectedCoin ? displayTick(selectedCoin.tick) : t('p2p.common.coin'),
						icon: selectedCoin ? { kind: 'wallet', logoTick: selectedCoin.logo, networkTick: selectedCoin.network ?? null } : { kind: 'balance' },
						onPress: onOpenCoinPicker,
					}}
					amount={receive}
					onChangeAmount={(v: string) => setRateFields(applyReceive(fields, sanitizeAmountInput(v, 8)))}
					fiatLabel=""
					balanceLabel=""
					balanceAccessory={rateField}
					accessibilityLabel={type === 'buy' ? t('p2p.create.form.send') : t('p2p.create.form.receive')}
				/>
			</View>

			{/* Por rango (toda cuenta con KYC; el backend responde 403 a las demás): la oferta
			    se reparte en órdenes entre un mínimo y un máximo hasta agotarse */}
			{canCreateFlexible && (
				<View style={[containerStyles.card, { flexDirection: 'column', alignItems: 'stretch', marginTop: 8 }]}>
					<SurfaceHost tone="surface">
						<View style={styles.switchRow}>
							<View style={{ flex: 1, paddingRight: 12 }}>
								<Text style={textStyles.h6}>{t('p2p.flexible.create.toggle')}</Text>
								<Text style={[textStyles.h7, { color: theme.colors.secondaryText, marginTop: 2 }]}>{t('p2p.flexible.create.toggleHint')}</Text>
							</View>
							<Switch value={flexible} onValueChange={(v) => onField('flexible', v)} trackColor={{ true: theme.colors.primary }} />
						</View>
						{flexible && (
							<View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
								<View style={{ flex: 1 }}>
									<QPInput value={orderMin} onChangeText={(v) => onField('orderMin', sanitizeAmountInput(v))} placeholder="0.00" keyboardType="decimal-pad" prelabel={t('p2p.flexible.orderMin')} />
								</View>
								<View style={{ flex: 1 }}>
									<QPInput value={orderMax} onChangeText={(v) => onField('orderMax', sanitizeAmountInput(v))} placeholder={amount || '0.00'} keyboardType="decimal-pad" prelabel={t('p2p.flexible.orderMax')} />
								</View>
							</View>
						)}
					</SurfaceHost>
				</View>
			)}

			{/* Details: Coin working data */}
			{selectedCoin && workingFields.length > 0 && (
				<View style={{ marginTop: 12, marginBottom: 8 }}>
					<QPSectionHeader
						title={t('p2p.create.form.detailsTitle')}
						style={{ marginBottom: 4 }}
						action={(
							<Pressable onPress={onLaunchSavedMethods} hitSlop={8} accessibilityRole="button">
								<QPIcon name="book" size={16} color={theme.colors.primaryInk} />
							</Pressable>
						)}
					/>

					{workingFields.map((field, index) => {
						const key = keyFromFieldName(field.name)
						// Provincia + municipio: los dos selectores van donde estaba el primero de los dos campos
						if (cashPlace && (key === cashPlace.provinceKey || key === cashPlace.municipalityKey)) {
							if (index !== cashPlaceAt) return null
							return (
								<P2PCashPlaceFields
									key="cash-place"
									province={workingForm[cashPlace.provinceKey] || ''}
									municipality={workingForm[cashPlace.municipalityKey] || ''}
									onChange={(place) => {
										onChangeWorkingField(cashPlace.provinceKey, place.province)
										onChangeWorkingField(cashPlace.municipalityKey, place.municipality)
									}}
									theme={theme}
									textStyles={textStyles}
								/>
							)
						}
						return (
							<QPInput
								key={key}
								value={workingForm[key] || ''}
								onChangeText={(text) => onChangeWorkingField(key, text)}
								placeholder={field.name}
								keyboardType={field.type === 'number' ? 'numeric' : 'default'}
								style={{ marginVertical: 6 }}
								highlightAddress={isWalletFieldName(field.name)}
							/>
						)
					})}
				</View>
			)}

			{/* Opciones avanzadas: UN acordeón (audiencia, privacidad, mensaje y requisitos),
			    como el wizard web; el contador dice cuántas hay activas con el acordeón cerrado */}
			<View
				style={[containerStyles.card, { flexDirection: 'column', alignItems: 'stretch' }]}
				onLayout={(e) => {
					if (!revealPending.current || !advancedOpen) return
					revealPending.current = false
					onRevealAdvanced?.(e.nativeEvent.layout.y)
				}}
			>
				<SurfaceHost tone="surface">
					<Pressable
						onPress={() => { revealPending.current = !advancedOpen; onField('advancedOpen', !advancedOpen) }}
						style={containerStyles.rowBetween}
						hitSlop={10}
						accessibilityRole="button"
						accessibilityState={{ expanded: advancedOpen }}
					>
						<View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
							<QPIcon name="sliders" size={16} color={theme.colors.primaryText} />
							<Text style={[textStyles.h5, { marginLeft: 8 }]}>{t('p2p.create.form.advanced')}</Text>
							{advancedCount > 0 && (
								<QPBadge tone="warning" size="sm" label={t('p2p.create.form.activeCount', { count: advancedCount })} style={styles.badge} />
							)}
						</View>
						<QPIcon name={advancedOpen ? 'angle-up' : 'angle-down'} size={18} color={theme.colors.primaryText} />
					</Pressable>

					{advancedOpen && (
						<View style={{ marginTop: 16, gap: 12 }}>
							<View style={styles.switchRow}>
								<Text style={textStyles.h6}>{t('p2p.common.onlyVipUsers')}</Text>
								<Switch value={onlyVIP} onValueChange={(v) => onField('onlyVIP', v)} trackColor={{ true: theme.colors.primary }} />
							</View>
							<View style={styles.switchRow}>
								<View style={{ flex: 1, paddingRight: 12 }}>
									<Text style={textStyles.h6}>{t('p2p.create.form.privateOffer')}</Text>
									<Text style={[textStyles.h7, { color: theme.colors.secondaryText, marginTop: 2 }]}>{t('p2p.create.form.privateOfferHint')}</Text>
								</View>
								<Switch value={privateOffer} onValueChange={(v) => onField('privateOffer', v)} trackColor={{ true: theme.colors.primary }} />
							</View>

							{/* Mensaje personalizado: solo GOLD. Al resto se le enseña bloqueado (como en la
							    web) para que sepa que existe, en vez de esconderlo */}
							<View>
								<View style={[styles.switchRow, { marginBottom: 4 }]}>
									<Text style={textStyles.h6}>{t('p2p.create.form.customMessage')}</Text>
									{isGold
										? <Text style={[textStyles.caption, { color: theme.colors.secondaryText }]}>{message.length}/{P2P_MESSAGE_MAX}</Text>
										: (
											<View style={styles.goldTag}>
												<QPIcon name="crown" size={11} color={theme.colors.gold} />
												<Text style={[textStyles.caption, { color: theme.colors.gold, fontFamily: theme.typography.fontFamily.semiBold }]}>{t('p2p.create.form.goldOnly')}</Text>
											</View>
										)}
								</View>
								{/* Bloqueado no recibe toques: un campo nativo, aunque no sea editable, se
								    queda con el inicio del arrastre y el scroll arrancaba a tirones */}
								<View pointerEvents={isGold ? 'auto' : 'none'}>
								<QPInput
									value={message}
									onChangeText={(v) => onField('message', v.slice(0, P2P_MESSAGE_MAX))}
									placeholder={isGold ? t('p2p.create.form.customMessagePlaceholder') : t('p2p.create.form.goldOnlyHint')}
									keyboardType="default"
									maxLength={P2P_MESSAGE_MAX}
									editable={isGold}
									style={isGold ? undefined : { opacity: 0.5 }}
								/>
								</View>
							</View>

							<View style={[styles.divider, { backgroundColor: theme.colors.line }]} />

							<P2PApplicantRequirementsPicker
								value={requirements}
								onChange={(next) => onField('requirements', next)}
								theme={theme}
								textStyles={textStyles}
							/>
						</View>
					)}
				</SurfaceHost>
			</View>
		</>
	)
}

const styles = StyleSheet.create({
	cards: { marginTop: 12, marginBottom: 8 },
	// Deja 6 px de junta entre las dos tarjetas, igual que en el swap y en el retiro
	flipWrap: { alignItems: 'center', marginVertical: -(FLIP_BUTTON_SIZE / 2) + 3, zIndex: 2, elevation: 2 },
	badge: { marginLeft: 8, alignSelf: 'center' },
	goldTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
	rateRow: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
	// Píldora teñida como los chips de porcentaje: se lee como tocable sin icono de lápiz
	rateInput: { minWidth: 56, maxWidth: 140, paddingHorizontal: 8, paddingVertical: 0, textAlign: 'center' },
	rateTick: { flexShrink: 1 },
	divider: { height: StyleSheet.hairlineWidth, marginVertical: 2 },
	switchRow: {
		paddingVertical: 4,
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
	},
})

export default P2PCreateForm
