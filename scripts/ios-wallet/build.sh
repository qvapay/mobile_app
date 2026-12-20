#!/usr/bin/env bash
# Compila la app de iOS (solo wallet, la de la App Store) en Release y la revisa con check.mjs.
# Es el mismo proyecto que abre Xcode (ios/QvaPay.xcworkspace): archivar desde Xcode da lo mismo.
#
#   npm run ios:wallet               simulador, instalada en el que esté abierto (`-- sim <udid>` si hay varios)
#   npm run ios:wallet -- device     .app de dispositivo sin firmar, solo para revisarlo
#   npm run ios:wallet -- iphone     la instala en el iPhone conectado
#   npm run ios:wallet -- archive    .xcarchive firmado; se sube a mano desde el Organizer
#   npm run ios:wallet -- check <ruta/QvaPay.app o .xcarchive>   revisa uno ya compilado (p. ej. el de Xcode)
#
# Este script no sube nada a Apple.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MODE="${1:-sim}"
CHECK="$ROOT/scripts/ios-wallet/check.mjs"

if [ "$MODE" = check ]; then
  TARGET="${2:?Falta la ruta del .app o del .xcarchive}"
  [ -d "$TARGET/Products/Applications/QvaPay.app" ] && TARGET="$TARGET/Products/Applications/QvaPay.app"
  exec node "$CHECK" "$TARGET"
fi

node "$ROOT/scripts/sync-version.js"
node "$ROOT/scripts/ios-wallet/typecheck.mjs"

# npm install se lleva el OpenSSL de quick-crypto (lo descarga pod install dentro de node_modules)
if [ ! -d "$ROOT/node_modules/react-native-quick-crypto/ios/openssl/QuickCryptoOpenSSL.xcframework" ] || ! diff -q "$ROOT/ios/Podfile.lock" "$ROOT/ios/Pods/Manifest.lock" >/dev/null 2>&1; then
  echo "▸ pod install"
  (cd "$ROOT/ios" && { bundle exec pod install || pod install; })
fi

cd "$ROOT/ios"
DERIVED="$ROOT/ios/build"
BUILD=(xcodebuild -workspace QvaPay.xcworkspace -scheme QvaPay -configuration Release -derivedDataPath "$DERIVED" -quiet)
case "$MODE" in
  sim)
    "${BUILD[@]}" -destination 'generic/platform=iOS Simulator' ARCHS=arm64 CODE_SIGN_IDENTITY=- build
    APP="$DERIVED/Build/Products/Release-iphonesimulator/QvaPay.app"
    node "$CHECK" "$APP"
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
    APP="$DERIVED/Build/Products/Release-iphoneos/QvaPay.app"
    node "$CHECK" "$APP"
    ;;
  iphone)
    UDID="${2:-${DEVICE_UDID:-00008150-00110C693E08401C}}"
    "${BUILD[@]}" -destination "id=$UDID" -allowProvisioningUpdates build
    APP="$DERIVED/Build/Products/Release-iphoneos/QvaPay.app"
    node "$CHECK" "$APP"
    xcrun devicectl device install app --device "$UDID" "$APP"
    xcrun devicectl device process launch --device "$UDID" --terminate-existing com.qvapay
    ;;
  archive)
    VERSION="$(node -p "const a = require('$ROOT/app.json'); a.version + '-' + a.versionCode + '.1'")"
    ARCHIVE="$HOME/Library/Developer/Xcode/Archives/$(date +%Y-%m-%d)/QvaPay $VERSION.xcarchive"
    "${BUILD[@]}" -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" -allowProvisioningUpdates archive
    APP="$ARCHIVE/Products/Applications/QvaPay.app"
    node "$CHECK" "$APP" || { echo "No subas este archivo." >&2; exit 1; }
    echo "Archivo listo: $ARCHIVE (súbelo desde Xcode → Organizer)"
    ;;
  *) echo "Modo desconocido: $MODE (sim, device, iphone, archive o check)" >&2; exit 2 ;;
esac
echo "✔ $APP"
