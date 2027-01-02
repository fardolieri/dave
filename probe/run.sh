#!/bin/bash
mkdir -p out; (cd probe && python3 -m http.server 8123 > ../out/server.log 2>&1) &
DEV=$(xcrun simctl list devices available -j | jq -r '[.devices | to_entries[] | select(.key | test("iOS")) | {k: (.key | capture("iOS-(?<a>[0-9]+)-(?<b>[0-9]+)") | (.a|tonumber)*100+(.b|tonumber)), d: (.value[] | select(.name | test("^iPhone [0-9]+$")))}] | sort_by(.k) | last | .d.udid')
xcrun simctl list devices | grep "$DEV" | tee out/device.txt
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b | tail -2
xcrun simctl openurl "$DEV" http://127.0.0.1:8123/; sleep 45
for i in 1 2 3 4 5 6 7 8; do xcrun simctl io "$DEV" screenshot "out/iphone-$i.png" 2>&1 | tail -1; sleep 1; done
open -a Safari http://127.0.0.1:8123/; sleep 15
for i in 1 2 3 4 5 6; do screencapture -x "out/mac-$i.png"; sleep 1; done
sw_vers | tee -a out/device.txt; cat out/server.log | tail -5; ls -la out
