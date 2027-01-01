#!/bin/sh
# Actualizar la app con una wallet puesta: la vieja (una sola wallet) → la nueva (varias).
#   DEVICE=emulator-5554 sh .maestro/multi-wallet-upgrade/run.sh <vieja.apk> <nueva.apk>
# Los dos APK con la MISMA firma. Desinstala com.qvapay del dispositivo: solo emuladores.
set -e
: "${DEVICE:?De cual: DEVICE=emulator-5554}"
OLD=${1:?Falta el APK de antes}
NEW=${2:?Falta el APK nuevo}
case "$DEVICE" in emulator-*) ;; *) echo "Solo en un emulador: desinstala la app y su wallet"; exit 1 ;; esac
DIR=$(dirname "$0")
version() { adb -s "$DEVICE" shell dumpsys package com.qvapay | grep -m1 versionName | tr -d ' \r'; }
adb -s "$DEVICE" uninstall com.qvapay >/dev/null 2>&1 || true
adb -s "$DEVICE" install "$OLD"
version
maestro --device "$DEVICE" test "$DIR/before.yaml" --test-output-dir .maestro/output
# -r: conserva los datos y el Keychain, como una actualización de la tienda
adb -s "$DEVICE" install -r "$NEW"
version
maestro --device "$DEVICE" test "$DIR/after.yaml" --test-output-dir .maestro/output
