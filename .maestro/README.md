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

## multi-wallet/: varias wallets en el mismo teléfono

`DEVICE=emulator-5554 npm run e2e:multi-wallet`. Sin `DEVICE` no arranca: borra las wallets del dispositivo. Vale contra el APK de release (sin Metro) o la build de desarrollo. No firma ni envía nada. Las llaves son vectores públicos: nunca mandar fondos a sus direcciones.

| Flujo | Qué cubre |
|---|---|
| 01_add_created | Con «abandon … about» puesta, crear otra: no pide otro PIN, da otras 12 palabras con su quiz, queda en uso y sus cuentas no son las de la primera |
| 02_import_evm_key | Clave privada EVM: se ve la cuenta antes de importarla y la wallet solo tiene esa red |
| 03_import_tron_key | Los mismos bytes en TRON son otra cuenta: no cuenta como repetida |
| 04_import_rejected | Clave de otra red (botón apagado), frase ya puesta y clave de una cuenta de esa frase: se queda en Importar y no añade nada (el texto del aviso lo cubre Jest: Maestro no ve los toasts) |
| 05_switch_and_cold_start | Cambiar de wallet cambia sus direcciones, y la elegida sigue en uso tras matar la app |
| 06_rename_and_reveal | Renombrar la que está en uso sin tocar las demás; su clave privada solo sale tras el PIN |
| 07_delete_one | Eliminar una deja las otras con sus cuentas, y el PIN sigue puesto |
| 08_delete_first_then_all | Eliminar la primera (la que vive en la entrada de siempre del Keychain) deja las demás; sin ninguna, se va también el PIN |

Van en orden: cada uno parte del estado que deja el anterior.

`DEVICE=emulator-5554 sh .maestro/multi-wallet-upgrade/run.sh <vieja.apk> <nueva.apk>` prueba la ACTUALIZACIÓN: importa una wallet en la versión vieja, instala la nueva encima y comprueba que siguen el PIN, las direcciones y la frase, y que se le puede añadir otra. Los dos APK llevan la misma firma. Desinstala la app antes de empezar, así que el script solo acepta emuladores.

## wallet-lightning/: la Lightning de la wallet, contra un servidor de prueba

`DEVICE=emulator-5554 npm run e2e:lightning` arranca `scripts/ln-test-server.mjs`, corre la suite y lo para. Sin `DEVICE` no arranca: borra la wallet, y con un teléfono enchufado no puede elegir por su cuenta. El servidor hace de `/api/wallet/lightning/*` de qpweb según el contrato: comprueba las firmas LUD-04 y las de cada operación, respeta la idempotencia y firma facturas BOLT11 con formato real, pero detrás no hay red Lightning y los sats son números en memoria. **Nadie puede pagar ni cobrar esas facturas desde una wallet de verdad.**

Escrito para Android: el servidor escribe las facturas por adb. Necesita una build de desarrollo con Metro y el puerto de `config.ts` libre (el 3000: es el de qpweb en desarrollo). Nunca en un teléfono con fondos. En iOS se prueba con `wallet-lightning-cross/`.

Si el emulador ya tenía una build firmada con otra clave, `adb install -r` falla (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) y la suite corre contra la vieja sin avisar: mirar que el servidor reciba `GET /config` al abrir la wallet.

Con el puerto ocupado, o para repartir la suite entre dos emuladores: poner en `config.ts` `http://127.0.0.1:3000/api` (sin subirlo), y por cada emulador `DEVICE=<id> node scripts/ln-test-server.mjs --port 3100`, `adb -s <id> reverse tcp:3000 tcp:3100` y `maestro --device <id> test … -e SERVER=http://127.0.0.1:3100`. Cada mitad empieza por el 02.

| Flujo | Qué cubre |
|---|---|
| 01_backup_first | En beta y fuera de la lista no se ve nada, y la clave viaja desde la primera consulta. Abierta a todos, wallet recién creada sin respaldar: Lightning pide antes las 12 palabras, no deja activar, y al terminar el respaldo vuelve a Lightning |
| 02_activate | En beta con la clave en la lista (y así el resto de la suite). Importar «abandon … about»: nombre propuesto, ocupado, reservado y libre; el dueño que ve el servidor es la clave LUD-05 de esa frase |
| 03_receive | Cobrar en la dirección, con factura de monto fijo, sin monto (decide quien paga), por encima del máximo y caducada |
| 04_pay | Pagar una factura con monto, una sin monto y una dirección. Un toque no paga: mantener + PIN. Comentario firmado (con un «\|» dentro), comisión, saldo y detalle |
| 05_pay_rejected | Texto que no es una factura, caducada, sin saldo, con saldo para el importe pero no para la comisión máxima, ya pagada y sin ruta: nunca cobra. La que tarda queda «en curso» |
| 06_lost_reply | El servidor cobra y la respuesta no llega: se cobra una vez. Si no contesta nunca, «no pudimos confirmar», y repetir no vuelve a cobrar |
| 07_convert | Convertir a USDT en Solana: umbral mínimo, destino = la dirección de esta wallet, «Convertir ahora», pago solo al llegar al umbral, y vuelta a los sats |
| 08_rename_and_outages | Cambiar el nombre, sesión caducada que se renueva sola, aviso de que no se cobra, servidor caído (la fila se queda y lo dice) y función apagada (no se pinta nada) |
| 09_restore | Eliminar la wallet avisa del saldo; en limpio, las mismas 12 palabras devuelven dirección, saldo y movimientos |

## wallet-lightning-cross/: un Android y un iPhone que se pagan entre ellos

`ANDROID=emulator-5554 IOS=<udid> sh .maestro/wallet-lightning-cross/run.sh` arranca el servidor de prueba en el 3100 y corre los pasos alternando dispositivo. Cada uno es otra wallet, y pagar a la dirección o a una factura de la otra se le acredita al momento, como el pago interno de qpweb. Borra la wallet de los dos: solo emulador y simulador. Antes, `config.ts` con `http://127.0.0.1:3100/api` (sin subirlo), Metro corriendo y la build de desarrollo en los dos (la de iOS con `--port` si Metro no está en el 8081, y en Android `adb reverse` del puerto de Metro). El emulador llega al servidor por `adb reverse`, que pone `run.sh`; el simulador comparte la red del Mac.

| Paso | Dónde | Qué cubre |
|---|---|---|
| 01_android_setup | Android | A la vez que el 02, con el servidor de cero y abierto a todos: importar «abandon … about» con la dirección `e2e-droid` |
| 02_iphone_setup | iPhone | Otra frase (vector público de BIP-39) con `e2e-ios` |
| 03_android_pays_iphone | Android | Con 20.000 sats paga 1.500 a `e2e-ios@qvpay.me` con comentario: sin comisión, y le llega al momento |
| 04_iphone_receives_and_pays | iPhone | Ve el saldo y el comentario, devuelve 400 a `e2e-droid@qvpay.me` y no puede pagarse a sí mismo |
| 05_iphone_invoice | iPhone | Factura de 250 sats; se queda en pantalla |
| 06_android_pays_invoice | Android | La paga (el importe viene en ella) |
| 07_iphone_invoice_paid | iPhone | La factura se ve pagada sola, y el saldo al día |

El 01 y el 02 arrancan en limpio; del 03 al 09 usan la wallet que deja el 02, y con ella puesta se puede correr cualquiera suelto.

Las facturas (unos 330 caracteres) las escribe el servidor por `adb` (`/ln-test/type`, usa `DEVICE`): Maestro tardaba 1,5 minutos en teclear cada una.

**A mano**: `node scripts/ln-test-server.mjs` y abrir `http://127.0.0.1:3000/ln-test`. Hay una factura por caso con su QR, y botones para pagar a la wallet, encender la conversión, tirar el servidor, etc. Con `--lan` también entra un teléfono de la misma red que tenga la build de desarrollo, y puede escanear los QR de la pantalla. `--invoices` las escribe en la terminal sin arrancar nada.

## wallet-lightning-real/: con sats de verdad

Solo sirve cuando qpweb tenga `/wallet/lightning/*` y la wallet ya tenga su dirección activada; si no, falla al abrir Lightning. No borra nada.

```bash
# Cobrar: crea la factura, enseña su QR y espera 10 minutos a que la pagues desde otra wallet
maestro --device <id> test .maestro/wallet-lightning-real/receive.yaml -e LN_SATS=1000 -e PIN=<pin>
# Pagar: GASTA el saldo Lightning. LN_SATS solo cuenta si la factura no lleva monto
maestro --device <id> test .maestro/wallet-lightning-real/pay.yaml -e LN_PAY=lnbc… -e PIN=<pin>
```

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
- **Teclado numérico en iOS**: `hideKeyboard` no lo cierra (no tiene tecla de retorno) y el flujo falla. Se toca una zona vacía, que es lo que lo cierra en la app (`wallet-lightning-cross/subflows/hide_keyboard.yaml`).
- **Volver**: en iOS no existe `back`. `subflows/header_back.yaml` toca la flecha nativa por su etiqueta (el nombre de la ruta anterior, porque los títulos van vacíos) *mientras siga visible*. Un toque que coincide con la reconfiguración del header (refresco de saldos) se pierde, y `retryTapIfNoChange` no lo detecta porque el precio en pantalla sí cambió.
- **No tocar el código mientras corre la suite contra Metro**: un cambio en un módulo compartido (tema, contextos) recarga el bundle, la app arranca en frío con wallet y PIN, y sale el bloqueo donde el flujo esperaba otra pantalla. El fallo parece de la app y no lo es.
- **Toast de LogBox en dev** ("Open debugger to view warnings"): tapa los botones del pie. `subflows/dismiss_logbox.yaml` lo cierra. En Android sale ya en el arranque en limpio (lo dispara un aviso del onboarding) y su contenedor reserva arriba el hueco de la barra de estado: esa franja invisible cae sobre el enlace de la wallet de Welcome y se queda con el toque, así que `fresh_start.yaml` lo cierra antes de tocar nada. Cerrarlo tocando el cuerpo (no la ✕) le pide a Metro que abra las DevTools en el ordenador. Por eso se busca el toast ENTERO (`"!, Open debugger…"`): sin el `!`, Maestro elige el texto de dentro, que no llega a la ✕.
- **Un `$` dentro de `${…}`** (el final de una regex, `/…$/`): Maestro no evalúa la expresión y un `when: true:` cuenta como cierto. Escribirla sin él (`!/[^a-z]/.test(X)`)
- **Scroll**: no se usa `scrollUntilVisible`. En Android es inestable en las dos direcciones: con el scroll al final o al principio no reconoce elementos que están en pantalla, y `centerElement` agota el tiempo en los extremos. Se usan `subflows/scroll_down_to.yaml` y `scroll_up_to.yaml` (scroll *mientras* el `TARGET` no sea visible y después esperar a verlo). **Al pie de la pestaña Wallet** (`GuestTabs`) se usa `subflows/scroll_wallet_home_to.yaml`: la barra de pestañas flota encima del contenido y Maestro da por visible una fila que asoma por debajo de ella, así que tocarla caía en la pestaña Tienda; el subflujo baja una vez más. Solo para filas del final (`wallet-home-security`): con una de arriba (`wallet-home-earn`) esa bajada la saca de la pantalla.
- **Diálogo biométrico en Android**: desde la 3.5.14 (`BiometricGate`) armar la huella ya no la pide, así que tras el primer PIN queda armada y el bloqueo (~500 ms) y el modal de la wallet (~350 ms) abren solos el diálogo de huella encima del teclado. `tap_lock_pin.yaml` y `wallet_auth_pin.yaml` lo esperan y lo cancelan (`subflows/cancel_biometric_prompt.yaml`) para entrar por PIN; `type_pin.yaml` sigue cancelando cualquiera que salga tras teclear. Su botón se busca por `.*:id/button_negative`: en Samsung el diálogo no es de `com.android.systemui` sino de `com.samsung.android.biometrics.app.setting`.
- **Android**: `maestro --device emulator-5554 test .maestro` (con un simulador de iOS abierto a la vez, indica el dispositivo). La suite pasa contra el APK de release (R8). El quiz es lento en el emulador: unos 50 s por pregunta.
- **Pantallas que no paran de moverse** (Welcome, el onboarding): Maestro espera a que la pantalla se quede quieta después de cada toque, y en un emulador son 2,5 minutos por toque. Los toques sobre ellas llevan `waitToSettleTimeoutMs: 1500`.
- **No comprobar un aviso (toast)**: dura 4 s y Maestro puede no llegar a verlo. Se comprueba lo que queda: el saldo, el estado de la pantalla o lo que recibió el servidor.
- **`eraseText` borra desde el cursor**: para vaciar un campo que ya trae texto, tocarlo en `point: "99%,50%"`.
- **No quitar las animaciones del emulador** (`transition_animation_scale 0`) en los flujos: los elementos con `entering` pueden no aparecer (software-mansion/react-native-reanimated#11174; la 4.7.2 lo reduce, pero con la CPU cargada sigue pasando).
- **Modales con tarjeta `Pressable`**: llevan `accessible={false}` en el fondo y en la tarjeta. Si no, iOS funde todos los hijos en un solo elemento y ni VoiceOver ni Maestro llegan a los controles.
