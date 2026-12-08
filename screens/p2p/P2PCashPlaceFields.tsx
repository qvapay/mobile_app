import { useMemo, useState } from "react"
import { StyleSheet, Text, View } from "react-native"
import { useTranslation } from "react-i18next"

import QPSelectField from "../../ui/particles/QPSelectField"
import OptionPickerModal from "../../ui/OptionPickerModal"
import { CU_PROVINCES } from "../../ui/store/cubaGeo"
import { canonicalMunicipality, municipalitiesOf } from "../../ui/store/cubaAddress"
import { provinceCodeOf, provinceNameOf } from "./p2pCashPlace"

import type { Theme } from "../../theme/ThemeContext"
import type { TextStyles } from "../../theme/themeUtils"

type P2PCashPlaceFieldsProps = {
	/** Lo que hay en el campo de provincia (el NOMBRE del catálogo, o '' sin elegir). */
	province: string
	/** Lo que hay en el campo de municipio (nombre canónico, o ''). */
	municipality: string
	/** Escribe los DOS campos a la vez: cambiar de provincia vacía el municipio. */
	onChange: (place: { province: string, municipality: string }) => void
	theme: Theme
	textStyles: TextStyles
}

/**
 * Provincia y municipio de una oferta de efectivo, elegidos del catálogo del país (16
 * provincias con la Isla de la Juventud, 168 municipios) en vez de escritos: así el servidor
 * reconoce el lugar y lo enseña en el mercado («Playa, La Habana»). En `details` viajan el
 * nombre de la provincia y el del municipio, que es lo que lee la contraparte en «Datos de pago».
 * Reglas en `p2pCashPlace.ts`.
 */
const P2PCashPlaceFields = ({ province, municipality, onChange, theme, textStyles }: P2PCashPlaceFieldsProps) => {

	const { t } = useTranslation()
	const [picker, setPicker] = useState<"province" | "municipality" | null>(null)

	const code = provinceCodeOf(province)
	const provinceName = provinceNameOf(code) ?? ""
	const municipalityName = code ? canonicalMunicipality(code, municipality) ?? "" : ""

	const provinceOptions = useMemo(() => CU_PROVINCES.map(p => ({ value: p.code, label: p.name })), [])
	const municipalityOptions = useMemo(() => municipalitiesOf(code).map(m => ({ value: m, label: m })), [code])

	const pickProvince = (next: string) => {
		setPicker(null)
		if (next === code) return
		onChange({ province: provinceNameOf(next) ?? "", municipality: "" })
	}

	const pickMunicipality = (next: string) => {
		setPicker(null)
		onChange({ province: provinceName, municipality: next })
	}

	return (
		<View>
			<QPSelectField
				value={provinceName}
				placeholder={t("p2p.create.form.place.province")}
				onPress={() => setPicker("province")}
				testID="p2p-cash-province"
			/>
			<QPSelectField
				value={municipalityName}
				placeholder={code ? t("p2p.create.form.place.municipality") : t("p2p.create.form.place.provinceFirst")}
				disabled={!code}
				onPress={() => setPicker("municipality")}
				testID="p2p-cash-municipality"
			/>
			<Text style={[textStyles.caption, styles.note, { color: theme.colors.secondaryText }]}>
				{t("p2p.create.form.place.visibility")}
			</Text>

			<OptionPickerModal
				visible={picker === "province"}
				title={t("p2p.create.form.place.provinceTitle")}
				options={provinceOptions}
				selected={code ?? undefined}
				searchable
				onSelect={pickProvince}
				onClose={() => setPicker(null)}
			/>
			<OptionPickerModal
				visible={picker === "municipality"}
				title={t("p2p.create.form.place.municipalityTitle", { province: provinceName })}
				options={municipalityOptions}
				selected={municipalityName || undefined}
				searchable
				onSelect={pickMunicipality}
				onClose={() => setPicker(null)}
			/>
		</View>
	)
}

const styles = StyleSheet.create({
	note: { marginTop: 2, marginBottom: 4 },
})

export default P2PCashPlaceFields
