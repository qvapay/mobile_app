# E2E con Maestro

Flujos de extremo a extremo sobre el simulador de iOS (build de dev con Metro) o el emulador de Android (también contra el APK de release).

```bash
curl -Ls https://get.maestro.mobile.dev | bash   # una vez (requiere Java 17+)
npm run ios                                      # app instalada + Metro
npm run e2e:wallet                               # corre .maestro/ en orden
```

Las capturas y los logs de cada corrida quedan en `.maestro/output/`, que está en `.gitignore`.

## wallet-guest/: la wallet sin cuenta

| Flujo | Qué cubre |
|---|---|
| 01_create_wallet | Welcome → "Solo quiero una wallet" → PIN (con un fallo de confirmación) → seed → quiz → WalletOnly con swap (wallet ↔ wallet), sin P2P y con la tarjeta de cuenta |
| 02_asset_guest | Activo TRON: con actividad (historial público); con swap y sin energía (el explorador solo sale cuando no hay swap) |
| 03_receive | Recibir sin cuenta |
| 04_security_back | Seguridad abre el panel de la wallet como raíz y su "volver" regresa |
| 05_cold_start_lock | Arranque en frío con wallet y sin sesión → bloqueo con PIN → WalletOnly |
| 06_signin_opens_login | "Iniciar sesión" abre Login encima |
| 07_delete_wallet | Borrar la wallet (PIN + confirmación) → Welcome |
| 08_import_wallet | Importar "abandon … about" → aviso de cuenta TRON con dueño ajeno (la de esa frase es un cebo con USDT) y dirección ETH determinista `0x9858EfFD…EcaEda94` |
| 09_abandoned_backup | Alta a medias → Welcome "Abrir mi wallet" → retomar el backup pasa por el PIN |
| 10_staking | Importar "abandon … about" → Ganar → SOL: aviso de riesgos (bloqueado sin marcar), mínimo de 1 SOL visible y con Continuar deshabilitado, selector con los 3 validadores y su APY medido, confirmación preparada contra mainnet (NUNCA firma) → TRX: aviso propio, SR con APY, saldo insuficiente |
| 11_pin_attempt_limit | Importar "abandon … about" → bloqueo: el PIN correcto devuelve los intentos (tres fallos, acierto y otros cuatro fallos no abren espera), el quinto fallo abre la cuenta atrás y cada fallo siguiente la alarga (30 s, 1 min, 5 min); en la de 5 min, matar la app no la quita y ni el PIN correcto entra; cumplida, entra. Dura unos 16 min |
| 12_wallet_gate_attempt_limit | El modal que pide el PIN antes de leer la seed comparte ese límite: cuatro fallos en el modal y uno en el bloqueo, tras matar la app, abren la espera; con cinco en el modal desaparece el campo del PIN, y cerrar y abrir el modal no devuelve intentos |
| 13_lock_cannot_be_disabled | Mi wallet → "PIN y bloqueo" (también sin cuenta): con wallet en el teléfono no hay botón de desactivar el bloqueo, sale la nota |

Los flujos 02 a 07 dependen del estado que deja el 01 (`executionOrder` en `config.yaml`); el 08, el 09, el 10 y el 11 arrancan en limpio, y el 12 y el 13 parten del estado que deja el 11.

## guest-store/: la compra sin cuenta

Contra la API de producción (la build de dev pasa a producción sola si la LAN no contesta en 15 s). `npm run e2e:guest-store` o `maestro --device <id> test .maestro/guest-store`. Escritos para Android: en iOS `header_back` busca la etiqueta de la ruta anterior y estas pantallas llevan título.

| Flujo | Qué cubre |
|---|---|
| 01_entry | Welcome → «Comprar sin cuenta» → pestaña Tienda (recargas, eSIM, gift cards solo en Android, Mis pedidos); pestaña Wallet sin wallet con «Crear mi wallet»; «Iniciar sesión» abre Login y se vuelve |
| 02_esim_form | eSIM de España → plan → correo → USDT → red TRON → total y monto a pagar. Se para antes del captcha: no crea nada |
| 03_track_order | Mis pedidos vacío → «Seguir un pedido». Con `GUEST_CODE` y `GUEST_EMAIL` abre ese pedido real y, si hay wallet que firme esa moneda, captura «Pagar con mi wallet» |
| 04_create_order | Solo con `GUEST_CREATE=1` y `GUEST_EMAIL` (un correo que exista: qpweb rechaza los de example.com): crea UN pedido real sin pagar (captcha incluido) y comprueba QR, código y cuenta atrás. Vence solo |

Los flujos 02 a 04 parten del estado que deja el 01. `fresh_start` borra el Keychain, así que también los pedidos recordados.

## wallet-funded/: una wallet con fondos reales

Para un teléfono de pruebas con una wallet que tiene dinero, contra producción: `maestro --device <id> test .maestro/wallet-funded`. **Nunca borra ni firma.** No hay `clearState` ni `fresh_start`, y ningún flujo toca «Confirmar» (`send-confirm`). En ese teléfono no se corren `wallet-guest` ni `guest-store`: su arranque en limpio borra la wallet y con ella los fondos. Funciona con sesión y sin ella: `subflows/open_wallet.yaml` deja `output.session` y cada flujo comprueba lo de su caso. Los destinos por defecto son direcciones de quemar (`0x…dEaD` y su forma en TRON, el incinerador de Solana); se cambian con `TO_TRON`, `TO_EVM` y `TO_SOL`.

| Flujo | Qué cubre |
|---|---|
| 01_balances | Home de la wallet: USDT en TRON y en BNB Chain, sin aviso de dueño ajeno en TRON |
| 02_tron_usdt_send | Prepara 1 USDT en TRON. Sin sesión: ni oferta de energía ni aviso de ancho de banda. Con una cuenta sin activar (solo recibió USDT), un único aviso: se activa al recibir TRX. Si falta TRX, Confirmar apagado. Con sesión, si hay oferta de energía, abre el alquiler, captura el precio y cancela |
| 03_bsc_usdt_send | Prepara 1 USDT en BNB Chain. Sin sesión: ningún aviso de patrocinio y, si falta BNB, Confirmar apagado. Con sesión, alguno de los avisos del patrocinio |
| 04_solana_usdt_send | Solo con `SOL=1` (hace falta USDT en Solana): lo mismo en Solana |
| 05_guest_order_pay_wallet | Solo con `GUEST_CREATE=1` y `GUEST_EMAIL`, sin sesión: crea UN pedido real sin pagar y abre «Pagar con mi wallet» (importe exacto, dirección del pedido) |
| 06_scan_from_send | El escáner de Enviar solo escanea: sin el selector «Mi QR» (el cobro payme de la cuenta, no una dirección de la wallet). Sin capturas: la cámara está encendida. Necesita el permiso de cámara concedido |
| 07_poisoned_recipient | Solo con `POISON_TRON` (una dirección que llegó al historial solo por polvo): captura la actividad de TRX (el polvo, oculto) y prepara 1 TRX hacia ella. Aviso `recipient-poisoner` y Confirmar apagado; nunca marca la casilla |

Los avisos de la confirmación llevan testID: `recipient-poisoner` / `recipient-lookalike` (destino sospechoso), `send-activates-account`, `send-no-gas` (también la cuenta TRON sin activar), `send-error`, `energy-offer` (`-action`), `energy-bandwidth`, `gasless-sponsored`, `gasless-not-gold`, `gasless-not-registered`, `gasless-exhausted`, y el alquiler `energy-rent`, `energy-rent-confirm` y `energy-rent-cancel`. Con sesión, la wallet está en la pestaña `main-tab-crypto`.

## Reglas para escribir flujos

- **Seleccionar por `testID`**, nunca por texto: la app sigue el idioma del dispositivo (es/en/pt-BR). `QPButton`, `QPActionTile` y `QPPressable` reenvían `testID`.
- **`subflows/fresh_start.yaml`** borra los datos **y el Keychain** de la app, así que se pierden la sesión, la seed y el PIN del simulador.
- **PIN dígito a dígito** (`subflows/type_pin.yaml`): `QPCodeInput` salta de caja en cada carácter y un `inputText` de golpe pierde dígitos.
- **Cuenta atrás del límite de intentos**: se reconoce por su forma (`.*[0-9]:[0-9][0-9].*` sobre `lock-notice` o `wallet-auth-limit`), nunca por su texto. "PIN incorrecto" no lleva dígitos en ningún idioma. En el modal de la wallet, un PIN malo va por `subflows/wrong_wallet_auth_pin.yaml`, que espera a que `wallet-auth-error` lleve letras (sin fallo, ese hueco es un espacio).
- **No teclear cuando una espera está a punto de cumplirse**: durante la espera el teclado del bloqueo no escribe, y Maestro tarda varios segundos por tecla. Si la espera se cumple a mitad del PIN, los primeros dígitos se descartan, los últimos entran y el PIN siguiente sale corrido y cuenta como otro fallo (la app descarta entero un PIN tecleado de corrido, pero no teclas separadas por segundos). Lo que tarda (relanzar la app, teclear un PIN) se comprueba en una espera larga; las cortas solo se dejan pasar, y nunca se da por hecho cuánto tarda el dispositivo.
- **Los `timeout` cuentan desde la última interacción**, no desde que empieza la orden: Maestro le resta al `timeout` de un `extendedWaitUntil` lo que haya pasado desde el último toque, texto o `launchApp`. Tras una espera larga o varias órdenes que no tocan nada, un `timeout` corto ya está vencido y la orden mira UNA vez. Si hace falta esperar de verdad en ese punto, se sondea con `repeat` + `while` (`subflows/cold_lock.yaml` lo hace con el diálogo de huella, que en dev llega segundos después del bloqueo).
- **En dev, recién arrancada en frío, la app tarda segundos en atender nada** (un dígito del bloqueo, 2-5 s en un teléfono real): las esperas tras teclear un PIN son de 30 s.
- **PIN en un modal o en el bloqueo**: entran con fundido y la caja se enfoca después, así que teclear en cuanto son visibles pierde dígitos. El modal de la wallet va por `subflows/wallet_auth_pin.yaml` (espera, toca `wallet-auth-pin-0` y teclea). El bloqueo de arranque no tiene entrada de texto: se teclea en su propio teclado (`QPKeypad`) tocando `lock-key-<dígito>` (`subflows/tap_lock_pin.yaml`), tras esperar al fundido.
- **Volver**: en iOS no existe `back`. `subflows/header_back.yaml` toca la flecha nativa por su etiqueta (el nombre de la ruta anterior, porque los títulos van vacíos) *mientras siga visible*. Un toque que coincide con la reconfiguración del header (refresco de saldos) se pierde, y `retryTapIfNoChange` no lo detecta porque el precio en pantalla sí cambió.
- **No tocar el código mientras corre la suite contra Metro**: un cambio en un módulo compartido (tema, contextos) recarga el bundle, la app arranca en frío con wallet y PIN, y sale el bloqueo donde el flujo esperaba otra pantalla. El fallo parece de la app y no lo es.
- **Toast de LogBox en dev** ("Open debugger to view warnings"): tapa los botones del pie. `subflows/dismiss_logbox.yaml` lo cierra. En Android sale ya en el arranque en limpio (lo dispara un aviso del onboarding) y su contenedor reserva arriba el hueco de la barra de estado: esa franja invisible cae sobre el enlace de la wallet de Welcome y se queda con el toque, así que `fresh_start.yaml` lo cierra antes de tocar nada. Cerrarlo tocando el cuerpo (no la ✕) le pide a Metro que abra las DevTools en el ordenador.
- **Scroll**: no se usa `scrollUntilVisible`. En Android es inestable en las dos direcciones: con el scroll al final o al principio no reconoce elementos que están en pantalla, y `centerElement` agota el tiempo en los extremos. Se usan `subflows/scroll_down_to.yaml` y `scroll_up_to.yaml` (scroll *mientras* el `TARGET` no sea visible y después esperar a verlo). **Al pie de la pestaña Wallet** (`GuestTabs`) se usa `subflows/scroll_wallet_home_to.yaml`: la barra de pestañas flota encima del contenido y Maestro da por visible una fila que asoma por debajo de ella, así que tocarla caía en la pestaña Tienda; el subflujo baja una vez más. Solo para filas del final (`wallet-home-security`): con una de arriba (`wallet-home-earn`) esa bajada la saca de la pantalla.
- **Diálogo biométrico en Android**: desde la 3.5.14 (`BiometricGate`) armar la huella ya no la pide, así que tras el primer PIN queda armada y el bloqueo (~500 ms) y el modal de la wallet (~350 ms) abren solos el diálogo de huella encima del teclado. `tap_lock_pin.yaml` y `wallet_auth_pin.yaml` lo esperan y lo cancelan (`subflows/cancel_biometric_prompt.yaml`) para entrar por PIN; `type_pin.yaml` sigue cancelando cualquiera que salga tras teclear. Su botón se busca por `.*:id/button_negative`: en Samsung el diálogo no es de `com.android.systemui` sino de `com.samsung.android.biometrics.app.setting`.
- **Android**: `maestro --device emulator-5554 test .maestro` (con un simulador de iOS abierto a la vez, indica el dispositivo). La suite pasa contra el APK de release (R8). El quiz es lento en el emulador: unos 50 s por pregunta.
- **Modales con tarjeta `Pressable`**: llevan `accessible={false}` en el fondo y en la tarjeta. Si no, iOS funde todos los hijos en un solo elemento y ni VoiceOver ni Maestro llegan a los controles.
