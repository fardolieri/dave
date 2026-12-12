#!/usr/bin/env bash
# Runs inside the emulator step: serves the app, readies Chrome, and hands over to drive.mjs. Never fails the job: what
# happened is in out/. Nothing secret goes on a command line: the log is an artifact.
mkdir -p out
main() {
  set -x
  # The app, as the browser suite serves it (playwright.config.ts).
  (cd app && exec pnpm exec vite preview --host 0.0.0.0 --port 4179 --strictPort) > out/server.log 2>&1 &
  for _ in $(seq 90); do curl -sf -o /dev/null http://localhost:4179/ && break; sleep 1; done
  curl -sf -o /dev/null http://localhost:4179/ || { echo "the app's server did not come up"; tail -50 out/server.log; return; }
  adb shell pm list packages | grep -iE "chrome|webview"
  adb shell dumpsys package com.android.chrome | grep -m2 -E "versionName|versionCode"
  adb shell pm list packages | grep -q com.android.chrome || { echo "no Chrome in this image"; return; }
  # As Playwright's Android support starts Chrome: no first-run screens, a fake microphone with no prompt. The command
  # line file is read for the debug app.
  # adb root restarts adbd, which drops every reverse: the app's port is reversed after it.
  adb root || true
  sleep 3
  adb wait-for-device
  adb reverse tcp:4179 tcp:4179
  adb reverse --list
  adb shell 'printf "GET / HTTP/1.0\r\n\r\n" | nc -w 5 localhost 4179 | head -1'
  echo "_ --disable-fre --no-default-browser-check --no-first-run --use-fake-ui-for-media-stream --use-fake-device-for-media-stream" > /tmp/chrome-command-line
  adb push /tmp/chrome-command-line /data/local/tmp/chrome-command-line
  adb shell chmod 644 /data/local/tmp/chrome-command-line
  adb shell am set-debug-app --persistent com.android.chrome
  adb shell pm grant com.android.chrome android.permission.RECORD_AUDIO || true
  adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS || true
  adb shell settings put global hide_error_dialogs 1
  adb shell locksettings set-disabled true || true
  adb shell settings put system screen_off_timeout 1800000
  adb shell am start -a android.intent.action.VIEW -d about:blank com.android.chrome
  sleep 15
  adb forward tcp:9222 localabstract:chrome_devtools_remote
  curl -s http://127.0.0.1:9222/json/version

  adb logcat -c
  adb logcat -v time > out/logcat-all.txt 2>&1 &
  cp probe/drive.mjs app/probe-drive.mjs
  (cd app && timeout 5400 node probe-drive.mjs)
  echo "drive.mjs ended with $?"
  grep -iE "chromium|cr_|freez|discard|doze|deviceidle|DeviceIdle" out/logcat-all.txt | tail -3000 > out/logcat.txt
}
main > out/run.log 2>&1
# Nothing left behind holding the step open.
pkill -f "adb logcat" ; pkill -f "vite preview" ; pkill -f workerd ; pkill -f probe-drive
gzip -f out/logcat-all.txt
tail -120 out/run.log
exit 0
