# 82 · Flake: a video went out without its size, and its big view came up 4:3

Status: fixed 2026-12-18 if the video's metadata had come by the give-up, which no trace shows; done once the ledger's row stops growing
Type: flake

Seen 2026-11-16, the preview run of #148 at d3f2405 (run 43887858846, Firefox shard 2), passed on its retry:
`attachment.spec.ts:64` "a video goes big over the page on its button and back, playing on, the same video, the chat
where it was". First sighting; the test is from 2026-11-13 (d6ba9b1). #148 changes only which shard runs which test.

```
Expected: > 640
Received:   560
> 109 |   expect(big.width).toBeGreaterThan(2 * small.width);
```

## What the failed try shows
- Its screenshot: the big view is a box of 560 by 420, 4:3, with the 16:9 picture letterboxed in it. 4:3 is what
  `ChatLog.tsx` (once `App.tsx`) falls back to when the file came with no width and height (`ratio()`: `w && h ? w / h : 4 / 3`).
- Its trace: after the file was chosen, Alice's click on Send waited 5.2 s. Send waits for the preview, and
  `videoFrame` (`src/client/files.ts`) gives up on a video after 5 s (`setTimeout(fail, 5000)`), then the file goes with
  no preview and no size. The try took 16.6 s, the retry that passed 11.8 s.

So Alice's Firefox did not get a frame of the video within 5 s, and everything after is the app doing what it says for
a video of unknown size. The test's video is recorded with MediaRecorder: such a WebM has no duration in its header and
no cues, `video.duration` is Infinity, and `videoFrame` then seeks to 1 s (`Math.min(1, duration / 10)`), which Firefox
can only do by reading through the file.

## Next
Not confirmed: whether `seeked` came late or never (a standalone page with a MediaRecorder WebM and those few lines of
`videoFrame`, in Firefox, as in the auto memory's recipe for checking one browser API). Then one of:
- the app is wrong: a video with no duration should not be seeked into but taken at its first frame (`loadeddata`), and
  a recorded clip sent by a friend is a real case (a phone's screen recording aside, MediaRecorder is what web apps
  record with);
- or the test's claim is too wide: it could give the big view's shape from the size the file came with.

Until then the row grows in the ledger under this ticket.

## Comments

2026-12-05: seen again in the gate of #223 at 1dda4f4 (run 47541963456, attempt 1, against the preview, Firefox shard 3),
passed on its retry: the same step and numbers, `attachment.spec.ts:137`, a big view 560 wide where more than 640 was
expected. #223 touches neither attachments nor videos. The ledger counts it under this ticket.

2026-12-16 UTC, #269 at f9b1295, [Firefox shard 3](https://github.com/fardolieri/dave/actions/runs/49830691234/job/153538643432).
The enlarged video was 560 pixels wide where the test expected more than 640 (attachment.spec.ts:137).
The automatic retry passed in 13.8 seconds.

2026-12-16 UTC, #272 at 62190a5, [Firefox shard 3](https://github.com/fardolieri/dave/actions/runs/49923986694/job/153870847954).
The enlarged video was again 560 pixels wide at `attachment.spec.ts:137`, where the test expected more than 640.
The automatic retry passed in 10.2 seconds, and the re-run passed too. The HAUL changes leave video and attachment code alone.

2026-12-18: fixed in the app. A video whose frame does not come within the 5 s now goes with the size its metadata gave,
without a preview, so friends see it at its shape and not in a 4:3 box. The regression test makes the frame never come
(`attachment.spec.ts`, "a video whose frame does not come in time"). The note above is wrong about one thing: the
recorder's clip has a duration (2.2 s in Firefox, 2.07 in Chromium, here). The same steps timed alone took 20 to 300 ms
in both engines, 12 times each. Why Firefox on CI at times takes more than 5 s (#272's trace: Send waited 5.2 s, the
give-up) is not known, nor whether its metadata had come by then: if not, it still goes 4:3, and the row keeps
growing. Either way, Send can wait up to 5 s for such a video.
