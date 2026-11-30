import { createSignal, Switch, Match, Show } from 'solid-js';
import dino from './dino.svg';
import posthog, { telemetryOn, type Consent } from './posthog';
import { parseInviteText, withoutBreaks, type InviteLink } from '../core/rooms';
import type { ServerStatus } from './room';
import { normaliseName } from '../core/protocol';
import { applyUpdate, downloadProgress, noteOffered } from './update';

/**
 * A newer version is installed and waiting (ticket 33). Over every screen of the tab that runs the app, with no way to
 * close it but the reload: a nag on purpose. A tab behind another (ticket 25) is not asked until it takes over.
 */
export function UpdateBar() {
  noteOffered();
  return (
    <div class="update" role="status">
      <span>A new version of dave is ready.</span>
      <button onClick={applyUpdate}>Reload</button>
    </div>
  );
}

/**
 * A new version downloading (ticket 36): a thin line over the top edge of the page, so nothing moves, and nothing to
 * click. One found as the app opened reloads the page once it is in; one found later ends in the update bar.
 */
export function UpdateLine() {
  const percent = () => { const d = downloadProgress(); return d && d.total > 0 ? Math.round((d.done / d.total) * 100) : 0; };
  return (
    <div class="update-line" role="progressbar" aria-label="Downloading the new version of dave" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent()}>
      <div style={{ width: `${Math.max(percent(), 3)}%` }} />
    </div>
  );
}

export function Notice(props: { title: string; children: any }) {
  return (
    <main class="notice">
      <h1>dave</h1>
      <h2>{props.title}</h2>
      <p>{props.children}</p>
    </main>
  );
}

export function NameForm(props: { onSubmit: (name: string) => void }) {
  const [draft, setDraft] = createSignal('');
  const valid = () => normaliseName(draft()) !== null;
  return (
    <main class="notice">
      <h1>dave</h1>
      <form onSubmit={(e) => { e.preventDefault(); const n = normaliseName(draft()); if (n) { posthog.capture('name_set'); props.onSubmit(n); } }}>
        <p>What should your friends call you?</p>
        <input value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} maxlength={32} autofocus placeholder="Your name" />
        <button disabled={!valid()}>Continue</button>
        <p class="dim">Names are not unique. Friends tell you apart by this browser's key, and each of them can call you something else on their side.</p>
      </form>
    </main>
  );
}

/**
 * An invite link typed or pasted in, for a browser the link itself cannot reach. Accepts the whole URL or
 * just its fragment. The Paste button reads the clipboard directly (iOS asks once); the field is the fallback.
 */
export function JoinLinkForm(props: { onJoin: (link: InviteLink) => void; onCancel?: () => void; autofocus?: boolean }) {
  const [draft, setDraft] = createSignal('');
  const [note, setNote] = createSignal<string | null>(null);
  const parsed = () => parseInviteText(draft());
  const canReadClipboard = typeof navigator.clipboard?.readText === 'function';
  const join = (link: InviteLink) => { setDraft(''); setNote(null); props.onJoin(link); };
  const submit = (e: Event) => { e.preventDefault(); const link = parsed(); if (link) join(link); };
  const paste = async () => {
    let text: string;
    try { text = await navigator.clipboard.readText(); } catch { setNote('Could not read the clipboard. Paste the link into the field instead.'); return; }
    const link = parseInviteText(text);
    if (link) join(link);
    else { setDraft(withoutBreaks(text)); setNote('The clipboard does not hold an invite link.'); }
  };
  return (
    <form class="joinlink" onSubmit={submit}>
      <input value={draft()} onInput={(e) => { setDraft(e.currentTarget.value); setNote(null); }} autofocus={props.autofocus} placeholder="Invite link" aria-label="Invite link" autocomplete="off" autocapitalize="off" spellcheck={false} />
      <div class="row">
        <button class="on" disabled={parsed() === null}>Join</button>
        <Show when={canReadClipboard}><button type="button" title="Read the link from the clipboard" onClick={() => void paste()}>Paste</button></Show>
        <Show when={props.onCancel}><button type="button" onClick={props.onCancel}>Cancel</button></Show>
      </div>
      <Show when={note()}><div class="warn">{note()}</div></Show>
    </form>
  );
}

export function Banner(props: { status: ServerStatus; onTakeOver: () => void }) {
  return (
    <Switch>
      <Match when={props.status.kind === 'elsewhere'}><div class="banner banner-warn">This room is open in another tab or window of this browser. <button class="link" onClick={props.onTakeOver}>Use it here instead</button></div></Match>
      <Match when={props.status.kind === 'connecting'}><div class="banner banner-warn">Connecting…</div></Match>
      <Match when={props.status.kind === 'reconnecting'}><div class="banner banner-warn">Reconnecting to server… voice and shares continue, texts go out once it is back</div></Match>
      <Match when={props.status.kind === 'unavailable' && props.status.usedUp !== undefined && props.status}>{(s) => <div class="banner banner-bad">Today's server time is used up: the rooms are back at {new Date(s().usedUp!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}. Voice and shares under way continue, texts wait.</div>}</Match>
      <Match when={props.status.kind === 'unavailable'}><div class="banner banner-bad">Server unavailable, retrying. Voice and shares continue, texts wait.</div></Match>
      <Match when={props.status.kind === 'refused' && props.status}>{(s) => <div class="banner banner-bad">Refused: {s().reason}. Ask for a fresh invite link.</div>}</Match>
    </Switch>
  );
}

/**
 * The question (ticket 32), asked by the dave mascot peeking in from the corner, after Josh Comeau's blog: once on its
 * own, then again whenever the sidebar's button is clicked. Until it is answered, and after a no, nothing goes to PostHog.
 */
export function TelemetryNotice(props: { onAnswer: (c: Consent) => void }) {
  return (
    <section class="consent" aria-label="Help find bugs">
      <div class="bubble">
        <p class="hello">Hi friend! Hope I didn't startle you. Want to help me find bugs?</p>
        <p>
          If you say yes, this browser sends usage events, errors, connection problems and a screen recording with every text and input blanked out
          to PostHog, an analytics service with servers in the EU. Never your messages or names.
        </p>
        <p class="dim">
          {telemetryOn() ? 'You are helping right now, thank you! Maybe later stops it.' : 'Nothing is sent unless you say yes.'} You can change your mind any time at the bottom of the sidebar.
        </p>
        <div class="row">
          {/* type=button: the notice sits inside the composer's form, and must not send the draft */}
          <button type="button" class="link" onClick={() => props.onAnswer('on')}>Sure!</button>
          <button type="button" class="link" onClick={() => props.onAnswer('off')}>Maybe later</button>
        </div>
      </div>
      <div class="peek"><img class="dino" src={dino} alt="" /></div>
    </section>
  );
}
