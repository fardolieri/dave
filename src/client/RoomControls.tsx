import { createSignal, createMemo, Show, onCleanup, onSettled } from 'solid-js';
import posthog from './posthog';
import { encodeQr, qrPath } from '../core/qr';
import type { GameHandle } from './game';
import { GameButtons } from './Game';
import { SharePanel, AudioPanel, type Call } from './CallPanels';
import { Icon } from './icons';

/** What the Clear dialog asks about: a room's history, or a private conversation. */
export type ClearAsk = { title: string; text: string; action: string; onConfirm: (mine: boolean) => void };

/**
 * Clearing a room's history, or deleting a conversation (ADR 0009): this browser's copy, and, ticked, everything I wrote
 * in it from the server's history too, so that nobody can fetch it from there any more. Friends' copies stay theirs.
 */
export function ClearDialog(props: { ask: ClearAsk; onClose: () => void }) {
  let dialog: HTMLDialogElement | undefined;
  const [mine, setMine] = createSignal(false);
  onSettled(() => dialog?.showModal());
  return (
    <dialog class="report clear" ref={dialog} onClose={props.onClose}>
      <h3>{props.ask.title}</h3>
      <p>{props.ask.text}</p>
      <label class="check"><input type="checkbox" checked={mine()} onChange={(e) => setMine(e.currentTarget.checked)} /> Also delete my messages from the server</label>
      <p class="hint">
        {mine()
          ? 'Everything you wrote here, files too, goes from the server: friends who were away, and new devices, can no longer get it. Friends who have it already keep it.'
          : 'The server keeps what you wrote, sealed, for friends who were away, until it drops out of its window.'}
      </p>
      <div class="row">
        <button class="on" onClick={() => { props.ask.onConfirm(mine()); dialog?.close(); }}>{props.ask.action}</button>
        <button onClick={() => dialog?.close()}>Cancel</button>
      </div>
    </dialog>
  );
}

/**
 * The controls while in a call: mute and audio settings, share and share settings, leave. `onRow`: under the call's row
 * of the phone layout, which has Hear, Mute and Leave (App.tsx, `callStrip`): the audio settings alone, on a button of
 * their own.
 */
export function CallControls(props: { call: Call; game: GameHandle; panel: 'audio' | 'share' | null; onPanel: (p: 'audio' | 'share' | null) => void; canShare: boolean; onRow: boolean; onLeave: () => void }) {
  const toggle = (p: 'audio' | 'share') => props.onPanel(props.panel === p ? null : p);
  const audio = () => { toggle('audio'); void props.call.refreshDevices(); };
  return (
    <>
      <Show when={props.onRow} fallback={
        <>
          <Show when={props.call.audioBlocked()}>
            <button class="unblock" title="The browser held back the call's sound until you click" onClick={props.call.unblockAudio}>Click to hear the call</button>
          </Show>
          <div class="row">
            <button class={{ on: props.call.muted() }} onClick={() => void props.call.setMuted(!props.call.muted())}>{props.call.muted() ? 'Unmute' : 'Mute'}</button>
            <button class={['gear', { on: props.panel === 'audio' }]} title="Audio settings" aria-label="Audio settings" onClick={audio}><Icon name="mic-settings" /></button>
          </div>
        </>
      }>
        <button class={{ on: props.panel === 'audio' }} onClick={audio}>Audio settings</button>
      </Show>
      <Show when={props.call.micProblem()}>{(p) => <div class="hint">{p()} You can listen; Unmute asks for the microphone again.</div>}</Show>
      <Show when={props.panel === 'audio'}><AudioPanel call={props.call} /></Show>
      <Show when={props.canShare} fallback={<div class="hint">Screen sharing is not available on this device</div>}>
        <div class="row">
          <button class={{ on: !!props.call.sharing() }} onClick={() => void (props.call.sharing() ? props.call.stopShare() : props.call.startShare())}>{props.call.sharing() ? 'Stop sharing' : 'Share screen'}</button>
          <button class={['gear', { on: props.panel === 'share' }]} title="Share settings" aria-label="Share settings" onClick={() => toggle('share')}><Icon name="screen-settings" /></button>
        </div>
      </Show>
      <Show when={props.panel === 'share'}><SharePanel call={props.call} /></Show>
      <GameButtons game={props.game} />
      <Show when={!props.onRow}><button class="leave" onClick={props.onLeave}>Leave</button></Show>
    </>
  );
}

/** How long the invite panel shows "Copied" before it puts itself away. */
const COPIED_MS = 500;

/**
 * The invite link of a room, ready to copy, and as a QR code for a phone in the same room to scan. The link
 * is the whole secret: whoever has it is in, so the code is as private as the screen it is on. Copied, the link
 * is on its way and the panel puts itself away, once its "Copied" has been seen; a failed copy keeps it open.
 */
export function InvitePanel(props: { link: string; name: string; onClose: () => void }) {
  let input: HTMLInputElement | undefined;
  // A copy that finishes once the panel is gone closes nothing: by then another room's panel may be the open one.
  let gone = false;
  let closing: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => { gone = true; clearTimeout(closing); });
  const [state, setState] = createSignal<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    clearTimeout(closing);
    try { await navigator.clipboard.writeText(props.link); setState('copied'); posthog.capture('invite_link_copied'); } catch { input?.select(); setState('failed'); return; }
    // Cleared again here: a second click while the first copy was still on its way would leave a timer nothing clears.
    if (!gone) { clearTimeout(closing); closing = setTimeout(() => props.onClose(), COPIED_MS); }
  };
  const qr = createMemo(() => encodeQr(props.link));
  return (
    <div class="panel invite">
      <p class="hint">Anyone with this link can enter {props.name}. Send it to friends only.</p>
      <Show when={qr()}>{(code) => (
        <svg class="qr" viewBox={`0 0 ${code().size + 8} ${code().size + 8}`} shape-rendering="crispEdges" role="img" aria-label={`QR code of the invite link to ${props.name}`}>
          <path d={qrPath(code())} />
        </svg>
      )}</Show>
      <input ref={input} readonly value={props.link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
      <button class="on" onClick={() => void copy()}>{state() === 'copied' ? 'Copied' : 'Copy link'}</button>
      <button onClick={() => props.onClose()}>Done</button>
      <Show when={state() === 'failed'}><div class="warn">Could not access the clipboard. The link is selected above: copy it yourself.</div></Show>
    </div>
  );
}
