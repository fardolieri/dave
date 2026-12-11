#!/usr/bin/env bash
# Runs inside the emulator step: serves the app, installs Firefox, starts geckodriver, and hands over to drive.mjs.
# Never fails the job: what happened is in out/.
set -x
mkdir -p out
exec > >(tee out/run.log) 2>&1

# The app, as the browser suite serves it (playwright.config.ts).
(cd app && pnpm exec vite preview --host 0.0.0.0 --port 4179 --strictPort > ../out/server.log 2>&1 &)
for _ in $(seq 90); do curl -sf -o /dev/null http://localhost:4179/ && break; sleep 1; done
curl -sf -o /dev/null http://localhost:4179/ || { echo "the app's server did not come up"; tail -50 out/server.log; exit 0; }
adb reverse tcp:4179 tcp:4179

# Firefox for Android: the release of the day.
V=$(curl -sf https://product-details.mozilla.org/1.0/mobile_versions.json | jq -r .version)
echo "Firefox for Android $V"
curl -sfL -o /tmp/fenix.apk "https://archive.mozilla.org/pub/fenix/releases/$V/android/fenix-$V-android-x86_64/fenix-$V.multi.android-x86_64.apk" || { echo "no apk for $V"; curl -s "https://archive.mozilla.org/pub/fenix/releases/$V/android/" | head -50; exit 0; }
adb install -r /tmp/fenix.apk
adb shell pm grant org.mozilla.firefox android.permission.POST_NOTIFICATIONS
adb shell pm grant org.mozilla.firefox android.permission.RECORD_AUDIO
adb shell wm size; adb shell wm density

GD=$(curl -sf -H "Authorization: Bearer $GH_TOKEN" https://api.github.com/repos/mozilla/geckodriver/releases/latest | jq -r '.assets[] | select(.name | test("linux64\\.tar\\.gz$")) | .browser_download_url')
echo "geckodriver from $GD"
curl -sfL "$GD" | tar xz -C /tmp
/tmp/geckodriver --version | head -1
/tmp/geckodriver --port 4444 -v > out/geckodriver.log 2>&1 &
sleep 2

adb logcat -c
adb logcat -v time > out/logcat-all.txt &
node probe/drive.mjs
echo "drive.mjs ended with $?"
grep -iE "GeckoConsole|fullscreen|Gecko +:|JavaScript (Error|Warning)" out/logcat-all.txt | tail -400 > out/logcat.txt
gzip -f out/logcat-all.txt
exit 0
