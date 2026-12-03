import { View, Text } from 'react-native'
import { useTranslation } from 'react-i18next'

import { parseTransactionDescription } from '../../helpers/stickers'
import TransactionSticker from '../../ui/particles/TransactionSticker'
import ProfileContainerHorizontal from '../../ui/ProfileContainerHorizontal'
import QPFitText from '../../ui/particles/QPFitText'
import QPCard from '../../ui/particles/QPCard'
import QPKeyValueRow from '../../ui/particles/QPKeyValueRow'

import type { P2PUser } from '../../types/domain'
import type { Theme } from '../../theme/ThemeContext'
import { scaleType } from '../../theme/themeUtils'
import type { TextStyles, ContainerStyles } from '../../theme/themeUtils'

type TransferSummaryCardsProps = {
	recipientUser: Partial<P2PUser> | null
	sendAmount: string
	description: string
	isUserOnline: (userId?: string | null) => boolean
	theme: Theme
	textStyles: TextStyles
	containerStyles: ContainerStyles
}

// Read-only transfer summary: amount, recipient, optional message, and fee/total.
const TransferSummaryCards = ({ recipientUser, sendAmount, description, isUserOnline, theme, textStyles }: TransferSummaryCardsProps) => {

	const { t } = useTranslation()
	const parsedDescription = parseTransactionDescription(description)
	const isStickerDescription = parsedDescription.type === 'sticker'
	const cardStyle = { marginVertical: theme.spacing.sm }

	return (
		<>
			{/* Amount */}
			<View style={{ alignItems: 'center', paddingVertical: theme.spacing.mdl }}>
				<QPFitText style={[textStyles.amount, { fontSize: theme.typography.fontSize.display }]}>
					${sendAmount}
				</QPFitText>
			</View>

			{/* Recipient Card */}
			<QPCard title={t('transactions.summary.recipient')} style={cardStyle}>
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
					{/* `recipientUser` arranca en `null` mientras se resuelve el perfil y
					    ProfileContainerHorizontal solo declara `undefined` (su default `{}`
					    no cubre `null`). Cast local para no tocar el runtime existente. */}
					<ProfileContainerHorizontal user={recipientUser as Partial<P2PUser> | undefined} isOnline={isUserOnline(recipientUser?.uuid)} />
				</View>
			</QPCard>

			{/* Message Card */}
			{description && (
				<QPCard title={t('transactions.summary.message')} style={cardStyle}>
					{isStickerDescription ? (
						<View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.smd }}>
							<TransactionSticker name={parsedDescription.sticker} size={72} />
							<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]}>
								{/* `type === 'sticker'` garantiza `sticker` no nulo, pero
								    ParsedTransactionDescription no es unión discriminada */}
								{parsedDescription.sticker!.replace('.webm', '')}
							</Text>
						</View>
					) : (
						<Text style={[textStyles.h6, { color: theme.colors.primaryText, lineHeight: scaleType(theme, 20) }]}>
							"{description}"
						</Text>
					)}
				</QPCard>
			)}

			{/* Transaction Details */}
			<QPCard title={t('transactions.summary.details')} style={[cardStyle, { paddingBottom: theme.spacing.xs }]}>
				<QPKeyValueRow label={t('transactions.summary.fee')} value="$0.00 QUSD" numeric />
				<QPKeyValueRow label={t('transactions.summary.totalToSend')} value={`$${sendAmount} QUSD`} total last />
			</QPCard>
		</>
	)
}

export default TransferSummaryCards
