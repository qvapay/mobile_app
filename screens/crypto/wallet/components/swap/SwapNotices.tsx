// UI
import QPNotice from '../../../../../ui/particles/QPNotice'
import type { NoticeTone } from '../../../../../ui/particles/QPNotice'

// Model
import type { SwapNotice, SwapNoticeTone } from '../../swapView'

/** El tono de marca de `swapView` es el `info` de QPNotice (que ya va en el morado de marca). */
const TONE: Record<SwapNoticeTone, NoticeTone> = { primary: 'info', warning: 'warning', danger: 'danger' }

/**
 * Pila de avisos de la pantalla de Swap (patrocinio del gas, par deshabilitado, wallet sin
 * registrar, error de carga…). Qué avisos salen lo decide `swapView.ts`; aquí solo se
 * traduce su tono al de `QPNotice` y se apilan.
 */
const SwapNotices = ({ notices }: { notices: SwapNotice[] }) => (
	<>
		{notices.map(notice => (
			<QPNotice key={notice.key} tone={TONE[notice.tone]} icon={notice.icon}>{notice.text}</QPNotice>
		))}
	</>
)

export default SwapNotices
