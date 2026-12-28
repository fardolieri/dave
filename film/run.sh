#!/usr/bin/env bash
# Inside the emulator step: readies the phone and hands over to shoot.mjs. Never fails the job: what happened is in out/.
mkdir -p out
main() {
  set -x
  adb shell dumpsys package com.android.chrome | grep -m2 -E "versionName|versionCode"
  adb root || true
  sleep 3
  adb wait-for-device
  # As Playwright's Android support starts Chrome: no first-run screens. Read for the debug app only.
  echo "_ --disable-fre --no-default-browser-check --no-first-run" > /tmp/chrome-command-line
  adb push /tmp/chrome-command-line /data/local/tmp/chrome-command-line
  adb shell chmod 644 /data/local/tmp/chrome-command-line
  adb shell am set-debug-app --persistent com.android.chrome
  adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS || true
  adb shell settings put global hide_error_dialogs 1
  adb shell settings put system screen_off_timeout 1800000
  adb shell svc power stayon true
  adb shell cmd uimode night yes
  adb shell wm size 720x1600
  adb shell wm density 280
  # The status bar as in any phone's advertisement: full battery, full signal. The clock stays the phone's.
  adb shell settings put global sysui_demo_allowed 1
  adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false
  adb shell am broadcast -a com.android.systemui.demo -e command network -e wifi show -e level 4
  sleep 5
  (cd film && timeout 1200 node shoot.mjs)
  echo "shoot.mjs ended with $?"
  adb logcat -d -v time | grep -iE "gcm|fcm|push|chromium" | tail -400 > out/logcat.txt
}
main > out/run.log 2>&1
pkill -f shoot.mjs
tail -150 out/run.log
exit 0
