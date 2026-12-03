import { View, Text, Pressable } from "react-native"
import QPIcon from '../../ui/particles/QPIcon'

import type { StyleProp, ViewStyle } from "react-native"

import QPAvatar from "../../ui/particles/QPAvatar"
import { displayName } from "../../helpers/displayName"

import type { Theme } from "../../theme/ThemeContext"
import type { TextStyles } from "../../theme/themeUtils"
import type { P2PUser } from "../../types/domain"
import type { PeerStats } from "./p2pQueries"

type P2PPeerRowProps = {
	targetUser?: P2PUser | null
	wrapStyle?: StyleProp<ViewStyle>
	peerStats?: PeerStats | null
	peerReviewsCount?: number
	isOnline?: boolean
	onPress: (user: P2PUser) => void
	theme: Theme
	textStyles: TextStyles
}

// Single-row peer block: tappable avatar + name with stats inline.
// When peerStats is available it surfaces rating / completion / completed ops,
// otherwise it falls back to the @username line.
const P2PPeerRow = ({ targetUser, wrapStyle, peerStats, peerReviewsCount, isOnline, onPress, theme, textStyles }: P2PPeerRowProps) => {

	if (!targetUser) return null

	return (
		<View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, wrapStyle]}>
			<Pressable onPress={() => onPress(targetUser)} hitSlop={6}>
				<QPAvatar size={40} user={targetUser} isOnline={isOnline} />
			</Pressable>
			<View style={{ flex: 1 }}>
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
					<Text style={textStyles.h5} numberOfLines={1}>{displayName(targetUser)}</Text>
					{targetUser.kyc && <QPIcon name="circle-check" size={12} color={theme.colors.primaryInk} />}
					{targetUser.golden_check && <QPIcon name="crown" size={12} color={theme.colors.gold} />}
				</View>
				{peerStats ? (
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2 }}>
						<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
							<QPIcon name="star-solid" size={10} color={theme.colors.warning} />
							<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>
								{Number(peerStats.averageRating || 0).toFixed(1)} ({peerReviewsCount})
							</Text>
						</View>
						<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
							<QPIcon name="circle-check" size={10} color={theme.colors.successText} />
							<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>{Number(peerStats.completionRate || 0)}%</Text>
						</View>
						<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
							<QPIcon name="handshake" size={10} color={theme.colors.primaryInk} />
							<Text style={[textStyles.h7, { color: theme.colors.secondaryText }]}>{Number(peerStats.completedP2P || 0)}</Text>
						</View>
					</View>
				) : (
					<Text style={[textStyles.h6, { color: theme.colors.secondaryText }]} numberOfLines={1}>@{targetUser.username || ''}</Text>
				)}
			</View>
		</View>
	)
}

export default P2PPeerRow
