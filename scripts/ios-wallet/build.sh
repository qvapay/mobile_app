#!/usr/bin/env bash
# Compila la edición wallet-only de iOS (la de la App Store) desde su copia recortada.
#
#   npm run ios:wallet               simulador, Release, instalada en el que esté abierto (`-- sim <udid>` si hay varios)
#   npm run ios:wallet -- device     .app de dispositivo sin firmar, solo para revisarlo
#   npm run ios:wallet -- iphone     la instala en el iPhone conectado (sustituye a la completa)
#   npm run ios:wallet -- archive    .xcarchive firmado; se sube a mano desde el Organizer
#
# Todas pasan por check.mjs. Este script no sube nada a Apple.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MODE="${1:-sim}"
STAGE="$(node --input-type=module -e "import { STAGE } from '$ROOT/scripts/ios-wallet/config.mjs'; console.log(STAGE)")"

node "$ROOT/scripts/ios-wallet/typecheck.mjs"
node "$ROOT/scripts/ios-wallet/stage.mjs"

cd "$STAGE/ios"
BUILD=(xcodebuild -workspace QvaPay.xcworkspace -scheme QvaPay -configuration Release -derivedDataPath build -quiet)
case "$MODE" in
  sim)
    "${BUILD[@]}" -destination 'generic/platform=iOS Simulator' ARCHS=arm64 CODE_SIGN_IDENTITY=- build
    APP="$STAGE/ios/build/Build/Products/Release-iphonesimulator/QvaPay.app"
    node "$ROOT/scripts/ios-wallet/check.mjs" "$APP"
    # Con varios simuladores abiertos, `booted` elige uno cualquiera: hay que decir cuál
    SIM="${2:-${SIMULATOR_UDID:-}}"
    BOOTED="$(xcrun simctl list devices booted | grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}' || true)"
    if [ -z "$SIM" ] && [ "$(wc -w <<< "$BOOTED")" -gt 1 ]; then
      echo "Hay varios simuladores abiertos. Repite con: npm run ios:wallet -- sim <udid>" >&2; exit 1
    fi
    SIM="${SIM:-$BOOTED}"
    if [ -n "$SIM" ]; then
      xcrun simctl install "$SIM" "$APP"
      xcrun simctl launch "$SIM" com.qvapay
    fi
    ;;
  device)
    "${BUILD[@]}" -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
    APP="$STAGE/ios/build/Build/Products/Release-iphoneos/QvaPay.app"
    node "$ROOT/scripts/ios-wallet/check.mjs" "$APP"
    ;;
  iphone)
    UDID="${2:-${DEVICE_UDID:-00008150-00110C693E08401C}}"
    "${BUILD[@]}" -destination "id=$UDID" -allowProvisioningUpdates build
    APP="$STAGE/ios/build/Build/Products/Release-iphoneos/QvaPay.app"
    node "$ROOT/scripts/ios-wallet/check.mjs" "$APP"
    xcrun devicectl device install app --device "$UDID" "$APP"
    xcrun devicectl device process launch --device "$UDID" --terminate-existing com.qvapay
    ;;
  archive)
    VERSION="$(node -p "const a = require('$ROOT/app.json'); a.version + '-' + a.versionCode + '.1'")"
    ARCHIVE="$HOME/Library/Developer/Xcode/Archives/$(date +%Y-%m-%d)/QvaPay Wallet $VERSION.xcarchive"
    "${BUILD[@]}" -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" -allowProvisioningUpdates archive
    APP="$ARCHIVE/Products/Applications/QvaPay.app"
    node "$ROOT/scripts/ios-wallet/check.mjs" "$APP" || { echo "No subas este archivo." >&2; exit 1; }
    echo "Archivo listo: $ARCHIVE (súbelo desde Xcode → Organizer)"
    ;;
  *) echo "Modo desconocido: $MODE (sim, device, iphone o archive)" >&2; exit 2 ;;
esac
echo "✔ $APP"
