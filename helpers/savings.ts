// Ahorros ya no acepta depósitos (17 dic 2026): quien tiene saldo lo conserva y lo retira, quien
// debe paga como máximo lo que debe, y a quien está en cero no se le enseña el producto.
// PURO, gemelo de `scripts/compliance/savings-closed-rules.ts` de qpweb: cambiarlo exige tocar los dos.
import type { SavingsSummary } from '../types/domain'

const toCents = (value: unknown): number => Math.round(Number(value) * 100)

/**
 * ¿Se le enseña Ahorros a esta cuenta? Con saldo o con deuda, sí; en cero o sin dato, no.
 *
 * @param balance - Saldo de ahorros (`undefined` mientras carga o si falló sin caché).
 */
export const savingsVisible = (balance: unknown): boolean => {
	const cents = toCents(balance ?? 0)
	return Number.isFinite(cents) && cents !== 0
}

/**
 * Lo máximo que se puede pagar de la deuda de ahorros; 0 = no hay deuda.
 * Manda `debtRepaymentMax`; sin él (resumen guardado por una versión anterior, o un servidor
 * que aún no lo envía) sale del saldo negativo, que es la misma cuenta que hace qpweb.
 */
export const savingsDebt = (summary: Pick<SavingsSummary, 'balance' | 'debtRepaymentMax'> | null | undefined): number => {
	if (!summary) return 0
	const cents = summary.debtRepaymentMax != null ? toCents(summary.debtRepaymentMax) : -toCents(summary.balance)
	return Number.isFinite(cents) && cents > 0 ? cents / 100 : 0
}

/** Mínimo de un movimiento de ahorros en el servidor. */
const MIN_MOVE = 1

/** Mínimo de un pago de deuda: $1, salvo una deuda menor, que se paga entera. */
export const debtPaymentMin = (debt: number): number => (debt > 0 ? Math.min(MIN_MOVE, debt) : MIN_MOVE)

/** ¿`amount` pasa de `max`? En centavos, para no tropezar con los decimales binarios. */
export const exceedsAmount = (amount: number, max: number): boolean => toCents(amount) > toCents(max)

/**
 * Saldo de ahorros que deja un movimiento, leído de la respuesta de
 * `POST /saving/deposit|withdraw` (`{ data: { account: { balance } } }`).
 *
 * @returns El saldo, o `null` si la respuesta no lo trae (entonces no se afirma nada).
 */
export const balanceAfterMove = (payload: unknown): number | null => {
	const balance = (payload as { data?: { account?: { balance?: unknown } } } | null | undefined)?.data?.account?.balance
	if (balance == null) return null
	const value = Number(balance)
	return Number.isFinite(value) ? value : null
}

// Las cuentas de EE. UU. reciben sus propios códigos, con el mismo significado
const CLOSED_CODES = ['SAVINGS_DEPOSITS_CLOSED', 'US_SAVINGS_RESTRICTED']
const DEBT_CAP_CODES = ['SAVINGS_DEBT_CAP', 'US_SAVINGS_DEBT_CAP']

/**
 * Motivo por el que el servidor rechazó un pago: ya no hay deuda (`closed`) o se pasa de ella
 * (`debtCap`). Los dos significan que el resumen de la pantalla estaba viejo.
 */
export const savingsRejection = (details: unknown): 'closed' | 'debtCap' | null => {
	const code = (details as { code?: string } | null | undefined)?.code ?? ''
	if (CLOSED_CODES.includes(code)) return 'closed'
	if (DEBT_CAP_CODES.includes(code)) return 'debtCap'
	return null
}
