import type { ApiResult } from '../types/api'
import type { Swap } from '../types/domain'

export type SwapListPayload = { data: Swap[], meta: { page: number, take: number, total: number } }

/** Swaps saldo ↔ QUSD, de la cuenta QvaPay: en la edición sin cuenta no hay ninguno. */
export const swapApi = {
	list: async ({ page = 1, take = 20 }: { page?: number, take?: number } = {}): Promise<ApiResult<SwapListPayload>> => ({ success: true, data: { data: [], meta: { page, take, total: 0 } }, status: 200 }),
}
