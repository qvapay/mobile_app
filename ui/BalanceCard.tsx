import { useState, useEffect } from 'react'
import { View } from 'react-native'

// Tipos
import type { Decimal } from '../types/domain'

// Settings Context
import { useSettings } from '../settings/SettingsContext'

// Héroe de saldo compartido con la wallet self-custody (mismo look y alto)
import BalanceHero from './BalanceHero'
import BalancePagerDots from './BalancePagerDots'

type BalanceCardProps = {
	balance: Decimal
}

/**
 * Home screen hero: the main QUSD balance. Tapping it toggles visibility
 * (persisted via the `privacy.showBalance` setting; a hidden balance renders
 * as asterisks). Same block as the wallet header (`WalletBalanceCard`): hero
 * plus the reserved dots row, so both measure the same.
 *
 * @param props
 * @param props.balance - Main account balance in QUSD.
 */
const BalanceCard = ({ balance }: BalanceCardProps) => {

	// Settings context
	const { getSetting, updateSetting } = useSettings()

	// State
	const [showBalance, setShowBalance] = useState(true)

	// Load balance visibility setting on component mount
	useEffect(() => {
		const balanceVisibility = getSetting('privacy', 'showBalance', true) as boolean
		setShowBalance(balanceVisibility)
	}, [getSetting])

	// Functions
	const toggleShowBalance = async () => {
		const newVisibility = !showBalance
		setShowBalance(newVisibility)
		await updateSetting('privacy', 'showBalance', newVisibility)
	}

	return (
		<View>
			<BalanceHero amount={Number(balance || 0)} showBalance={showBalance} onPress={toggleShowBalance} />
			<BalancePagerDots count={1} />
		</View>
	)
}

export default BalanceCard
