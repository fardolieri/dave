import { describe, expect, it } from 'vitest';
import { AWAY_MIN_MS, backProps, cameBack, froze, goneAway, offline, online, ran, resumed, settle, type Snapshot } from '../src/core/away';

const holds = (patch: Partial<Snapshot> = {}): Snapshot => ({ rooms: 3, roomsIn: 3, inCall: true, peers: 2, peersUp: 2, network: 'wifi', ...patch });

describe('a time away (page_back)', () => {
  it('is no time away when shorter than AWAY_MIN_MS', () => {
    const a = goneAway(0, 0, holds(), true);
    expect(cameBack(a, AWAY_MIN_MS - 1, AWAY_MIN_MS - 1, holds())).toBeNull();
    expect(cameBack(a, AWAY_MIN_MS, AWAY_MIN_MS, holds())).not.toBeNull();
  });

  it('tells the time the device slept from the page\'s clock stopping while the wall\'s ran', () => {
    const a = goneAway(1_000_000, 500, holds(), true);
    const b = cameBack(a, 1_000_000 + 600_000, 500 + 120_000, holds())!;
    expect(b.awayMs).toBe(600_000);
    expect(b.asleepMs).toBe(480_000);
  });

  it('adds up the time frozen and offline, and closes what is still open as the page is shown', () => {
    const a = goneAway(0, 0, holds(), true);
    froze(a, 10_000);
    resumed(a, 40_000);
    offline(a, 50_000);
    online(a, 60_000);
    froze(a, 100_000);
    offline(a, 110_000);
    const b = cameBack(a, 200_000, 200_000, holds())!;
    const p = backProps(b, 200_000);
    expect(p).toMatchObject({ frozen_ms: 30_000 + 100_000, freezes: 2, offline_ms: 10_000 + 90_000, went_offline: 2 });
  });

  it('counts a freeze told twice once', () => {
    const a = goneAway(0, 0, holds(), true);
    froze(a, 10_000);
    froze(a, 20_000);
    resumed(a, 30_000);
    expect(a).toMatchObject({ freezes: 1, frozenMs: 20_000 });
  });

  it('starts offline when the page went without a network', () => {
    const a = goneAway(0, 0, holds(), false);
    const p = backProps(cameBack(a, 30_000, 30_000, holds())!, 30_000);
    expect(p).toMatchObject({ offline_ms: 30_000, went_offline: 0 });
  });

  it('tells the longest the page went without running, up to the moment it was shown', () => {
    const a = goneAway(0, 0, holds(), true);
    for (const t of [5_000, 10_000, 70_000, 75_000]) ran(a, t);
    expect(a.longestStallMs).toBe(60_000);
    const b = cameBack(a, 400_000, 400_000, holds())!;
    expect(backProps(b, 400_000)['longest_stall_ms']).toBe(325_000);
  });

  it('times the rooms and the call coming back after the page is shown, from the last time one was down', () => {
    const a = goneAway(0, 0, holds(), true);
    // Shown with every room still taken for let in: their sockets died while frozen, which the page finds only now.
    const b = cameBack(a, 300_000, 300_000, holds())!;
    expect(b.roomsBackMs).toBe(0);
    settle(b, 302_000, holds({ roomsIn: 0, peersUp: 0 }));
    expect(b).toMatchObject({ roomsBackMs: null, peersBackMs: null, roomsDownMost: 3, peersDownMost: 2 });
    settle(b, 305_000, holds({ roomsIn: 3, peersUp: 1 }));
    settle(b, 309_000, holds());
    expect(backProps(b, 360_000)).toMatchObject({ rooms_back_ms: 5_000, peers_back_ms: 9_000, rooms_down_most: 3, peers_down_most: 2, watched_ms: 60_000 });
  });

  it('leaves the rooms back unset while one is still down when it is told', () => {
    const a = goneAway(0, 0, holds(), true);
    const b = cameBack(a, 300_000, 300_000, holds({ roomsIn: 1 }))!;
    settle(b, 360_000, holds({ roomsIn: 2 }));
    expect(backProps(b, 360_000)).toMatchObject({ rooms_back_ms: null, rooms_down_most: 2, rooms_in_at_show: 1 });
  });

  it('tells nothing back when there is nothing to come back: the rooms gone to another tab, the call left while hidden', () => {
    const a = goneAway(0, 0, holds(), true);
    const b = cameBack(a, 30_000, 30_000, holds({ rooms: 0, roomsIn: 0, inCall: false, peers: 0, peersUp: 0 }))!;
    settle(b, 40_000, holds({ rooms: 0, roomsIn: 0, inCall: false, peers: 0, peersUp: 0 }));
    expect(backProps(b, 90_000)).toMatchObject({ rooms: 3, in_call: true, rooms_back_ms: null, peers_back_ms: null, rooms_down_most: 0, peers_down_most: 0 });
  });

  it('keeps the time the call came back after it is left', () => {
    const a = goneAway(0, 0, holds(), true);
    const b = cameBack(a, 30_000, 30_000, holds({ peersUp: 0 }))!;
    settle(b, 33_000, holds());
    settle(b, 40_000, holds({ inCall: false, peers: 0, peersUp: 0 }));
    expect(backProps(b, 90_000)).toMatchObject({ peers_back_ms: 3_000, peers_down_most: 2 });
  });

  it('times no friend of a call joined only after the page was shown', () => {
    const out = { inCall: false, peers: 0, peersUp: 0 };
    const a = goneAway(0, 0, holds(out), true);
    const b = cameBack(a, 30_000, 30_000, holds(out))!;
    settle(b, 40_000, holds({ peers: 1, peersUp: 0 }));
    settle(b, 43_000, holds({ peers: 1, peersUp: 1 }));
    expect(backProps(b, 90_000)).toMatchObject({ peers_back_ms: null, peers_down_most: 0 });
  });

  it('waits for no friend of a call it was never in', () => {
    const a = goneAway(0, 0, holds({ inCall: false, peers: 0, peersUp: 0 }), true);
    const b = cameBack(a, 30_000, 30_000, holds({ inCall: false, peers: 0, peersUp: 0 }))!;
    expect(backProps(b, 30_000)).toMatchObject({ in_call: false, peers_back_ms: null, peers_down_most: 0 });
  });
});
