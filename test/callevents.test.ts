import { describe, expect, it, vi } from 'vitest';
import { createCallEvents } from '../src/core/callevents';
import { exportPublicKey, generateIdentityKeyPair, toBase64Url } from '../src/core/identity';
import { MAX_EVENT_BODY_BYTES, MAX_SEALED_EVENT_LENGTH, parseClientMessage } from '../src/core/protocol';
import { textKeyOf } from '../src/core/rooms';
import { openEvent, openText } from '../src/core/sealed';

async function setup(now = () => 400) {
  const keys = await generateIdentityKeyPair();
  const from = toBase64Url(await exportPublicKey(keys.publicKey));
  const key = await textKeyOf('a secret'), roomId = 'room';
  const sent: string[] = [];
  let session: object | null = {};
  const { events, receive } = createCallEvents({
    key, roomId, from, privateKey: keys.privateKey, session: () => session, now,
    send: (sealed) => { sent.push(sealed); return true; },
  });
  const echo = (n: number, at = 450) => receive({ t: 'event', sealed: sent[n]!, from, at });
  return { events, echo, sent, key, roomId, from, change: (next: object | null) => { session = next; } };
}

describe('one-off call events', () => {
  it('only delivers subscribed names, in Room order, to the sender too, until unsubscribed', async () => {
    const { events, echo, sent, key, roomId, from } = await setup();
    const seen: unknown[] = [];
    const off = events.on('test.wave', (m) => seen.push(m));
    for (const name of ['test.wave', 'future.event', 'test.wave']) expect(await events.send(name, { n: sent.length })).toBe(true);
    expect(seen).toEqual([]);
    await Promise.all([echo(0), echo(1), echo(2)]);
    off();
    await echo(0);
    expect(seen).toEqual([0, 2].map((n) => ({ at: 450, from, data: { n } })));
    const sealed = sent[0]!;
    expect(parseClientMessage(JSON.stringify({ t: 'event', sealed }))).toEqual({ t: 'event', sealed });
    expect(await openEvent({ key, roomId: 'other', from, sealed })).toBeNull();
    expect(await openText({ key, roomId, from, id: 'event', sealed })).toMatchObject({ ok: false });
  });

  it('drops stale events and nothing being opened or sealed crosses a leave and rejoin', async () => {
    const { events, echo, sent, change } = await setup();
    const seen: unknown[] = [];
    events.on('wave', (m) => seen.push(m));
    expect(await events.send('wave')).toBe(true);
    await echo(0, 60_000);
    const opening = echo(0), sealing = events.send('wave');
    change({});
    await opening;
    expect(await sealing).toBe(false);
    change(null);
    expect(await events.send('wave')).toBe(false);
    expect(sent).toHaveLength(1);
    expect(seen).toEqual([]);
  });

  it('skips a cue that sat in a suspended tab after the Room stamped it', async () => {
    let time = 400;
    const { events, echo } = await setup(() => time);
    const seen = vi.fn();
    events.on('wave', seen);
    expect(await events.send('wave')).toBe(true);
    time += 60_000;
    await echo(0);
    expect(seen).not.toHaveBeenCalled();
  });

  it('a listener throwing does not cost another listener the same cue', async () => {
    const { events, echo } = await setup();
    const seen = vi.fn();
    events.on('wave', () => { throw new Error('listener failed'); });
    events.on('wave', seen);
    expect(await events.send('wave')).toBe(true);
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await echo(0);
      expect(seen).toHaveBeenCalledOnce();
    } finally { warned.mockRestore(); }
  });

  it('bounds the sealed envelope and its contents', async () => {
    const { events, sent } = await setup();
    for (const sealed of [undefined, '', 'not base64!', 'x'.repeat(MAX_SEALED_EVENT_LENGTH + 1)]) {
      expect(parseClientMessage(JSON.stringify({ t: 'event', sealed }))).toMatchObject({ t: 'invalid', ref: 'event' });
    }
    expect(await events.send('wave', '🐦'.repeat(MAX_EVENT_BODY_BYTES / 4))).toBe(false);
    expect(await events.send('')).toBe(false);
    expect(sent).toEqual([]);
  });
});
