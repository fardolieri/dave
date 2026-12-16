# 113 · Firefox sometimes cannot read storage while making a room of two

Status: open
Type: flake

Seen locally on 2026-12-13 with Firefox on #256 at 33f6bd8. Alice and Bob joined a call and Alice tapped a lantern
three times. Both saw the stag on the same beat. The console check at teardown (e2e/fixtures.ts:765) failed the test
(e2e/themes.spec.ts:545) on this warning from Alice.

```
room of two not made NotReadableError: The operation failed because the underlying storage containing the requested data could not be read.
```

The warning comes from makePair in src/client/privates.ts. That path derives a secret and gets a pair identity
from IndexedDB before opening the private room. The warning does not identify which operation failed. The lighting
change only touched the generator and three PNGs. No previous match for the warning in the flake ledger.

The same test passed on its own on the same build revision, with the temporary profile on the home filesystem.
The first run used /tmp, a tmpfs with 873 MiB free shortly after the test. The cause is still unknown.

## Next

Separate errors reading the stored key from errors creating one. Check whether Alice gets a room of two with Bob
after a failed read without having to reload the page.

## Comments

2026-12-16 UTC, local Firefox on #269 at fe42020. Bob saw "No identity key" with the same underlying storage
read error as he opened the room (e2e/haul.spec.ts:85), before anyone launched HAUL. The console reported
"old keys not deleted" with an IndexedDB AbortError and a service worker installation error. This time the
failure reached the initial identity, before makePair. The temporary filesystem had 863 MiB free shortly after.
The same test passed on its own with TMPDIR on the home filesystem (29 GiB free). The cause is still open.
