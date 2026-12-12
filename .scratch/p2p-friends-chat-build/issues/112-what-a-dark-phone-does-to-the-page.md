# 112 · What a phone whose screen went dark does to the page, the call and the rooms

Status: open; step 1 live (PR #249), step 2 under way (`probe/chrome-android`)
Type: research

## The question

Asked by the owner on 2026-12-12: can a phone's app (the PWA, `display: standalone`) be emulated going dark, to see what
it does to the page, especially to its connections? Tickets 102 and 111 were both hidden Android phones losing their
network, read from the field after the fact.

An Android emulator runs the real Android and the real Chrome, so it shows their policy: the page hidden, its timers
throttled, frozen after some minutes, Doze when forced over `adb` (`dumpsys deviceidle force-idle`, `dumpsys battery
unplug`, `input keyevent KEYCODE_SLEEP`). It shows nothing of the radio: its network is the host's, with no Wi-Fi power
saving, no handover between Wi-Fi and mobile, no carrier NAT that forgets an idle connection, no maker's battery saver
(Samsung, Xiaomi), and Doze never comes by itself on a device always charging. No iPhone either. So the connection losses
are told by the friends' phones, and the emulator answers only the lifecycle questions.

## Steps

1. **The field (done).** `page_back`, once a page hidden for 10 s or more has been shown again for a minute (or sooner, as
   it goes again), from `src/core/away.ts` and `src/client/away.ts`: how long hidden, how long the device slept (the wall's
   clock against the page's), the longest the page was not seen running (to 5 s; up to a minute is only Chrome's throttling), frozen time and freezes (Chrome's `freeze`),
   offline time, charging, network kind, standalone or tab, touch; the rooms (private conversations' too), call and friends up as it went and as it
   came back; sockets let in and friends' connections up that were lost while hidden and in the minute after; how many rooms and friends
   were down at most, and how soon after the page was shown all were back. `page_discarded` from a page Chrome threw away
   while hidden, with how long it had been hidden and whether in a call (sessionStorage `dave.away`), told once the page has opened, by the next page if it took an update first.
2. **An emulator probe, Chrome for Android.** As the Firefox probe of PR #248 (`probe/firefox-android`), with Chrome:
   screen off in a call and out of one, 1, 6 and 30 min, Doze forced; read `page_back` and the Room's logs for each.
3. **Regression tests** of what the field and the probe show. Not to be had in Playwright: its pages are never really
   hidden (a minimised window or one behind another tab stays `visible`), and Chromium's `Page.setWebLifecycleState`
   freezes only a hidden page, silently ignoring a visible one (both tried 2026-12-12). What works: the page made to look
   hidden (the soak run's way), Chrome's `freeze`/`resume` events dispatched, and the page stopped meanwhile by the
   debugger (`Debugger.pause`), as `privacy.spec.ts` does for `page_back`.

## Reading it

`page_back` with `coalesce(properties.build_target, 'live') = 'live'`, by `touch` and `standalone`. Worth looking at
first: `sockets_lost` against `hidden_ms` and `asleep_ms`; `in_call` against `in_call_at_show` and `peers_back_ms` (does a
call survive the screen going dark); `rooms_in_at_show` near `rooms` with `sockets_lost_after` above 0 (sockets the page
still took for alive as it was shown).

## Comments

2026-12-12, probe run 48965011749 (`probe/chrome-android`, Android 16 emulator, Chrome 133, charging, no CPU suspend so
`asleep_ms` is 0 there): screen off out of a call, the page was throttled to a timer a minute and frozen at 5 min, its
sockets held. In a call it was neither, its sockets held, but the call's connection to the friend on the runner failed
within 10 s and came back 4 s after the screen came on (being checked: the emulated Wi-Fi turns on its power saving as
the screen goes). Doze forced for 10 min: every socket try failed (1006 after 10 s), and once the screen came on the
rooms were let in 11 and 19 s later, waiting out their backoff: fixed on `sockets/retry-on-show`, a room backing off
tries at once when the page is shown.
