import { createEffect, createMemo, createSignal, onCleanup, onSettled } from 'solid-js';

// The phone's box under the call's row (App.tsx, `callStrip`) and the chat share what the keyboard leaves of the screen.
// While I type, the box makes way if it leaves the chat too little: the call is its one row, and the box is back once
// the keyboard is gone or the chat has room again. How I left the box in that room (client/layout.ts) stays as it was.

/** The chat's height the box leaves alone, about eight lines: what `.scroll` and `.chat` never go under (styles.css). */
const CHAT_MIN_PX = 180;
/** This much more before a folded box is back, so a pixel of rounding does not have it come and go. */
const BACK_PX = 8;
/** Out of the message box for this long, I am done typing: a tap on the row, which takes me out of it, still finds the box folded. */
const TYPING_ENDS_MS = 300;

export function stripFit(app: () => HTMLElement | undefined) {
  const [typing, setTyping] = createSignal(false);
  const [crowded, setCrowded] = createSignal(false);
  const [more, setMore] = createSignal(false);
  /** The box is out of the way of what I type. */
  const makesWay = createMemo(() => typing() && crowded());
  let box: HTMLElement | undefined;
  let whole = 0; // the box's height with nothing of it cut off, as last seen
  let frame = 0;
  let ends: ReturnType<typeof setTimeout> | undefined;

  const measure = () => {
    const scroll = app()?.querySelector<HTMLElement>(':scope > .scroll');
    if (!scroll) return;
    const open = box?.isConnected ? box : undefined;
    if (open) whole = open.scrollHeight;
    const shares = scroll.querySelector<HTMLElement>(':scope > .shares')?.offsetHeight ?? 0;
    const both = scroll.clientHeight + (open?.offsetHeight ?? 0); // what the box and the chat have between them
    // As it is, a long draft, files waiting and the update's bar taken off: styles.css knows only the usual heights.
    open?.style.setProperty('--room', `${Math.max(0, both - CHAT_MIN_PX)}px`);
    const chat = both - whole - shares; // with the box open and whole
    setCrowded(chat < CHAT_MIN_PX + (makesWay() ? BACK_PX : 0));
    setMore(!!open && open.scrollHeight - open.clientHeight - open.scrollTop > 2);
  };
  // On the next frame: what it changes on the page would be a loop in the observer's own.
  const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
  const sizes = new ResizeObserver(soon);

  const isField = (t: EventTarget | null) => t instanceof Element && t.matches('.chat-input :is(textarea, input)');
  const doneTyping = () => { clearTimeout(ends); setTyping(false); };
  createEffect(() => {}, () => {
    if (isField(document.activeElement)) setTyping(true); // a phone turned as I type
    for (const el of app()?.querySelectorAll(':scope > .scroll, :scope > .scroll > .chat') ?? []) sizes.observe(el);
    const focusIn = (e: FocusEvent) => { if (isField(e.target)) { clearTimeout(ends); setTyping(true); } };
    const focusOut = (e: FocusEvent) => { if (isField(e.target)) { clearTimeout(ends); ends = setTimeout(doneTyping, TYPING_ENDS_MS); } };
    document.addEventListener('focusin', focusIn);
    document.addEventListener('focusout', focusOut);
    return () => {
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('focusout', focusOut);
      clearTimeout(ends); cancelAnimationFrame(frame); sizes.disconnect();
    };
  });

  return {
    makesWay,
    /** The box reaches further down than it has room for: its lower edge fades (styles.css). */
    more,
    /** The box, each time it is made. */
    box: (el: HTMLElement) => { box = el; sizes.observe(el); },
    onScroll: soon,
    /** The box asked for by a tap on the row: it comes, and the keyboard goes. */
    show: () => { const at = document.activeElement; if (at instanceof HTMLElement && isField(at)) at.blur(); doneTyping(); },
  };
}

/** The room's name on the call's row keeps this much, or all of itself if it is shorter; the faces have what is left. */
const NAME_PX = 72;
/** For the one face before a +3 the name goes down to this; with less, a number alone says how many are in the call. */
const NAME_LEAST_PX = 44;
/** A face on the row, each further one, which overlaps it (styles.css, `.face.in-call`), and a +3 after them. */
const FIRST_PX = 26;
const NEXT_PX = 20;
const MORE_PX = 28;

/**
 * How many of a call's faces the phone's row, or its bar, shows, up to `most`, a +3 for the rest counted as one: a wide Unmute, a
 * narrow phone or a look with large letters takes from the faces, which the +3 stands in for, before it takes the room's name.
 */
export function rowFaces(most: number) {
  const [room, setRoom] = createSignal(Infinity);
  /** The width the name has of its own, up to what it keeps. */
  let own = NAME_PX;
  let sizes: ResizeObserver | undefined;
  onCleanup(() => sizes?.disconnect());
  let first: (() => void) | undefined;
  onSettled(() => first?.()); // before it is painted: another room's row would show its faces and take some back
  const measure = (row: HTMLElement, name: HTMLElement) => {
    if (!row.clientWidth) return;
    const css = getComputedStyle(row);
    const gap = parseFloat(css.columnGap) || 0;
    const arrow = row.querySelector<HTMLElement>('.strip-fold');
    const fold = arrow ? arrow.getBoundingClientRect().width + gap : 0;
    // Between the row's own padding: the name, the arrow if it has one, and the faces with the 4px they keep on both sides
    own = Math.min(NAME_PX, name.scrollWidth);
    setRoom(row.clientWidth - parseFloat(css.paddingLeft) - own - fold - gap - 8);
  };
  const fit = (px: number) => 1 + Math.floor((px - FIRST_PX) / NEXT_PX);
  return {
    /** Of `count` in the call, this many faces; the rest behind a +3 (none: a 3). */
    shown: (count: number) => {
      if (count <= Math.min(most, fit(room()))) return count;
      const beside = room() - MORE_PX;
      return Math.max(beside - FIRST_PX + own >= Math.min(NAME_LEAST_PX, own) ? 1 : 0, Math.min(most - 1, fit(beside)));
    },
    /** The row's button, as it is made: its size changes with the buttons beside it, the name's with the look's letters. */
    row: (row: HTMLElement) => {
      const name = row.querySelector<HTMLElement>('.room-title');
      if (!name) return;
      sizes?.disconnect();
      sizes = new ResizeObserver(() => requestAnimationFrame(() => measure(row, name)));
      sizes.observe(row);
      sizes.observe(name);
      first = () => measure(row, name);
    },
  };
}
