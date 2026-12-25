#!/usr/bin/env bash
# Never fails the job: what happened is in out/.
main() {
  O=$PWD/out; (cd /Volumes/dave/app && exec pnpm exec vite preview --host 0.0.0.0 --port 4179 --strictPort) > "$O/server.log" 2>&1 &
  export APPIUM_HOME=$PWD/tools/home; tools/node_modules/.bin/appium --log-level info > out/appium.log 2>&1 &
  for _ in $(seq 60); do curl -sf -o /dev/null http://localhost:4179/ && curl -sf -o /dev/null http://127.0.0.1:4723/status && break; sleep 1; done
  node probe/drive.mjs
  echo "drive.mjs ended with $?"
}
main > out/run.log 2>&1
pkill -f "vite preview"; pkill -f workerd; pkill -f appium
tail -80 out/run.log
exit 0
