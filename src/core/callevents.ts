// One-off events for everyone in a call, short ones but for a share's still (core/still.ts). A listener checks its own data. A name with no
// listener costs nothing beyond opening the envelope. Nothing is queued for the next socket.
import type { ServerMessage } from './protocol';
import { openEvent, sealEvent } from './sealed';

type Delivery = { from: string; at: number; data: unknown };
type Listener = (event: Delivery) => void;
const MAX_AGE = 20_000;

export function createCallEvents(opts: {
  roomId: string; key: CryptoKey; privateKey: CryptoKey; from: string;
  session: () => object | null; now: () => number | null; send: (sealed: string) => boolean;
}) {
  const listeners = new Map<string, Set<Listener>>();
  function on(name: string, listener: Listener) {
    const group = listeners.get(name) ?? new Set<Listener>();
    group.add(listener);
    listeners.set(name, group);
    return () => {
      group.delete(listener);
      if (!group.size && listeners.get(name) === group) listeners.delete(name);
    };
  }

  async function send(name: string, data?: unknown): Promise<boolean> {
    const session = opts.session(), sentAt = opts.now();
    if (!session || sentAt === null) return false;
    try {
      const sealed = await sealEvent({ ...opts, event: { name, sentAt, data } });
      return session === opts.session() && opts.send(sealed);
    } catch {
      return false;
    }
  }

  // Open in the order the Room saw them. Two friends starting the same thing together
  // should see the same one first, even if verifying the second signature is faster.
  let opening = Promise.resolve();
  function receive(m: Extract<ServerMessage, { t: 'event' }>): Promise<void> {
    const session = opts.session();
    if (!session || !listeners.size) return Promise.resolve();
    opening = opening.then(async () => {
      const event = await openEvent({ key: opts.key, roomId: opts.roomId, from: m.from, sealed: m.sealed });
      if (!event || session !== opts.session() || !Number.isSafeInteger(m.at) || Math.abs(event.sentAt - m.at) > MAX_AGE) return;
      // The Room may have forwarded the cue straight away while this tab was asleep.
      const now = opts.now();
      if (now === null || Math.abs(now - m.at) > MAX_AGE) return;
      for (const listener of listeners.get(event.name) ?? []) {
        try { listener({ from: m.from, at: m.at, data: event.data }); }
        catch (e) { console.warn('call event listener failed', e); }
      }
    }).catch((e: unknown) => console.warn('call event failed', e));
    return opening;
  }
  return { events: { on, send }, receive };
}
