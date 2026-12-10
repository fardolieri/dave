import { describe, expect, it } from 'vitest';
import {
  MAX_REACTIONS, QUICK_REACTIONS, chipsOf, isLineRef, mergeReaction, parseReaction, parseRecentReactions, parseStoredReactions, reactionBar, reactionKey,
  reactionText, rememberedReaction, toggled, type Reaction, type StoredReaction,
} from '../src/core/reaction';
import type { Identity } from '../src/core/protocol';

// Reactions (ADR 0015): each friend's newest set on a line is all there is, whatever order the sets come in.

const key = (c: string) => `B${c.repeat(86)}`;
const anna: Identity = { publicKey: key('a'), fingerprint: 'ANNA23', name: 'Anna' };
const ben: Identity = { publicKey: key('b'), fingerprint: 'BEN234', name: 'Ben' };
const cleo: Identity = { publicKey: key('c'), fingerprint: 'CLEO23', name: 'Cleo' };
const line = `${key('w')}:0a1b2c3d4e5f60718293a4b5`;
const other = `${key('w')}:ffff`;

/** Every set in turn, as a browser takes them: what it keeps after them. */
function keep(sets: Array<{ from: Identity; on?: string; emoji: string[]; at: number; kept?: number }>): StoredReaction[] {
  const held = new Map<string, StoredReaction>();
  for (const s of sets) {
    const reaction: Reaction = { on: s.on ?? line, emoji: s.emoji, at: s.at };
    const k = reactionKey({ from: s.from, on: reaction.on });
    const next = mergeReaction(held.get(k), { from: s.from, reaction, kept: s.kept ?? s.at + 50 });
    if (next) held.set(k, next);
  }
  return [...held.values()];
}
const shown = (held: StoredReaction[], me = anna.publicKey, on = line) => (chipsOf(held, me).get(on) ?? []).map((c) => [c.emoji, c.who.map((w) => w.name).join(' '), c.mine]);

describe('reactions (ADR 0015)', () => {
  it('names a line by its writer and id, and opens only what the app would send', () => {
    expect(isLineRef(line)).toBe(true);
    for (const bad of ['', ':id', `${key('w')}:`, `${key('w')}:has space`, 'short:id', `${key('w')}`]) expect(isLineRef(bad), bad).toBe(false);
    const r: Reaction = { on: line, emoji: ['👍', '❤️', '🏳️‍🌈'], at: 1765440000000 };
    expect(parseReaction(reactionText(r))).toEqual(r);
    expect(parseReaction(reactionText({ ...r, emoji: [] })), 'taken back to none').toEqual({ ...r, emoji: [] });
    expect(parseReaction(reactionText({ ...r, emoji: Array.from({ length: MAX_REACTIONS + 1 }, (_, i) => String.fromCodePoint(0x1f600 + i)) }))).toBeNull();
    for (const bad of ['', 'null', '[]', '{"on":1}', JSON.stringify({ ...r, at: 1.5 }), JSON.stringify({ ...r, emoji: 'x' }), JSON.stringify({ ...r, emoji: ['👍', 7] })]) expect(parseReaction(bad), bad).toBeNull();
    expect(parseReaction(reactionText({ ...r, emoji: ['👍', 'x', '❤️'] })), 'what this browser does not know as an emoji is left out').toEqual({ ...r, emoji: ['👍', '❤️'] });
  });

  it('keeps each friend\'s newest set on a line, in whatever order the sets come', () => {
    const sets = [
      { from: anna, emoji: ['👍'], at: 100 },
      { from: ben, emoji: ['👍'], at: 110 },
      { from: anna, emoji: ['👍', '😂'], at: 120 },
      { from: anna, emoji: ['😂'], at: 130 },
    ];
    const inOrder = shown(keep(sets));
    expect(inOrder).toEqual([['👍', 'Ben', false], ['😂', 'Anna', true]]);
    // A sync brings an older one after a newer one came live: it changes nothing.
    expect(shown(keep([...sets].reverse()))).toEqual(inOrder);
    expect(shown(keep([sets[0]!, sets[3]!, sets[2]!, sets[1]!]))).toEqual(inOrder);
    // Taken back to none, and kept so: an older set coming late does not bring it back.
    const back = keep([...sets, { from: anna, emoji: [], at: 140 }, { from: anna, emoji: ['👍'], at: 100 }]);
    expect(shown(back)).toEqual([['👍', 'Ben', false]]);
    expect(back.find((r) => r.from === anna)?.emoji).toEqual([]);
  });

  it('keeps a chip where it was first put while friends add theirs; who put it there, longest there first', () => {
    const held = keep([
      { from: anna, emoji: ['👍'], at: 100 },
      { from: ben, emoji: ['🎉'], at: 110 },
      { from: cleo, emoji: ['🎉', '👍'], at: 120 },
      // Anna adds one: her 👍 keeps its place before Ben's 🎉.
      { from: anna, emoji: ['👍', '❤️'], at: 130 },
    ]);
    expect(shown(held)).toEqual([['👍', 'Anna Cleo', true], ['🎉', 'Ben Cleo', false], ['❤️', 'Anna', true]]);
    expect(shown(held, ben.publicKey)).toEqual([['👍', 'Anna Cleo', false], ['🎉', 'Ben Cleo', true], ['❤️', 'Anna', false]]);
    expect(chipsOf(held, anna.publicKey).get(other), 'a line nobody reacted to').toBeUndefined();
  });

  // Review of the reactions: by when each friend's clock said they put an emoji there, a friend whose clock is behind
  // moved a chip before the others in every browser.
  it('orders the chips by when the Room took them, one clock for every friend', () => {
    const held = keep([
      { from: anna, emoji: ['👍'], at: 100_000, kept: 100_000 },
      { from: cleo, emoji: ['🎉'], at: 110_000, kept: 110_000 },
      // Ben's clock is a minute behind.
      { from: ben, emoji: ['🎉'], at: 60_000, kept: 120_000 },
    ]);
    expect(shown(held)).toEqual([['👍', 'Anna', true], ['🎉', 'Cleo Ben', false]]);
  });

  it('picks the same of two sets made in one millisecond in every browser', () => {
    const a = { from: anna, emoji: ['👍'], at: 100 };
    const b = { from: anna, emoji: ['😂'], at: 100 };
    expect(shown(keep([a, b]))).toEqual(shown(keep([b, a])));
  });

  it('toggles one emoji at a tap, and holds no more than MAX_REACTIONS', () => {
    expect(toggled([], '👍')).toEqual(['👍']);
    expect(toggled(['👍', '😂'], '👍')).toEqual(['😂']);
    expect(toggled(['😂'], '👍')).toEqual(['😂', '👍']);
    const full = Array.from({ length: MAX_REACTIONS }, (_, i) => String.fromCodePoint(0x1f600 + i));
    expect(toggled(full, '👍')).toEqual(full);
    expect(toggled(full, full[3]!)).toHaveLength(MAX_REACTIONS - 1);
  });

  it('shows the quick emoji in the bar, then my two most recent others', () => {
    expect(reactionBar([])).toEqual(QUICK_REACTIONS);
    expect(reactionBar(['👍', '🎉', '😂', '🙏', '👀'])).toEqual([...QUICK_REACTIONS, '🎉', '🙏']);
    let recent: string[] = [];
    for (const e of ['🎉', '🙏', '🎉', '👀']) recent = rememberedReaction(recent, e);
    expect(recent).toEqual(['👀', '🎉', '🙏']);
    expect(parseRecentReactions(JSON.stringify(recent))).toEqual(recent);
    for (const bad of [null, '', 'nope', '{}', '[1,"x"]']) expect(parseRecentReactions(bad), String(bad)).toEqual([]);
  });

  it('reads back what it kept, and drops what is not one friend\'s reaction to one line', () => {
    const held = keep([{ from: anna, emoji: ['👍', '🎉'], at: 100 }, { from: ben, emoji: [], at: 110 }]);
    expect(parseStoredReactions(JSON.parse(JSON.stringify(held)))).toEqual(held);
    const good = held[0]!;
    for (const bad of [{ ...good, on: 'nope' }, { ...good, from: { publicKey: 'x' } }, { ...good, emoji: [['👍']] }, { ...good, emoji: [['👍', 1], ['👍', 2]] }, { ...good, at: '1' }, null, 7]) {
      expect(parseStoredReactions([bad, good])).toEqual([good]);
    }
    expect(parseStoredReactions(undefined)).toEqual([]);
  });
});
