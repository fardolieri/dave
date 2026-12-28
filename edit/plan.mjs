// The film: each clip's length, what it says, and which seconds of which recording it shows (`keys`: [film s, footage s]).
export const RAW = 'raw5', bobFrames = true;
const B = 1798461520695; // take five's third scene began then: Bob's window is lined up by the clock
const near = (by, at, until) => ({ by, x: 50, y: 0, at, until });
const PICK = ['You pick what it shows', '⚙ → Notifications'];
export const clips = [
  { name: 'title', dur: 2.6, card: `<img src="icon-512.png"><h1 data-at="-1">DMs that reach you with Dave closed</h1><p data-at=".5">Real Chrome on Android, real pushes</p>` },
  { name: 'ask', dur: 7.3, cap: ['Asked once', 'The first time you open a DM'], phone: { scene: '1-ask', zoom: near(1.34, 1.3, 6.4),
    keys: [[0, 1], [.95, 2.6], [1.15, 2.75], [1.6, 3.1], [4.3, 8.65], [4.95, 9.5], [6.2, 13.1], [6.5, 13.52], [7.3, 13.6]],
    taps: [{ at: .75, x: 197, y: 229 }, { at: 4.2, x: 287, y: 967 }, { at: 6.1, x: 597, y: 928 }] } },
  { name: 'close', dur: 5, cap: ['Close Dave', 'And lock the phone'], phone: { scene: '2-close',
    keys: [[0, .6], [.7, 1.35], [1.4, 3.5], [2.1, 8.72], [2.8, 10.2], [3.6, 14], [4.2, 15.9], [4.55, 18.05], [4.8, 18.85]],
    taps: [{ at: .7, x: 592, y: 135 }, { at: 2.1, x: 311, y: 232 }] } },
  // Real time from Bob's first letter to the notification.
  { name: 'write', dur: 4.1, cap: ['Bob writes', 'Dave is closed on your phone'], phone: { scene: '3-push', keys: [[0, 1.55], [4.1, 5.65]] }, bob: { in: 0, keys: [[0, B + 1700], [4.1, B + 5800]] } },
  { name: 'arrive', dur: 3.6, cap: ['On your lock screen', '2 seconds later'], phone: { scene: '3-push', keys: [[0, 5.65], [.1, 5.75], [1.1, 7.6], [3.6, 9]] },
    bob: { in: -9, keys: [[0, B + 5800], [1.7, B + 10850], [3.2, B + 12420], [3.6, B + 12800]] } },
  { name: 'both', dur: 4.2, cap: ['One notification, both messages', 'Updated at most every 15 seconds'], phone: { scene: '3-push', zoom: near(1.4, .3), keys: [[0, 19], [.9, 20.3], [1.2, 20.7], [4.2, 23]] },
    bob: { in: -9, out: 0, keys: [[0, B + 12800], [4.2, B + 14000]] } },
  { name: 'open', dur: 5.1, cap: ['Tap it, read it', "It opens Bob's chat"], phone: { scene: '4-open', zoom: near(1.3, 1.5, 3.4),
    keys: [[0, 1.9], [.4, 2.46], [1.1, 4.7], [1.3, 6.2], [2, 8.6], [3.5, 14.4], [4, 16.2], [4.7, 19.4], [5.1, 20.45]], taps: [{ at: 3.45, x: 304, y: 486 }] } },
  { name: 'gone', dur: 2.6, cap: ['Read? Gone', 'The notification goes away by itself'], phone: { scene: '4-open', keys: [[0, 20.45], [2.6, 21.6]] } },
  { name: 'settings', dur: 5, cap: PICK, phone: { scene: '5-settings', zoom: near(1.34, 1.6),
    keys: [[0, 1.2], [.6, 2.6], [.75, 2.86], [1.55, 5.4], [1.7, 5.6], [3, 9.3], [3.1, 9.4], [3.9, 12.5], [4, 12.65], [5, 13.3]],
    taps: [{ at: .55, x: 668, y: 229 }, { at: 1.5, x: 475, y: 467 }, { at: 3, x: 360, y: 936 }, { at: 3.9, x: 360, y: 900 }] } },
  { name: 'variants', dur: 4.8, cap: PICK, variants: [{ at: .15, label: 'Sender and message', file: 'v-full.png' }, { at: .75, label: 'Sender only', file: 'v-sender.png' }, { at: 1.35, label: 'Hide sender and message', file: 'v-private.png' }] },
  { name: 'mute', dur: 3.2, cap: ['Mute one friend', 'The bell in their chat'], phone: { scene: '8-mute', zoom: near(1.4, .2), keys: [[0, .8], [1.3, 1.95], [1.6, 2.3], [3.2, 3]], taps: [{ at: 1.15, x: 591, y: 331 }] } },
  { name: 'end', dur: 6, card: `<h1 data-at=".1">Where it stands</h1><ul>
    <li data-m="✓" data-at=".5"><span>Android Chrome, Dave closed: this film</span></li>
    <li data-m="✓" data-at=".9"><span>Desktop Firefox, tab closed</span></li>
    <li data-m="✓" data-at="1.3"><span>Full test suite, on Cloudflare</span></li>
    <li data-m="?" data-at="1.9" style="--c:#f5b642"><span>iPhone: nobody has tried it yet</span></li></ul><p data-at="2.5">PR #343 · emulated phone, waits cut short</p>` },
];
