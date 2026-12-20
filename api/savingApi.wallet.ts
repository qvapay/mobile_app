import type { ApiResult } from '../types/api'

/** De la cuenta QvaPay: en la edición sin cuenta nadie lo pide. */
export const savingApi = {
	getTransactions: async (_take?: number): Promise<ApiResult<unknown>> => ({ success: false, error: '' }),
}
