import type { ApiResult } from '../types/api'

type Call = (params?: unknown) => Promise<ApiResult<unknown>>
const none: Call = async () => ({ success: false, error: '' })

/** Marketplace de la cuenta QvaPay: en la edición sin cuenta nadie lo pide. */
export const marketApi = { getStores: none, getStore: none, getCatalog: none, getOrders: none }
