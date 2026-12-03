import { View, Text, Pressable } from 'react-native'
import { useTranslation } from 'react-i18next'
import type { TextStyle, ViewStyle } from 'react-native'
import type { NavigationProp } from '@react-navigation/native'

// Helpers
import { timeSince } from '../../helpers'

// Auth Context
import { useAuth } from '../../auth/AuthContext'

// Theme Context
import { useTheme } from '../../theme/ThemeContext'
import { useContainerStyles, useTextStyles } from '../../theme/themeUtils'

// Settings Context
import { useSettings } from '../../settings/SettingsContext'

// Routes
import { ROUTES } from '../../routes'

// Particles
import QPCoin from './QPCoin'
import QPAvatar from './QPAvatar'
import QPAppLogo from './QPAppLogo'
import TransactionSticker from './TransactionSticker'

// Stickers
import { parseTransactionDescription } from '../../helpers/stickers'

// Tipos
import type { Transaction, EmbeddedUser, TxWallet, TxWithdraw } from '../../types/domain'
import type { RootStackParamList } from '../../types/navigation'

/**
 * Transaction list row: coin logo or peer avatar, smart description, relative
 * time and a signed amount. Sign and color derive from whether the logged-in
 * user is the payer (red "-") or the receiver (green "+"). Descriptions stored
 * as `:sticker:<name>.webm` render as an animated TransactionSticker chip with
 * a directional "@user" label instead of text; empty descriptions fall back to
 * a derived label (deposit coin, withdraw method, app name, transfer peer…).
 * The amount honors the privacy `showBalance` setting ("***" when hidden), and
 * `index`/`totalItems` round only the group's outer corners so consecutive rows
 * read as a single card. Pressing navigates to the Transaction detail.
 *
 * @param props
 * @param props.transaction - Transaction with User/PaidBy/Wallet/Withdraw/App relations.
 * @param props.navigation - React Navigation object for the detail push.
 * @param props.index - Position in the list (corner rounding).
 * @param props.totalItems - List length (corner rounding).
 */
type Props = {
    transaction: Transaction
    navigation: NavigationProp<RootStackParamList>
    index?: number
    totalItems?: number
}

const QPTransaction = ({ transaction, navigation, index = 0, totalItems = 0 }: Props) => {

    // My user
    const { user } = useAuth()

    // Contexts
    const { t } = useTranslation()
    const { theme } = useTheme()
    // themeUtils.js declara `@returns {Object}`: sin claves hasta que se migre a TS
    const textStyles = useTextStyles(theme) as Record<string, TextStyle>
    const containerStyles = useContainerStyles(theme) as Record<string, ViewStyle>
    const { getSetting } = useSettings()
    const showBalance = getSetting('privacy', 'showBalance', true)

    // Determine border radius based on position
    const isFirst = index === 0
    const isLast = index === totalItems - 1
    // El grupo de filas se lee como UNA tarjeta: radio de tarjeta (12) solo en las esquinas de fuera
    const radius = theme.borderRadius.card
    const containerStyle = {
        borderRadius: isFirst || isLast ? radius : 0,
        borderTopLeftRadius: isFirst ? radius : 0,
        borderTopRightRadius: isFirst ? radius : 0,
        borderBottomLeftRadius: isLast ? radius : 0,
        borderBottomRightRadius: isLast ? radius : 0,
        marginBottom: isLast ? theme.spacing.smd : 0,
        // Medidas calcadas de WalletAssetRow (fila de activo de la wallet): 12 de
        // aire vertical y horizontal por fila. Espejado en TransactionSkeleton.
        paddingHorizontal: theme.spacing.smd,
        paddingVertical: theme.spacing.smd,
    }

    // Transaction data
    const { amount, description, User: owner = {} as Partial<EmbeddedUser>, PaidBy: paid_by = {} as Partial<EmbeddedUser>, Wallet: wallet = {} as Partial<TxWallet>, Withdraw: withdraw = {} as Partial<TxWithdraw>, App: app = null, BuyedService: buyedService = null, updated_at } = transaction

    const amountFloat = parseFloat(amount as string)
    const amountFixed = amountFloat.toFixed(2)

    // Wallet coin (deposits) or Withdraw payment_method (withdrawals)
    const wallet_coin = wallet?.Coin?.logo || wallet?.Coin?.tick || wallet?.wallet_type || withdraw?.payment_method || ''

    // My user is the owner of the transaction
    const user_uuid = user?.uuid || ''
    const paid_by_uuid = paid_by?.uuid || ''
    const isPaidByMe = user_uuid === paid_by_uuid
    const transactionSign = isPaidByMe ? '-' : '+'
    const transactionColor = isPaidByMe ? theme.colors.dangerText : theme.colors.successText

    // Sticker descriptions (e.g. ":sticker:lol.webm") render as animated chip,
    // not text. Fall back to the smart-text label only when there's no sticker.
    const parsedDescription = parseTransactionDescription(description as string)
    const isStickerDescription = parsedDescription.type === 'sticker'

    // Display description with smart fallback. Sin tope de caracteres: el Text corta a
    // una línea con «…» por el ancho real, así que cabe todo lo que permitan la fuente
    // elegida y la pantalla (el `substring` de 16 de antes cortaba a ciegas y sin «…»)
    const displayDescription = (description && description.trim())
        ? description.trim()
        : wallet_coin && !withdraw?.payment_method ? t('ui.transactionRow.deposit', { coin: wallet_coin })
        : withdraw?.payment_method ? t('ui.transactionRow.withdrawal', { method: withdraw.payment_method })
        : app?.name ? app.name
        : buyedService ? t('ui.transactionRow.servicePurchase')
        : isPaidByMe && owner?.username ? t('ui.transactionRow.sentTo', { username: owner.username })
        : !isPaidByMe && paid_by?.username ? t('ui.transactionRow.paymentFrom', { username: paid_by.username })
        : t('ui.transactionRow.transfer')

    // Navigate to transaction
    const navigateToTransaction = () => navigation.navigate(ROUTES.TRANSACTION, { transaction })

    return (
        <Pressable onPress={navigateToTransaction}>
            <View style={[containerStyles.box, { justifyContent: 'space-between' }, containerStyle]}>
                <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.smd }}>
                    {/* Orden de la web: moneda (depósito/retiro) → logo del comercio (App o mini-app) → avatar de la contraparte */}
                    {wallet_coin
                        ? <QPCoin coin={wallet_coin} size={40} />
                        : app?.logo
                            ? <QPAppLogo app={app} size={40} />
                            : <QPAvatar user={isPaidByMe ? owner : paid_by} size={40} />}
                    <View style={{ flex: 1, minWidth: 0 }}>
                        {isStickerDescription ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
                                <TransactionSticker name={parsedDescription.sticker} size={24} />
                                <Text style={[textStyles.h6, { color: theme.colors.secondaryText, flexShrink: 1 }]} numberOfLines={1}>
                                    {isPaidByMe ? `→ @${owner?.username || ''}` : `← @${paid_by?.username || ''}`}
                                </Text>
                            </View>
                        ) : (
                            <Text style={textStyles.h4} numberOfLines={1}>{displayDescription}</Text>
                        )}
                        <Text style={{ marginTop: 2, color: theme.colors.secondaryText, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.fontSize.sm }} numberOfLines={1}>{timeSince(updated_at)}</Text>
                    </View>
                </View>
                <View>
                    <Text style={[textStyles.h4, { color: transactionColor }]}>{showBalance ? `${transactionSign}${amountFixed}` : '***'}</Text>
                </View>
            </View>
        </Pressable>
    )
}

export default QPTransaction