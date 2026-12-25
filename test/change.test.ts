import { describe, expect, it } from 'vitest';
import { changeRetryMs, changeText, changedLines, mergeChange, parseChange, parseStoredChanges, parseUnsentChanges, type StoredChange } from '../src/core/change';
import { MAX_TEXT_LENGTH } from '../src/core/protocol';

// Edits and deletes (ADR 0016): the newest change of a line is all there is to know of it, and a delete is the last.

const writer = `B${'w'.repeat(86)}`;
const on = '0a1b2c3d4e5f60718293a4b5';
const line = `${writer}:${on}`;
const change = (text: string | null, at: number): StoredChange => ({ on: line, text, at, kept: at + 50 });
/** What a browser keeps of a line after these changes of it, in this order. */
const after = (...changes: StoredChange[]): StoredChange | undefined => changes.reduce<StoredChange | undefined>((held, c) => mergeChange(held, c) ?? held, undefined);

describe('changes of a line (ADR 0016)', () => {
  it('takes only what the app would send: a line, a text it could say or none, a time', () => {
    const c = { on, text: 'hi\nthere 🎉', at: 5 };
    expect(parseChange(changeText(c))).toEqual(c);
    expect(parseChange(changeText({ ...c, text: null })), 'deleted').toEqual({ ...c, text: null });
    expect(parseChange(changeText({ ...c, text: '\u0001'.repeat(MAX_TEXT_LENGTH) })), 'the longest text, each letter written as six').toMatchObject({ on });
    for (const bad of [{ ...c, on: 'a b' }, { ...c, on: undefined }, { ...c, text: ' \n' }, { ...c, text: 'x'.repeat(MAX_TEXT_LENGTH + 1) }, { ...c, text: undefined }, { ...c, text: 7 }, { ...c, at: -1 }, { ...c, at: 1.5 }, null, 7, []]) {
      expect(parseChange(JSON.stringify(bad)), JSON.stringify(bad)).toBeNull();
    }
    expect(parseChange('nope')).toBeNull();
    expect(parseChange(JSON.stringify({ ...c, more: 'x'.repeat(20_000) }))).toBeNull();
  });

  it('keeps the newest edit, in whatever order they come, and a delete whatever comes', () => {
    const [first, second, gone] = [change('one', 10), change('two', 20), change(null, 15)];
    expect(after(first, second)).toEqual(second);
    expect(after(second, first)).toEqual(second);
    for (const order of [[first, second, gone], [gone, first, second], [second, gone, first]]) expect(after(...order), 'a delete by a clock set back since').toEqual(gone);
    expect(mergeChange(second, { ...second, kept: 999 }), 'the same one again is no news').toBeNull();
    expect(after(change('b', 10), change('a', 10)), 'two in one moment: the same in every browser').toEqual(after(change('a', 10), change('b', 10)));
  });

  it('lays changes over lines: a text says what it was changed to, a file only goes, and nothing changed is the same list', () => {
    const lines = [{ key: 'a', text: 'one' }, { key: 'b', text: 'cat.jpg', file: {} }, { key: 'c', text: 'three' }];
    const over = (changes: Array<[string, string | null]>) => changedLines(lines, (l) => l.key, new Map(changes.map(([k, text]) => [k, { ...change(text, 1), on: k }])));
    expect(over([['a', 'uno'], ['c', null]])).toEqual([{ key: 'a', text: 'uno' }, lines[1]]);
    expect(over([['b', 'a file says nothing']])).toBe(lines);
    expect(over([['b', null]])).toEqual([lines[0], lines[2]]);
    expect(over([['a', 'one'], ['elsewhere', null]])).toBe(lines);
  });

  it('reads back what it kept and what waits, and drops the rest', () => {
    const kept = [change('one', 10), { ...change(null, 20), on: `${writer}:other` }];
    expect(parseStoredChanges(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    for (const bad of [{ ...kept[0], on }, { ...kept[0], text: '' }, { ...kept[0], at: '1' }, { ...kept[0], kept: undefined }, null, 7]) expect(parseStoredChanges([bad, kept[1]])).toEqual([kept[1]]);
    expect(parseStoredChanges(undefined)).toEqual([]);
    const waits = { roomA: [{ id: 'c1', on, text: 'one', at: 10 }, { id: 'c2', on: 'other', text: null, at: 20, hash: 'h' }] };
    expect(parseUnsentChanges(JSON.stringify(waits))).toEqual(waits);
    expect(parseUnsentChanges(JSON.stringify({ roomA: [{ ...waits.roomA[0], id: '' }, waits.roomA[1]], roomB: 'nope', roomC: [7] }))).toEqual({ roomA: [waits.roomA[1]] });
    for (const bad of [null, '', 'nope', '[]', '7']) expect(parseUnsentChanges(bad), String(bad)).toEqual({});
  });

  it('asks a server that did not take one again soon, then once an hour', () => {
    expect([0, 1, 2, 3, 50].map(changeRetryMs)).toEqual([5_000, 60_000, 600_000, 3600_000, 3600_000]);
  });
});
