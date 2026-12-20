import type { PixPayment } from './usePixPayment'

/** PIX paga compras de una cuenta: en la edición sin cuenta no existe. */
const PixMethodPicker = (_props: { pix: PixPayment, balance: number }) => null

export default PixMethodPicker
