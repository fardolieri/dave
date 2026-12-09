# 107 · Flake: a hook read right after a reload, before the new page has made it

Status: fixed in the test 2026-12-09 (see Cause); fixed once its ledger row stops growing
Type: flake

Seen 2026-12-09, the gate of #238 at 0d766b0 (run 48418353033, attempt 1, against the preview, Chromium shard 8), the
first try only; the re-run passed. `settings.spec.ts:98` "every friend moves onto Light once, those who had picked Full or
Off too, and an Off picked after stays", 3.6 s in, at line 115: `expect.poll(mode)` failed at once with
`page.evaluate: TypeError: Cannot read properties of undefined (reading 'audio')`. #238 adds a theme and lower-cases the
overlay's title in it; neither runs on this path.

Cause: `Friend.hook()` calls `window.__dave[name]`, and `__dave` is set only at the end of `createCall`
(`src/client/call.ts`), which runs once the room list renders: after the rooms, the identity and the tab's lock are in
(`ready` in `App.tsx`), some time after the page has loaded. Right after `page.reload()` resolves it can still be missing,
so the evaluate throws, and `expect.poll` gives up on a thrown error rather than polling on (`invokePollMatcher` in
Playwright 1.64.1 calls the function outside its try). Fix: the test's `mode()` reads nothing until the page has its hooks
(`hasHooks()`), so the poll waits. Every other reload in `e2e/` is followed by a wait on the room list (a join,
`connected()`), and by the time the room list is up `__dave` is too, so this test was the only one exposed.
