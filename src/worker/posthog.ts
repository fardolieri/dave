/**
 * PostHog behind our own origin. Tracker blockers drop every request to posthog.com, even in a browser whose friend said
 * yes to helping find bugs (ticket 32): so the client sends to `/diag/…` here, and this passes it on. Only what the
 * opted-in SDK or a problem report sends ever comes through; the friend's yes or no is still the client's to keep.
 *
 * The SDK, given a host of its own, asks it for everything: events and recordings, and also its lazy-loaded scripts
 * (`/static/…`, the session recorder among them) and the project's remote config (`/array/…`), which PostHog serves
 * from a separate assets host.
 *
 * Tracker blockers also match PostHog's own paths on any site, ours too. The remote config moves the SDK's events to
 * `/i/v0/e/`, which EasyPrivacy blocks everywhere (uBlock Origin, Brave, Vanadium): it is passed on with `/e/` there,
 * which PostHog takes the same and no list blocks, as the SDK sends to before the config has loaded. (Its session
 * recorder, blocked by name, is part of the app's own bundle instead: client/posthog.ts.)
 */
export const PREFIX = '/diag';

/** The remote config, as a script (`config.js`) or JSON (`config`). */
const REMOTE_CONFIG = /^\/array\/[^/]+\/config(\.js)?$/;

/** Where a request to `/diag/<path>` goes, or null for a path outside the prefix. `host` is the project's ingest host. */
export function upstream(url: URL, host: string): string | null {
  if (!url.pathname.startsWith(`${PREFIX}/`)) return null;
  const path = url.pathname.slice(PREFIX.length);
  const assets = /^\/(static|array)\//.test(path);
  // https://eu.i.posthog.com serves its assets from https://eu-assets.i.posthog.com.
  const base = assets ? host.replace(/^https:\/\/([a-z]+)\.i\.posthog\.com$/, 'https://$1-assets.i.posthog.com') : host;
  return `${base}${path}${url.search}`;
}

export async function forward(request: Request, env: Env): Promise<Response> {
  const host = env.POSTHOG_HOST;
  const target = host ? upstream(new URL(request.url), host) : null;
  if (!target) return new Response('not found', { status: 404 });
  const headers = new Headers(request.headers);
  headers.delete('cookie'); // ours, not PostHog's
  // PostHog places an event by the sender's address, as it did when the browser sent it directly.
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) headers.set('x-forwarded-for', ip);
  const response = await fetch(target, { method: request.method, headers, body: request.body, redirect: 'manual' });
  if (!response.ok || !REMOTE_CONFIG.test(new URL(target).pathname)) return response;
  const text = (await response.text()).replaceAll('"/i/v0/e/"', '"/e/"');
  // Its own caching kept; its length and encoding are the runtime's to set again for the changed body.
  const out = new Headers(response.headers);
  out.delete('content-length');
  out.delete('content-encoding');
  return new Response(text, { status: response.status, headers: out });
}
