# 34 · Voice quality every 30 s, a buffer that follows the jitter, and voice repair (FEC, RED)

Status: shipped 2026-09-29 to nightly and prod (fbb5373)
Asked for 2026-09-28: a friend on his phone "sounds weird stutterish". The two audio reports of Sep 26 predate the
voice stats in problem reports (ticket 27), so nothing measured it. Ticket 28 left the 200 ms buffer tied to low
bandwidth voice and named RED as the next step if a report showed lost packets. Decided with Daniel: three things, the
gate ruled out by him. (1) A `voice_quality` event every 30 s per friend while in a call, so the next stutter is
diagnosed without a report. (2) A voice buffer that rises by itself when the measured jitter or concealment is high.
(3) A "Voice repair" setting: Opus inband FEC (the browsers' default, made explicit), RED (a full copy of the previous
packet in every packet, about double the voice data), or off.

Measured first (loopback in Playwright's Chromium 2026-09-28, `scratchpad/red-probe.mjs`): Chrome and Firefox both
offer Opus with `useinbandfec=1` already. Chrome lists `audio/red` (fmtp `111/111`); Firefox does not. With RED first in
the codec order of the description a side *applies*, that side sends RED: about 143 bytes per packet against 80 with
plain Opus. `outbound-rtp` still names Opus as the codec, so RED shows in bytes per packet and in the SDP, not in the
codec stat. A side sends with the first codec of its *remote* description, so reordering the copy sent and the copy
applied (the way low bandwidth voice rewrites the fmtp) makes it hold both ways from one side, whoever offers.

## Built
- `core/voicequality.ts`: `voiceWindow(prev, cur)` turns two reads of the voice receiver's `inbound-rtp` counters into
  a window: seconds, packets, loss percent, audible concealment percent (concealed minus silent-concealed samples over
  all played), concealment events, jitter ms, the buffer held on average, stretching in and out percent, FEC packets,
  bytes per packet; null when no packet arrived. The buffer policy as a pure state machine: `nextBuffer` raises a step
  (200, then 400 ms) on a window with concealment from 3 percent or jitter from 50 ms, lowers a step after 12 clean
  windows (a minute), settles 2 windows after a raise, ignores windows under 40 packets. Unit-tested.
- `client/call.ts`: `sampleVoice` every 5 s per friend from the voice transceiver's receiver; `applyVoiceBuffer` now
  takes the larger of low bandwidth voice's 200 ms and the policy's step. PostHog: `voice_quality` every sixth sample
  with the 30 s window, `peer` (fingerprint), `conn`, `rtt_ms`, `buffer_target_ms`, `adaptive_ms`, `low_voice`,
  `voice_repair`, `sends_red`, `sends_fec`; `voice_buffer_adapted` on each change with the window that caused it;
  `voice_repair_changed`. Reports: `voiceBuffer` (step, last window), `sendsRed`, `sendsFec` per peer, `voiceRepair`;
  flat `voice_repair`, `peers_sending_red`, `max_adaptive_buffer_ms`. The `peers` hook shows `lastWindow`, `adaptiveMs`.
- `core/voicerepair.ts`: `voiceRepairSdp(sdp, mode)` on the copy sent and the copy applied (`voiceSdp` in call.ts,
  after low bandwidth voice's rewrite): RED first in the voice m-line for `red`; `useinbandfec=0` and RED last for
  `off`; nothing for `fec`. Only off touches the flag, no browser writes 0 by itself, and RED yields to an off from the
  other side. `sendsRed`, `asksFec` read a description. The section helpers (`voiceSection`, `rewriteVoice`,
  `withFmtpParams`) moved out of `core/lowvoice.ts`, whose `lowVoiceSdp` now uses them.
- `core/settings.ts`: `voiceRepair` ('off' | 'fec' | 'red', default 'fec'). Audio panel: a "Voice repair" radio row
  under Low bandwidth voice with a hover explanation. Spec §6.1; `CONTEXT.md`: Voice buffer, Voice repair.
- `e2e/fixtures.ts`: `deviceScaleFactor` for a friend, for phone-density screenshots.

## Verify
- `pnpm typecheck`, `pnpm test` (voicequality, voicerepair, settings, report, lowvoice tests).
- `E2E_FIREFOX=1 pnpm e2e`: two new tests in `e2e/settings.spec.ts`. "voice repair": bytes per voice packet grow by
  half at least on both sides once Alice picks RED (43 to 79 in Chromium, the gate shut on the fake microphone; the
  outbound codec stat still says Opus, so bytes per packet is the measure); Off drops the FEC flag from both applied
  descriptions and RED with it; Opus FEC brings the flag back. In the Firefox project Alice runs Firefox against a
  Chromium Bob: her RED changes nothing and nobody errors. "measured every five seconds": within 15 s the peers hook
  shows a window of Bob's voice with over 40 packets, under 3 percent concealment, and no buffer step on the local line.
- First run of the FEC part failed on my own rewrite: Bob's "Opus FEC" mode set the flag back to 1 on the copy he
  applied, overriding Alice's off. Fixed by letting only off touch the flag.
- The Audio panel at phone density (390 px wide, 3x) looked right before the suite ran; screenshot shown to Daniel.
- Not tried: a real rough line. The policy's marks (3 percent, 50 ms) come from what ticket 28 measured on clean lines
  (about 0.2 percent, under 10 ms) and from what is plainly audible; the first `voice_quality` rows from a stuttering
  friend will say whether they sit right. RED on a real phone browser: Chrome on Android lists it; Safari untested.
- Nightly (2026-09-28 21:46 UTC): 96 green in Firefox; in Chromium "a stalled connection is rebuilt and comes up again"
  (resilience, ticket 22's relay-only rebuild) stayed at "connecting…" twice, then passed on a rerun of the job. Not this
  ticket: the test passed locally in both engines and in Firefox on nightly, and touches nothing the sampler or the
  rewrite changes. The relay rebuild on nightly flakes; worth a look if it shows again.

## The voice repair setting removed (2026-12-25)
Daniel asked whether the setting can go: one default, nothing to choose. The default stays Opus FEC, as the browsers ask
for it by themselves, and `core/voicerepair.ts` is gone with the setting. A `voiceRepair` stored in `audioSettings` is no
longer read, so whoever had picked RED or off gets FEC too.

**The field** (live, `voice_quality`, 2026-10-01 to 2026-12-25, some 125,000 windows of 30 s, only friends who share
usage data): 0.7 % of the windows lost 1 % of the packets or more, 0.3 % lost 3 % or more. The setting was changed 16
times by 4 friends who share usage data, and put back to FEC within seconds each time. RED was sent in one window, on a
line that lost nothing, so nothing in the field says how it does. One friend who shares none (`rmyt2t`) went without FEC
from 2026-12-12 on, in all 3,645 windows others sent of them: off, which holds both ways, so all who talk with them went
without it too. In their 31 windows that lost 1 % or more the made-up sound was as much as the loss (1.7 % for 1.8 %, 5.1 %
for 5.2 %), but that was hardly better with FEC on in 10 ms packets (below), so the field does not show that off cost
them anything.

**The lab** (Chromium 156 on the VM, speech over a UDP relay that drops packets at random, 30 to 40 s each; made-up sound
as a percentage of all played, silence left out; the VM itself stalled for 0.7 to 3 points of it on a line without loss):

| Lost | Packets | Off | FEC | RED |
|---|---|---|---|---|
| 5 % | 10 ms | 8.0 | 3.9 | 3.3 |
| 5 % | 20 ms | 8.4 | 3.0 | 3.2 |
| 15 % | 10 ms | 17.8, 15.9 | 6.8, 4.6 | 3.1 |
| 15 % | 20 ms | 16.7 | 5.9, 4.2 | 3.7, 0.9 |
| 35 % | 10 ms | | 14.3 | |
| 35 % | 20 ms | | 15.3 | 4.2 |

In the lab both work. RED repairs more on a very bad line and doubles the voice data on every line (23 to 47 kbps before
headers).

**Open: FEC does little in the field since 10 ms packets** (ticket 96, live 2026-11-30). Live windows with FEC asked for by
both sides, 10+ % lost left out here:

| Packets | Lost | Windows | Carried any FEC | Lost, average | Made up |
|---|---|---|---|---|---|
| 20 ms | 1 to 2.9 % | 391 | 277 | 1.55 % | 1.06 % |
| 20 ms | 3 to 9.9 % | 84 | 63 | 5.58 % | 3.07 % |
| 10 ms | 1 to 2.9 % | 169 | 99 | 1.47 % | 1.47 % |
| 10 ms | 3 to 9.9 % | 20 | 6 | 5.51 % | 4.88 % |

One cause found in the lab: a thin line. With the bitrate capped at 18 kbps and 15 % lost, 10 ms packets carried no FEC at
all (15.4 % made up, as with off), 20 ms ones did (4.0 %). At 24 kbps both carry it, at 14 kbps neither. The worst lines fit:
since 10 ms packets none of the 32 windows that lost 10 % or more had any FEC, against 187 of 190 before (both sides asked
for it in all of them). None of this is proof: the windows come from few friends, and the bitrate the encoder was given is
not reported. A way out, not built: ask for 20 ms packets while a friend's line is rough, as the voice buffer already
follows it.

**Listened to** (Chrome 159 on GitHub's runners, two audiobook voices, loss patterns of real Teams calls, the voice buffer
by dave's own rule, the middle of three takes; made-up sound, German / English):

| Lost | Off, 10 ms | FEC, 10 ms | FEC, 20 ms | RED, 20 ms |
|---|---|---|---|---|
| 5 % | 4.9 / 5.1 | 4.9 / 4.1 | 2.3 / 2.1 | 1.5 / 1.5 |
| 10 % | 9.0 / 9.9 | 5.1 / 5.3 | 4.0 / 4.5 | 2.7 / 2.5 |
| 20 % | 19.9 / 18.8 | 12.2 / 11.0 | 10.3 / 9.3 | 6.2 / 5.2 |

So in 10 ms packets FEC does next to nothing up to 5 % lost, as in the field. Daniel listened on a page made of them and
heard next to no difference between Off, FEC and RED, not even at 20 % in 10 ms packets. Measured against the undamaged
clip the three are close there too: 7.1, 5.0 and 4.7 % of the German speech clearly damaged, 5.0, 4.0 and 3.3 % of the
English. Made-up sound overstates what is heard. The setting goes for that reason, and 20 ms packets on a rough line are
not worth building: 1 in 1,300 windows loses 20 % or more.
