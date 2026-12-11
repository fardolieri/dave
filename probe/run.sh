#!/usr/bin/env bash
# Runs inside the emulator step: serves the app, installs Firefox, starts geckodriver, and hands over to drive.mjs.
# Never fails the job: what happened is in out/. Nothing secret goes on a command line: the log is an artifact.
mkdir -p out
main() {
  set -x
  # The app, as the browser suite serves it (playwright.config.ts).
  (cd app && exec pnpm exec vite preview --host 0.0.0.0 --port 4179 --strictPort) > out/server.log 2>&1 &
  for _ in $(seq 90); do curl -sf -o /dev/null http://localhost:4179/ && break; sleep 1; done
  curl -sf -o /dev/null http://localhost:4179/ || { echo "the app's server did not come up"; tail -50 out/server.log; return; }
  adb reverse tcp:4179 tcp:4179

  # Firefox for Android: the release of the day.
  V=$(curl -sf https://product-details.mozilla.org/1.0/mobile_versions.json | jq -r .version)
  echo "Firefox for Android $V"
  curl -sfL -o /tmp/fenix.apk "https://archive.mozilla.org/pub/fenix/releases/$V/android/fenix-$V-android-x86_64/fenix-$V.multi.android-x86_64.apk" || { echo "no apk for $V"; return; }
  adb install -r /tmp/fenix.apk
  adb shell pm grant org.mozilla.firefox android.permission.POST_NOTIFICATIONS
  adb shell pm grant org.mozilla.firefox android.permission.RECORD_AUDIO

  gh release download --repo mozilla/geckodriver --pattern 'geckodriver-*-linux64.tar.gz' -D /tmp/gd || { echo "no geckodriver"; return; }
  tar xzf /tmp/gd/geckodriver-*-linux64.tar.gz -C /tmp
  /tmp/geckodriver --version | head -1
  /tmp/geckodriver --port 4444 --android-storage internal -v > out/geckodriver.log 2>&1 &
  sleep 2

  # An emulator this slow says its launcher does not answer, over everything: no such dialogs.
  adb shell settings put global hide_error_dialogs 1
  sleep 20
  adb logcat -c
  adb logcat -v time > out/logcat-all.txt 2>&1 &
  timeout 900 node probe/drive.mjs
  echo "drive.mjs ended with $?"
  grep -iE "GeckoConsole|fullscreen|JavaScript (Error|Warning)" out/logcat-all.txt | tail -400 > out/logcat.txt
}
main > out/run.log 2>&1
# Nothing left behind holding the step open.
pkill -f "adb logcat" ; pkill -f /tmp/geckodriver ; pkill -f "vite preview" ; pkill -f workerd
gzip -f out/logcat-all.txt
tail -80 out/run.log
exit 0
