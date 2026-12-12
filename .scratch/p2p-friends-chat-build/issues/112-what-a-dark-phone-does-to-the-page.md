# 112 · What a phone whose screen went dark does to the page, the call and the rooms

Status: open; step 1 live (PR #249), step 2 under way (`probe/chrome-android`), step 3: rooms retry on show (PR #250, live), an ended microphone opened again (`voice/mic-ended`)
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

2026-12-12, probe runs 48969744248 to 48975455671, same emulator. The call breaking with the screen off happens on
cellular too: not the Wi-Fi's power saving. Sent to the home screen (screen on) in a call, Alice sent no packets at once
and Bob saw her unreachable; after 6 min there the page did not run for 300 s with no `freeze` event (the Android process
freezer, not Chrome's), the server closed its sockets (4003), and everything reconnected once she came back, but she
sent nothing for the rest of the run: her microphone track had ended as the process thawed (`ended` at 377 s, right
after the 301 s gap), and nothing opened it again. Rejoined fresh, the same 1 min away (home or screen off) left voice
flowing. The last run's call never came up even before anything was hidden (ICE stuck between the emulator and the
runner), so its voice numbers say nothing; its microphone ending stands. Fixed on `voice/mic-ended`: a microphone that
ends in a call is opened again at once, or once the page is shown should a hidden page be refused, else the call goes
on muted and Unmute asks again. Still open from the probe: why the call's connection fails within 10 s of the screen
going off on the emulator (to check on a real phone before fixing anything).
