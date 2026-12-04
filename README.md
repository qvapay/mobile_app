<div align="center">

<img src="assets/images/ui/logo-qvapay.png" alt="QvaPay logo" width="96" />

# QvaPay Mobile App

**The financial super-app for the Caribbean and Latin America.**<br/>
A digital USD balance, a self-custody multi-chain wallet, a P2P marketplace, savings, stocks and real-world services, in one app.

<p>
  <img src="https://img.shields.io/badge/version-4.1.0-6759EF?style=for-the-badge" alt="Version 4.1.0" />
  <img src="https://img.shields.io/badge/React%20Native-0.88-61DAFB?style=for-the-badge&logo=react&logoColor=white" alt="React Native 0.88" />
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 6" />
  <img src="https://img.shields.io/badge/iOS%20%7C%20Android-0E0E1C?style=for-the-badge&logo=apple&logoColor=white" alt="iOS and Android" />
</p>
<p>
  <a href="https://github.com/qvapay/mobile_app/actions/workflows/ci.yml"><img src="https://github.com/qvapay/mobile_app/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/tests-5%2C273%20passing-7BFFB1?style=flat-square" alt="5,273 tests passing" />
  <img src="https://img.shields.io/badge/i18n-ES%20%C2%B7%20EN%20%C2%B7%20PT--BR-6759EF?style=flat-square" alt="Spanish, English and Portuguese" />
  <img src="https://img.shields.io/badge/wallet-non--custodial-FFD700?style=flat-square" alt="Non-custodial wallet" />
  <a href="https://play.google.com/store/apps/details?id=com.qvapay"><img src="https://img.shields.io/badge/Google%20Play-download-34A853?style=flat-square&logo=googleplay&logoColor=white" alt="Get it on Google Play" /></a>
</p>

[Features](#-features) · [Wallet](#-self-custody-wallet) · [Tech stack](#-tech-stack) · [Architecture](#%EF%B8%8F-architecture) · [Getting started](#-getting-started) · [Testing](#-testing) · [Roadmap](#%EF%B8%8F-roadmap) · [Contributing](#-contributing)

</div>

<br/>

![QvaPay app screens](.github/readme/preview.jpg)

> 🌎 *"Building financial technologies that are free and accessible for everyone."*

## 📊 By the Numbers

<table>
  <tr>
    <td align="center" width="25%"><h3>5,273</h3><sub>Jest tests in 357 suites,<br/>all green</sub></td>
    <td align="center" width="25%"><h3>8</h3><sub>blockchains in the<br/>self-custody wallet</sub></td>
    <td align="center" width="25%"><h3>3 × 3,759</h3><sub>translation keys in<br/>ES · EN · PT-BR</sub></td>
    <td align="center" width="25%"><h3>110+</h3><sub>screens across<br/>18 product areas</sub></td>
  </tr>
  <tr>
    <td align="center"><h3>117k</h3><sub>lines of TypeScript<br/>in 740+ files</sub></td>
    <td align="center"><h3>12</h3><sub>tokenized US stocks<br/>and ETFs</sub></td>
    <td align="center"><h3>13</h3><sub>Maestro end-to-end<br/>flows</sub></td>
    <td align="center"><h3>0</h3><sub>seed phrases QvaPay<br/>can see</sub></td>
  </tr>
</table>

## 🧭 At a Glance

| | | |
|---|---|---|
| 💵 **Digital USD balance**<br/><sub>Instant transfers, remittances, card deposits and merchant payments</sub> | 🔑 **Self-custody wallet**<br/><sub>8 blockchains, keys stay on your phone, **no account needed**</sub> | 🔄 **Swaps**<br/><sub>Crypto ↔ crypto and balance ↔ QUSD, tracked end to end</sub> |
| 🤝 **P2P marketplace**<br/><sub>Trade room with live chat, range offers, proofs and ratings</sub> | 📈 **Earn & markets**<br/><sub>Savings with Roundup, SOL/TRX staking, tokenized stocks</sub> | 🛍️ **Store**<br/><sub>Top-ups, gift cards, Personal Shopper, Seller Shops, PIX</sub> |
| 🧩 **Mini-apps**<br/><sub>Community web apps running inside QvaPay with a safe SDK</sub> | 🔐 **Security first**<br/><sub>Passkeys, 2FA, app lock with attempt limits, verified signing</sub> | 🎨 **Design system**<br/><sub>One UI kit, one icon family, light & dark, iOS liquid glass</sub> |

## ✨ Features

### 💰 Money
- USD-equivalent digital balance (QUSD) plus **spendable satoshis**: Lightning withdrawals, store discounts, bolt11 scanning and your own **Lightning Address**
- **Card deposits** through a native payment sheet, with the balance credited in real time
- Instant transfers confirmed with a PIN or TOTP, and **repeat any transfer** from its receipt
- **Idempotency keys** on every money operation (transfers, withdrawals, P2P, store, GOLD, savings), so a retry can never charge twice
- **Saved payment methods** that fill withdrawal and P2P forms in one tap, and USD cash delivery priced by zone
- Merchant invoice payments on the Pay screen, reachable by deep link
- Transaction history with real-time **SSE streaming**, filters and PDF receipts

### 🔑 Self-Custody Wallet
Lives in the **Crypto** tab. It is non-custodial: QvaPay never sees your recovery phrase and cannot move your funds.

- **Use it without a QvaPay account.** From the welcome screen, tap *"I just want a wallet"* to create or import one. With a wallet on the phone and no session, the app opens straight into it, and creating an account later keeps the same wallet.
- **8 networks**: Ethereum, BNB Chain, Polygon, Base, TRON, Bitcoin, Stacks and Solana, with native coins plus USDT, USDC and QUSD. Show, hide and reorder assets as you like.
- **12-word recovery phrase** generated on the device, with a mandatory backup quiz before you can receive funds.
- **Send, receive and swap** on every chain. Every transaction is decoded and verified before it is signed (see the pipeline below).
- **Staking** for Solana and TRON, with APYs **measured on-chain** from real rewards instead of a fixed number. Locked STX on Stacks shows with its unlock countdown.
- **Tokenized stocks**: buy and sell 12 US stocks and ETFs (Tesla, NVIDIA, Apple, S&P 500…) on Solana, where available.
- **TRON energy rental**, paid from your QvaPay balance, offered only when it actually unblocks the send or saves money.
- **Sponsored (gasless) sends** for GOLD members on Solana and BNB Chain: QvaPay pays the network fee.
- **Your own RPC nodes**: health- and latency-aware routing with a circuit breaker, and custom nodes that must prove they belong to the right network before they are saved.

```mermaid
flowchart LR
  B["Build the transaction"] --> V["Decode and verify<br/>recipient · amount · fee"]
  V --> A["App-lock PIN<br/>or biometrics"]
  A --> S["Sign on the device"]
  S --> R["Broadcast through<br/>the RPC router"]
  R --> L{"Ask the chain before<br/>ever signing again"}
  classDef qp fill:#6759EF,stroke:#4D40DA,color:#ffffff
  classDef gate fill:#1E2039,stroke:#6759EF,color:#ffffff
  class B,V,S,R qp
  class A,L gate
```

<details>
<summary><b>🛡️ Anti-scam protections built into the wallet</b></summary>
<br/>

- **No double sends.** Before building a new transaction, the app asks the chain what happened to the last one (landed, dropped or unknown) on all five chain families.
- **Foreign-owned TRON accounts** are detected and blocked: importing a "free USDT" phrase whose owner is someone else shows a warning instead of letting you send TRX into a trap.
- **Address-poisoning transfers** of zero value are hidden with the dust and flagged as possible spoofing; their addresses can't be copied.
- **Custom nodes** show a permanent badge wherever balances are visible, because a node can report a balance that doesn't exist.
- **Swap routes are decoded**, not trusted: the receiver, the refund address and the minimum the contract enforces must all match what you confirmed.
- **The phrase is only revealed after verifying it's you**, and screenshots are blocked while it is on screen.

</details>

### 🤝 P2P Marketplace
- Full lifecycle: create, apply, chat, pay, confirm and rate, in a trade room with a step-by-step timeline
- **Real-time chat over SSE** with stickers, images and online presence
- **Range offers**: take part of a larger offer, with each part tracked as its own order
- **Payment proofs** (image or PDF) that only the two parties and support can see
- **Promoted slot** per coin and side, **pause** an offer without cancelling it, and featured offers on the Home screen
- Smart filters, best-rate sorting and 24h-average rate coloring
- Ratings with tags and 72-hour editing, plus **block and report** for bad actors

### 📈 Savings & Markets
- Crypto dashboard with coins, stocks, watchlist and coin detail screens
- Interactive **price charts** with a touch-to-scrub readout for GOLD members
- Savings account with **Roundup** (automatic spare-change deposits) and an earnings dashboard

### 🛍️ Store
- Phone top-ups (Cuba and international) and gift cards by country and category
- **In-app purchase top-ups** billed through the App Store or Google Play
- **Personal Shopper**: assisted shopping on Amazon and eBay with cart, tax quotes and US shipping
- **Seller Shops** marketplace with home delivery in Cuba
- **Pay purchases with PIX** in Brazil, with a live QR screen and automatic confirmation

### 🧩 Mini-apps
- Community web apps that run **inside QvaPay**, with a frozen `window.QvaPay` SDK, signed identity and in-app payments confirmed with your PIN
- Your session token never enters the web view, and navigation outside an app's approved origins opens the system browser
- Favorites, home-screen shortcuts, shareable public pages and a tester program for unpublished apps

### 🔐 Security & Identity
- **Passkey login** (WebAuthn), Face ID / fingerprint and 2FA (email PIN or TOTP with recovery codes)
- **App lock** with a PIN and its own biometric prompt. Repeated wrong PINs trigger escalating waits and, after ten, proof that you own the device.
- **Email change** protected by a security hold, and an **active sessions** screen to sign out other devices
- **KYC verification** with an embedded native flow and gentle Home nudges
- Tokens and secrets stored only in the Keychain, leaked-password warnings and failed-login throttling

### 🎨 Experience
- 🎨 **One design system** ([`ui/DESIGN.md`](ui/DESIGN.md)): shared tokens, 40+ primitives and a single outlined icon family, guarded in CI so design debt can only go down
- 🌍 **Spanish, English and Portuguese (pt-BR)**, following the device language or a manual choice
- ⚡ **Offline-first**: a persisted React Query cache paints every screen instantly and refreshes in the background
- 🌗 Light and dark themes, **liquid glass on iOS 26** and a matching floating glass tab bar everywhere else
- 🔢 Rolling-digit balance counters, a **Skia aurora** loading veil and adjustable font size
- 🏅 **GOLD perks**: 8 app icons, chart scrubbing, emoji names and sponsored network fees
- 🔔 **Push notifications** sent straight to FCM and APNs, with rich images on iOS and in-app toasts
- 📱 Home-screen widgets, **Nearby Pay** for proximity payments (iOS) and a *What's New* screen after each update
- 🔗 Deep links (`qvapay://` and universal links) that survive the login, plus install-referrer attribution

## 🧱 Tech Stack

| Layer | Technology |
|-------|-----------|
| ⚛️ Framework | **React Native 0.88** (New Architecture / Fabric) + React 19.3 |
| 🔤 Language | **TypeScript 6** across the whole app; only `index.js` stays JS |
| 🧭 Navigation | React Navigation 7 (native stack + bottom tabs, native iOS 26 tab bar) |
| 🗄️ Server state | **TanStack Query 5** + AsyncStorage persister (24h offline cache, version-busted) |
| 🎛️ App state | Context API (Auth, Settings, Theme, Wallet, AppLock, OnlineStatus, Loading) |
| 🔑 Wallet crypto | viem, `@scure/bip39` / `bip32` / `btc-signer`, `@noble/curves`, `@stacks/transactions`, `react-native-quick-crypto`; in-house Solana codec and SLIP-0010 derivation, verified against golden vectors |
| 🌍 i18n | i18next 26 + react-i18next 17 (synchronous singleton, es / en / pt-BR) |
| 🌐 Networking | Axios 1.21 with interceptors + SSE (`react-native-sse`) for real-time streams |
| 📜 Lists | FlashList 2 |
| 🎬 Animations | Reanimated 4.7 + Worklets, custom `QPPressable` press system, number-flow counters |
| 🖌️ Graphics | Skia 2 (SkSL shaders) + victory-native 43 (charts) + Lottie 7 + SVG icons + native iOS blur |
| 📷 Camera | Vision Camera 5 + barcode scanner (QR, bolt11, addresses) |
| 🔐 Storage | Keychain (token, wallet seed, app-lock PIN, biometric markers) + AsyncStorage (settings, cache) |
| 💳 Payments | Native payment sheet + react-native-iap 17 (StoreKit / Play Billing) |
| 🔔 Notifications | Own push pipeline: FCM on Android, direct APNs on iOS + sonner-native toasts |
| 🧪 Testing | Jest 30 (5,273 tests) + **Maestro** end-to-end flows |
| 🖥️ Backend | Next.js 16 API + Prisma 6 + MySQL + Redis |

## 🏗️ Architecture

**Every server read lives in React Query**, with query modules next to the screens that use them. Contexts hold UI and app state, and money mutations stay as direct, idempotent API calls. The wallet signs locally and talks to the blockchains through its own RPC router; the backend is only needed for account features.

```mermaid
flowchart TD
  R["GestureHandlerRootView · ErrorBoundary"] --> Q["PersistQueryClientProvider<br/>offline cache, outside Auth so logout clears it"]
  Q --> P["SafeArea → Loading → Auth → OnlineStatus"]
  P --> S["Settings → LanguageSync → Theme → LoadingBridge"]
  S --> W["WalletProvider<br/>seed in Keychain · RPC router for the session"]
  W --> L["AppLockProvider<br/>locks the session or the wallet"]
  L --> N["NavigationContainer<br/>deep links · dynamic theme"]
  N --> M["MainStack<br/>Home · Crypto · Keypad · P2P · Store"]
  N --> O["Onboard · Welcome · WalletOnly · feature screens"]
  classDef qp fill:#6759EF,stroke:#4D40DA,color:#ffffff
  classDef base fill:#1E2039,stroke:#6759EF,color:#ffffff
  class Q,W,L qp
  class R,P,S,N,M,O base
```

- 🗂️ **110+ screens** organized by domain: home, crypto/wallet, keypad, p2p, store, transactions, mini-apps, settings and more
- 🔌 **24 API modules** sharing one `{ success, data, error, status }` contract, unwrapped into React Query with retries that respect `429` and back off exponentially
- ⚛️ **Atomic UI kit**: particles such as `QPButton`, `QPCard` and `QPIcon` compose into components such as `BalanceHero`, `P2POfferItem` and `QPCoinPicker`
- 🔁 Hierarchical query keys (`['home']`, `['p2p']`, `['wallet']`…), so one invalidation refreshes a whole domain on every screen that uses it
- 🧩 The wallet core under `wallet/` is **pure TypeScript** with no React Native imports, tested in Node. Only the keystore and the RPC-router singleton touch native modules.

## 🏁 Getting Started

**Requirements:** Node.js `^22.13`, `^24.3` or `>= 26` · Xcode with CocoaPods (iOS) · Android Studio (Android) · Ruby 3.3.9 with Bundler 2.4.22 (see `.ruby-version`)

```bash
git clone https://github.com/qvapay/mobile_app.git
cd mobile_app
npm install
npm run pods          # iOS only
npm run ios           # iOS simulator
npm run android       # Android emulator
```

> [!IMPORTANT]
> Re-run `npm run pods` after **every** `npm install`. The crypto library downloads its OpenSSL build during `pod install` inside `node_modules`, so a fresh install removes it and the iOS build fails at the very end.

> [!TIP]
> The app version lives in **`app.json`** (`version` + `versionCode`). `npm run version:sync` copies it to iOS and `package.json`, and runs automatically before every iOS or Android build.

### 📜 Scripts

| Command | Description |
|---------|-------------|
| `npm run start` | Start the Metro bundler |
| `npm run ios` / `npm run android` | Run on a simulator or emulator (syncs the version first) |
| `npm run ios:device` | Run on a physical iPhone |
| `npm run pods` | Install CocoaPods |
| `npm run lint` | ESLint |
| `npm run typecheck` | Type-check the whole app (`tsc --noEmit`) |
| `npm run test` | Jest unit and integration tests |
| `npm run e2e:wallet` | Maestro end-to-end flows for the wallet without an account |
| `npm run i18n:check` | Translation key parity, placeholders and plurals |
| `npm run i18n:usage` | Check that every `t('...')` key exists |
| `npm run design:check` | Design-system guardrail: token debt can only go down |
| `npm run icons:check` | Generated icon glyphs are in sync with the icon map |
| `npm run doctor` | react-doctor diagnostics (also runs in CI) |
| `npm run android:apk` | Per-architecture APKs (arm64 ~52 MB, armv7 ~49 MB, universal ~70 MB) |
| `npm run android:release` | Build the release AAB + APKs |
| `npm run android:publish` | Publish the bundle to Google Play tracks |

## 🧪 Testing

| | |
|---|---|
| 🧪 **Unit & integration** | **5,273 Jest tests in 357 suites.** Pure logic (wallet derivation, transaction building and decoding, swap routing, energy and staking decisions, PIN attempt rules) runs in a Node environment; hooks are tested with real React Query clients. |
| 📱 **End-to-end** | **13 [Maestro](https://maestro.mobile.dev) flows** in `.maestro/` cover the no-account wallet: create with a backup quiz, import, receive, security, cold-start lock, delete, an abandoned backup, staking and the PIN attempt limits. See [`.maestro/README.md`](.maestro/README.md). |
| ✅ **CI** | Lint, typecheck, the design-system guardrail and Jest run on every pull request, and react-doctor runs in its own workflow. |

## 🗺️ Roadmap

### ✅ Recently shipped

- [x] **Design system v4**: one UI kit, one outlined icon family, light and dark parity with the web, guarded in CI
- [x] **Repeat a transfer** from its receipt
- [x] **Mini-apps platform** with an in-app SDK, payments, sharing, favorites and testers
- [x] **Staking** on Solana and TRON, and **tokenized stocks** on Solana
- [x] P2P **range offers**, **promoted slot**, **pause**, **payment proofs**, **block and report**
- [x] **PIX** payments for store purchases in Brazil
- [x] Our **own push pipeline** (FCM + APNs) with rich notifications on iOS
- [x] **Gasless sends** for GOLD on Solana and BNB Chain, and a personal **Lightning Address**
- [x] **Email change** with a security hold, real 2FA with recovery codes, active sessions, saved payment methods
- [x] App lock with **PIN attempt limits** and device-owner proof

<details>
<summary><b>Earlier milestones</b></summary>
<br/>

- [x] **Self-custody multi-chain wallet**: 8 networks, send and receive, backup quiz, custom RPC nodes
- [x] **Wallet without an account**, launched straight from the welcome screen
- [x] **Crypto ↔ crypto swaps** and **balance ↔ QUSD** swaps with tracking and history
- [x] **TRON energy rental** paid from the QvaPay balance
- [x] **Maestro end-to-end suite** for the wallet
- [x] Full **TypeScript** migration and a **React Query** offline-first data layer
- [x] **ES / EN / PT-BR** internationalization
- [x] Lightning / spendable satoshis, card deposits, in-app purchase top-ups
- [x] Personal Shopper (Amazon / eBay) and the Seller Shops marketplace
- [x] Native KYC flow, idempotency keys on every money operation, passkeys
- [x] P2P trade room with SSE chat, price charts, GOLD app icons, home-screen widgets

</details>

### 🔨 In progress

- [ ] Notification inbox and per-category push preferences
- [ ] Stacks staking on the new PoX version
- [ ] Nearby Pay phase 2 (BLE, Android)
- [ ] Localized backend error messages (server responses are still Spanish only)
- [ ] Accessibility pass on modals and custom controls (VoiceOver / TalkBack)

### 🔮 Planned

- [ ] Spot exchange in Coin Detail
- [ ] P2P dispute resolution flow
- [ ] In-app support chat with tickets
- [ ] Merchant dashboard (invoices and payment links)
- [ ] End-to-end encryption for P2P chat

## 🤝 Contributing

We welcome contributions, and we merge them: bug fixes, UI polish, translations and docs. Spanish, English and Portuguese are all fine.

| | |
|---|---|
| 📖 [**CONTRIBUTING.md**](CONTRIBUTING.md) | Setup, the checks CI runs, conventions and how we review |
| 🐞 [Report a bug](https://github.com/qvapay/mobile_app/issues/new?template=bug_report.yml) · ✨ [Request a feature](https://github.com/qvapay/mobile_app/issues/new?template=feature_request.yml) | Issue templates |
| 💬 [Discussions](https://github.com/qvapay/mobile_app/discussions) | Questions and ideas |
| 🔐 [**SECURITY.md**](SECURITY.md) | How to report a vulnerability privately |
| 🤝 [Code of Conduct](CODE_OF_CONDUCT.md) | How we work together |

The short version: **TypeScript everywhere**, every user-facing string is an i18next key in **es / en / pt-BR**, new UI reuses the primitives in [`ui/DESIGN.md`](ui/DESIGN.md), and before opening a PR run

```bash
npm run lint && npm run typecheck && npm run test
npm run i18n:check     # if you touched any copy
npm run design:check   # if you touched any UI
```

Branch from `main`, rebase rather than merge if `main` moves under you, and don't bump the version: maintainers do that at release time. PRs are squash-merged with you as the author.

## 🛡️ Security & Compliance

- AML / KYC procedures for onboarding and OFAC sanctions screening, with the required attestations in the app
- US FinCEN-registered MSB (through partners); ongoing work toward EU licensing
- Wallet keys never leave the device. QvaPay cannot see or move self-custody funds.
- Rate limiting on every sensitive endpoint, and idempotent money operations so a network retry can never charge twice

## 🌐 Social & Support

<p>
  <a href="https://www.qvapay.com"><img src="https://img.shields.io/badge/Website-qvapay.com-6759EF?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website" /></a>
  <a href="https://qvapay.blog"><img src="https://img.shields.io/badge/Blog-qvapay.blog-1E2039?style=for-the-badge&logo=wordpress&logoColor=white" alt="Blog" /></a>
  <a href="https://t.me/qvapay"><img src="https://img.shields.io/badge/Telegram-@qvapay-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram" /></a>
  <a href="https://x.com/QvaPay"><img src="https://img.shields.io/badge/X-@QvaPay-000000?style=for-the-badge&logo=x&logoColor=white" alt="X (Twitter)" /></a>
</p>

---

<p align="center">Made with 💜 by <b>QvaPay Technologies</b>. All rights reserved.</p>
