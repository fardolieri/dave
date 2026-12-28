import { afterEach, expect, it, vi } from 'vitest';

// client/storage.ts on a full disk: the browser takes the request and aborts the transaction as it is written, with no
// error of the request's own. Whoever waits has to hear of it, or everything queued behind waits for good.

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('a write or delete whose transaction is aborted as it is written fails, and does not hang', async () => {
  const full = new Error('QuotaExceededError');
  const db = {
    objectStoreNames: { contains: () => true },
    transaction: () => {
      const tx = { error: full, onabort: undefined as (() => void) | undefined, objectStore: () => ({ put: () => ({}), delete: () => ({}) }) };
      setTimeout(() => tx.onabort?.(), 0);
      return tx;
    },
  };
  vi.stubGlobal('indexedDB', { open: () => { const req = { result: db, onsuccess: undefined as (() => void) | undefined }; setTimeout(() => req.onsuccess?.(), 0); return req; } });
  const { idbSet, idbDelete } = (await import('../src/client/storage' as string)) as { idbSet: (k: string, v: unknown) => Promise<void>; idbDelete: (k: string) => Promise<void> };
  const hung = () => new Promise((_, reject) => setTimeout(reject, 1_000, new Error('still waiting')));
  await expect(Promise.race([idbSet('history:r', []), hung()])).rejects.toBe(full);
  await expect(Promise.race([idbDelete('history:r'), hung()])).rejects.toBe(full);
});
