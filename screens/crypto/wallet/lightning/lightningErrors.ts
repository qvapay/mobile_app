import type { TFunction } from 'i18next'

import { errorCodeOf, lightningErrorKey } from '../../../../wallet/lightning/lightningModel'
import type { ApiResult } from '../../../../types/api'

/**
 * Texto de un fallo de la Lightning de la wallet, por `code` (nunca la prosa del servidor,
 * que viene en español). Sin respuesta del servidor: el aviso de conexión. Lo demás, genérico.
 */
export const lightningErrorText = (t: TFunction, result: ApiResult<unknown>): string => {
	if (result.success) return ''
	const key = lightningErrorKey(errorCodeOf(result))
	if (key) return t(key)
	return result.status == null ? t('crypto.lightning.errors.network') : t('crypto.lightning.errors.generic')
}
