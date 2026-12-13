import { useMemo, useState } from "react"
import { StyleSheet, Text, View } from "react-native"
import { useTranslation } from "react-i18next"

// Theme
import { useTheme } from "../../theme/ThemeContext"
import { scaleType, useTextStyles } from "../../theme/themeUtils"
import { useFieldFill } from "../../ui/SurfaceContext"

// UI
import QPCard from "../../ui/particles/QPCard"
import QPInput from "../../ui/particles/QPInput"
import QPPressable from "../../ui/particles/QPPressable"
import QPRadio from "../../ui/particles/QPRadio"
import QPSelectField from "../../ui/particles/QPSelectField"
import OptionPickerModal from "../../ui/OptionPickerModal"
import CountryPickerModal from "../../ui/CountryPickerModal"
import { countries } from "../../labels/countries"

// Logic
import { PAYER_NAME_MAX, PAYER_RELATIONSHIPS, payerNameValid, savedMethodId, savedMethodLabel } from "./p2pPayer"
import type { PayerChoice, PayerRelationship } from "./p2pPayer"
import type { SavedPaymentMethod } from "../withdraw/paymentMethodDetails"

type Props = {
	/** Métodos guardados de la moneda de la oferta (ya filtrados con `methodsForCoin`). */
	methods: SavedPaymentMethod[]
	value: PayerChoice
	onChange: (next: PayerChoice) => void
	testID?: string
}

type RowProps = { selected: boolean, title: string, subtitle?: string | null, onPress: () => void, testID: string }

const countryName = (code: string) => countries.find(c => c.code === code)?.name ?? code

/**
 * «¿Desde qué cuenta vas a pagar?» (Build 1, solo registro; calco de `PayerPicker` de qpweb).
 * Lo ve una cuenta de Cuba que paga el fiat con un método de EE. UU. al tomar una venta o al
 * publicar una compra: elige uno de sus métodos guardados de esa moneda o escribe el titular.
 * Va EN LA PANTALLA, nunca dentro del modal de aplicar: el país y el parentesco abren su propio
 * `<Modal>`, y uno encima de otro es el modal zombi de iOS. Reglas en `p2pPayer.ts`.
 */
const P2PPayerCard = ({ methods, value, onChange, testID = "p2p-payer" }: Props) => {

	const { t } = useTranslation()
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const [picker, setPicker] = useState<"country" | "relationship" | null>(null)
	const [countrySearch, setCountrySearch] = useState("")

	const set = (patch: Partial<PayerChoice>) => onChange({ ...value, ...patch })

	const relationshipOptions = useMemo(
		() => PAYER_RELATIONSHIPS.map(r => ({ value: r, label: t(`p2p.payer.relationships.${r}`) })),
		[t],
	)

	const rows = methods
		.map(m => ({ id: savedMethodId(m), label: savedMethodLabel(m, t("p2p.payer.savedFallback")) }))
		.filter((r): r is { id: string, label: { title: string, subtitle: string | null } } => !!r.id)

	const nameTouched = value.source === "typed" && value.name.trim().length > 0
	const nameError = nameTouched && !payerNameValid(value.name)

	return (
		<QPCard title={t("p2p.payer.title")} subtitle={t("p2p.payer.note")} icon="shield-halved" style={styles.card} testID={testID}>
			<View style={styles.rows} accessibilityRole="radiogroup" accessibilityLabel={t("p2p.payer.title")}>
				{rows.map(({ id, label }) => (
					<Row
						key={id}
						selected={value.source === "saved" && value.payment_method_id === id}
						title={label.title}
						subtitle={label.subtitle}
						onPress={() => set({ source: "saved", payment_method_id: id })}
						testID={`${testID}-saved-${id}`}
					/>
				))}
				<Row
					selected={value.source === "typed"}
					title={rows.length ? t("p2p.payer.otherAccount") : t("p2p.payer.typeWhoPays")}
					subtitle={t("p2p.payer.typedHint")}
					onPress={() => set({ source: "typed", payment_method_id: null })}
					testID={`${testID}-typed`}
				/>
			</View>

			{value.source === "typed" && (
				<View style={styles.fields}>
					<QPInput
						prelabel={t("p2p.payer.nameLabel")}
						placeholder={t("p2p.payer.nameLabel")}
						value={value.name}
						onChangeText={name => set({ name })}
						maxLength={PAYER_NAME_MAX}
						autoComplete="off"
						autoCorrect={false}
						autoCapitalize="words"
						testID={`${testID}-name`}
					/>
					{nameError && (
						<Text style={[textStyles.caption, styles.error, { color: theme.colors.dangerText, lineHeight: scaleType(theme, 17) }]} testID={`${testID}-name-error`}>
							{t("p2p.payer.nameInvalid")}
						</Text>
					)}
					<QPSelectField
						label={t("p2p.payer.countryLabel")}
						value={value.country ? countryName(value.country) : ""}
						placeholder={t("p2p.payer.countryLabel")}
						onPress={() => setPicker("country")}
						testID={`${testID}-country`}
					/>
				</View>
			)}

			{value.source !== null && (
				<View style={styles.fields}>
					<QPSelectField
						label={t("p2p.payer.relationshipLabel")}
						value={value.relationship ? t(`p2p.payer.relationships.${value.relationship}`) : ""}
						placeholder={t("p2p.payer.relationshipPlaceholder")}
						onPress={() => setPicker("relationship")}
						testID={`${testID}-relationship`}
					/>
				</View>
			)}

			<CountryPickerModal
				visible={picker === "country"}
				country={value.country}
				countrySearch={countrySearch}
				onChangeSearch={setCountrySearch}
				onSelect={code => { set({ country: code }); setPicker(null); setCountrySearch("") }}
				onClose={() => { setPicker(null); setCountrySearch("") }}
				theme={theme}
				textStyles={textStyles}
			/>
			<OptionPickerModal
				visible={picker === "relationship"}
				title={t("p2p.payer.relationshipTitle")}
				options={relationshipOptions}
				selected={value.relationship || undefined}
				onSelect={r => { set({ relationship: r as PayerRelationship }); setPicker(null) }}
				onClose={() => setPicker(null)}
			/>
		</QPCard>
	)
}

/** Opción de la lista: el campo hundido del anfitrión y el anillo de marca al elegirla. */
const Row = ({ selected, title, subtitle, onPress, testID }: RowProps) => {
	const { theme } = useTheme()
	const textStyles = useTextStyles(theme)
	const fill = useFieldFill()
	return (
		<QPPressable
			variant="opacity"
			onPress={onPress}
			accessibilityRole="radio"
			accessibilityState={{ checked: selected }}
			testID={testID}
			style={[
				styles.row,
				{
					backgroundColor: fill,
					borderRadius: theme.borderRadius.control,
					borderColor: selected ? theme.colors.primary : "transparent",
					paddingHorizontal: theme.spacing.smd,
					paddingVertical: theme.spacing.smd,
				},
			]}
		>
			<QPRadio selected={selected} />
			<View style={styles.rowTexts}>
				<Text style={[textStyles.h6, { color: theme.colors.primaryText, fontFamily: theme.typography.fontFamily.medium }]} numberOfLines={1}>{title}</Text>
				{!!subtitle && <Text style={[textStyles.caption, { color: theme.colors.secondaryText }]} numberOfLines={1}>{subtitle}</Text>}
			</View>
		</QPPressable>
	)
}

const styles = StyleSheet.create({
	card: { marginTop: 12 },
	rows: { gap: 8 },
	row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1 },
	rowTexts: { flex: 1, gap: 2 },
	fields: { marginTop: 12 },
	error: { marginTop: -4, marginBottom: 8 },
})

export default P2PPayerCard
