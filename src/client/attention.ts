import { createEffect, onCleanup, untrack } from 'solid-js';
import { callDiff, sharesStarted, titleFace, titleFor, type MyVoice } from '../core/attention';
import { MESSAGE_CUE, joinCue, leaveCue, shareCue, type Cue } from '../core/cue';
import { armSound, hushCues, playCue } from './sound';
import { getPicture } from './invite';
import { contactOf } from './contacts';
import { displayName } from '../core/names';
import type { createRoom } from './room';
import type { createCall } from './call';
import { exposeHooks } from './hooks';

/**
 * How long a caller who drops out of a call without a Leave may take to come back before a friend out of that call hears
 * them leave. Such a friend holds no connection to judge by, and a server socket that drops and comes back looks like
 * leaving and joining in presence (report of 2026-10-28). A reconnect's first tries come within seconds (client/room.ts).
 */
const UNANNOUNCED_GRACE_MS = 15_000;

/** One room this browser is connected to, with its call. The list changes as rooms are added and left. */
export type RoomLink = { room: ReturnType<typeof createRoom>; call: ReturnType<typeof createCall> };

/**
 * Attention cues (spec §7.4) and the screen wake lock (spec §6.5) across every room: the faces of the call in the title,
 * focused or not, with whether I am being heard in front, quiet chimes when others join or leave a call or start sharing, each friend's own, a tick for
 * messages, and the screen kept awake while watching a share or, on a phone, while in a call. Everything derives from
 * room and call signals.
 */
export function createAttention(links: () => RoomLink[], myKey: string, privateTexts: (l: () => void) => () => void, privateUnread: () => number): void {

  // Participants are keyed per room, so a friend in two calls at once counts twice: two things are happening.
  const tag = (roomId: string, publicKey: string) => `${roomId} ${publicKey}`;
  const participants = (except?: string) => new Set(links().flatMap((l) => l.room.people().filter((p) => p.role === 'participant' && p.publicKey !== except).map((p) => tag(l.room.roomId, p.publicKey))));
  const others = () => participants(myKey);
  const sharers = () => new Set(links().flatMap((l) => l.room.people().filter((p) => p.role === 'participant' && p.sharing && p.publicKey !== myKey).map((p) => tag(l.room.roomId, p.publicKey))));
  /**
   * Friends I still hold a peer connection to. Read straight from the connections, not from `serverLost`: the call sets
   * that flag in its own effect on the same presence, after this one has already seen the friend gone (report of Oct 8).
   */
  const kept = () => new Set(links().flatMap((l) => l.call.views().map((v) => tag(l.room.roomId, v.publicKey))));
  /** Rooms whose call I am in. My own leave closes every connection, which is no leave of theirs. */
  const calling = () => new Set(links().filter((l) => l.call.inCall()).map((l) => l.room.roomId));
  /** Profile pictures by participant tag; a leaver is gone from presence, so theirs is read from an earlier snapshot. */
  const pictures = () => new Map(links().flatMap((l) => l.room.people().map((p) => [tag(l.room.roomId, p.publicKey), p.picture] as const)));
  /** Rooms whose first real snapshot (one that includes me) has arrived; nothing before it is a join. */
  const seeded = () => new Set(links().filter((l) => l.room.people().some((p) => p.publicKey === myKey)).map((l) => l.room.roomId));

  // ---- title: the faces of everyone in a call, each once however many calls they are in, in the call list's order:
  // me first, whichever room my call is in, then join order within each room (every room counts its own joins), then a
  // friend who lost the server but whose voice still comes through. The name is the one the avatar shows, my nickname first.
  const knownPicture = new Map<string, string | undefined>();
  const faces = () => {
    const byKey = new Map<string, string>();
    const add = (publicKey: string, name: string, picture: string | undefined) => {
      if (!byKey.has(publicKey)) byKey.set(publicKey, titleFace({ name: displayName(name, contactOf(publicKey)), picture }));
    };
    const meInCall = links().flatMap((l) => l.room.people()).find((p) => p.publicKey === myKey && p.role === 'participant');
    if (meInCall) add(meInCall.publicKey, meInCall.name, meInCall.picture);
    for (const l of links()) {
      const people = l.room.people();
      for (const p of people) knownPicture.set(p.publicKey, p.picture);
      for (const p of people.filter((p) => p.role === 'participant').sort((a, b) => (a.joinSeq ?? 0) - (b.joinSeq ?? 0))) add(p.publicKey, p.name, p.picture);
      if (l.call.inCall()) for (const v of l.call.views()) if (v.serverLost) add(v.publicKey, v.name, knownPicture.get(v.publicKey));
    }
    return [...byKey.values()];
  };
  const myVoice = (): MyVoice => {
    const mine = links().filter((l) => l.call.inCall());
    // Muted first: the speaking ring holds a moment after the last sound, and Mute pressed mid-word is muted at once.
    return mine.length === 0 ? 'out' : mine.every((l) => l.call.muted()) ? 'muted' : mine.some((l) => l.call.speakingSelf()) ? 'talking' : 'quiet';
  };
  createEffect(() => {
    const n = privateUnread();
    return (n ? `(${n}) ` : '') + titleFor(faces(), myVoice());
  }, (title) => { document.title = title; });

  // ---- chimes: each friend's own cue from their profile picture (ticket 23)
  const disarm = armSound();
  /** During a mic test (ticket 40) I hear nothing but myself, cues included. */
  const cue = (c: Cue) => { if (!untrack(() => links().some((l) => l.call.micTest() !== null))) playCue(c); };
  // Nor a game's sounds, which ask for the cues' context themselves: HAUL's harbour would sound every few seconds.
  createEffect(() => links().some((l) => l.call.micTest() !== null), (testing) => { hushCues(testing); });
  /** The last picture presence showed for each friend: one kept on a connection leaves after presence has let them go. */
  const lastPicture = new Map<string, string | undefined>();
  /** Callers the Room said left with a Leave (`left`, which comes before the presence without them), by participant tag. */
  const announced = new Set<string>();
  createEffect(() => links().map((l) => l.room), (rooms) => {
    const stops = rooms.map((room) => room.subscribe((m) => { if (m.t === 'left') announced.add(tag(room.roomId, m.publicKey)); }));
    return () => { for (const stop of stops) stop(); };
  });
  /** Leave cues held back for callers gone from a call I am out of without a Leave, by participant tag. */
  const unannounced = new Map<string, ReturnType<typeof setTimeout>>();
  const roomOf = (t: string) => t.slice(0, t.indexOf(' '));
  /** Plays a held-back leave once `ms` are over, unless they are back in the call by then or I have left the room. */
  const leaveUnlessBack = (t: string, picture: string | undefined, ms: number) => {
    clearTimeout(unannounced.get(t));
    unannounced.set(t, setTimeout(() => {
      const link = untrack(() => links().find((l) => l.room.roomId === roomOf(t)));
      const status = link && untrack(link.room.status).kind;
      // My own socket away: presence is as it was when it went, and the first one once it is back says.
      if (status === 'connecting' || status === 'reconnecting' || status === 'unavailable') { leaveUnlessBack(t, picture, 1000); return; }
      unannounced.delete(t);
      if (status === 'connected' && !untrack(others).has(t)) cue(leaveCue(picture));
    }, ms));
  };
  onCleanup(() => { for (const timer of unannounced.values()) clearTimeout(timer); unannounced.clear(); });
  createEffect(
    // Everything reactive is read here, in the compute phase; the apply phase only acts on the snapshot.
    () => ({ now: others(), sharing: sharers(), seeded: seeded(), kept: kept(), calling: calling(), pictures: pictures() }),
    ({ now, sharing, seeded, kept, calling, pictures }, prev) => {
      if (!prev) return;
      // Only rooms that were seeded before and still are can report a join or a leave.
      const settled = (t: string) => seeded.has(roomOf(t)) && prev.seeded.has(roomOf(t));
      // Connections count only in rooms whose call I was in before and still am.
      const held = (t: string) => settled(t) && calling.has(roomOf(t)) && prev.calling.has(roomOf(t));
      const before = new Set([...prev.now].filter(settled));
      const after = new Set([...now].filter(settled));
      const snapshot = (present: Set<string>, connected: Set<string>) => ({ present, kept: new Set([...connected].filter(held)) });
      const { joined, left } = callDiff(snapshot(before, prev.kept), snapshot(after, kept), ''); // I am already left out of every set
      for (const [t, picture] of prev.pictures) lastPicture.set(t, picture);
      // Into a call while a leave there is held back: one who comes back is heard joining it, one who does not was never in it.
      for (const [t, timer] of unannounced) if (calling.has(roomOf(t)) && !prev.calling.has(roomOf(t))) { clearTimeout(timer); unannounced.delete(t); }
      for (const t of joined) {
        announced.delete(t);
        // Back before their leave was heard: for me they never left.
        if (unannounced.has(t)) { clearTimeout(unannounced.get(t)); unannounced.delete(t); } else cue(joinCue(pictures.get(t)));
      }
      for (const t of left) {
        const picture = lastPicture.get(t);
        const said = announced.delete(t);
        if (calling.has(roomOf(t)) || said) cue(leaveCue(picture));
        else leaveUnlessBack(t, picture, UNANNOUNCED_GRACE_MS);
      }
      for (const t of sharesStarted({ present: before, sharing: prev.sharing }, { sharing })) cue(shareCue(pictures.get(t)));
    },
  );

  // My own join and leave play my own cue, so I know what the others hear. Read from the call's own state, not presence:
  // a server reconnect keeps me in the call and must not sound like leaving and coming back.
  createEffect(() => links().filter((l) => l.call.inCall()).map((l) => l.room.roomId), (now, prev) => {
    if (!prev) return;
    if (now.some((id) => !prev.includes(id))) cue(joinCue(getPicture()));
    if (prev.some((id) => !now.includes(id))) cue(leaveCue(getPicture()));
  });
  // Starting my own share plays my share cue too, once the browser's picker has handed over the screen.
  createEffect(() => links().filter((l) => l.call.sharing() !== null).map((l) => l.room.roomId), (now, prev) => {
    if (prev && now.some((id) => !prev.includes(id))) cue(shareCue(getPicture()));
  });

  // ---- incoming text: a soft tick for other people's messages in any room, never your own or restored history (ticket 09)
  let cues = 0;
  createEffect(() => links().map((l) => l.room), (rooms) => {
    const stops = rooms.map((room) => room.onText(() => { cues++; cue(MESSAGE_CUE); }));
    return () => { for (const stop of stops) stop(); };
  });
  // A friend's private text, once per text (client/privates.ts), whichever room carried it.
  onCleanup(privateTexts(() => { cues++; cue(MESSAGE_CUE); }));
  if (exposeHooks) (window as unknown as { __daveCues?: () => number }).__daveCues = () => cues;
  // Plays the message cue `n` times at once, as friends' texts or joins that come together do (sound.ts, a sleeping context).
  if (exposeHooks) (window as unknown as { __davePlayCues?: (n: number) => void }).__davePlayCues = (n) => { for (let i = 0; i < n; i++) playCue(MESSAGE_CUE); };

  // ---- wake lock while watching at least one live share, or while in a call on a touch device: a phone that
  // dims to black mid-call drops the call (report of Sep 23). Serialised so overlapping triggers cannot double-request.
  let sentinel: WakeLockSentinel | null = null;
  let wakeChain: Promise<void> = Promise.resolve();
  const touch = matchMedia('(pointer: coarse)').matches;
  const wantLock = () => links().some((l) => (touch && l.call.inCall()) || l.call.views().some((v) => v.watching && v.shareLive)) && !document.hidden;
  async function syncWakeLockNow(): Promise<void> {
    const wl = navigator.wakeLock;
    if (!wl) return;
    const want = untrack(wantLock); // a one-time snapshot: this runs outside any tracking scope on purpose
    if (want && !sentinel) {
      try {
        const s = await wl.request('screen');
        s.addEventListener('release', () => { if (sentinel === s) sentinel = null; });
        sentinel = s;
        if (!untrack(wantLock)) { await s.release().catch(() => {}); sentinel = null; } // state changed during the request
      } catch { /* denied or unsupported */ }
    } else if (!want && sentinel) {
      const s = sentinel;
      sentinel = null;
      await s.release().catch(() => {});
    }
  }
  const syncWakeLock = () => { wakeChain = wakeChain.then(syncWakeLockNow); };
  createEffect(() => wantLock(), syncWakeLock);
  document.addEventListener('visibilitychange', syncWakeLock);

  onCleanup(() => {
    disarm();
    document.removeEventListener('visibilitychange', syncWakeLock);
    void sentinel?.release();
    document.title = titleFor([]);
  });
}
