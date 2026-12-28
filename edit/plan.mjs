// The film: each clip's length, what it says, and which seconds of which recording it shows (`keys`: [film s, footage s]).
// Taps and moments come from the shoot's own marks, so another take cuts the same way.
import { readFileSync } from 'node:fs';
export const RAW = process.env.RAW ?? 'raw7', bobFrames = true;
const marks = JSON.parse(readFileSync(`${RAW}/marks.json`, 'utf8'));
/** When, in seconds of its recording, and where the tap or moment `what` of a scene was. */
const of = (scene, what) => { const m = marks[scene], e = m.events.find((e) => e.what.includes(what)); if (!e) throw new Error(`${scene}: no ${what}`); return { s: (e.t - m.t0) / 1000, x: e.x, y: e.y }; };
const tap = (at, scene, what) => { const { x, y } = of(scene, what); return { at, x, y }; };
const near = (by, at, until, y = 0) => ({ by, x: 50, y, at, until });
const A = '1-ask', C = '2-close', P = '3-push', O = '4-open', S = '5-settings', M = '8-mute';
const B = marks[P].t0, [one, two] = marks[P].events.filter((e) => e.what.startsWith('Bob sends')).map((e) => (e.t - B) / 1000);
const [toldOne, toldTwo] = marks[P].events.filter((e) => e.what.startsWith('notified')).map((e) => (e.t - B) / 1000);
const who = of(A, 'tap Bob').s, p1 = of(A, 'pick-sender').s, p2 = of(A, 'pick-hidden').s, p3 = of(A, 'pick-full').s, yes = of(A, 'tap Enable').s, allow = of(A, 'tap Allow').s;
const tabs = of(C, 'the tabs').s, shut = of(C, 'tap close').s, home = of(C, 'home').s, lock = of(C, 'lock').s;
const unlock = of(O, 'unlock').s, shade = of(O, 'shade').s, open = of(O, 'the notification').s, chat = of(O, 'conversation').s;
const bell = of(S, 'tap bell').s, hide = of(S, 'bell-hidden').s, bell2 = of(M, 'tap bell').s, his = of(M, 'From Bob').s, done = of(M, 'Close').s;
/** A picked phone's notification arrives: filmed five times slower. From the tap at film second `at`. */
const picked = (at, s) => [[at, s], [at + .05, s + .14], [at + .5, s + 2], [at + 1.1, s + 2.9]];
const Z = 1.48;
export const clips = [
  { name: 'title', dur: 2.4, card: `<img src="icon-512.png"><h1 data-at="-1">DMs that reach you with Dave closed</h1><p data-at=".5">Real Chrome on Android, real pushes</p>` },
  { name: 'ask', dur: 2.9, cap: ['Asked once', 'The first time you open a DM'], phone: { scene: A, zoom: near(Z, 1.2),
    keys: [[0, who - .8], [.75, who], [1, who + .4], [1.15, who + 1.95], [1.6, who + 2.5], [2.9, who + 2.7]], taps: [tap(.75, A, 'tap Bob')] } },
  { name: 'pick', dur: 4.9, cap: ['Pick what it shows', 'Before the first one arrives'], phone: { scene: A, zoom: near(Z, -9),
    keys: [[0, p1 - .4], ...picked(.6, p1), ...picked(2, p2), ...picked(3.4, p3), [4.9, p3 + 2.95]], taps: [tap(.6, A, 'pick-sender'), tap(2, A, 'pick-hidden'), tap(3.4, A, 'pick-full')] } },
  { name: 'allow', dur: 3.4, cap: ['Say yes', 'Chrome asks once too'], phone: { scene: A, zoom: near(Z, -9, 2.3),
    keys: [[0, yes - .2], [.35, yes], [.45, yes + .1], [.9, yes + .75], [1.9, allow - .1], [2, allow + .1], [2.5, allow + 1.05], [3.4, allow + 1.3]], taps: [tap(.35, A, 'tap Enable'), tap(1.9, A, 'tap Allow')] } },
  { name: 'close', dur: 5, cap: ['Close Dave', 'And lock the phone'], phone: { scene: C,
    keys: [[0, tabs - .7], [.7, tabs], [1.4, tabs + 2], [2.1, shut], [2.8, shut + 1.6], [3.5, home], [4.1, home + 1.9], [4.5, lock - .1], [4.75, lock + 1.7], [5, lock + 1.8]],
    taps: [tap(.7, C, 'the tabs'), tap(2.1, C, 'tap close')] } },
  // Real time from Bob's first letter to the notification.
  { name: 'write', dur: 4.2, cap: ['Bob writes', 'Dave is closed on your phone'], phone: { scene: P, keys: [[0, toldOne - 4.1], [4.2, toldOne + .1]] }, bob: { in: 0, keys: [[0, B + (toldOne - 4.1) * 1000], [4.2, B + (toldOne + .1) * 1000]] } },
  { name: 'arrive', dur: 3.4, cap: ['On your lock screen', `${Math.round(toldOne - one)} seconds later`], phone: { scene: P, keys: [[0, toldOne + .1], [1.3, toldOne + 2], [3.4, toldOne + 3]] },
    bob: { in: -9, keys: [[0, B + (toldOne + .1) * 1000], [1.5, B + (two - 1.7) * 1000], [3.1, B + (two + .1) * 1000], [3.4, B + (two + .4) * 1000]] } },
  { name: 'both', dur: 3.8, cap: ['One notification, both messages', 'Updated at most every 15 seconds'], phone: { scene: P, zoom: near(1.4, .3), keys: [[0, toldTwo - 1], [.9, toldTwo - .05], [1.3, toldTwo + .3], [3.8, toldTwo + 2.8]] },
    bob: { in: -9, out: 0, keys: [[0, B + (two + .4) * 1000], [3.8, B + (two + 2) * 1000]] } },
  { name: 'open', dur: 5.1, cap: ['Tap it, read it', "It opens Bob's chat"], phone: { scene: O, zoom: near(1.3, 1.6, 3.5),
    keys: [[0, unlock - .6], [.4, unlock], [1.1, unlock + 2.4], [1.3, shade + .2], [2, shade + 3.1], [3.45, open], [4, open + 2], [4.7, chat - .6], [5.1, chat + .4]], taps: [tap(3.45, O, 'the notification')] } },
  { name: 'gone', dur: 2.2, cap: ['Read? Gone', 'The notification goes away by itself'], phone: { scene: O, keys: [[0, chat + .4], [2.2, chat + 2.2]] } },
  { name: 'bell', dur: 4, cap: ['Changed your mind?', 'It is all behind the bell'], phone: { scene: S, zoom: near(Z, .1),
    keys: [[0, bell - .4], [.7, bell], [.8, bell + .3], [1.2, bell + .8], ...picked(2.1, hide), [4, hide + 2.95]], taps: [tap(.7, S, 'tap bell'), tap(2.1, S, 'bell-hidden')] } },
  { name: 'pairs', dur: 5.6, cap: ['It shows what you picked', 'The picture, and the real lock screen'], variants: [['full', .2], ['sender', 1.3], ['private', 2.4]].map(([n, at]) => ({ at, pick: `p-${n}.png`, file: `v-${n}.png` })) },
  { name: 'mute', dur: 4.4, cap: ['Mute one friend', 'The bell is struck through'], phone: { scene: M, zoom: near(Z, .1),
    keys: [[0, bell2 - .4], [.6, bell2], [.7, bell2 + .3], [1.1, bell2 + .8], [1.8, his], [1.95, his + .4], [2.7, done], [2.85, done + .35], [4.4, done + 1.9]], taps: [tap(.6, M, 'tap bell'), tap(1.8, M, 'From Bob'), tap(2.7, M, 'Close')] } },
  { name: 'end', dur: 5.6, card: `<h1 data-at=".1">Where it stands</h1><ul>
    <li data-m="✓" data-at=".5"><span>Android Chrome, Dave closed: this film</span></li>
    <li data-m="✓" data-at=".9"><span>Desktop Firefox, tab closed</span></li>
    <li data-m="✓" data-at="1.3"><span>Full test suite, on Cloudflare</span></li>
    <li data-m="?" data-at="1.9" style="--c:#f5b642"><span>iPhone: nobody has tried it yet</span></li></ul><p data-at="2.5">PR #343 · emulated phone, waits cut short</p>` },
];
