#!/usr/bin/env bash
# Never fails the job: what happened is in out/.
main() {
  O=$PWD/out; (cd /Volumes/dave/app && exec pnpm exec vite preview --host 0.0.0.0 --port 4179 --strictPort) > "$O/server.log" 2>&1 &
  appium --log-level info > out/appium.log 2>&1 &
  for _ in $(seq 60); do curl -sf -o /dev/null http://localhost:4179/ && curl -sf -o /dev/null http://127.0.0.1:4723/status && break; sleep 1; done
  timeout 780 node probe/drive.mjs || gtimeout 780 node probe/drive.mjs
  echo "drive.mjs ended with $?"
}
command -v timeout >/dev/null || timeout() { shift; "$@"; }
main > out/run.log 2>&1
pkill -f "vite preview"; pkill -f workerd; pkill -f appium
tail -80 out/run.log
exit 0
