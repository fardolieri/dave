# 114 · The ICE restart test can count an earlier candidate batch as the lost offer

Status: open
Type: flake

2026-12-13 · [#256, Chromium shard 6](https://github.com/fardolieri/dave/actions/runs/49150122648/job/151195345778)
at 2e9ba2e. The unanswered restart test (e2e/resilience.spec.ts:520) saw stable when it expected have-local-offer.
It passed on Playwright's retry.

The test drops all outgoing signal frames and counts the first one as proof that the restart offer went out.
Alice's wire shows a final batch with just the end-of-candidates marker, then the restart probe, then the offer.
The restart hook returns before negotiation finishes. Alice's peer had reached have-local-offer at teardown.
Neither side sent a call event. The PR leaves the restart, candidate batching and test hook unchanged.

## Next

Keep dropping every signal but wait specifically for an outgoing description of type offer before reading the
signaling state. Exercise the wait with the previous negotiation's last candidate arriving ahead of the offer.
