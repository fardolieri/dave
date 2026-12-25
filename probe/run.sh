#!/usr/bin/env bash
# Runs inside the emulator step. Never fails the job: what happened is in out/.
mkdir -p out
main() {
  set -x
  (cd app && exec pnpm exec vite preview --host 0.0.0.0 --port 4179 --strictPort) > out/server.log 2>&1 &
  adb install -r apk/floris.apk
  adb install -r apk/ChromePublic.apk
  for _ in $(seq 60); do curl -sf -o /dev/null http://localhost:4179/ && break; sleep 1; done
  adb root; sleep 3; adb wait-for-device
  adb reverse tcp:4179 tcp:4179
  echo "_ --disable-fre --no-default-browser-check --no-first-run --${MEDIA}-features=AndroidMediaInsertion" > /tmp/cl
  for f in /data/local/tmp/chrome-command-line /data/local/chrome-command-line; do adb push /tmp/cl $f; adb shell chmod 644 $f; done
  adb shell am set-debug-app --persistent org.chromium.chrome
  adb shell pm grant org.chromium.chrome android.permission.POST_NOTIFICATIONS
  adb shell settings put global hide_error_dialogs 1
  adb shell settings put secure show_ime_with_hard_keyboard 1
  IME=$(adb shell ime list -a -s | grep -i floris | tr -d '\r')
  adb shell ime enable "$IME"; adb shell ime set "$IME"
  adb shell am start -a android.intent.action.VIEW -d http://localhost:4179/ -p org.chromium.chrome
  sleep 12
  adb forward tcp:9222 localabstract:chrome_devtools_remote
  curl -s http://127.0.0.1:9222/json/version
  timeout 420 node probe/drive.mjs
  echo "drive.mjs ended with $?"
}
main > out/run.log 2>&1
pkill -f "vite preview"; pkill -f workerd
adb logcat -d | grep -iE "cr_Ime|commitContent|floris" | tail -400 > out/logcat.txt
tail -60 out/run.log
exit 0
