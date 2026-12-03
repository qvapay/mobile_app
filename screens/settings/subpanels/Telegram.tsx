import { useState, useEffect, useRef, useCallback } from 'react'
import { Text, View, ScrollView, Alert, Linking, AppState } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, tint, toneInk } from '../../../theme/themeUtils'

// UI Particles
import QPButton from '../../../ui/particles/QPButton'
import QPLoader from '../../../ui/particles/QPLoader'
import QPCard from '../../../ui/particles/QPCard'
import QPNotice from '../../../ui/particles/QPNotice'
import { QPBulletList } from '../../../ui/particles/QPList'
import { toast } from 'sonner-native'

// API
import { userApi } from '../../../api/userApi'

// User AuthContext
import { useAuth } from '../../../auth/AuthContext'
import useProfileRefresh from '../../../hooks/useProfileRefresh'
import usePullRefresh from '../../../hooks/usePullRefresh'

// Icons
import QPIcon from '../../../ui/particles/QPIcon'

// Telegram Component
const Telegram = () => {

    // Contexts
    const { t } = useTranslation()
    const { updateUser } = useAuth()
    const { theme } = useTheme()
    const textStyles = createTextStyles(theme)
    const containerStyles = createContainerStyles(theme)

    // States
    const [isLoading, setIsLoading] = useState(false)
    const [isLoadingData, setIsLoadingData] = useState(true)
    const [telegram, setTelegram] = useState('')
    const [telegram_id, setTelegramId] = useState('')

    // El perfil se relee en el AuthContext y no solo aquí: vincular ocurre en el bot, fuera
    // de la app, y sin esto el P2P seguía pidiendo Telegram hasta reiniciar
    const refreshProfile = useProfileRefresh()
    const loadUserData = useCallback(async () => {
        try {
            const profile = await refreshProfile()
            if (profile) {
                // `User` (types/domain) declara `telegram` en su índice unknown y
                // `telegram_id` como string|number|null — aquí ambos se guardan como texto.
                setTelegram(profile.telegram as string)
                setTelegramId(profile.telegram_id as string)
            }
        } finally { setIsLoadingData(false) }
    }, [refreshProfile])

    // Load user data on component mount
    useEffect(() => { loadUserData() }, [loadUserData])

    // Al volver del bot se relee: es justo cuando el vínculo acaba de cambiar
    const botOpenedRef = useRef(false)
    useEffect(() => {
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active' && botOpenedRef.current) {
                botOpenedRef.current = false
                loadUserData()
            }
        })
        return () => sub.remove()
    }, [loadUserData])

    const refreshControl = usePullRefresh(loadUserData)

    // Verify Telegram
    const handleVerifyTelegram = async () => {
        try {
            setIsLoading(true)
            const result = await userApi.getTelegramVerificationLink()
            if (result.success && result.data) {
                // getTelegramVerificationLink declara `ApiResult<unknown>`: el backend ha
                // mandado el enlace bajo cuatro nombres distintos — forma local del envelope.
                const payload = result.data as { verificationLink?: string, link?: string, url?: string, data?: { verificationLink?: string } }
                const link = payload.verificationLink || payload.link || payload.url || payload.data?.verificationLink
                if (link) {
                    botOpenedRef.current = true
                    await Linking.openURL(link)
                } else {
                    toast.error(t('settings.telegram.toasts.linkFailed'))
                }
                // La guarda de arriba mezcla `success` y `data`, así que aquí TS no estrecha a ApiFailure.
            } else { toast.error((result as { error?: string }).error || t('settings.telegram.toasts.verifyFailed')) }
        } catch (error) {
            toast.error(t('settings.telegram.toasts.verifyFailed'))
        } finally { setIsLoading(false) }
    }

    // Remove Telegram
    const handleRemoveTelegram = async () => {
        Alert.alert(
            t('settings.telegram.alerts.removeTitle'),
            t('settings.telegram.alerts.removeBody'),
            [
                { text: t('common.actions.cancel'), style: 'cancel' },
                {
                    text: t('common.actions.delete'),
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            setIsLoading(true)
                            const result = await userApi.removeTelegram()
                            if (result.success) {
                                setTelegram('')
                                setTelegramId('')
                                if (updateUser) { updateUser({ telegram: null, telegram_id: null, telegram_chat_id: null }) }
                                toast.success(t('settings.telegram.toasts.unlinked'))
                            } else { toast.error(result.error || t('settings.telegram.toasts.unlinkFailed')) }
                        } catch (error) {
                            toast.error(t('settings.telegram.toasts.unlinkFailed'))
                        } finally { setIsLoading(false) }
                    }
                }
            ]
        )
    }

    // Loading state
    if (isLoadingData) { return (<QPLoader />) }

    return (
        <View style={[containerStyles.subContainer, { justifyContent: 'space-between' }]}>
            <ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>

                <Text style={textStyles.h1}>Telegram</Text>
                <Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
                    {telegram_id ? t('settings.telegram.subtitleLinked') : t('settings.telegram.subtitleUnlinked')}
                </Text>

                {/* Status icon */}
                <View style={{ alignItems: 'center', paddingVertical: theme.spacing.xl }}>
                    <View style={{
                        width: 64,
                        height: 64,
                        borderRadius: 32,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: tint(theme, telegram_id ? 'success' : 'warning'),
                    }}>
                        <QPIcon
                            name="telegram"
                            size={28}
                            color={toneInk(theme, telegram_id ? 'success' : 'warning')}
                        />
                    </View>
                    {telegram_id && telegram && (
                        <Text style={[textStyles.h3, { color: theme.colors.primaryText, marginTop: theme.spacing.md }]}>
                            @{telegram.replace('@', '')}
                        </Text>
                    )}
                </View>

                {telegram_id ? (
                    <>
                        {/* Benefits when connected */}
                        <QPCard title={t('settings.telegram.linked.title')}>
                            <QPBulletList items={[
                                { icon: 'arrow-right-arrow-left', title: t('settings.telegram.linked.item1') },
                                { icon: 'shield-halved', title: t('settings.telegram.linked.item2') },
                                { icon: 'handshake', title: t('settings.telegram.linked.item3') },
                            ]} />
                        </QPCard>
                    </>
                ) : (
                    <>
                        {/* Benefits when not connected */}
                        <QPCard title={t('settings.telegram.unlinked.title')}>
                            <QPBulletList tone="primary" items={[
                                { icon: 'bolt', title: t('settings.telegram.unlinked.item1') },
                                { icon: 'bell', title: t('settings.telegram.unlinked.item2') },
                                { icon: 'handshake', title: t('settings.telegram.unlinked.item3') },
                            ]} />
                        </QPCard>

                        {/* How it works */}
                        <QPNotice tone="info" style={{ marginTop: theme.spacing.smd }}>{t('settings.telegram.unlinked.info')}</QPNotice>
                    </>
                )}

            </ScrollView>

            <View style={containerStyles.bottomButtonContainer}>
                {telegram_id ? (
                    <QPButton
                        title={t('settings.telegram.unlinkButton')}
                        onPress={handleRemoveTelegram}
                        loading={isLoading}
                        disabled={isLoading}
                        variant="dangerOutline"
                    />
                ) : (
                    <QPButton
                        title={t('settings.telegram.linkButton')}
                        onPress={handleVerifyTelegram}
                        loading={isLoading}
                        disabled={isLoading}
                    />
                )}
            </View>
        </View>
    )
}

export default Telegram
