import StoreLanding from './StoreLanding'

export type { StoreNavigation } from './StoreLanding'

/**
 * Pestaña Tienda de MainStack (con sesión): la portada en modo cuenta, todo con saldo.
 * Recargas por Zendit y Cubacel, eSIM y — solo Android, guía 3.1.1 del App Store — gift cards.
 * Los catálogos viven en React Query (`useStoreCatalog`).
 */
const Store = () => <StoreLanding mode="account" />

export default Store
