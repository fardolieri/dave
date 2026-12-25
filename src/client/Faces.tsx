import { createMemo, createSignal, For, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { faceOf } from './faceflight';
import { sameItems } from './same';
import { sidebarMenu, type Label } from './Sidebar';

/**
 * A person as a face in a line of them: under Online, or on the line of the room whose call they are in, with a green
 * ring. A click opens our private conversation, on mine my own page. Its name is its label, and its tooltip says the rest
 * (`state`: muted, sharing …). `lost`: the server lost them, and only texts from them not read are there to open.
 */
export function Face(props: {
  who: string; label: Label; isMe: boolean; state?: string[]; inCall?: boolean; speaking?: boolean; lost?: boolean; pending?: boolean; arrive?: boolean; conn?: string;
  unread?: number; onOpen: () => void;
}) {
  // The second click of a double click does nothing: on a room's name, the first opens it at the top, another room's faces
  // can be under the pointer by then, and a conversation opened acknowledges a new key.
  const name = () => `${props.label.shown}${props.isMe ? ' (you)' : ''}`;
  const title = () => (props.pending ? 'Connecting…' : [name(), ...props.state ?? [], ...(props.label.known || props.isMe || props.lost ? [] : ['new key']), ...(props.unread ? [`${props.unread} new private message${props.unread === 1 ? '' : 's'}`] : [])].join(', '));
  return (
    <li ref={(el) => faceOf(el, untrack(() => props.who))} class={['face', { 'in-call': !!props.inCall, lost: !!props.lost, pending: !!props.pending, arrive: !!props.arrive }]} data-me={props.isMe ? '' : undefined} data-conn={props.conn}>
      <button class={['avatar', { pic: !!props.label.picture, speaking: !!props.speaking }]} aria-label={name()} title={title()}
        onClick={(e) => { if (e.detail < 2 && (props.unread || !props.lost)) props.onOpen(); }}>{props.label.picture ?? props.label.shown[0]}</button>
      <Show when={!props.label.known && !props.isMe}><b class="newdot" title="new" /></Show>
      {/* Beside the button, whose font is the emoji's with a picture; its label says all of it, and a key does the same */}
      <Show when={props.unread}><b class="unread" aria-hidden="true" title="New private messages" onClick={(e) => { if (e.detail < 2) props.onOpen(); }}>{props.unread}</b></Show>
    </li>
  );
}

/** Numbers the lines, for the ids their buttons point at. */
let lines = 0;
/** The list behind +3 is this wide, at most. */
const LIST_W = 240;
/** A face without a measure of its own yet. */
const FACE_PX = 28;

/**
 * People on one line of faces, which keeps its height whoever comes and goes, so nothing below it moves. As many as fit
 * (`max`, or measured), the rest behind a +3 that lists everybody by name (`rows`, given what puts the list away). Out of
 * PostHog's recordings and autocapture: whom I look up is mine.
 */
export function FaceLine(props: { class: string; label: string; keys: string[]; max?: number; empty?: JSX.Element; face: (key: string) => JSX.Element; rows: (close: () => void) => JSX.Element }) {
  const id = `faces-${++lines}`;
  const [fits, setFits] = createSignal(Infinity);
  const [listed, setListed] = createSignal(false);
  const shown = createMemo<string[]>(() => {
    const n = props.max ?? fits();
    return props.keys.length <= n ? props.keys : props.keys.slice(0, Math.max(1, n - 1));
  }, { equals: sameItems });
  const over = () => props.keys.length - shown().length;
  const list = sidebarMenu({ width: LIST_W });
  let line: HTMLDivElement | undefined;
  let faces: HTMLUListElement | undefined;
  onSettled(() => {
    if (!line || props.max !== undefined) return;
    const el = line;
    let frame = 0;
    const measure = () => {
      if (!el.clientWidth) return; // not on screen: measured as it comes
      const gap = (faces && parseFloat(getComputedStyle(faces).columnGap)) || 0;
      const each = (el.querySelector<HTMLElement>('.face')?.offsetWidth || FACE_PX) + gap;
      setFits(Math.max(1, Math.floor((el.clientWidth + gap) / each)));
    };
    measure();
    const sizes = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); });
    sizes.observe(el);
    return () => { cancelAnimationFrame(frame); sizes.disconnect(); };
  });
  return (
    <div class={['faceline ph-no-capture', props.class]} ref={line}>
      {/* There with nobody on it too: its gaps are measured */}
      <ul class="roomfaces" ref={faces} aria-label={props.label}><For each={shown()}>{(key) => props.face(key)}</For></ul>
      <Show when={props.keys.length === 0}>{props.empty}</Show>
      <Show when={over() > 0}>
        <button class="more" ref={list.anchor} popovertarget={id} title="Show all" aria-label={`${over()} more, show all`}>+{over()}</button>
        <div class="room-menu" id={id} popover="auto" ref={list.menu} onBeforeToggle={(e) => { list.beforeToggle(e); setListed((e as ToggleEvent).newState === 'open'); }} onToggle={list.toggle}>
          <Show when={listed()}>{props.rows(list.close)}</Show>
        </div>
      </Show>
    </div>
  );
}
