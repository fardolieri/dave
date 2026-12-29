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
  # A lock screen to swipe away, as on a phone without a PIN; the emulator comes with none.
  adb shell locksettings set-disabled false
  adb shell settings put secure lock_screen_lock_after_timeout 0
  adb shell settings put secure lock_screen_show_notifications 1
  adb shell settings put secure lock_screen_allow_private_notifications 1
  adb shell locksettings get-disabled
  # The lock screen passes over touches it takes for a pocket's, a machine's among them: not on a phone under test.
  adb shell setprop persist.sys.test_harness 1
  adb shell pkill -f com.android.systemui
  sleep 15
  # It comes back locked.
  adb shell input keyevent KEYCODE_WAKEUP
  adb shell wm dismiss-keyguard
  sleep 4
  adb shell getprop persist.sys.test_harness
  # Android's own movements three times slower, played back as fast as they are: more pictures of each.
  for s in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $s 3; done
  sleep 5
  (cd film && timeout 1200 node "${SHOOT:-shoot.mjs}")
  echo "shoot.mjs ended with $?"
  adb logcat -d -v time | grep -iE "gcm|fcm|push|chromium" | tail -400 > out/logcat.txt
}
main > out/run.log 2>&1
pkill -f 'node .*\.mjs'
tail -150 out/run.log
exit 0
