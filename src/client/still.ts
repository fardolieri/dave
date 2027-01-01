import { createEffect, createMemo, createSignal, onCleanup, untrack } from 'solid-js';
import { STILL_EVENT, STILL_SIDE, onlookers, parseStill, type SentStill, type Still } from '../core/still';
import { smallPicture } from './files';
import type { createRoom } from './room';

// Stills of the call's shares (core/still.ts): mine go out while I share, friends' are kept for their cards.

/** After someone is there to see it: a share just begun shows its first frame, and friends who come together get one still. */
const SOON_MS = 400;
/** And once more a little into a share: the first picture is often of the browser's own question what to share. */
const SETTLED_MS = 5_000;
/**
 * Then this often, if the picture is another one and someone does not watch. Each wakes the Room for a moment: a twentieth
 * of a request, nine for three hours of a share (core/relayusage.ts). The Room's idle seconds after it cost nothing:
 * Cloudflare bills no duration for an object that may hibernate, "even during the brief window before" it does
 * (developers.cloudflare.com/durable-objects/platform/pricing, 2027-01-01).
 */
const EVERY_MS = 60_000;
/** No frame for this long: a shared window put away sends none. */
const FRAME_MS = 3_000;

/** What a screen shared shows now, small; null when it gives no frame. From an element of its own, which a hidden tab plays too. */
async function takeStill(track: MediaStreamTrack): Promise<SentStill | null> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  try {
    const frame = new Promise<boolean>((resolve) => { video.onloadeddata = () => resolve(true); setTimeout(() => resolve(false), FRAME_MS); });
    video.srcObject = new MediaStream([track]);
    void video.play().catch(() => {}); // paused or not, it has its first frame
    if (!await frame) return null;
    const size = { width: video.videoWidth, height: video.videoHeight };
    if (!size.width || !size.height) return null;
    const ways = [['image/webp', 0.6], ['image/webp', 0.35], ['image/jpeg', 0.5], ['image/jpeg', 0.2]] as const;
    const pic = await smallPicture(video, size, STILL_SIDE, ways) ?? await smallPicture(video, size, STILL_SIDE / 2, ways);
    return pic ? { pic, w: size.width, h: size.height } : null;
  } catch (e) {
    console.warn('no still of the share', e);
    return null;
  } finally {
    video.srcObject = null;
  }
}

/** `mine`: the video of my own share while I share. */
export function createStills(room: Pick<ReturnType<typeof createRoom>, 'events' | 'people'>, me: string, opts: { inCall: () => boolean; mine: () => MediaStreamTrack | null }) {
  const [stills, setStills] = createSignal<ReadonlyMap<string, Still>>(new Map());
  const off = room.events.on(STILL_EVENT, ({ from, data }) => {
    const still = from === me ? null : parseStill(data);
    if (still) setStills((was) => new Map(was).set(from, still));
  });
  // Gone with the share it is of, and with my place in the call: a friend's next share starts without it.
  const sharers = createMemo(() => (opts.inCall() ? room.people().filter((p) => p.role === 'participant' && p.sharing).map((p) => p.publicKey).join(' ') : ''));
  createEffect(sharers, (now) => {
    const on = new Set(now.split(' '));
    setStills((was) => ([...was.keys()].every((k) => on.has(k)) ? was : new Map([...was].filter(([k]) => on.has(k)))));
  });

  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Counts what would make a still under way one too many: the share ended, another is asked for. */
  let turn = 0;
  let begunAt = 0;
  const next = (ms: number, always: boolean) => {
    clearTimeout(timer);
    const mine = ++turn;
    timer = setTimeout(() => { void (async () => {
      const track = untrack(opts.mine);
      if (!track || !untrack(waiting)) return;
      const still = await takeStill(track);
      if (mine !== turn || track !== untrack(opts.mine)) return;
      if (still && (always || still.pic !== last) && await room.events.send(STILL_EVENT, still)) last = still.pic;
      if (mine === turn) next(Date.now() - begunAt < SETTLED_MS ? SETTLED_MS : EVERY_MS, false);
    })(); }, ms);
  };
  const waiting = createMemo(() => onlookers(room.people(), me).join('\n'));
  createEffect(() => ({ track: opts.mine(), who: waiting() }), ({ track, who }, was) => {
    if (!track || !who) { clearTimeout(timer); turn++; return; }
    if (track !== was?.track) begunAt = Date.now();
    const before = new Set(track === was?.track ? was.who.split('\n') : []);
    if (who.split('\n').some((w) => !before.has(w))) next(SOON_MS, true);
  });
  onCleanup(() => { off(); clearTimeout(timer); turn++; });
  return { of: (publicKey: string): Still | undefined => stills().get(publicKey) };
}
