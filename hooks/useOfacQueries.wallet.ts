const no = async () => false
const noop = () => {}
const CHECKS = { resolveUsPerson: no, resolveTransferRequired: no, prefetchUsPerson: noop, prefetchTransfer: noop }

/** Comprobaciones sobre el titular de una cuenta: sin cuenta, las compras no pasan por aquí. */
export const useOfacChecks = () => CHECKS
