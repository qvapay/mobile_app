import { View, Text } from 'react-native'
import { useTranslation } from 'react-i18next'
import QPIcon from '../../ui/particles/QPIcon'

import QPInput from '../../ui/particles/QPInput'
import QPPressable from '../../ui/particles/QPPressable'
import { keyFromFieldName } from './withdrawFees'
import { isWalletFieldName } from '../../helpers/addressHighlight'
import type { WorkingForm } from './withdrawFees'

import type { CoinWorkingField } from '../../types/domain'
import type { Theme } from '../../theme/ThemeContext'
import type { TextStyles } from '../../theme/themeUtils'

type WithdrawAccountFieldsProps = {
	workingFields: CoinWorkingField[]
	workingForm: WorkingForm
	onChangeField: (key: string, value: string) => void
	multilineKeys?: string[]
	/**
	 * Sustituye un grupo de campos (por clave slug) por un nodo propio, pintado en la
	 * posición del primero de ellos — la entrega de efectivo por zonas cambia provincia
	 * + municipio por sus dos selects encadenados.
	 */
	slot?: { keys: string[], node: React.ReactNode } | null
	/** Encabezado de la sección (por defecto, el del retiro). */
	title?: string
	/** Con él, un «librito» junto al título abre los métodos de pago guardados. */
	onOpenSaved?: () => void
	theme: Theme
	textStyles: TextStyles
}

// Dynamic "account data" inputs driven by the selected coin's working_data fields.
// `type: select` fields render as option chips (the backend validates the value
// against `field.options` and each option can carry a `fee_pct` surcharge, so
// free text would both 400 on submit and hide the real fee). The rest are text
// inputs. `multilineKeys` marks fields (by slugified key) that hold long
// payloads — e.g. the BTCLN wallet field with a BOLT11 invoice — so they wrap
// instead of scrolling, and disable autocapitalize/autocorrect that would
// corrupt them.
const WithdrawAccountFields = ({ workingFields, workingForm, onChangeField, multilineKeys = [], slot = null, title, onOpenSaved, theme, textStyles }: WithdrawAccountFieldsProps) => {
	const { t } = useTranslation()
	const slotAt = slot ? workingFields.findIndex((field) => slot.keys.includes(keyFromFieldName(field.name))) : -1
	return (
	<View style={{ marginTop: 20 }}>
		<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.spacing.sm }}>
			<Text style={[textStyles.h5, { color: theme.colors.secondaryText }]}>{title ?? t('withdraw.accountFields.title')}</Text>
			{onOpenSaved && (
				<QPPressable onPress={onOpenSaved} hitSlop={10} accessibilityLabel={t('withdraw.savedMethods.open')} testID="withdraw-saved-methods" style={{ padding: 4 }}>
					<QPIcon name="book" size={16} color={theme.colors.primaryInk} />
				</QPPressable>
			)}
		</View>
		{workingFields.map((field, index) => {
			const key = keyFromFieldName(field.name)

			if (slot && slot.keys.includes(key)) {
				return index === slotAt ? <View key={`slot-${key}`}>{slot.node}</View> : null
			}

			if (field.type === 'select' && Array.isArray(field.options) && field.options.length > 0) {
				const current = workingForm[key] || ''
				return (
					<View key={key} style={{ marginVertical: 6 }}>
						<Text style={[textStyles.h7, { color: theme.colors.tertiaryText, marginBottom: theme.spacing.sm }]}>{field.name}</Text>
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
							{field.options.map((opt) => {
								const value = String(opt.value)
								const selected = current === value
								const pct = Number(opt.fee_pct) || 0
								return (
									<QPPressable
										key={value}
										onPress={() => onChangeField(key, value)}
										style={{
											flexDirection: 'row',
											alignItems: 'center',
											gap: theme.spacing.xs,
											paddingHorizontal: theme.spacing.smd,
											minHeight: theme.controlHeight.sm,
											borderRadius: theme.borderRadius.full,
											backgroundColor: selected ? theme.colors.primary : 'transparent',
											borderWidth: 1,
											borderColor: selected ? theme.colors.primary : theme.colors.lineStrong,
										}}
										accessibilityRole="radio"
										accessibilityState={{ selected }}
									>
										<Text style={[textStyles.h7, { color: selected ? theme.colors.almostWhite : theme.colors.primaryText }]}>
											{value}
										</Text>
										{pct > 0 && (
											<Text style={[textStyles.caption, { color: selected ? theme.colors.almostWhite : theme.colors.warningText }]}>
												+{pct}%
											</Text>
										)}
									</QPPressable>
								)
							})}
						</View>
					</View>
				)
			}

			const isMultiline = multilineKeys.includes(key)
			return (
				<QPInput
					key={key}
					value={workingForm[key] || ''}
					onChangeText={(text) => onChangeField(key, text)}
					placeholder={field.name}
					keyboardType={field.type === 'number' ? 'numeric' : 'default'}
					style={{ marginVertical: 6 }}
					prefixIconName={isMultiline ? 'bolt' : 'id-card'}
					highlightAddress={isWalletFieldName(field.name)}
					{...(isMultiline && { multiline: true, autoCapitalize: 'none', autoCorrect: false })}
				/>
			)
		})}
	</View>
	)
}

export default WithdrawAccountFields
