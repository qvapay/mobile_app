import { useState, useEffect } from 'react'
import { View, Text, StyleSheet } from 'react-native'

// Image components
import { SvgUri } from 'react-native-svg'
import CachedSvgXml from './CachedSvgXml'

// Caché de SVGs compartida (memoria + AsyncStorage + dedup)
import { getCachedSvgSync, loadSvg } from '../../helpers/svgCache'

// Theme
import { useTheme } from '../../theme/ThemeContext'

const SVG_CACHE_PREFIX = 'svg_cache_'

/**
 * Logos que cambiaron de dibujo en el CDN. El teléfono los guarda sin caducidad y el CDN un año:
 * la versión va en la URL y en la clave para que se descargue el nuevo. Subirla SOLO con el
 * fichero ya en el CDN, o lo que se guarde para siempre será el viejo.
 */
const LOGO_VERSIONS: Record<string, number> = { sol: 2 }

type QPCoinProps = {
	// Opcional en tipos: el runtime tolera tick vacío/undefined pintando el placeholder
	coin?: string | null
	size?: number
}

/**
 * Circular coin / payment-method logo, fetched as SVG from
 * `media.qvapay.com/coins/{tick}.svg`. The raw SVG XML goes through the shared
 * svgCache (module memory → remounts paint synchronously without flicker,
 * AsyncStorage `svg_cache_` prefix → cold starts, in-flight dedup → one fetch
 * per URL); while the first fetch of the session is in flight, SvgUri streams
 * the same URL as a stopgap. A missing tick or failed/invalid fetch degrades
 * to a lettered placeholder showing the first 3 characters of the tick.
 *
 * @param props
 * @param props.coin - Coin tick or payment-method key (case-insensitive).
 * @param [props.size=32] - Diameter in px.
 */
const QPCoin = ({ coin, size = 32 }: QPCoinProps) => {

	const { theme } = useTheme()

	const coinKey = (coin || '').toLowerCase()
	const version = LOGO_VERSIONS[coinKey]
	const coin_image_path = `https://media.qvapay.com/coins/${coinKey}.svg${version ? `?v=${version}` : ''}`
	const storageKey = `${SVG_CACHE_PREFIX}${coinKey}${version ? `_v${version}` : ''}`

	const [svgXml, setSvgXml] = useState<string | null>(() => (coinKey ? getCachedSvgSync(coin_image_path) : null))
	const [failed, setFailed] = useState(false)

	useEffect(() => {
		if (!coinKey) return
		const cached = getCachedSvgSync(coin_image_path)
		if (cached) {
			setSvgXml(cached)
			return
		}
		let cancelled = false
		loadSvg(coin_image_path, storageKey).then((xml: string | null) => {
			if (cancelled) return
			if (xml) setSvgXml(xml)
			else setFailed(true)
		})
		return () => { cancelled = true }
	}, [coinKey, coin_image_path, storageKey])

	// Placeholder while loading or on failure
	if (!coinKey || (!svgXml && failed)) {
		return (
			<View style={[styles.container, styles.placeholder, { width: size, height: size, backgroundColor: theme.colors.elevation }]}>
				<Text style={[styles.placeholderText, { color: theme.colors.secondaryText, fontSize: size * 0.4, fontFamily: theme.typography.fontFamily.semiBold }]}>
					{(coin || '?').substring(0, 3).toUpperCase()}
				</Text>
			</View>
		)
	}

	// Cached SVG ready
	if (svgXml) {
		return (
			<View style={[styles.container, { width: size, height: size }]}>
				<CachedSvgXml xml={svgXml} width={size} height={size} style={styles.svg} />
			</View>
		)
	}

	// Loading state — use SvgUri as fallback during first load
	return (
		<View style={[styles.container, { width: size, height: size }]}>
			<SvgUri uri={coin_image_path} width={size} height={size} style={styles.svg} />
		</View>
	)
}

const styles = StyleSheet.create({
	container: {
		borderRadius: 999,
		overflow: 'hidden',
		justifyContent: 'center',
		alignItems: 'center',
	},
	svg: {
		borderRadius: 999,
	},
	placeholder: {
		borderRadius: 999,
	},
	// Iniciales dentro de un círculo de tamaño fijo: proporcionales a su caja (no escalan)
	placeholderText: {},
})

export default QPCoin
