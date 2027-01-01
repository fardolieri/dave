import { env, exports } from 'cloudflare:workers';
import { runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportPublicKey, fromBase64Url, generateIdentityKeyPair, randomHex, toBase64Url } from '../src/core/identity';
import { HISTORY_KEEP_MS } from '../src/core/kept';
import { addToInbox, GIVE_AGAIN_MS, givenText, HINT_LENGTH, keptInInbox, noteOf, openHint, parseGiven, parsePushInbox, parsePushPlace, parsePushSetup, parsePushSync, pushSetupOf, pushSyncBody, samePushSetup, sealHint, takenFromInbox, toGive, unreadLines, type PushInbox, type PushPlace, type PushPreview } from '../src/core/push';
import { MAX_SEALED_PASS_LENGTH, PASS_BODY_BYTES, parseClientMessage, type KeptChange, type KeptEntry, type KeptPass, type ServerMessage } from '../src/core/protocol';
import { authKeyOf, roomIdOf, textKeyOf } from '../src/core/rooms';
import { openGiven, sealChange, sealGiven, sealText } from '../src/core/sealed';
import { encryptPush, importPushKeys, isPushEndpoint, MAX_ENDPOINT_LENGTH, openPass, parsePushTarget, PASS_KEEP_MS, PASS_LENGTH, PASSES_PER_ASK, sealPass, vapidHeader } from '../src/core/webpush';
import type { StoredText } from '../src/core/chatlog';
import worker from '../src/worker/index';
import { PASSES_KEPT, type Store } from '../src/worker/store';
import { authFrame, openRoomSocket, randomIp, type Challenge, type Keys } from './harness';

// Notifications of private messages (ADR 0017): the push itself, the passes friends are given, what the server answers and
// keeps, and what the service worker makes of a push.

const b64 = (s: string) => fromBase64Url(s)!;
const jwkOf = (point: Uint8Array) => ({ kty: 'EC', crv: 'P-256', x: toBase64Url(point.slice(1, 33)), y: toBase64Url(point.slice(33)) });
/** Keys as scripts/push-keys.mjs makes them, made anew for each run. */
async function secretKeys(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const { x, y, d } = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  return JSON.stringify({ vapid: { x, y, d }, pass: toBase64Url(crypto.getRandomValues(new Uint8Array(32))) });
}
/** A browser's subscription, and what decrypts what is pushed to it. */
async function browser(endpoint = `https://fcm.googleapis.com/fcm/send/${randomHex(16)}`) {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const target = { endpoint, p256dh: toBase64Url(new Uint8Array((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer)), auth: toBase64Url(crypto.getRandomValues(new Uint8Array(16))) };
  const hkdf = async (salt: Uint8Array, secret: Uint8Array, info: Uint8Array, bytes: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), bytes * 8));
  const bytes = (...parts: Array<string | Uint8Array>) => new Uint8Array(parts.flatMap((p) => [...(typeof p === 'string' ? new TextEncoder().encode(p) : p)]));
  /** RFC 8291 from the browser's side, written apart from core/webpush.ts. */
  const open = async (body: Uint8Array): Promise<string> => {
    const salt = body.slice(0, 16);
    const sender = body.slice(21, 21 + body[20]!);
    const theirs = await crypto.subtle.importKey('raw', sender, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs } as unknown as Parameters<SubtleCrypto['deriveBits']>[0], keys.privateKey, 256));
    const secret = await hkdf(b64(target.auth), shared, bytes('WebPush: info\0', b64(target.p256dh), sender), 32);
    const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, bytes('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, secret, bytes('Content-Encoding: nonce\0'), 12) }, key, body.slice(21 + body[20]!)));
    expect(plain.at(-1), 'the last record').toBe(2);
    return new TextDecoder().decode(plain.slice(0, -1));
  };
  return { target, open };
}

describe('a web push', () => {
  it('is encrypted as the example of RFC 8291 (appendix A) says', async () => {
    const mine = b64('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
    const ecdh = { name: 'ECDH', namedCurve: 'P-256' };
    const keys = {
      publicKey: await crypto.subtle.importKey('raw', mine, ecdh, true, []),
      privateKey: await crypto.subtle.importKey('jwk', { ...jwkOf(mine), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, ecdh, false, ['deriveBits']),
    } as CryptoKeyPair;
    const body = await encryptPush(
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      new TextEncoder().encode('When I grow up, I want to be a watermelon'), { keys, salt: b64('DGv6ra1nlYgDCS1FRnbzlw') },
    );
    expect(toBase64Url(body)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  });

  it('is signed for its push service alone, for less than a day, by the key browsers subscribe with', async () => {
    const keys = (await importPushKeys(await secretKeys()))!;
    const header = await vapidHeader(keys, 'https://web.push.apple.com/abc', 'https://dave.test', 1_000_000_000);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    const [head, claims, signature] = jwt!.split('.') as [string, string, string];
    const json = (s: string) => JSON.parse(new TextDecoder().decode(b64(s)));
    expect(k).toBe(keys.publicKey);
    expect(json(head)).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(json(claims)).toEqual({ aud: 'https://web.push.apple.com', exp: 1_000_000 + 12 * 3600, sub: 'https://dave.test' });
    const verify = await crypto.subtle.importKey('raw', b64(k!), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verify, b64(signature), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
  });

  it('goes to the push services of real browsers and nowhere else', async () => {
    for (const ok of ['https://fcm.googleapis.com/fcm/send/a:b', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) expect(isPushEndpoint(ok), ok).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://fcm.googleapis.com/', 'https://a:b@fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evil.test/fcm.googleapis.com/x',
      'https://push.apple.com.evil.test/x', 'https://evilpush.apple.com/x', 'https://127.0.0.1/x', 'https://storage.googleapis.com/x', 'file:///etc/passwd', 'nonsense', '', null, 5, `https://web.push.apple.com/${'x'.repeat(MAX_ENDPOINT_LENGTH)}`]) expect(isPushEndpoint(bad), String(bad).slice(0, 60)).toBe(false);
    const { target } = await browser();
    expect(parsePushTarget({ ...target, more: 1 })).toEqual(target);
    for (const bad of [null, 'x', {}, { ...target, p256dh: toBase64Url(new Uint8Array(65)) }, { ...target, auth: 'AAAA' }, { ...target, endpoint: 'https://evil.test/x' }]) expect(parsePushTarget(bad)).toBeNull();
  });

  it('two passes for one browser look like nothing of each other; one opens with this server\'s key alone, for ninety days', async () => {
    const keys = (await importPushKeys(await secretKeys()))!;
    const others = (await importPushKeys(await secretKeys()))!;
    const { target } = await browser();
    const now = Date.now();
    const [a, b] = [await sealPass(keys.pass, target, now), await sealPass(keys.pass, target, now)];
    const long = await sealPass(keys.pass, { ...target, endpoint: `https://fcm.googleapis.com/${'x'.repeat(MAX_ENDPOINT_LENGTH - 27)}` }, now);
    expect([a.length, b.length, long.length]).toEqual([PASS_LENGTH, PASS_LENGTH, PASS_LENGTH]);
    const [first, second] = [(await openPass(keys.pass, a, now))!, (await openPass(keys.pass, b, now))!];
    expect(first).toMatchObject(target);
    expect(first.topic).not.toBe(second.topic);
    expect(first.topic, 'RFC 8030: 32 characters at most').toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(first.made % (24 * 3600_000), 'the day it was made, not the minute').toBe(0);
    expect(await openPass(others.pass, a, now)).toBeNull();
    // One character changed for another: a fixed one in its place could be the one it has, 1 time in 256 at the end.
    expect(await openPass(keys.pass, `${a.slice(0, 200)}${a[200] === 'A' ? 'B' : 'A'}${a.slice(201)}`, now)).toBeNull();
    expect(await openPass(keys.pass, 'x', now)).toBeNull();
    expect(await openPass(keys.pass, a, now + PASS_KEEP_MS + 1)).toBeNull();
  });

  it('a secret that is none means no push', async () => {
    for (const bad of [undefined, '', '{}', 'x', '{"vapid":{"x":"AA","y":"AA","d":"AA"},"pass":"AA"}']) expect(await importPushKeys(bad)).toBeNull();
  });
});

describe('between friends', () => {
  it('a hint opens for its conversation alone, and none is longer than another', async () => {
    const [key, other] = [await textKeyOf('one'), await textKeyOf('two')];
    const hints = [await sealHint(key, 'roomA', 5), await sealHint(key, 'roomA', 1766800000000)];
    expect(hints.map((h) => h.length)).toEqual([HINT_LENGTH, HINT_LENGTH]);
    expect(await openHint(key, 'roomA', hints[1]!)).toBe(1766800000000);
    expect(await openHint(other, 'roomA', hints[1]!)).toBeNull();
    expect(await openHint(key, 'roomB', hints[1]!)).toBeNull();
    for (const bad of ['', 'x', 'A'.repeat(HINT_LENGTH)]) expect(await openHint(key, 'roomA', bad)).toBeNull();
  });

  it('a pass goes sealed and signed, as long as the word that there is none', async () => {
    const keys = await generateIdentityKeyPair();
    const from = toBase64Url(await exportPublicKey(keys.publicKey));
    const key = await textKeyOf('one');
    const seal = (given: Parameters<typeof sealGiven>[0]['given']) => sealGiven({ key, privateKey: keys.privateKey, roomId: 'roomA', id: 'p1', from, given });
    const given = { pass: 'A'.repeat(PASS_LENGTH), gen: 'g1', at: 5 };
    const [some, none] = [await seal(given), await seal({ pass: null, gen: '', at: 6 })];
    expect(some.length).toBe(none.length);
    expect(some.length).toBeLessThanOrEqual(MAX_SEALED_PASS_LENGTH);
    expect(await openGiven({ key, roomId: 'roomA', id: 'p1', from, sealed: some })).toEqual(given);
    expect(await openGiven({ key, roomId: 'roomA', id: 'p2', from, sealed: some }), 'under another id').toBeNull();
    const stranger = toBase64Url(await exportPublicKey((await generateIdentityKeyPair()).publicKey));
    expect(await openGiven({ key, roomId: 'roomA', id: 'p1', from: stranger, sealed: some }), 'as another writer\'s').toBeNull();
    expect(givenText(given).length).toBe(PASS_BODY_BYTES);
    for (const bad of ['', 'null', '{"pass":"x","gen":"","at":1}', '{"pass":null,"gen":1,"at":1}', '{"pass":null,"gen":"","at":-1}']) expect(parseGiven(bad)).toBeNull();
  });

  it('a friend is told only of what changed: on, off, another subscription, and a pass anew before it runs out', () => {
    const last = { pass: 'P', gen: 'g1', at: 9e12, kept: 1000 }; // given while my clock was far ahead
    expect(toGive(null, { on: false, gen: '' }, 1000)).toBe(false);
    expect(toGive(null, { on: true, gen: 'g1' }, 1000)).toBe(true);
    expect(toGive(last, { on: true, gen: 'g1' }, 2000)).toBe(false);
    expect(toGive(last, { on: true, gen: 'g2' }, 2000)).toBe(true);
    expect(toGive(last, { on: true, gen: 'g1' }, 1001 + GIVE_AGAIN_MS)).toBe(true);
    expect(toGive(last, { on: true, gen: 'g1' }, 999 - GIVE_AGAIN_MS), 'my clock was set back').toBe(true);
    expect(toGive(last, { on: false, gen: '' }, 2000)).toBe(true);
    expect(toGive({ pass: null, gen: '', at: 1000, kept: 1000 }, { on: false, gen: '' }, 2000)).toBe(false);
    expect(GIVE_AGAIN_MS).toBeLessThan(PASS_KEEP_MS / 2);
  });

  it('the frames: a pass, the word that a text came, and an ask to be told once it is kept', () => {
    const id = randomHex(12);
    expect(parseClientMessage(JSON.stringify({ t: 'pass', sealed: 'c2Vh', id, more: 1 }))).toEqual({ t: 'pass', sealed: 'c2Vh', id });
    expect(parseClientMessage(JSON.stringify({ t: 'sealed', sealed: 'c2Vh', id, ack: true }))).toMatchObject({ ack: true });
    expect(parseClientMessage(JSON.stringify({ t: 'sealed', sealed: 'c2Vh', id, ack: 'yes' }))).not.toHaveProperty('ack');
    for (const bad of [{ t: 'pass', sealed: 'c2Vh' }, { t: 'pass', sealed: 'A'.repeat(MAX_SEALED_PASS_LENGTH + 1), id }, { t: 'got', id }, { t: 'got', to: 'x' }]) expect(parseClientMessage(JSON.stringify(bad)), JSON.stringify(bad).slice(0, 60)).not.toHaveProperty('t', bad.t);
  });
});

describe('what a notification says', () => {
  const friend = { publicKey: 'pkF', fingerprint: 'ABC123', name: 'Annie' };
  const now = Date.now();
  const line = (n: number, over: Partial<StoredText> = {}): StoredText => ({ from: friend, text: `text ${n}`, at: now - 1000 + n, id: `id${n}`, ...over });

  it('the friend\'s lines after the last read one, as their edits and deletes leave them, mine and old ones not', () => {
    const lines = [line(1), line(2), line(3), line(4), line(4), line(5, { from: { ...friend, publicKey: 'me' } }), line(6, { at: now - HISTORY_KEEP_MS - 1 })];
    const changes = new Map([['pkF:id2', { on: 'pkF:id2', text: 'edited', at: 1, kept: 1 }], ['pkF:id3', { on: 'pkF:id3', text: null, at: 1, kept: 1 }]]);
    expect(unreadLines({ lines, changes, mine: 'me', after: line(1).at, now }).map((l) => l.text)).toEqual(['edited', 'text 4']);
  });

  it('by how much it may say: who and what, who alone, or neither', () => {
    const note = (preview: PushPreview, unread: StoredText[], missing = false) => noteOf({ preview, friend: 'Annie', unread, missing });
    expect(note('full', [line(1), line(2)])).toEqual({ title: 'Annie', body: 'text 1\ntext 2' });
    expect(note('sender', [line(1), line(2)])).toEqual({ title: 'Annie', body: '2 new messages' });
    expect(note('sender', [line(1)])).toEqual({ title: 'Annie', body: 'New message' });
    for (const missing of [false, true]) expect(JSON.stringify(note('private', [line(1)], missing))).not.toMatch(/Annie|text/);
    expect(note('full', [], true)).toEqual({ title: 'Annie', body: 'New message' });
    expect(note('full', [line(1)], true).body, 'more than what is here').toBe('text 1\nNew message');
    const many = Array.from({ length: 8 }, (_, i) => line(i));
    expect(note('full', many).body.split('\n')).toEqual(['8 new messages', 'text 3', 'text 4', 'text 5', 'text 6', 'text 7']);
    expect(note('full', [line(1, { text: 'x'.repeat(5000) })]).body.length).toBeLessThan(250);
    const file = { hash: 'h', name: 'holiday.jpg', size: 5, type: 'image/jpeg' };
    expect(note('full', [line(1, { text: '', file }), line(2, { text: '', file: { ...file, type: 'application/pdf', name: 'bill.pdf' } })]).body).toBe('Photo\nbill.pdf');
  });

  it('the inbox holds each entry once, forgets what the app took, and never pretends to reach over a gap', () => {
    const entry = (n: number): KeptEntry => ({ t: 'sealed', from: { publicKey: 'pkF', fingerprint: 'ABC123', profile: 'x' }, sealed: 'c2Vh', at: now + n, id: `id${n}` });
    const one = addToInbox(null, now, { entries: [entry(1), entry(2)], upTo: now + 5, more: false, now: now + 5 }, now);
    const two = addToInbox(one, now + 1, { entries: [entry(2), entry(6)], upTo: now + 9, more: false, now: now + 9 }, now);
    expect(two).toEqual({ since: now, upTo: now + 9, ahead: -9, entries: [entry(1), entry(2), entry(6)] });
    expect(takenFromInbox(two, one)).toEqual({ ...two, entries: [entry(6)] });
    expect(takenFromInbox(two, two)).toBeNull();
    expect(addToInbox(one, now + 7, { entries: [entry(8)], upTo: now + 9, more: false, now: now + 9 }, now), 'a gap from 5 to 7').toEqual({ since: now + 7, upTo: now + 9, ahead: -9, entries: [entry(8)] });
  });

  it('the inbox goes by the Room\'s clock: a phone set weeks ahead drops nothing it was just given', () => {
    const month = 40 * 24 * 3600_000;
    const entry = (at: number): KeptEntry => ({ t: 'sealed', from: { publicKey: 'pkF', fingerprint: 'ABC123', profile: 'x' }, sealed: 'c2Vh', at, id: `id${at}` });
    const mine = now + month;
    const one = addToInbox(null, now, { entries: [entry(now + 1)], upTo: now + 5, more: false, now: now + 5 }, mine);
    expect(addToInbox(one, now, { entries: [entry(now + 6)], upTo: now + 9, more: false, now: now + 9 }, mine).entries).toHaveLength(2);
    expect(addToInbox(one, now, { entries: [entry(now + month)], upTo: now + month, more: false, now: now + month }, mine).entries, 'past the window by the Room\'s').toEqual([entry(now + month)]);
    // Taken weeks later, what has run out meanwhile is left, and not a day early.
    expect(keptInInbox(one, mine + HISTORY_KEEP_MS - 60_000)).toEqual({ entries: one.entries, upTo: now + 5 });
    // Or my clock was set since, and the Room still has it: then the app does not have everything up to the inbox's end.
    expect(keptInInbox(one, mine + HISTORY_KEEP_MS + 60_000)).toEqual({ entries: [], upTo: null });
  });

  it('a page closed before it made every conversation leaves the others as they were, and none while notifications are off', () => {
    const pair = (key: string, name: string) => ({ friend: { publicKey: key, fingerprint: 'ABC123', name }, roomId: `room${key}`, authKey: 'a', textKey: {} as CryptoKey });
    const was = { on: true, preview: 'full' as const, muted: ['pkC'], pairs: [pair('pkA', 'Annie'), pair('pkB', 'Ben'), pair('pkC', 'Cleo')] };
    const choice = { on: true, preview: 'sender' as const, muted: ['pkB'] };
    expect(pushSetupOf(was, choice, [pair('pkA', 'Anna')])).toEqual({ ...choice, pairs: [pair('pkA', 'Anna'), pair('pkB', 'Ben'), pair('pkC', 'Cleo')] });
    // The rooms of two are made in any order as the app starts, which is nothing to write anew.
    const again = pushSetupOf(was, was, [pair('pkD', 'Dora'), pair('pkC', 'Cleo'), pair('pkA', 'Annie')]);
    expect(again.pairs.map((p) => p.friend.name)).toEqual(['Annie', 'Ben', 'Cleo', 'Dora']);
    expect(samePushSetup(was, pushSetupOf(was, was, [pair('pkC', 'Cleo'), pair('pkA', 'Annie')]))).toBe(true);
    for (const other of [again, { ...was, on: false }, { ...was, preview: 'sender' as const }, { ...was, muted: ['pkB'] }, pushSetupOf(was, was, [pair('pkA', 'Anna')]), pushSetupOf(was, was, [{ ...pair('pkA', 'Annie'), roomId: 'new' }])]) expect(samePushSetup(was, other)).toBe(false);
    for (const on of [false, null]) expect(pushSetupOf(was, { ...choice, on }, [pair('pkA', 'Anna')])).toEqual({ ...choice, on, pairs: [] });
    expect(parsePushSetup({ on: true, preview: 'loud', muted: [], pairs: [] })!.preview, 'not known what I chose').toBe('private');
  });

  it('what is on disk and is not what it should be reads as none', () => {
    for (const bad of [undefined, null, 5, 'x', {}, { pairs: 5 }, { since: 1, upTo: 'x', entries: [] }, { synced: 1, from: -1, read: 0 }]) {
      expect(parsePushSetup(bad)).toBeNull();
      expect(parsePushInbox(bad)).toBeNull();
      expect(parsePushPlace(bad)).toBeNull();
    }
  });
});

const store = (name: string) => env.STORE.get(env.STORE.idFromName(name));
describe('the Store', () => {
  const pass = (writer: string, at: number, sealed = 'c2Vh'): KeptPass => ({ t: 'pass', from: { publicKey: writer, fingerprint: 'ABC123' }, sealed, at, id: `p${at}` });
  it('keeps each friend\'s last pass of a room, beside its texts and not among them, and no more than PASSES_KEPT', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0); // dated as given
    await runInDurableObject(store('passes'), (s: Store) => {
      const now = Date.now();
      s.keepPass('roomA', pass('pkA', now));
      s.keepPass('roomA', pass('pkB', now + 1));
      s.keepPass('roomA', pass('pkA', now + 2));
      s.keepPass('roomB', pass('pkC', now));
      const got = s.sinceWithPasses('roomA', 0)!;
      expect(got.entries).toEqual([]);
      expect(got.passes.sort((a, b) => a.at - b.at)).toEqual([pass('pkB', now + 1), pass('pkA', now + 2)]);
      expect(s.since('roomA', 0)).toEqual({ entries: [], more: false });
      // A room anyone could fill with keys made up, each with the longest pass there is.
      for (let n = 0; n < 40; n++) s.keepPass('roomA', pass(`pk${n}`, now + 10 + n, 'A'.repeat(MAX_SEALED_PASS_LENGTH)));
      const full = s.sinceWithPasses('roomA', 0)!.passes;
      expect(full.map((p) => p.from.publicKey).sort()).toEqual(['pk32', 'pk33', 'pk34', 'pk35', 'pk36', 'pk37', 'pk38', 'pk39']);
      expect(full).toHaveLength(PASSES_KEPT);
      expect(JSON.stringify(full).length, 'well inside a frame').toBeLessThan(64 * 1024);
      expect(s.sinceWithPasses('roomB', 0)!.passes).toHaveLength(1);
    });
    random.mockRestore();
  });
  it('does not tell by when a pass was kept which conversations are one person\'s', async () => {
    await runInDurableObject(store('passes-apart'), (s: Store, state) => {
      const now = Date.now();
      // Notifications switched on: every friend is given a pass in the same moment.
      for (let n = 0; n < 12; n++) s.keepPass(`room${n}`, pass(`pk${n}`, now + n));
      const rows = state.storage.sql.exec<{ at: number; entry: string }>('SELECT at, entry FROM passes').toArray();
      expect(rows).toHaveLength(12);
      expect(rows.map((r) => (JSON.parse(r.entry) as KeptPass).at), 'nor the row\'s own text').toEqual(rows.map((r) => r.at));
      const ats = rows.map((r) => r.at).sort((a, b) => a - b);
      expect(ats.slice(1).filter((at, i) => at - ats[i]! < 60_000).length, 'within a minute of another').toBeLessThan(3);
      // Never from the future, and never so old that it is asked for anew at once.
      expect(ats.every((at) => at <= now + 12 && at > now - GIVE_AGAIN_MS)).toBe(true);
    });
  });
  it('drops a pass that has run out', async () => {
    await runInDurableObject(store('passes-old'), async (s: Store) => {
      const now = Date.now();
      s.keepPass('roomA', pass('pkA', now - PASS_KEEP_MS - 1000));
      s.keepPass('roomA', pass('pkB', now));
      await s.alarm();
      expect(s.sinceWithPasses('roomA', 0)!.passes.map((p) => p.from.publicKey)).toEqual(['pkB']);
    });
  });
});

type Frames = { frames: ServerMessage[]; until: <T extends ServerMessage['t']>(t: T, ok?: (m: Extract<ServerMessage, { t: T }>) => boolean) => Promise<Extract<ServerMessage, { t: T }>> };
function inbox(ws: WebSocket): Frames {
  const frames: ServerMessage[] = [];
  let arrived = () => {};
  ws.addEventListener('message', (e) => { frames.push(JSON.parse(e.data as string)); arrived(); });
  return {
    frames,
    until: async (t, ok) => {
      for (;;) {
        const found = frames.find((m) => m.t === t && (!ok || ok(m as never)));
        if (found) return found as never;
        await new Promise<void>((resolve) => { arrived = resolve; });
      }
    },
  };
}
async function enter(secret: string, keys?: Keys) {
  const own = keys ?? (await generateIdentityKeyPair());
  const ws = await openRoomSocket(secret);
  const box = inbox(ws);
  ws.send(JSON.stringify(await authFrame((await box.until('challenge')) as Challenge, own, secret, 'Dave')));
  const welcome = await box.until('welcome');
  const publicKeyRaw = await exportPublicKey(own.publicKey);
  return { ws, box, welcome, keys: own, publicKeyRaw, publicKey: toBase64Url(publicKeyRaw) };
}

/** An ask of the Worker's, as a browser sends it. */
const post = (path: string, body: unknown, over: Partial<Env> = {}, ip = randomIp()): Promise<Response> =>
  worker.fetch!(new Request(`https://dave.test${path}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'cf-connecting-ip': ip } }) as Parameters<NonNullable<typeof worker.fetch>>[0], { ...env, ...over } as Env, { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext) as Promise<Response>;
const noStore = (res: Response) => expect(res.headers.get('cache-control'), `status ${res.status}`).toBe('no-store');

describe('the Room', () => {
  it('tells a writer who asked once a text is kept, and them alone; passes and "it came" go to the friend', async () => {
    const secret = `push-${randomHex(8)}`;
    const [a, b] = [await enter(secret), await enter(secret)];
    expect(a.welcome.passes).toBe(true);
    a.ws.send(JSON.stringify({ t: 'sealed', sealed: 'c2Vh', id: 'quiet1' }));
    a.ws.send(JSON.stringify({ t: 'sealed', sealed: 'c2Vh', id: 'asked1', ack: true }));
    const saved = await a.box.until('saved');
    expect(saved.id).toBe('asked1');
    const got = await b.box.until('sealed', (m) => m.id === 'asked1');
    expect(saved.at).toBe(got.at);
    expect(got, 'nothing of the ask reaches the others').not.toHaveProperty('ack');
    b.ws.send(JSON.stringify({ t: 'got', to: a.publicKey, id: 'asked1' }));
    expect(await a.box.until('got')).toEqual({ t: 'got', from: b.publicKey, id: 'asked1' });
    b.ws.send(JSON.stringify({ t: 'pass', sealed: 'cGFzcw', id: 'pass1' }));
    expect(await a.box.until('pass')).toMatchObject({ from: { publicKey: b.publicKey }, sealed: 'cGFzcw', id: 'pass1' });
    expect(b.box.frames.some((m) => m.t === 'saved')).toBe(false);
    // For whoever comes later, only when asked for: an app from before is not sent a field it does not know.
    const c = await enter(secret);
    c.ws.send(JSON.stringify({ t: 'sync', since: 0, passes: true }));
    const history = await c.box.until('history');
    expect(history.passes).toMatchObject([{ id: 'pass1', sealed: 'cGFzcw' }]);
    expect(history.entries.map((e) => e.id)).toEqual(['quiet1', 'asked1']);
    const d = await enter(secret);
    d.ws.send(JSON.stringify({ t: 'sync', since: 0 }));
    expect(await d.box.until('history')).not.toHaveProperty('passes');
    for (const x of [a, b, c, d]) x.ws.close();
  });
  it('beside a Store of the version before it, which a deploy reaches later, a sync brings the texts, and no word of passes', async () => {
    const secret = `push-${randomHex(8)}`;
    const a = await enter(secret);
    a.ws.send(JSON.stringify({ t: 'sealed', sealed: 'c2Vh', id: 'missed1', ack: true }));
    await a.box.until('saved');
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(await roomIdOf(secret))), (room) => {
      const r = room as unknown as { store: () => Store };
      const real = r.store.bind(r);
      (r as { store: () => unknown }).store = () => ({ since: (...x: Parameters<Store['since']>) => real().since(...x), sinceWithPasses: () => Promise.reject(new TypeError('The RPC receiver does not implement the method "sinceWithPasses".')) });
    });
    a.ws.send(JSON.stringify({ t: 'sync', since: 0, passes: true }));
    const history = await a.box.until('history');
    expect(history.entries.map((e) => e.id)).toEqual(['missed1']);
    expect(history).not.toHaveProperty('unavailable');
    expect(history).not.toHaveProperty('passes');
    a.ws.close();
  });
  it('says nothing is kept when it is not', async () => {
    const secret = `push-${randomHex(8)}`;
    const a = await enter(secret);
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(await roomIdOf(secret))), (room) => {
      (room as unknown as { store: () => unknown }).store = () => ({ keep: () => Promise.resolve(false) });
    });
    a.ws.send(JSON.stringify({ t: 'sealed', sealed: 'c2Vh', id: 'lost1', ack: true }));
    a.ws.send(JSON.stringify({ t: 'ping' }));
    await a.box.until('pong');
    await new Promise((r) => setTimeout(r, 100));
    expect(a.box.frames.some((m) => m.t === 'saved')).toBe(false);
    a.ws.close();
  });
});

describe('POST /push/sync', () => {
  async function talk() {
    const secret = `push-${randomHex(8)}`;
    const [a, b] = [await enter(secret), await enter(secret)];
    a.ws.send(JSON.stringify({ t: 'sealed', sealed: 'c2Vh', id: 'one1', ack: true }));
    const saved = await a.box.until('saved');
    const room = { roomId: await roomIdOf(secret), authKey: await authKeyOf(secret) };
    const ask = (over: Partial<Parameters<typeof pushSyncBody>[0]> = {}) => pushSyncBody({ ...room, publicKeyRaw: b.publicKeyRaw, privateKey: b.keys.privateKey, at: Date.now(), since: 0, ...over });
    return { secret, a, b, saved, ask, done: () => { a.ws.close(); b.ws.close(); } };
  }
  /** The Room takes an ask a second: its clock is moved on in place of waiting. */
  const later = async (secret: string) => runInDurableObject(env.ROOM.get(env.ROOM.idFromName(await roomIdOf(secret))), (room, state) => {
    for (const s of (room as unknown as { pushSyncs: Map<string, { at: number; took: number }> }).pushSyncs.values()) s.took -= 5000;
    expect([...state.storage.kv.list()].map(([key]) => key).filter((key) => /sync/i.test(key)), 'nothing of when is written down').toEqual([]);
  });

  it('brings a friend what the room kept after a time, shows her online to nobody, and is kept by no cache', async () => {
    const t = await talk();
    const before = t.a.box.frames.length;
    const res = await post('/push/sync', await t.ask());
    expect(res.status).toBe(200);
    noStore(res);
    const got = (await res.json()) as { entries: KeptEntry[]; upTo: number; more: boolean; now: number };
    expect(got.entries.map((e) => e.id)).toEqual(['one1']);
    expect(Math.abs(got.now - Date.now()), 'the Room\'s clock').toBeLessThan(5_000);
    expect(got.more).toBe(false);
    expect(got.upTo).toBeGreaterThanOrEqual(t.saved.at);
    expect(t.a.box.frames.length, 'nothing goes to the room').toBe(before);
    await later(t.secret);
    expect(((await (await post('/push/sync', await t.ask({ since: t.saved.at }))).json()) as { entries: unknown[] }).entries).toEqual([]);
    t.done();
  });
  it('is one request to the Room, whose address does not say which, and one of the Room\'s to the Store', async () => {
    const t = await talk();
    const asked: string[] = [];
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(await roomIdOf(t.secret))), (room) => {
      const r = room as unknown as { store: () => object };
      const real = r.store.bind(r);
      r.store = () => new Proxy(real(), { get: (s, k) => (...a: unknown[]) => { asked.push(String(k)); return (s as Record<string, (...a: unknown[]) => unknown>)[String(k)]!(...a); } });
    });
    const rooms: string[] = [];
    const ROOM = { idFromName: env.ROOM.idFromName.bind(env.ROOM), get: (id: DurableObjectId) => ({ pushSync: (a: never) => { rooms.push('pushSync'); return env.ROOM.get(id).pushSync(a); } }) } as unknown as Env['ROOM'];
    expect((await post('/push/sync', await t.ask(), { ROOM })).status).toBe(200);
    expect(rooms).toEqual(['pushSync']);
    expect(asked).toEqual(['since']);
    t.done();
  });
  it('answers one ask once, one a second, and none from another clock, room, key or secret', async () => {
    const t = await talk();
    const ask = await t.ask();
    expect((await post('/push/sync', ask)).status).toBe(200);
    expect((await post('/push/sync', ask)).status, 'the same again').toBe(409);
    expect((await post('/push/sync', await t.ask({ at: Date.now() + 1 }))).status, 'too soon').toBe(429);
    await later(t.secret);
    expect((await post('/push/sync', ask)).status, 'the same, later').toBe(409);
    const off = await post('/push/sync', await t.ask({ at: Date.now() - 10 * 60_000 }));
    expect(off.status).toBe(401);
    noStore(off);
    expect(Math.abs(((await off.json()) as { now: number }).now - Date.now())).toBeLessThan(5000);
    expect((await post('/push/sync', await t.ask({ authKey: await authKeyOf('another') }))).status).toBe(403);
    expect((await post('/push/sync', { ...(await t.ask()), since: 5 })).status, 'from elsewhere than signed').toBe(403);
    expect((await post('/push/sync', { ...(await t.ask()), publicKey: t.a.publicKey })).status, 'as somebody else').toBe(403);
    expect((await post('/push/sync', { ...(await t.ask()), room: await roomIdOf('nobody was ever here') })).status, 'of another room').toBe(403);
    for (const bad of ['', 'x', '{}', { ...(await t.ask()), room: 'x' }, 'x'.repeat(5000)]) { const r = await post('/push/sync', bad); expect(r.status).toBe(400); noStore(r); }
    expect(parsePushSync(JSON.stringify({ ...ask, more: 1 }))).toEqual(ask);
    t.done();
  });
});

describe('/push/', () => {
  let PUSH_KEYS: string;
  /** What the Worker sent to push services, and logged. */
  let sent: Array<{ url: string; init: RequestInit }>;
  let logged: string;
  let status = 201;
  beforeEach(async () => {
    PUSH_KEYS = await secretKeys();
    sent = [];
    logged = '';
    status = 201;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => { sent.push({ url: String(url), init: init! }); if (status === 0) throw new TypeError(`no way to ${String(url)}`); return new Response(null, { status }); });
    for (const how of ['log', 'warn', 'error'] as const) vi.spyOn(console, how).mockImplementation((...a) => { logged += `${a.map(String).join(' ')}\n`; });
  });
  afterEach(() => { vi.restoreAllMocks(); });
  const passesFor = async (target: object) => ((await (await post('/push/passes', target, { PUSH_KEYS })).json()) as { passes: string[] }).passes;

  it('without PUSH_KEYS there are no notifications', async () => {
    const res = await exports.default.fetch('https://dave.test/push/key');
    expect(res.status).toBe(204);
    noStore(res);
    expect((await post('/push/passes', (await browser()).target)).status).toBe(404);
    expect((await post('/push/send', {})).status).toBe(404);
    expect((await exports.default.fetch('https://dave.test/push/nope')).status).toBe(404);
  });

  it('a subscription brings a fixed number of passes, each its own, and nothing of it is logged', async () => {
    const { target } = await browser();
    const res = await post('/push/passes', target, { PUSH_KEYS });
    noStore(res);
    const { passes } = (await res.json()) as { passes: string[] };
    expect(new Set(passes).size).toBe(PASSES_PER_ASK);
    expect((await post('/push/passes', { ...target, endpoint: 'https://evil.test/x' }, { PUSH_KEYS })).status).toBe(400);
    expect(logged).toBe('');
  });

  it('a pass and a hint push the hint, and only the browser can read it', async () => {
    const { target, open } = await browser();
    const [pass] = await passesFor(target);
    const hint = await sealHint(await textKeyOf('one'), 'roomA', 5);
    const res = await post('/push/send', { pass, hint }, { PUSH_KEYS });
    expect(res.status).toBe(204);
    noStore(res);
    expect(sent).toHaveLength(1);
    const { url, init } = sent[0]!;
    expect(url).toBe(target.endpoint);
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
    const headers = init.headers as Record<string, string>;
    expect(headers).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: String(HISTORY_KEEP_MS / 1000), urgency: 'high' });
    expect(headers.authorization).toContain(`k=${((await (await worker.fetch!(new Request('https://dave.test/push/key') as never, { ...env, PUSH_KEYS } as Env, {} as ExecutionContext)).json()) as { key: string }).key}`);
    expect(await open(init.body as unknown as Uint8Array)).toBe(hint);
    expect(logged).toBe('');
  });

  it('a subscription gone, a pass of another server, a push service in trouble: said by status alone, and the log names nobody', async () => {
    const { target } = await browser();
    const [pass, second] = await passesFor(target);
    const hint = await sealHint(await textKeyOf('one'), 'roomA', 5);
    const push = async (p: string | undefined, keys = PUSH_KEYS) => { const r = await post('/push/send', { pass: p, hint }, { PUSH_KEYS: keys }); noStore(r); return r.status; };
    for (const [theirs, ours] of [[410, 410], [404, 410], [429, 429], [500, 502], [307, 502], [0, 500]] as const) { status = theirs; expect(await push(pass), `${theirs}`).toBe(ours); }
    const count = sent.length;
    expect(await push(pass, await secretKeys()), 'other keys').toBe(410);
    expect(await push('x')).toBe(410);
    expect((await post('/push/send', { pass, hint: 'not a hint' }, { PUSH_KEYS })).status).toBe(400);
    expect((await post('/push/send', 'x'.repeat(10_000), { PUSH_KEYS })).status).toBe(400);
    expect(sent.length, 'none of those went out').toBe(count);
    expect(logged).toContain('push not taken');
    for (const secret of [target.endpoint, target.p256dh, target.auth, 'fcm.googleapis', pass!, second!, hint]) expect(logged).not.toContain(secret);
  });

  it('is limited for whoever asks, and for the browser pushed to, whoever asks', async () => {
    const { target } = await browser();
    const [one, two] = await passesFor(target);
    const hint = await sealHint(await textKeyOf('one'), 'roomA', 5);
    const keys: string[] = [];
    const counts = new Map<string, number>();
    const UPGRADE_LIMIT = { limit: ({ key }: { key: string }) => { keys.push(key); counts.set(key, (counts.get(key) ?? 0) + 1); return Promise.resolve({ success: counts.get(key)! <= 3 }); } } as unknown as Env['UPGRADE_LIMIT'];
    const push = async (pass: string | undefined, ip: string) => (await post('/push/send', { pass, hint }, { PUSH_KEYS, UPGRADE_LIMIT }, ip)).status;
    expect([await push(one, 'a'), await push(two, 'b'), await push(one, 'c'), await push(two, 'd')]).toEqual([204, 204, 204, 429]);
    expect((await Promise.all([1, 2, 3, 4].map(() => post('/push/passes', target, { PUSH_KEYS, UPGRADE_LIMIT }, 'e')))).map((r) => r.status)).toEqual([200, 200, 200, 429]);
    expect(keys.join(' ')).not.toContain(target.endpoint);
  });
});

/** IndexedDB, as client/storage.ts has it, for the service worker under test: workerd has none. */
const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../src/client/storage', () => ({
  idbGet: (k: string) => Promise.resolve(disk.get(k)),
  idbSet: (k: string, v: unknown) => { disk.set(k, v); return Promise.resolve(); },
  idbUpdate: (k: string, change: (was: unknown, also: unknown) => unknown, also?: string) => {
    const next = change(disk.get(k), also === undefined ? undefined : disk.get(also));
    if (next === undefined) disk.delete(k); else disk.set(k, next);
    return Promise.resolve();
  },
}));

describe('the service worker, given a push', () => {
  type Shown = { title: string; body: string; tag: string; silent: boolean | null; renotify?: boolean; data: { at: number; friend?: { publicKey: string } } | undefined; closed: boolean };
  const T = Date.now() - 60_000;
  async function setUp() {
    // The scope is the browser's (client/pushsw.ts); its types cannot sit beside the Worker's here.
    const { onPush, onNoteClick } = (await import('../src/client/pushsw' as string)) as { onPush: (sw: unknown, hint: string) => Promise<void>; onNoteClick: (sw: unknown, note: unknown) => Promise<void> };
    disk.clear();
    const [mine, theirs] = [await generateIdentityKeyPair(), await generateIdentityKeyPair()];
    const [me, them] = [toBase64Url(await exportPublicKey(mine.publicKey)), toBase64Url(await exportPublicKey(theirs.publicKey))];
    const secret = `sw-${randomHex(8)}`;
    const [roomId, authKey, textKey] = [await roomIdOf(secret), await authKeyOf(secret), await textKeyOf(secret)];
    const friend = { publicKey: 'pkAnnie', fingerprint: 'ABC123', name: 'Annie' };
    const setup = (over: { preview?: PushPreview; muted?: boolean } = {}) => disk.set('pushSetup', { on: true, preview: over.preview ?? 'full', muted: over.muted ? [friend.publicKey] : [], pairs: [{ friend, roomId, authKey, textKey }] });
    const place = (over: Partial<PushPlace> = {}) => disk.set(`pushPlace:${roomId}`, { synced: T, from: 1, read: T, ...over });
    setup();
    place();
    disk.set('pairIdentity:pkAnnie', mine);
    const as = { key: textKey, privateKey: theirs.privateKey, roomId, from: them };
    const entry = async (n: number, text = `text ${n}`): Promise<KeptEntry> => ({ t: 'sealed', from: { publicKey: them, fingerprint: 'DEF456', profile: 'x' }, sealed: await sealText({ ...as, id: `id${n}`, text }), at: T + n, id: `id${n}` });
    const change = async (n: number, on: string, text: string | null): Promise<KeptChange> => ({ t: 'change', from: { publicKey: them, fingerprint: 'DEF456' }, sealed: await sealChange({ ...as, id: `c${n}`, change: { on, text, at: T + n } }), at: T + n, id: `c${n}` });
    const notes: Shown[] = [];
    type Page = { visibilityState: string; said: string[]; focused: number; postMessage: (m: { type: string }, ports: MessagePort[]) => void; focus: () => Promise<void> };
    const pages: Page[] = [];
    /** `runs`: whether dave runs in it, as it answers; null for one the browser froze, which does not. */
    const page = (visibilityState: string, runs: boolean | null = true) => {
      const p: Page = { visibilityState, said: [], focused: 0, postMessage: (m, [port]) => { p.said.push(m.type); if (runs !== null) port!.postMessage(runs); }, focus: async () => { p.focused++; } };
      pages.push(p);
      return p;
    };
    let endpoint = 'https://fcm.googleapis.com/x';
    const windows: string[] = [];
    const sw = {
      registration: {
        pushManager: { getSubscription: async () => ({ endpoint }) },
        getNotifications: async ({ tag }: { tag: string }) => notes.filter((n) => !n.closed && n.tag === tag).map((n) => ({ data: n.data, close: () => { n.closed = true; } })),
        showNotification: async (title: string, o: Omit<Shown, 'title' | 'closed'>) => { for (const n of notes) if (n.tag === o.tag) n.closed = true; notes.push({ title, ...o, closed: false }); },
      },
      clients: { matchAll: async () => pages, openWindow: async (url: string) => { windows.push(url); } },
    };
    /** The Room's answers to `/push/sync`, in turn, and what it was asked. */
    const answers: Array<() => Response | Promise<Response>> = [];
    const asked: Array<{ room: string; since: number; at: number; publicKey: string }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      expect(url).toBe('/push/sync');
      asked.push(JSON.parse(init!.body as string));
      const next = answers.shift();
      if (!next) throw new TypeError('offline');
      return next();
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const serve = (entries: Array<KeptEntry | KeptChange>, upTo: number, more = false) => answers.push(() => Response.json({ entries, upTo, more, now: T + 60_000 }));
    const push = async (n: number) => onPush(sw, await sealHint(textKey, roomId, T + n));
    const up = () => notes.filter((n) => !n.closed);
    const box = () => disk.get(`pushInbox:${roomId}`) as PushInbox | undefined;
    return { onPush, onNoteClick, sw, me, them, friend, roomId, setup, place, entry, change, notes, up, page, push, serve, answers, asked, box, windows, apple: () => { endpoint = 'https://web.push.apple.com/x'; } };
  }
  afterEach(() => { vi.restoreAllMocks(); });

  it('fetches what is missing of that conversation and shows it, one notification for all of it, sounding once per push of news', async () => {
    const s = await setUp();
    s.serve([await s.entry(1)], T + 10);
    await s.push(1);
    expect(s.up()).toMatchObject([{ title: 'Annie', body: 'text 1', tag: s.roomId, renotify: true, silent: null }]);
    expect(s.asked).toHaveLength(1);
    expect(s.asked[0]).toMatchObject({ room: s.roomId, publicKey: s.me });
    expect(s.box()!.entries).toHaveLength(1);
    s.serve([await s.entry(1), await s.entry(20)], T + 30);
    await s.push(20);
    expect(s.up()).toMatchObject([{ body: 'text 1\ntext 20', renotify: true }]);
    expect(s.box()!.entries, 'each once').toHaveLength(2);
    // The same push again asks nobody and makes no sound.
    await s.push(20);
    expect(s.asked).toHaveLength(2);
    expect(s.up()).toMatchObject([{ body: 'text 1\ntext 20', renotify: false, silent: true }]);
    expect((disk.get(`pushPlace:${s.roomId}`) as PushPlace).synced, 'the app\'s own mark is not moved').toBe(T);
  });

  it('shows a line as its edits leave it, not one deleted; what the app has already is not fetched', async () => {
    const s = await setUp();
    s.serve([await s.entry(1), await s.entry(2), await s.change(3, 'id1', null), await s.change(4, 'id2', 'better')], T + 10);
    await s.push(2);
    expect(s.up()).toMatchObject([{ body: 'better' }]);
    s.place({ synced: T + 50 });
    disk.delete(`pushInbox:${s.roomId}`);
    disk.set(`history:${s.roomId}`, [{ from: { publicKey: s.them, fingerprint: 'DEF456', name: 'Annie' }, text: 'live', at: T + 40, id: 'id40' }, { from: { publicKey: s.me, fingerprint: 'X', name: 'Me' }, text: 'mine', at: T + 41, id: 'id41' }]);
    await s.push(40);
    expect(s.up()).toMatchObject([{ body: 'live' }]);
    expect(s.asked).toHaveLength(1);
  });

  it('shows them on a phone whose clock is weeks ahead, the second push too', async () => {
    const s = await setUp();
    vi.useFakeTimers({ now: Date.now() + 40 * 24 * 3600_000, toFake: ['Date'] });
    try {
      s.serve([await s.entry(1)], T + 10);
      await s.push(1);
      s.serve([await s.entry(20)], T + 30);
      await s.push(20);
    } finally { vi.useRealTimers(); }
    expect(s.up()).toMatchObject([{ body: 'text 1\ntext 20' }]);
    expect(s.box()!.entries).toHaveLength(2);
  });

  it('while I look at the app it shows nothing and tells the app; Apple wants something shown all the same, gone at once', async () => {
    const s = await setUp();
    const page = s.page('visible');
    // Its socket may be down: what it is told of is here for it by then.
    const said = page.postMessage;
    let there = 0;
    page.postMessage = (m, ports) => { there = s.box()?.entries.length ?? 0; said(m, ports); };
    s.serve([await s.entry(1)], T + 10);
    await s.push(1);
    expect(s.notes).toEqual([]);
    expect([page.said, there]).toEqual([['pushed'], 1]);
    s.apple();
    await s.push(20); // not to be had
    expect(s.notes).toMatchObject([{ silent: true, closed: true }]);
    expect(page.said).toHaveLength(2);
  });

  it('a page in the background does not keep it from showing', async () => {
    const s = await setUp();
    s.page('hidden');
    s.serve([await s.entry(1)], T + 10);
    await s.push(1);
    expect(s.up()).toHaveLength(1);
  });

  it('goes by the settings and the page as they are when it shows, not as they were when the push came', async () => {
    for (const [what, meanwhile, expected] of [
      ['Hide sender and message', (s: Awaited<ReturnType<typeof setUp>>) => { s.setup({ preview: 'private' }); }, [{ title: 'Dave', body: 'New message' }]],
      ['muted', (s: Awaited<ReturnType<typeof setUp>>) => { s.setup({ muted: true }); }, []],
      ['switched off', () => { disk.set('pushSetup', { on: false, preview: 'full', muted: [], pairs: [] }); }, []],
      ['read', (s: Awaited<ReturnType<typeof setUp>>) => { s.place({ synced: T + 10, read: T + 10 }); }, []],
      ['the app opened', (s: Awaited<ReturnType<typeof setUp>>) => { s.page('visible'); }, []],
    ] as const) {
      const s = await setUp();
      const line = await s.entry(1);
      s.answers.push(async () => { await new Promise((r) => setTimeout(r, 5)); meanwhile(s); return Response.json({ entries: [line], upTo: T + 10, more: false, now: T + 60_000 }); });
      await s.push(1);
      expect(s.up(), what).toMatchObject(expected);
      expect(s.up(), what).toHaveLength(expected.length);
      expect(s.notes.map((n) => `${n.title} ${n.body}`).join(), what).not.toMatch(/Annie|text 1/);
      vi.restoreAllMocks();
    }
  });

  it('what the app cleared while it fetched stays gone', async () => {
    const s = await setUp();
    const line = await s.entry(1);
    s.answers.push(() => { s.place({ synced: T + 5, from: T + 5, read: T + 5 }); return Response.json({ entries: [line], upTo: T + 10, more: false, now: T + 60_000 }); });
    await s.push(1);
    expect(s.box()!.entries).toEqual([]);
    expect(s.up()).toEqual([]);
  });

  it('says there is a message when it cannot fetch it: offline, refused, nothing to open the hint, storage gone', async () => {
    const s = await setUp();
    await s.push(1);
    expect(s.up()).toMatchObject([{ title: 'Annie', body: 'New message' }]);
    s.answers.push(() => new Response(null, { status: 503 }));
    await s.push(2);
    expect(s.up()).toMatchObject([{ title: 'Annie', body: 'New message' }]);
    expect(s.box(), 'nothing taken for fetched').toBeUndefined();
    await s.onPush(s.sw, 'rubbish');
    disk.clear();
    await s.push(3);
    expect(s.up().map((n) => n.body)).toEqual(['New message', 'New message']);
  });

  it('gets a text that shares its time with the last one here, unless all up to then is read', async () => {
    const s = await setUp();
    disk.set(`history:${s.roomId}`, [{ from: { publicKey: s.them, fingerprint: 'DEF456', name: 'Annie' }, text: 'first', at: T + 5, id: 'id1' }]);
    s.place({ synced: T + 5 });
    s.serve([{ ...await s.entry(2, 'second'), at: T + 5 }], T + 10);
    await s.push(5);
    expect(s.asked).toHaveLength(1);
    expect(s.asked[0]!.since).toBeLessThan(T + 5);
    expect(s.up()).toMatchObject([{ body: 'first\nsecond' }]);
    s.place({ synced: T + 20, read: T + 20 });
    await s.push(20);
    expect(s.asked).toHaveLength(1);
  });

  it('those that wait for a slow one before them have their time from when they came, and say what they can', async () => {
    const s = await setUp();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      s.answers.push(() => { vi.setSystemTime(Date.now() + 11_000); throw new TypeError('timed out'); });
      const both = [s.push(1), s.push(2)];
      await Promise.all(both);
    } finally { vi.useRealTimers(); }
    expect(s.asked, 'the second does not start on ten seconds of its own').toHaveLength(1);
    expect(s.notes.map((n) => n.body)).toEqual(['New message', 'New message']);
  });

  it('closes the notification once all it said is deleted', async () => {
    const s = await setUp();
    s.serve([await s.entry(1)], T + 10);
    await s.push(1);
    expect(s.up()).toMatchObject([{ body: 'text 1' }]);
    s.serve([await s.entry(20), await s.change(21, 'id1', null), await s.change(22, 'id20', null)], T + 30);
    await s.push(20);
    expect(s.up()).toEqual([]);
  });

  it('one the browser would show nothing of at all does not take the next with it', async () => {
    const s = await setUp();
    const show = s.sw.registration.showNotification;
    s.sw.registration.showNotification = () => Promise.reject(new Error('no notifications now'));
    s.serve([await s.entry(1)], T + 10);
    await expect(s.push(1)).rejects.toThrow('no notifications now');
    s.sw.registration.showNotification = show;
    s.serve([await s.entry(1), await s.entry(20)], T + 30);
    await s.push(20);
    expect(s.up()).toMatchObject([{ title: 'Annie', body: 'text 1\ntext 20' }]);
  });

  it('asks again by the server\'s clock when mine is off, and on for more when an answer stops short', async () => {
    const s = await setUp();
    const ahead = Date.now() + 3600_000;
    s.answers.push(() => Response.json({ now: ahead }, { status: 401 }));
    s.serve([await s.entry(1)], T + 1, true);
    s.serve([await s.entry(1), await s.entry(2)], T + 10);
    await s.push(2);
    expect(s.asked).toHaveLength(3);
    expect(s.asked[1]!.at).toBeGreaterThanOrEqual(ahead - 100);
    expect(s.asked[2]!.since).toBe(T);
    expect(s.up()).toMatchObject([{ body: 'text 1\ntext 2' }]);
    expect(s.box()).toMatchObject({ upTo: T + 10 });
  });

  it('a tap leaves the conversation for the page there is, or opens one', async () => {
    const s = await setUp();
    let closed = false;
    const note = { data: { at: T, friend: s.friend }, close: () => { closed = true; } };
    await s.onNoteClick(s.sw, note);
    expect(closed).toBe(true);
    expect(disk.get('pushOpen')).toMatchObject({ friend: s.friend });
    expect(s.windows).toEqual(['/']);
    const page = s.page('hidden');
    await s.onNoteClick(s.sw, note);
    expect(page).toMatchObject({ said: ['opened'], focused: 1 });
    expect(s.windows).toHaveLength(1);
  });

  it('a second tab, which only says that dave is open in another, neither keeps it from showing nor gets the tap', async () => {
    const s = await setUp();
    const second = s.page('visible', false);
    const first = s.page('hidden');
    s.serve([await s.entry(1)], T + 10);
    await s.push(1);
    expect(s.up()).toMatchObject([{ body: 'text 1' }]);
    const note = { data: { at: T, friend: s.friend }, close: () => {} };
    await s.onNoteClick(s.sw, note);
    expect([first.focused, second.focused]).toEqual([1, 0]);
  });

  it('a page the browser froze gets the tap before a second tab does', async () => {
    const s = await setUp();
    const second = s.page('visible', false);
    const frozen = s.page('hidden', null);
    await s.onNoteClick(s.sw, { data: { at: T, friend: s.friend }, close: () => {} });
    expect([frozen.focused, second.focused, s.windows]).toEqual([1, 0, []]);
  });
});

/** What a conversation pushes, in place of client/push.ts, which is the page's. */
const pushed = vi.hoisted(() => ({ calls: [] as Array<{ pass: string; hint: string; answer: (r: Response | Error) => void }> }));
vi.mock('../src/client/push', () => ({ sendPush: (pass: string, hint: string) => new Promise<Response>((resolve, reject) => { pushed.calls.push({ pass, hint, answer: (r) => (r instanceof Response ? resolve(r) : reject(r)) }); }) }));
vi.mock('../src/client/history', () => ({ keepPushPlace: () => Promise.resolve() }));
vi.mock('../src/client/hooks', () => ({ exposeHooks: false }));

describe('pushing to a friend from an open conversation', () => {
  const real = globalThis.setTimeout;
  /** Lets what is sealed and opened meanwhile be done, then moves the clock. */
  const pass = async (ms: number) => { for (let i = 0; i < 5; i++) await new Promise((r) => real(r, 2)); await vi.advanceTimersByTimeAsync(ms); for (let i = 0; i < 5; i++) await new Promise((r) => real(r, 2)); };
  let visibility: string;
  let listeners: Map<string, () => void>;
  beforeEach(() => {
    pushed.calls.length = 0;
    visibility = 'visible';
    listeners = new Map();
    const target = { addEventListener: (t: string, f: () => void) => { listeners.set(t, f); }, removeEventListener: () => {} };
    vi.stubGlobal('document', { ...target, get visibilityState() { return visibility; } });
    vi.stubGlobal('window', target);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function setUp(myPass: string | null = null, minted: Promise<void> = Promise.resolve(), isOn = false, first: 'A' | null = 'A') {
    const { createRoomPush } = (await import('../src/client/roompush' as string)) as { createRoomPush: (mine: unknown, opts: unknown) => { welcome: (on: boolean) => void; check: () => void; passes: (l: KeptPass[] | null) => void; stands: (f: () => { unreadSince: number; newest: number | null }, was: number | null) => void; place: () => void; gone: () => void; pass: (m: KeptPass) => void; sent: (id: string) => void; saved: (id: string, at: number) => void; got: (id: string) => void; drop: () => void; stop: () => void } };
    const [mine, theirs] = [await generateIdentityKeyPair(), await generateIdentityKeyPair()];
    const [me, them] = [toBase64Url(await exportPublicKey(mine.publicKey)), toBase64Url(await exportPublicKey(theirs.publicKey))];
    const textKey = await textKeyOf('talk');
    const closeNotes = vi.fn();
    const sent: Array<{ t: string; sealed: string; id: string }> = [];
    const room = createRoomPush({ want: () => ({ on: myPass !== null, gen: myPass ?? '' }), take: async () => (await minted, myPass ? { pass: myPass.repeat(PASS_LENGTH), gen: myPass } : null), isOn: () => isOn, closeNotes, ready: Promise.resolve() }, {
      friend: 'pkF', roomId: 'roomA', textKey, privateKey: mine.privateKey, from: me, send: (m: (typeof sent)[number]) => { sent.push(m); return true; }, roomNow: () => Date.now(), online: () => false, takeInbox: () => {}, probe: () => {},
    });
    let n = 0;
    const given = async (letter: string | null): Promise<KeptPass> => {
      const id = `p${++n}`;
      return { t: 'pass', from: { publicKey: them, fingerprint: 'X' }, at: n, id, sealed: await sealGiven({ key: textKey, privateKey: theirs.privateKey, roomId: 'roomA', id, from: them, given: { pass: letter && letter.repeat(PASS_LENGTH), gen: letter ?? '', at: Date.now() + n } }) };
    };
    /** One of mine as the server has it: `at` by my clock then, `kept` by the Room's. */
    const own = async (at: number, kept: number): Promise<KeptPass> => ({ t: 'pass', from: { publicKey: me, fingerprint: 'Y' }, at: kept, id: 'own', sealed: await sealGiven({ key: textKey, privateKey: mine.privateKey, roomId: 'roomA', id: 'own', from: me, given: { pass: 'M'.repeat(PASS_LENGTH), gen: 'M', at } }) });
    const gave = () => Promise.all(sent.filter((m) => m.t === 'pass').map(async (m) => (await openGiven({ key: textKey, roomId: 'roomA', id: m.id, from: me, sealed: m.sealed }))!.at));
    const say = (at: number) => { room.sent(`t${at}`); room.saved(`t${at}`, at); };
    const told = () => Promise.all(pushed.calls.map(async (c) => `${c.pass[0]}${await openHint(textKey, 'roomA', c.hint)}`));
    room.welcome(true);
    room.passes(first && [await given(first)]);
    await pass(0);
    return { room, given, own, gave, say, told, closeNotes };
  }

  it('clearing a conversation closes its notification even without reading the messages', async () => {
    const s = await setUp();
    s.room.drop();
    expect(s.closeNotes).toHaveBeenCalledWith('roomA');
    s.room.stop();
  });

  it('a text its writer deletes takes the notification with it, out of sight too; not one that says more', async () => {
    const s = await setUp(null, Promise.resolve(), true);
    visibility = 'hidden';
    // Open on a page nobody looks at: not counted as unread, nor read.
    let at = { unreadSince: 0, newest: 20 as number | null };
    s.room.stands(() => at, 10);
    await pass(0);
    expect(s.closeNotes).not.toHaveBeenCalled();
    s.room.gone(); // one of two, 20 is still there
    await pass(0);
    expect(s.closeNotes).not.toHaveBeenCalled();
    at = { unreadSince: 0, newest: 10 };
    s.room.gone();
    await pass(0);
    expect(s.closeNotes).toHaveBeenCalledTimes(1);
    // Counted unread, on a page I look at, then deleted before I read it.
    visibility = 'visible';
    at = { unreadSince: 30, newest: 30 };
    s.room.place();
    await pass(0);
    at = { unreadSince: 0, newest: 10 };
    s.room.place();
    s.room.gone();
    await pass(0);
    expect(s.closeNotes).toHaveBeenCalledTimes(2);
    s.room.stop();
  });

  it('several texts in a row are one push, up to the last; the next waits its turn', async () => {
    const s = await setUp();
    s.say(1); s.say(2); s.say(3);
    await pass(1_100);
    expect(await s.told()).toEqual(['A3']);
    pushed.calls[0]!.answer(new Response(null, { status: 204 }));
    s.say(4);
    await pass(5_000);
    expect(pushed.calls).toHaveLength(1);
    await pass(11_000);
    expect(await s.told()).toEqual(['A3', 'A4']);
    s.room.stop();
  });

  it('what waits goes at once as the page leaves the screen or closes, and what the friend has seen does not', async () => {
    const s = await setUp();
    s.say(1);
    await pass(0);
    visibility = 'hidden';
    listeners.get('visibilitychange')!();
    expect(await s.told()).toEqual(['A1']);
    visibility = 'visible';
    s.say(2);
    await pass(0);
    listeners.get('pagehide')!();
    expect(await s.told()).toEqual(['A1', 'A2']);
    s.say(3);
    await pass(0);
    s.room.got('t3');
    await pass(60_000);
    expect(pushed.calls).toHaveLength(2);
    s.room.stop();
  });

  it('a failed push is tried again; one whose subscription is gone is not, and nothing old goes to the next one', async () => {
    const s = await setUp();
    s.say(1);
    await pass(1_100);
    pushed.calls[0]!.answer(new TypeError('offline'));
    await pass(5_100);
    expect(await s.told()).toEqual(['A1', 'A1']);
    s.say(2); // waits its turn as the answer comes
    await pass(0);
    pushed.calls[1]!.answer(new Response(null, { status: 410 }));
    await pass(20_000);
    s.say(3); // and one written while there is no way to them
    await pass(20_000);
    expect(pushed.calls).toHaveLength(2);
    s.room.pass(await s.given('B'));
    await pass(60_000);
    expect(pushed.calls, 'days later, say: none of that is news').toHaveLength(2);
    s.say(4);
    await pass(1_100);
    expect((await s.told()).at(-1)).toBe('B4');
    s.room.stop();
  });

  it('a push that fails after its news was dropped, or the friend took the pass back, is not tried again', async () => {
    for (const drop of [(s: Awaited<ReturnType<typeof setUp>>) => { s.room.drop(); }, async (s: Awaited<ReturnType<typeof setUp>>) => { s.room.pass(await s.given(null)); await pass(0); s.room.pass(await s.given('B')); }]) {
      pushed.calls.length = 0;
      const s = await setUp();
      s.say(1);
      await pass(1_100);
      expect(pushed.calls).toHaveLength(1);
      await drop(s);
      await pass(0);
      pushed.calls[0]!.answer(new TypeError('offline'));
      await pass(60_000);
      expect(pushed.calls).toHaveLength(1);
      s.room.stop();
    }
  });

  it('texts the server takes one after another while the page is out of sight are two pushes: the first at once, the rest in their turn', async () => {
    const s = await setUp();
    visibility = 'hidden';
    for (let n = 1; n <= 5; n++) { s.say(n); await pass(100); }
    expect(await s.told()).toEqual(['A1']);
    pushed.calls[0]!.answer(new Response(null, { status: 204 }));
    await pass(13_000);
    expect(pushed.calls).toHaveLength(1);
    await pass(2_000);
    expect(await s.told()).toEqual(['A1', 'A5']);
    pushed.calls[1]!.answer(new Response(null, { status: 204 }));
    // Those sent as the page leaves the screen go with it, their turn or not.
    visibility = 'visible';
    s.say(6);
    await pass(100);
    expect(pushed.calls).toHaveLength(2);
    visibility = 'hidden';
    listeners.get('visibilitychange')!();
    expect(await s.told()).toEqual(['A1', 'A5', 'A6']);
    s.room.stop();
  });

  it('a pass I gave while my clock was months ahead is given anew two weeks later all the same, after it in order; one after my clock went back, once', async () => {
    const day = 24 * 3600_000;
    const s = await setUp('M');
    const ahead = Date.now() + 200 * day;
    const from = (await s.gave()).length; // the server had none of mine
    s.room.passes([await s.own(ahead, Date.now() - 13 * day)]);
    await pass(0);
    expect((await s.gave()).slice(from)).toEqual([]);
    s.room.passes([await s.own(ahead, Date.now() - 15 * day)]);
    await pass(0);
    expect((await s.gave()).slice(from)).toEqual([ahead + 1]);
    s.room.check();
    await pass(0);
    expect((await s.gave()).slice(from), 'once').toHaveLength(1);
    vi.setSystemTime(Date.now() - 60 * day);
    s.room.check();
    await pass(0);
    s.room.check();
    await pass(0);
    expect((await s.gave()).slice(from)).toEqual([ahead + 1, ahead + 2]);
    s.room.stop();
  });

  it('a friend\'s pass is taken, and pushed by, while the server keeps me waiting for one of mine; mine goes once it is had', async () => {
    let had = () => {};
    const s = await setUp('M', new Promise((r) => { had = r; }));
    s.room.pass(await s.given('B'));
    s.say(1);
    await pass(1_100);
    expect(await s.told()).toEqual(['B1']);
    s.room.check();
    await pass(0);
    expect(await s.gave()).toEqual([]);
    had();
    await pass(0);
    expect(await s.gave(), 'once, whoever asked').toHaveLength(1);
    s.room.stop();
  });

  it('news on a new socket waits for its sync: a pass given while I was away takes it, and with none it is dropped', async () => {
    for (const comes of [true, false]) {
      pushed.calls.length = 0;
      const s = await setUp();
      s.room.pass(await s.given(null)); // switched off
      await pass(0);
      s.room.welcome(true);
      s.say(1);
      await pass(20_000);
      expect(pushed.calls, 'not known yet').toEqual([]);
      s.room.passes([await s.given(comes ? 'B' : null)]);
      await pass(20_000);
      s.room.pass(await s.given('C'));
      await pass(20_000);
      expect(await s.told()).toEqual(comes ? ['B1'] : []);
      s.room.stop();
    }
  });

  it('a server that cannot say what I was given is not one that says nothing: what I write waits for the next sync', async () => {
    const s = await setUp(null, Promise.resolve(), false, null);
    s.say(1);
    await pass(20_000);
    expect(pushed.calls).toEqual([]);
    s.room.welcome(true);
    s.room.passes([await s.given('A')]);
    await pass(20_000);
    expect(await s.told()).toEqual(['A1']);
    // With one given before, an answer that says nothing leaves it as it was.
    pushed.calls[0]!.answer(new Response(null, { status: 204 }));
    s.room.welcome(true);
    s.room.passes(null);
    s.say(2);
    await pass(20_000);
    expect(await s.told()).toEqual(['A1', 'A2']);
    pushed.calls[1]!.answer(new Response(null, { status: 204 }));
    // They had taken it back, or it was found dead: they may have given another since.
    s.room.pass(await s.given(null));
    await pass(0);
    s.room.welcome(true);
    s.room.passes(null);
    s.say(3);
    await pass(20_000);
    s.room.welcome(true);
    s.room.passes([await s.given('B')]);
    await pass(20_000);
    expect(await s.told()).toEqual(['A1', 'A2', 'B3']);
    s.room.stop();
  });

  it('a pass found dead on a socket whose sync could not say does not take its news with it either', async () => {
    const s = await setUp();
    s.room.welcome(true);
    s.room.passes(null);
    s.say(1);
    await pass(1_100);
    pushed.calls[0]!.answer(new Response(null, { status: 410 }));
    await pass(20_000);
    s.room.welcome(true);
    s.room.passes([await s.given('B')]);
    await pass(20_000);
    expect(await s.told()).toEqual(['A1', 'B1']);
    s.room.stop();
  });

  it('a pass found dead before the new socket\'s sync is answered does not take its news with it', async () => {
    const s = await setUp();
    s.room.welcome(true);
    s.say(1);
    await pass(1_100);
    pushed.calls[0]!.answer(new Response(null, { status: 410 }));
    await pass(20_000);
    s.room.passes([await s.given('B')]);
    await pass(20_000);
    expect(await s.told()).toEqual(['A1', 'B1']);
    s.room.stop();
  });

  it('a friend who changed subscriptions as the push was under way gets it by the new pass', async () => {
    const s = await setUp();
    s.say(1);
    await pass(1_100);
    s.room.pass(await s.given('B'));
    await pass(0);
    pushed.calls[0]!.answer(new Response(null, { status: 410 }));
    await pass(20_000);
    expect(await s.told()).toEqual(['A1', 'B1']);
    s.room.stop();
  });
});
