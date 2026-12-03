import { useState, useEffect } from 'react'
import { View, Text, ScrollView, Alert, Switch } from 'react-native'
import { useTranslation } from 'react-i18next'

// Theme
import { useTheme } from '../../../theme/ThemeContext'
import { createTextStyles, createContainerStyles, tint, toneInk } from '../../../theme/themeUtils'

// Settings
import { useSettings } from '../../../settings/SettingsContext'

// Biometric utilities
import { getSupportedBiometryType, hasBiometricCredentials, removeBiometricCredentials } from '../../../api/client'

// Icons
import QPIcon from '../../../ui/particles/QPIcon'
import FaceIDIcon from '../../../ui/particles/FaceIDIcon'

// Notifications
import { toast } from 'sonner-native'

// UI
import QPLoader from '../../../ui/particles/QPLoader'
import QPCard from '../../../ui/particles/QPCard'
import QPResultHero from '../../../ui/particles/QPResultHero'
import { QPBulletList } from '../../../ui/particles/QPList'

// Biometrics Settings Screen
const Biometrics = () => {

    // Contexts
    const { t } = useTranslation()
    const { theme } = useTheme()
    const { updateSettings } = useSettings()
    const textStyles = createTextStyles(theme)
    const containerStyles = createContainerStyles(theme)

    // States
    const [isLoading, setIsLoading] = useState(true)
    // string plano: el enum BIOMETRY_TYPE del keychain se compara contra literales.
    const [biometryType, setBiometryType] = useState<string | null>(null)
    const [biometricsActive, setBiometricsActive] = useState(false)

    useEffect(() => {
        const checkBiometrics = async () => {
            // Independientes: en paralelo, no una detrás de otra
            const [type, has] = await Promise.all([getSupportedBiometryType(), hasBiometricCredentials()])
            setBiometryType(type)
            setBiometricsActive(has)
            setIsLoading(false)
        }
        checkBiometrics()
    }, [])

    const biometricLabel = biometryType === 'FaceID' ? 'Face ID' : biometryType === 'TouchID' ? 'Touch ID' : t('settings.biometrics.fingerprint')

    // Toggle biometrics
    const handleToggle = async (value: boolean) => {
        if (!value) {
            Alert.alert(
                t('settings.biometrics.alerts.disableTitle', { label: biometricLabel }),
                t('settings.biometrics.alerts.disableBody', { label: biometricLabel }),
                [
                    { text: t('common.actions.cancel'), style: 'cancel' },
                    {
                        text: t('settings.biometrics.alerts.disableConfirm'),
                        style: 'destructive',
                        onPress: async () => {
                            await removeBiometricCredentials()
                            await updateSettings('security', { biometricsEnabled: false })
                            setBiometricsActive(false)
                            toast.success(t('settings.biometrics.toasts.disabled', { label: biometricLabel }))
                        }
                    }
                ]
            )
        } else {
            Alert.alert(biometricLabel, t('settings.biometrics.alerts.enableBody', { label: biometricLabel }))
        }
    }

    if (isLoading) return <QPLoader />

    // Device doesn't support biometrics
    if (!biometryType) {
        return (
            <View style={containerStyles.subContainer}>
                <ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false}>
                    <QPResultHero
                        icon="fingerprint"
                        tone="warning"
                        title={t('settings.biometrics.notAvailableTitle')}
                        body={t('settings.biometrics.notAvailableBody')}
                        style={{ paddingVertical: theme.spacing.xl }}
                    />
                </ScrollView>
            </View>
        )
    }

    return (
        <View style={containerStyles.subContainer}>
            <ScrollView contentContainerStyle={containerStyles.scrollContainer} showsVerticalScrollIndicator={false}>

                <Text style={textStyles.h1}>{biometricLabel}</Text>
                <Text style={[textStyles.h3, { color: theme.colors.secondaryText }]}>
                    {t('settings.biometrics.subtitle')}
                </Text>

                {/* Status icon */}
                <View style={{ alignItems: 'center', paddingVertical: theme.spacing.xl }}>
                    <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(theme, biometricsActive ? 'success' : 'neutral') }}>
                        {biometryType === 'FaceID' ? (
                            <FaceIDIcon size={28} color={toneInk(theme, biometricsActive ? 'success' : 'neutral')} />
                        ) : (
                            <QPIcon name="fingerprint" size={28} color={toneInk(theme, biometricsActive ? 'success' : 'neutral')} />
                        )}
                    </View>
                    <Text style={[textStyles.h3, { color: biometricsActive ? theme.colors.successText : theme.colors.tertiaryText, marginTop: theme.spacing.md }]}>
                        {biometricsActive ? t('settings.biometrics.status.active') : t('settings.biometrics.status.inactive')}
                    </Text>
                </View>

                {/* Toggle */}
                <QPCard style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: theme.spacing.smd }}>
                        {biometryType === 'FaceID' ? (
                            <FaceIDIcon size={20} color={theme.colors.primaryInk} />
                        ) : (
                            <QPIcon name="fingerprint" size={20} color={theme.colors.primaryInk} />
                        )}
                        <Text style={[textStyles.h4, { marginBottom: 0, flex: 1 }]}>{t('settings.biometrics.accessWith', { label: biometricLabel })}</Text>
                    </View>
                    <Switch value={biometricsActive} onValueChange={handleToggle} trackColor={{ false: theme.colors.tertiaryText, true: theme.colors.primary }} />
                </QPCard>

                {/* Info */}
                <QPCard style={{ marginTop: theme.spacing.mdl }}>
                    <QPBulletList
                        tone="primary"
                        items={[
                            { title: t('settings.biometrics.info.storedSecurely', { label: biometricLabel }), icon: 'shield-halved' },
                            { title: t('settings.biometrics.info.instantLogin'), icon: 'bolt' },
                            { title: t('settings.biometrics.info.passwordChange', { label: biometricLabel }), icon: 'circle-info' },
                        ]}
                    />
                </QPCard>

            </ScrollView>
        </View>
    )
}

export default Biometrics
