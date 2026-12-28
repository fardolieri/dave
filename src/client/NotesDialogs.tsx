import { For, Show, createSignal, onSettled } from 'solid-js';
import { PUSH_PREVIEWS, noteOf, type PushPreview } from '../core/push';
import type { Pushes } from './push';

/** What a notification says, for who hears the choices instead of seeing them. */
const PREVIEWS: Record<PushPreview, string> = { full: 'Sender and message', sender: 'Sender only', private: 'Hide sender and message' };

/**
 * How much a notification says, shown, not told: a phone for each choice, with what would be on it had this friend just
 * written. A choice that could not be written is as before, and shown so.
 */
function NoteLooks(props: { pushes: Pushes; name: string; onChoice: (saved: Promise<boolean>) => void }) {
  let choices: HTMLFieldSetElement | undefined;
  const choose = async (p: PushPreview) => {
    const saved = props.pushes.setPreview(p);
    props.onChoice(saved);
    await saved;
    for (const i of choices?.querySelectorAll('input') ?? []) i.checked = i.value === props.pushes.preview();
  };
  return (
    <fieldset class="note-looks ph-no-capture" ref={choices} aria-label="What they show">
      <For each={PUSH_PREVIEWS}>{(p) => {
        const note = () => noteOf({ preview: p, friend: props.name, unread: [{ text: 'Pizza tonight?' }], missing: false });
        return (
          <label>
            <input type="radio" name="push-preview" value={p} aria-label={PREVIEWS[p]} checked={props.pushes.preview() === p} onChange={() => void choose(p)} />
            <span class="note-phone" aria-hidden="true"><span class="note-card"><img src="/favicon.svg" alt="" /><b>{note().title}</b><span>{note().body}</span></span></span>
          </label>
        );
      }}</For>
    </fieldset>
  );
}

const Unsaved = () => <p class="warn">Couldn't save that. Try again.</p>;

/**
 * Asked once, as I open a private conversation (ADR 0017), and what a notification may say with it, before the first one
 * is on a lock screen. Escape is "Not now". The browser's own question comes with the click on Enable, which it wants to
 * see before it asks.
 */
export function NotesAsk(props: { pushes: Pushes; name: string; onClose: () => void }) {
  let dialog: HTMLDialogElement | undefined;
  let answered = false;
  const [unsaved, setUnsaved] = createSignal(false);
  /** Enable waits for the choice to be written: refused once the dialog is gone, it would let notifications say more than I chose, without a word. */
  const [writing, setWriting] = createSignal(false);
  let last: Promise<boolean> | null = null;
  const choice = async (saved: Promise<boolean>) => {
    last = saved;
    setWriting(true);
    const ok = await saved;
    if (last === saved) { setWriting(false); setUnsaved(!ok); }
  };
  onSettled(() => dialog?.showModal());
  return (
    <dialog class="report notes" ref={dialog} onClose={() => { if (!answered) props.pushes.notNow(); props.onClose(); }}>
      <h3>Notifications</h3>
      <p>Get notified when a friend writes you, even with Dave closed?</p>
      <NoteLooks pushes={props.pushes} name={props.name} onChoice={(saved) => void choice(saved)} />
      <Show when={unsaved()}><Unsaved /></Show>
      <div class="row">
        <button class="on" disabled={writing()} onClick={() => { answered = true; void props.pushes.enable(); dialog?.close(); }}>Enable</button>
        <button onClick={() => dialog?.close()}>Not now</button>
      </div>
    </dialog>
  );
}

/** The same later, from the bell of a conversation: on or off, how much a notification says, and none from this friend. */
export function NotesSettings(props: { pushes: Pushes; friend: string; name: string; onClose: () => void }) {
  let dialog: HTMLDialogElement | undefined;
  onSettled(() => dialog?.showModal());
  /** The last choice could not be written: it is as before, and shown so; off is off till dave is opened anew. */
  const [unsaved, setUnsaved] = createSignal(false);
  /** The browser's question can be closed without an answer: the box then shows what is so, not what was clicked. */
  const turn = async (box: HTMLInputElement) => {
    if (box.checked) await props.pushes.enable();
    else setUnsaved(!(await props.pushes.disable()));
    box.checked = on();
  };
  const notMuted = (friend: string) => !props.pushes.muted().includes(friend);
  const mute = async (box: HTMLInputElement) => {
    const friend = props.friend; // the dialog may be closed by the time it is written
    setUnsaved(!(await props.pushes.setMuted(friend, !box.checked)));
    box.checked = notMuted(friend);
  };
  const state = () => props.pushes.state();
  const on = () => ['on', 'starting', 'failed'].includes(state());
  return (
    <dialog class="report notes" ref={dialog} onClose={props.onClose}>
      <h3>Notifications</h3>
      <label class="check"><input type="checkbox" checked={on()} disabled={state() === 'blocked' || state() === 'starting'} onChange={(e) => void turn(e.currentTarget)} /> Direct messages</label>
      <Show when={state() === 'blocked'}><p class="warn">Blocked by your browser. Allow notifications for this site in its settings.</p></Show>
      <Show when={state() === 'failed'}><p class="warn">That didn't work. <button class="link" onClick={() => void props.pushes.enable()}>Try again</button></p></Show>
      <Show when={on()}>
        <NoteLooks pushes={props.pushes} name={props.name} onChoice={(saved) => void saved.then((ok) => setUnsaved(!ok))} />
        <label class="check ph-no-capture"><input type="checkbox" checked={notMuted(props.friend)} onChange={(e) => void mute(e.currentTarget)} /> From {props.name}</label>
      </Show>
      <Show when={unsaved()}><Unsaved /></Show>
      <div class="row"><button onClick={() => dialog?.close()}>Close</button></div>
    </dialog>
  );
}
