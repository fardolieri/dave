// Which news of the free plan ends the run red, and so mails the owner: the real quota-watch.mjs, with Cloudflare and
// GitHub stood in for (its one way out, fetch, is replaced before it starts): node --test scripts/quota-watch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FREE_PLAN, LIVE_NAMESPACES, SIDE_SHARES } from '../src/core/relayusage.ts';

// TODAY in an issue's title is the day the script asked Cloudflare about.
// A call that `hangs` is answered by the script's own patience, a hundred times shorter here, or by the job's end: exit 99.
const standIn = `
  const { answer, issues, fails, hangs } = JSON.parse(process.env.STAND_IN);
  const { timeout } = AbortSignal;
  AbortSignal.timeout = (ms) => timeout.call(AbortSignal, ms / 100);
  let day;
  globalThis.fetch = async (url, { method = 'GET', body = '', signal } = {}) => {
    if (url === 'https://api.cloudflare.com/client/v4/graphql') { day = JSON.parse(body).variables.day; return Response.json(answer); }
    const call = method + ' ' + url.replace('https://api.github.com/repos/stand/in', '') + ' ' + body;
    if (method !== 'GET') console.error(call);
    if (hangs && new RegExp(hangs).test(call)) {
      setTimeout(() => process.exit(99), 10_000);
      return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));
    }
    if (fails && new RegExp(fails).test(call)) return new Response('down', { status: 502 });
    return Response.json(method === 'GET' ? issues.map((i) => ({ ...i, title: i.title.replace('TODAY', day) })) : { number: 99 });
  };`;

/** A run with `live` and `previews` of their shares used: its exit code, and what it wrote to GitHub, the label left out. */
function watch(live, previews, { issues = [], fails, hangs } = {}) {
  const used = (share, side, namespaceId) => ({ sum: { requests: share * FREE_PLAN.objectRequests * SIDE_SHARES[side] }, dimensions: { type: 'http', namespaceId } });
  const answer = { data: { viewer: { accounts: [{ objects: [used(live, 'live', LIVE_NAMESPACES[0]), used(previews, 'preview', 'f'.repeat(32))], workers: [], liveWorkers: [], periodic: [], stored: [] }] } } };
  const env = { PATH: process.env.PATH, CLOUDFLARE_ACCOUNT_ID: 'acct', RELAY_USAGE_API_TOKEN: 'tok', GH_TOKEN: 'tok', GITHUB_REPOSITORY: 'stand/in', STAND_IN: JSON.stringify({ answer, issues, fails, hangs }) };
  const run = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(standIn)}`, fileURLToPath(new URL('quota-watch.mjs', import.meta.url))], { env, encoding: 'utf8' });
  const wrote = run.stderr.split('\n').filter((l) => /^(POST|PATCH) (?!\/labels)/.test(l)).map((l) => {
    const [, call, body] = /^(\S+ \S+) (.*)$/.exec(l);
    const { title, state } = JSON.parse(body);
    return [call, title ? title.replace(/^.*told at (\d+ %) \(([^,]+),.*$/, '$2 $1') : state].filter(Boolean).join(': ');
  });
  return { status: run.status, wrote, said: run.stdout };
}
const issue = (number, step, who, day = 'TODAY') => ({ number, state: 'open', title: `Free plan ${day}: told at ${step} % (${who}, Requests to Durable Objects)` });
const [RED, GREEN] = [1, 0];

test("the previews' news is an issue, a comment at the higher step, and never a red run", () => {
  const first = watch(0.1, 0.75);
  assert.deepEqual([first.status, first.wrote], [GREEN, ['POST /issues: the previews 70 %']]);
  const higher = watch(0.1, 0.95, { issues: [issue(7, 70, 'the previews')] });
  assert.deepEqual([higher.status, higher.wrote], [GREEN, ['PATCH /issues/7: the previews 90 %', 'POST /issues/7/comments']]);
});

test("the live site's news is an issue, a comment at the higher step, and a red run at both", () => {
  const first = watch(0.75, 0.1);
  assert.deepEqual([first.status, first.wrote], [RED, ['POST /issues: the live site 70 %']]);
  const higher = watch(0.95, 0.1, { issues: [issue(8, 70, 'the live site')] });
  assert.deepEqual([higher.status, higher.wrote], [RED, ['PATCH /issues/8: the live site 90 %', 'POST /issues/8/comments']]);
});

test("the live site's news is red with the previews' beside it, new or told before", () => {
  const both = watch(0.75, 0.75);
  assert.deepEqual([both.status, both.wrote], [RED, ['POST /issues: the live site 70 %', 'POST /issues: the previews 70 %']]);
  const later = watch(0.75, 0.95, { issues: [issue(7, 90, 'the previews')] });
  assert.deepEqual([later.status, later.wrote], [RED, ['POST /issues: the live site 70 %']]);
});

test('what was told already is not told again, and the issue of a day gone by is closed', () => {
  const told = watch(0.75, 0.95, { issues: [issue(8, 70, 'the live site'), issue(7, 90, 'the previews'), issue(6, 90, 'the previews', '2026-12-29')] });
  assert.deepEqual([told.status, told.wrote], [GREEN, ['PATCH /issues/6: closed']]);
});

test('a call to GitHub that fails halfway keeps neither side from being told, and is red for the live site only', () => {
  const both = ['POST /issues: the live site 70 %', 'POST /issues: the previews 70 %'];
  const previews = watch(0.75, 0.75, { fails: '^POST /issues .*\\(the previews,' });
  assert.deepEqual([previews.status, previews.wrote], [RED, both]);
  const live = watch(0.75, 0.75, { fails: '^POST /issues .*\\(the live site,' });
  assert.deepEqual([live.status, live.wrote], [RED, both]);
  const comment = watch(0.95, 0.1, { issues: [issue(8, 70, 'the live site')], fails: '/comments' });
  assert.equal(comment.status, RED);
  const alone = watch(0.1, 0.75, { fails: '^POST /issues' });
  assert.equal(alone.status, GREEN);
  assert.match(alone.said, /^::warning::quota watch: the previews at 70 %, and GitHub did not take all of it \(Error: POST \/issues: 502 down\)$/m);
});

test("a call to GitHub that hangs once the live site's issue is written does not keep the run from ending red", () => {
  const previews = watch(0.75, 0.75, { hangs: '^POST /issues .*\\(the previews,' });
  assert.deepEqual([previews.status, previews.wrote], [RED, ['POST /issues: the live site 70 %', 'POST /issues: the previews 70 %']]);
  const comment = watch(0.95, 0.1, { issues: [issue(8, 70, 'the live site')], hangs: '/comments' });
  assert.equal(comment.status, RED);
});
