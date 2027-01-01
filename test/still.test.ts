import { describe, expect, it } from 'vitest';
import { MAX_PREVIEW_LENGTH } from '../src/core/attachment';
import { MAX_EVENT_BODY_BYTES } from '../src/core/protocol';
import { onlookers, parseStill } from '../src/core/still';

const pic = 'data:image/webp;base64,UklGRg==';

describe('a share\'s still (core/still.ts)', () => {
  it('reads a friend\'s picture and its ratio, and nothing that is not one', () => {
    expect(parseStill({ pic, w: 2560, h: 1080 })).toEqual({ pic, ratio: 2560 / 1080 });
    for (const off of [null, 'x', {}, { pic, w: 0, h: 9 }, { pic, w: 16 }, { pic, w: 1e9, h: 9 }, { pic, w: 1.5, h: 9 }, { pic: 'https://elsewhere.example/a.webp', w: 16, h: 9 }, { pic: 'data:image/svg+xml;base64,AAAA', w: 16, h: 9 }, { pic: `data:image/webp;base64,${'A'.repeat(MAX_PREVIEW_LENGTH)}`, w: 16, h: 9 }]) expect(parseStill(off)).toBeNull();
  });

  it('fits a call event at its longest', () => {
    const data = { pic: 'x'.repeat(MAX_PREVIEW_LENGTH), w: 32_768, h: 32_768 };
    expect(JSON.stringify({ name: 'share.still', sentAt: Number.MAX_SAFE_INTEGER, data }).length).toBeLessThanOrEqual(MAX_EVENT_BODY_BYTES);
  });

  it('goes to whoever is in the call and does not watch, anew after either\'s join', () => {
    const me = { publicKey: 'me', role: 'participant', joinSeq: 1, viewers: ['bob'] };
    const [bob, carol, dave] = [{ publicKey: 'bob', role: 'participant', joinSeq: 2 }, { publicKey: 'carol', role: 'participant', joinSeq: 3 }, { publicKey: 'dave', role: 'visitor', joinSeq: null }];
    expect(onlookers([me, bob, carol, dave], 'me')).toEqual(['carol 3 1']);
    expect(onlookers([{ ...me, viewers: [] }, bob], 'me')).toEqual(['bob 2 1']);
    expect(onlookers([{ ...me, joinSeq: 9 }, { ...carol, joinSeq: 5 }], 'me')).toEqual(['carol 5 9']);
    expect(onlookers([{ ...me, role: 'visitor' }, carol], 'me')).toEqual([]);
    expect(onlookers([carol], 'me')).toEqual([]);
  });
});
