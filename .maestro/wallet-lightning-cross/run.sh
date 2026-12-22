#!/bin/sh
# Lightning entre un Android y un iPhone: dos wallets contra el mismo servidor de prueba que se
# pagan entre ellas. BORRA la wallet de los dos dispositivos: solo emulador y simulador.
#
#   ANDROID=emulator-5554 IOS=<udid del simulador> sh .maestro/wallet-lightning-cross/run.sh
#
# Antes: config.ts con `http://127.0.0.1:3100/api` (sin subirlo; el 3000 suele estar ocupado),
# Metro corriendo y la build de desarrollo en los dos. El emulador llega al 3100 por `adb reverse`;
# el simulador comparte la red del Mac
set -eu
: "${ANDROID:?ANDROID=<id del emulador>}"
: "${IOS:?IOS=<udid del simulador>}"
PORT=${PORT:-3100}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ADB=${ANDROID_HOME:+$ANDROID_HOME/platform-tools/}adb
"$ADB" -s "$ANDROID" reverse tcp:"$PORT" tcp:"$PORT" >/dev/null
DEVICE=$ANDROID node "$ROOT/scripts/ln-test-server.mjs" --port "$PORT" &
SERVER=$!
trap 'kill $SERVER' EXIT INT TERM
sleep 2
curl -fsS "http://127.0.0.1:$PORT/ln-test/reset" >/dev/null
curl -fsS "http://127.0.0.1:$PORT/ln-test/set?config=on&beta=off&targets=0" >/dev/null
step() {
	echo "== $2 ($1)"
	maestro --device "$1" test "$ROOT/.maestro/wallet-lightning-cross/$2.yaml" \
		-e SERVER="http://127.0.0.1:$PORT" -e DEVICE="$ANDROID" --test-output-dir "$ROOT/.maestro/output/$2"
}
# Cada dispositivo crea su wallet a la vez; lo demás va por turnos, porque cada paso mira lo que hizo el otro
step "$ANDROID" 01_android_setup & A=$!
step "$IOS" 02_iphone_setup & B=$!
wait $A
wait $B
step "$ANDROID" 03_android_pays_iphone
step "$IOS" 04_iphone_receives_and_pays
step "$IOS" 05_iphone_invoice
step "$ANDROID" 06_android_pays_invoice
step "$IOS" 07_iphone_invoice_paid
