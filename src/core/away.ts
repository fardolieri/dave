// A time away: the page hidden, from the moment it goes until it is shown again, and the minute after, in which what it
// lost comes back or does not. What a phone does to a page whose screen went dark (throttles it, freezes it, takes its
// network, puts the whole device to sleep) depends on the maker, the carrier and the battery, and an emulator has no radio
// to lose: the friends' own phones tell it, in PostHog's `page_back` (client/away.ts). Runtime-neutral.
//
// Two clocks: the wall's (`Date.now()`) runs on while the device sleeps; the page's monotonic one (`performance.now()`)
// stops with it where the browser takes it from a clock that does, as Android's does. What the wall saw and the page's
// clock did not is the time the device slept.

/** A time hidden shorter than this is no time away: a glance at another app, a tab looked into. */
export const AWAY_MIN_MS = 10_000;
/** How long after the page is shown what it lost is watched coming back, before the time away is told. */
export const SETTLE_MS = 60_000;

/** What the page holds at a moment: its rooms, the call it is in, the network it is on. */
export type Snapshot = {
  /** Rooms that may be let in, private conversations' rooms of two too: not refused, not another tab's. */
  rooms: number;
  /** Of those, the ones let in. */
  roomsIn: number;
  inCall: boolean;
  /** Friends in my call, and those whose connection to me is up. */
  peers: number;
  peersUp: number;
  /** The network's kind as the browser tells it (`wifi`, `cellular`), where it does: Chrome on Android. */
  network: string | null;
};

export type Away = {
  hiddenWall: number;
  hiddenMono: number;
  at: Snapshot;
  /**
   * The last time the page was seen running while hidden (a timer of its own every few seconds), and the longest it went
   * without. Up to a minute is Chrome's throttling of a page hidden for 5 minutes with no call in it; longer, the page
   * was stopped (frozen, a browser in the background on iOS, the device asleep).
   */
  ranWall: number;
  longestStallMs: number;
  frozenSince: number | null;
  frozenMs: number;
  freezes: number;
  offlineSince: number | null;
  offlineMs: number;
  wentOffline: number;
  /** The page's sockets to a Room lost after they had been let in, and my call's connections lost after they were up. */
  socketsLost: number;
  peersLost: number;
  /** Whether the device was on its charger as the page went: a phone charging never dozes. */
  charging: boolean | null;
};

export type Back = {
  away: Away;
  shownWall: number;
  awayMs: number;
  asleepMs: number;
  atShow: Snapshot;
  socketsLostAfter: number;
  peersLostAfter: number;
  /**
   * Since the page was shown: when every room was last seen let in again, and every friend of my call connected; null
   * while one is not, or with no room, or no call, to come back.
   */
  roomsBackMs: number | null;
  peersBackMs: number | null;
  /** Of the rooms and friends, the most seen down at once since the page was shown. */
  roomsDownMost: number;
  peersDownMost: number;
};

export const goneAway = (wall: number, mono: number, at: Snapshot, online: boolean): Away => ({
  hiddenWall: wall, hiddenMono: mono, at, ranWall: wall, longestStallMs: 0, frozenSince: null, frozenMs: 0, freezes: 0,
  offlineSince: online ? null : wall, offlineMs: 0, wentOffline: 0, socketsLost: 0, peersLost: 0, charging: null,
});

/** The page ran (a timer of its own, any event): the time since it last did is time it did not. */
export function ran(a: Away, wall: number): void {
  a.longestStallMs = Math.max(a.longestStallMs, wall - a.ranWall);
  a.ranWall = Math.max(a.ranWall, wall);
}

/** The browser froze the page (Chrome's `freeze`), or let it go on (`resume`). */
export function froze(a: Away, wall: number): void {
  ran(a, wall);
  if (a.frozenSince !== null) return;
  a.frozenSince = wall;
  a.freezes++;
}
export function resumed(a: Away, wall: number): void {
  ran(a, wall);
  if (a.frozenSince === null) return;
  a.frozenMs += wall - a.frozenSince;
  a.frozenSince = null;
}

export function offline(a: Away, wall: number): void {
  ran(a, wall);
  if (a.offlineSince !== null) return;
  a.offlineSince = wall;
  a.wentOffline++;
}
export function online(a: Away, wall: number): void {
  ran(a, wall);
  if (a.offlineSince === null) return;
  a.offlineMs += wall - a.offlineSince;
  a.offlineSince = null;
}

/** The page is shown again: a time away, or null for one too short to be (AWAY_MIN_MS). */
export function cameBack(a: Away, wall: number, mono: number, atShow: Snapshot, minMs = AWAY_MIN_MS): Back | null {
  const awayMs = wall - a.hiddenWall;
  if (awayMs < minMs) return null;
  resumed(a, wall);
  online(a, wall);
  const b: Back = {
    away: a, shownWall: wall, awayMs, asleepMs: Math.max(0, awayMs - (mono - a.hiddenMono)), atShow,
    socketsLostAfter: 0, peersLostAfter: 0, roomsBackMs: null, peersBackMs: null, roomsDownMost: 0, peersDownMost: 0,
  };
  settle(b, wall, atShow);
  return b;
}

/** What the page holds now, in the minute after it was shown. */
export function settle(b: Back, wall: number, now: Snapshot): void {
  // No rooms (the workspace gone, to another tab) and no call (left, or never in) have nothing to come back: they leave
  // the times as they are, null if never seen back.
  if (now.rooms) {
    const roomsDown = Math.max(0, now.rooms - now.roomsIn);
    b.roomsDownMost = Math.max(b.roomsDownMost, roomsDown);
    if (roomsDown) b.roomsBackMs = null;
    else b.roomsBackMs ??= wall - b.shownWall;
  }
  // A call joined only after the page was shown had nothing to come back from.
  if (now.inCall && (b.away.at.inCall || b.atShow.inCall)) {
    const peersDown = Math.max(0, now.peers - now.peersUp);
    b.peersDownMost = Math.max(b.peersDownMost, peersDown);
    if (peersDown) b.peersBackMs = null;
    else b.peersBackMs ??= wall - b.shownWall;
  }
}

/** The properties of `page_back`, told at `wall`: SETTLE_MS after the page was shown, or sooner, as it went again. */
export function backProps(b: Back, wall: number): Record<string, unknown> {
  const { away: a, atShow } = b;
  return {
    hidden_ms: b.awayMs,
    asleep_ms: b.asleepMs,
    longest_stall_ms: a.longestStallMs,
    frozen_ms: a.frozenMs,
    freezes: a.freezes,
    offline_ms: a.offlineMs,
    went_offline: a.wentOffline,
    charging: a.charging,
    network: a.at.network,
    network_at_show: atShow.network,
    rooms: a.at.rooms,
    rooms_in: a.at.roomsIn,
    rooms_in_at_show: atShow.roomsIn,
    in_call: a.at.inCall,
    in_call_at_show: atShow.inCall,
    peers: a.at.peers,
    peers_up: a.at.peersUp,
    peers_up_at_show: atShow.peersUp,
    sockets_lost: a.socketsLost,
    sockets_lost_after: b.socketsLostAfter,
    peers_lost: a.peersLost,
    peers_lost_after: b.peersLostAfter,
    rooms_down_most: b.roomsDownMost,
    rooms_back_ms: b.roomsBackMs,
    peers_down_most: b.peersDownMost,
    peers_back_ms: b.peersBackMs,
    watched_ms: wall - b.shownWall,
  };
}
