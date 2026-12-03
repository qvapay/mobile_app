import React, { type ReactNode } from 'react'
import { View, Text, Pressable, StyleSheet } from 'react-native'
import QPIcon from './particles/QPIcon'
import i18n from '../i18n'
import { createTheme } from '../theme/themeTokens'

type ErrorBoundaryProps = {
	children?: ReactNode
	onReset?: () => void
}

type ErrorBoundaryState = {
	hasError: boolean
}

// Se pinta POR ENCIMA de los providers (sin ThemeContext ni ajustes): usa la escala al
// tamaño por defecto y no puede seguir al ajuste de Fuente. Los colores, radios y alturas
// salen del MISMO tema oscuro (nada de hex sueltos)
const FALLBACK_THEME = createTheme(true)
const { fontSize, fontFamily } = FALLBACK_THEME.typography
const { colors, controlHeight, spacing } = FALLBACK_THEME

/**
 * App-wide error boundary — the codebase's only class component (error
 * boundaries require one). Wraps the entire provider tree in `App.tsx` and
 * swaps in a full-screen fallback with a retry button when a descendant
 * throws during render. Colors/fonts come from a dark `createTheme(true)`
 * because it may render before ThemeContext exists; copy resolves through
 * `i18n.t()` directly (class component — no hooks), which is safe because
 * the i18n singleton initializes at module scope, before any render.
 *
 * @param props
 * @param [props.onReset] - Called after the retry button clears the error state.
 */
class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {

	constructor(props: ErrorBoundaryProps) {
		super(props)
		this.state = { hasError: false }
	}

	static getDerivedStateFromError(): ErrorBoundaryState {
		return { hasError: true }
	}

	handleReset = () => {
		this.setState({ hasError: false })
		this.props.onReset?.()
	}

	render() {
		if (this.state.hasError) {
			return (
				<View style={styles.container}>
					<QPIcon name="triangle-exclamation" size={32} color={colors.dangerText} />
					<Text style={styles.title}>{i18n.t('errors.boundary.title')}</Text>
					<Text style={styles.subtitle}>{i18n.t('errors.boundary.subtitle')}</Text>
					<Pressable style={styles.button} onPress={this.handleReset} accessibilityRole="button">
						<Text style={styles.buttonText}>{i18n.t('common.actions.retry')}</Text>
					</Pressable>
				</View>
			)
		}

		return this.props.children
	}
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
		justifyContent: 'center',
		alignItems: 'center',
		backgroundColor: colors.background,
		padding: spacing.lg,
	},
	title: {
		color: colors.primaryText,
		fontSize: fontSize.xl,
		fontFamily: fontFamily.semiBold,
		marginTop: spacing.md,
		textAlign: 'center',
	},
	subtitle: {
		color: colors.secondaryText,
		fontSize: fontSize.sm,
		fontFamily: fontFamily.regular,
		marginTop: spacing.sm,
		textAlign: 'center',
	},
	// Botón squircle de 48 (radio 14), como QPButton `lg`
	button: {
		backgroundColor: colors.primary,
		height: controlHeight.lg,
		justifyContent: 'center',
		borderRadius: 14,
		borderCurve: 'continuous',
		paddingHorizontal: spacing.xl,
		marginTop: spacing.lg,
	},
	buttonText: {
		color: colors.buttonText,
		fontSize: fontSize.md,
		fontFamily: fontFamily.semiBold,
	},
})

export default ErrorBoundary
