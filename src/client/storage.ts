// Per-browser persistence. The identity keypair must live in IndexedDB because a
// non-extractable CryptoKey can only be stored by structured clone. Everything
// else is small strings in localStorage. Every key is listed, with its parser, in
// core/storedstate.ts: a key missing there does not typecheck here, and every read
// of a parsed key goes through the parser listed there.
import { GONE, IDB, LOCAL, type IdbKey, type LocalKey } from '../core/storedstate';

export type { IdbKey, LocalKey };
/** What a read of a localStorage key gives: the return type of its parser in the registry. */
export type LocalValue<K extends LocalKey> = ReturnType<(typeof LOCAL)[K]['parse']>;

const DB = 'dave';
const STORE = 'kv';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet<T>(key: IdbKey): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSet(key: IdbKey, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

/**
 * Keeps `value` under `key` unless something is stored there already, in one transaction, and returns what is stored
 * then: two tabs that race to make the same thing end up with the same one.
 */
export async function idbKeep<T>(key: IdbKey, value: T): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    let kept: T = value;
    const req = store.get(key);
    req.onsuccess = () => {
      if (req.result === undefined) store.put(value, key);
      else kept = req.result as T;
    };
    tx.oncomplete = () => resolve(kept);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted')); // a full disk aborts at the commit
  });
}

/**
 * Changes what is stored under `key` to what `change` makes of it, in one transaction, so nothing another page or the
 * service worker writes meanwhile is lost; `undefined` deletes it. `also`: read in the same transaction, for `change` to
 * decide by. Resolves once it is on disk.
 */
export async function idbUpdate(key: IdbKey, change: (was: unknown, also: unknown) => unknown, also?: IdbKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const was = store.get(key);
    const beside = also === undefined ? null : store.get(also);
    (beside ?? was).onsuccess = () => { // the later of the two: requests of one transaction are answered in order
      const next = change(was.result, beside?.result);
      if (next === undefined) store.delete(key);
      else store.put(next, key);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

/**
 * The same for what a start says again and seldom changes: where `change` gives back what it was given, nothing is written.
 * A write holds up every read asked for after it, and a page that opens has its conversations to read.
 */
export async function idbRenew(key: IdbKey, change: (was: unknown) => unknown): Promise<void> {
  const was = await idbGet<unknown>(key);
  if (change(was) !== was) await idbUpdate(key, change);
}

export async function idbDelete(key: IdbKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

/** Whether any value kept under a key that starts with `prefix` is one `test` looks for, read one at a time. */
export async function idbSome(prefix: 'history:', test: (value: unknown) => boolean): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve(false);
      if (test(cursor.value)) return resolve(true);
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

/** The parsed IndexedDB keys; `identity` is read raw with idbGet. */
export type ParsedIdbKey = 'history' | `history:${string}`;
/** Reads an IndexedDB key through its parser in the registry. */
export async function idbRead(key: ParsedIdbKey): Promise<ReturnType<(typeof IDB)['history']['parse']>> {
  const entry = key === 'history' ? IDB.history : IDB['history:<roomId>'];
  return entry.parse(await idbGet<unknown>(key));
}

/** Deletes the keys no app reads any more (core/storedstate.ts, `GONE`), once each start: nothing is there after the first. */
export async function dropGone(): Promise<void> {
  for (const key of GONE.local) {
    try { localStorage.removeItem(`dave.${key}`); } catch { /* private mode etc. */ }
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    // Every key that starts with the prefix: what follows it (a friend's key, base64url) sorts below \uffff.
    for (const prefix of GONE.idbPrefixes) tx.objectStore(STORE).delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

function getRaw(key: LocalKey): string | null {
  try { return localStorage.getItem(`dave.${key}`); } catch { return null; }
}

export const local = {
  has: (key: LocalKey): boolean => getRaw(key) !== null,
  /** Reads a key through its parser in the registry (core/storedstate.ts). */
  read: <K extends LocalKey>(key: K): LocalValue<K> => (LOCAL[key].parse as (raw: string | null) => unknown)(getRaw(key)) as LocalValue<K>,
  set: (key: LocalKey, value: string): void => {
    try { localStorage.setItem(`dave.${key}`, value); } catch { /* private mode etc. */ }
  },
  remove: (key: LocalKey): void => {
    try { localStorage.removeItem(`dave.${key}`); } catch { /* private mode etc. */ }
  },
};
