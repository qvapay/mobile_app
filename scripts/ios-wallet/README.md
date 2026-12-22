# iOS: solo wallet, sin cuenta

La app de iOS son las pestañas Wallet, Apps y Tienda, sin cuenta: ni login, ni registro, ni saldo QvaPay, ni P2P. Android compila la app completa desde el mismo código. No hay otro proyecto ni otra copia: `ios/QvaPay.xcworkspace` **es** la wallet, y archivar desde Xcode da el binario de la App Store.

```bash
npm run ios                     # Debug en el simulador, con Metro
npm run ios:device              # Debug en el iPhone conectado, con Metro
npm run ios:wallet:check        # tipos y alcance del código (segundos; también en CI)
npm run ios:wallet              # Release en el simulador que esté abierto + revisión del .app
npm run ios:wallet -- iphone    # Release en el iPhone conectado
npm run ios:wallet -- archive   # .xcarchive firmado, para subirlo desde el Organizer
npm run ios:wallet -- check <ruta/QvaPay.app o .xcarchive>   # revisa uno ya compilado, p. ej. el que archivó Xcode
```

Nada de esto sube a Apple: eso se hace a mano.

## Cómo se decide qué lleva

Al compilar, nunca con un interruptor remoto (Apple prohíbe funciones escondidas, 2.3.1). Todo sale de `scripts/ios-wallet/config.js`:

- **Código**: para iOS, Metro (`metro.config.js`) toma `X.wallet.ts(x)` en el sitio de `X.ts(x)` y **se niega a empaquetar** lo que esté en `EXCLUDE` o fuera de `INCLUDE`, y cualquier paquete de `REMOVED_PACKAGES`. Un import nuevo de la cuenta en una pantalla de la wallet rompe el build de iOS: se sustituye con un `.wallet`, no se quita de `EXCLUDE`. La entrada de iOS es `index.wallet.js`.
- **Paquetes nativos**: `react-native.config.js` no enlaza en iOS los de `REMOVED_PACKAGES` (ni pods ni codegen).
- **Proyecto de Xcode**: sin extensiones (widgets, notificaciones), sin push, dominios asociados ni grupo de apps, con solo dos permisos (cámara y Face ID) y solo iPhone. Está así en el repositorio; no se genera.
- **Revisiones**: `typecheck.mjs` (CI) tipa lo que iOS empaqueta y comprueba el alcance sin compilar; `check.mjs` revisa el `.app`: SDK, permisos, capacidades, extensiones, build y que el JS no lleve rutas de la API de la cuenta.

Las pruebas de Jest y `npm run typecheck` siguen mirando la app completa (la de Android).

## Versiones

- El build de iOS es `<versionCode>.1` (lo escribe `npm run version:sync`): el número sin sufijo lo usaron las builds con cuenta que pasaron por TestFlight.
- La última app con cuenta para iOS es la 4.2.7 (`main` antes de este cambio). Desde `main` ya no se puede compilar.

## Antes de enviar

- Capturas hechas con esta edición: sin saldo QvaPay, P2P ni tarjetas.
- El cuestionario de privacidad es de la ficha, no del build. La tienda pide un correo y, en las recargas, el número de teléfono del destinatario. Además, las direcciones públicas de la wallet salen del teléfono hacia los nodos de cada red y hacia QvaPay para el historial y los swaps.
- Solo iPhone. Añadir el iPad más adelante se puede; quitarlo después de publicar, no.
- **Lightning con el servidor en `on`**: la app la enseña solo si qpweb la ofrece. En `beta` o apagada, el revisor no la ve, y una función que aparece después es una función escondida (2.3.1). Una versión con Lightning va a revisión con `WALLET_LN_MODE=on`. Si aún no puede ser, se compila sin ella: en `EXCLUDE`, `screens/crypto/wallet/lightning/`, `screens/settings/subpanels/lightning/` (menos `satsColor`) y `api/walletLightningApi`, más los `.wallet` vacíos de `lightningQueries`, `WalletLightningRow` y `LightningTestKeyRow`.

## Qué puede preguntar Apple

De más a menos probable. Ninguna se apaga en remoto: quitarla es compilar otra versión.

- **Swap**: la misma guía pide licencias donde se opere un exchange. Aquí la wallet firma contra terceros; QvaPay no custodia.
- **Lightning**: es lo único custodiado. El saldo lo guarda QvaPay y el dueño es una clave de la frase, sin cuenta. Puede hacer que pidan la documentación regulatoria (5.1.1(ix)) o que la app se declare como algo más que non-custodial.
- **Tienda pagada en cripto**: recargas y eSIM son servicios que se usan fuera de la app (3.1.3(e)). Las gift cards no salen en iOS.
- **Recargas a Cuba**: pueden pedir la base legal (sanciones de EE. UU.).

## Notas para el revisor

> QvaPay is a non-custodial crypto wallet published by QvaPay, Inc. The app has no account, sign-in or registration. Keys are generated and stored only in the device Keychain, and QvaPay cannot access or move the funds in the wallet. The one exception is the optional Bitcoin Lightning balance described below, which QvaPay holds for the user.
>
> To test: open the app, tap "Create my wallet", choose a 4-digit PIN, create a wallet and confirm the recovery phrase. You can then view balances and receive (address and QR code). Sending, swapping and staking need funds on the chosen network.
>
> Wallet tab: send, receive, swap between the user's own assets through third-party protocols and providers, and delegate SOL or TRX to network validators. Every transaction is signed on the device by the user. There is no on-device mining.
>
> Bitcoin Lightning (optional): from the Wallet tab, after backing up the recovery phrase, the user can activate a Lightning address (name@qvpay.me). Its balance is held by QvaPay, and the screen says so before activation. The owner is a key derived from the recovery phrase (LNURL-auth), so no account is created and restoring the phrase restores the address and its balance. To test: tap "Bitcoin Lightning", pick a name and activate it; you can then receive with the address or an invoice. Paying requires a balance and is confirmed by holding the button and entering the PIN or using Face ID.
>
> Apps tab: a directory of third-party decentralized apps. They open in an in-app browser or connect through WalletConnect, and each request must be approved by the user.
>
> Store tab: mobile top-ups and travel eSIM data plans, which are real-world telecom services consumed outside the app. Orders are paid by sending crypto and tracked with an order code and an email address. No digital content or app features are sold.
>
> The camera is used only to scan addresses, Lightning invoices and WalletConnect QR codes, and Face ID only to unlock the wallet and confirm transactions.

### Lo que falta añadir a las notas antes de enviar

Apple rechaza muchas primeras entregas por notas incompletas (2.1). Además del bloque de arriba, el campo de notas lleva:

- **Grabación de pantalla** hecha en un iPhone real, con enlace: arranque, crear wallet, recibir, un envío, un swap, conectar una dApp, una compra de la tienda hasta la pantalla de pago, y los dos permisos (cámara y Face ID).
- **External services** (sin nombres comerciales si no los piden): public blockchain nodes, third-party swap routing protocols, a telecom provider for top-ups and eSIM, and QvaPay's own API for prices, history and store orders.
- **Regional differences**: `The app works the same in every region. The store catalog (operators and eSIM plans) depends on the destination country chosen by the user.`
- **Documentación regulatoria**: los registros o licencias de QvaPay, Inc. que apliquen (5.1.1(ix)). La cuenta de desarrollador ya es de la empresa.
- Sin cuenta de prueba: decirlo de forma explícita (`No demo account is needed: the app has no sign-in`).

## Ficha

**Subtítulo** (30 máx.): `Tu wallet cripto, tus llaves` · en: `Your crypto wallet, your keys` · pt: `Sua carteira, suas chaves`

**Descripción (es)**

> QvaPay es una wallet non-custodial: tus llaves se crean y se guardan solo en tu teléfono.
>
> • Crea una wallet o importa la que ya tienes con su frase de 12 palabras.
> • Envía y recibe en Bitcoin, Ethereum, BNB Chain, Base, Polygon, TRON, Solana y Stacks.
> • Cambia entre tus criptomonedas sin salir de la app.
> • Delega SOL y TRX a validadores de la red.
> • Conecta tu wallet a apps descentralizadas con WalletConnect.
> • Recibe y paga por Bitcoin Lightning con tu propia dirección @qvpay.me.
> • Compra recargas móviles y eSIM de datos para viajar, y paga en cripto.
> • Protege la app con PIN y Face ID.
>
> No hace falta cuenta. QvaPay nunca ve tu frase ni puede mover los fondos de tu wallet: si la pierdes, nadie puede recuperarla. El saldo Lightning, opcional, lo guarda QvaPay y se recupera con tu frase.

**Description (en)**

> QvaPay is a non-custodial wallet: your keys are created and stored only on your phone.
>
> • Create a wallet, or import yours with its 12-word phrase.
> • Send and receive on Bitcoin, Ethereum, BNB Chain, Base, Polygon, TRON, Solana and Stacks.
> • Swap between your crypto assets without leaving the app.
> • Delegate SOL and TRX to network validators.
> • Connect your wallet to decentralized apps with WalletConnect.
> • Receive and pay over Bitcoin Lightning with your own @qvpay.me address.
> • Buy mobile top-ups and travel eSIM data plans, and pay with crypto.
> • Protect the app with a PIN and Face ID.
>
> No account needed. QvaPay never sees your phrase and cannot move your wallet funds: if you lose it, no one can recover it. The optional Lightning balance is held by QvaPay and restored with your phrase.

**Descrição (pt)**

> QvaPay é uma carteira non-custodial: suas chaves são criadas e guardadas só no seu telefone.
>
> • Crie uma carteira ou importe a sua com a frase de 12 palavras.
> • Envie e receba em Bitcoin, Ethereum, BNB Chain, Base, Polygon, TRON, Solana e Stacks.
> • Troque entre suas criptomoedas sem sair do app.
> • Delegue SOL e TRX a validadores da rede.
> • Conecte sua carteira a apps descentralizados com WalletConnect.
> • Receba e pague por Bitcoin Lightning com seu próprio endereço @qvpay.me.
> • Compre recargas de celular e eSIM de dados para viagens, e pague com cripto.
> • Proteja o app com PIN e Face ID.
>
> Não precisa de conta. A QvaPay nunca vê sua frase nem pode mover os fundos da sua carteira: se você a perder, ninguém pode recuperá-la. O saldo Lightning, opcional, fica com a QvaPay e é recuperado com a sua frase.
