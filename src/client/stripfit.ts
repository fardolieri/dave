import { createEffect, createMemo, createSignal, onCleanup, onSettled, untrack } from 'solid-js';
import { keyboardWatch } from '../core/keyboard';

// The phone's box under the call's row (App.tsx, `callStrip`), the shares and the chat under them scroll as one page,
// each with the room it needs. While I type, with what the keyboard leaves of the screen, the box and the shares make way
// if the chat has too little beside them: the call is its one row, and the two are back once the keyboard is gone, though
// the message box may keep the focus (core/keyboard.ts), or the chat has room again. How I left the box in that room (client/layout.ts) stays as it was, and a share or a game goes on
// out of sight: its sound too.

/** The chat's height under the open box, about twelve lines (styles.css, `--chat-least`): with less, the page scrolls. */
const CHAT_MIN_PX = 280;
/** This much more before a folded box is back, so a pixel of rounding does not have it come and go. */
const BACK_PX = 8;
/** What the banner of a lost connection takes, on two lines, and a little more. */
const BANNER_PX = 60;
/** Out of the message box for this long, I am done typing: a tap on the row, which takes me out of it, still finds the box folded. */
const TYPING_ENDS_MS = 300;

/** What is on screen of the page: less by the keyboard, on an iPhone too, where the page itself keeps its height. */
const shown = window.visualViewport ?? window;
const watch = keyboardWatch();
/** The keyboard is away, on a phone that has shown one. Zoomed in with two fingers, the height is as if it were not. */
const keyboardAway = () => {
  const v = window.visualViewport;
  // Beside another app that has the focus, the field here keeps its own, with no keyboard for it
  const inField = document.hasFocus() && !!document.activeElement?.matches('input, textarea, [contenteditable]');
  return watch(document.documentElement.clientWidth, v ? v.height * v.scale : innerHeight, inField);
};
// From the page's first moment and whatever is on it: the phone layout comes and goes as the phone is turned
keyboardAway();
shown.addEventListener('resize', keyboardAway);

/** Something that scrolls is at its end, or has nothing to scroll. */
export const atEnd = (el: Element): boolean => el.scrollHeight - el.clientHeight - el.scrollTop < 8;

/** `open`: the box is unfolded as I left it, when it is not making way. */
export function stripFit(app: () => HTMLElement | undefined, open: () => boolean) {
  const [typing, setTyping] = createSignal(false);
  const [crowded, setCrowded] = createSignal(false);
  /** The box and the shares are out of the way of what I type. */
  const makesWay = createMemo(() => typing() && crowded());
  let box: HTMLElement | undefined;
  let whole = 0; // the box's height, as last seen
  let shares = 0; // the shares', as last seen
  let frame = 0;
  let ends: ReturnType<typeof setTimeout> | undefined;
  /** What scrolls: the box, the shares, the chat. */
  const page = () => app()?.querySelector<HTMLElement>(':scope > .scroll') ?? null;
  const sharesIn = (scroll: HTMLElement) => scroll.querySelector<HTMLElement>(':scope > .shares')?.offsetHeight ?? 0;

  const measure = () => {
    const scroll = page();
    if (!scroll) return;
    if (box?.isConnected) whole = box.offsetHeight;
    const on = scroll.querySelector<HTMLElement>(':scope > .shares');
    if (on?.offsetHeight) shares = on.offsetHeight;
    const chat = scroll.clientHeight - (open() ? whole : 0) - (on ? shares : 0); // with them on the page
    scroll.style.setProperty('--banner-at', `${Math.max(0, Math.min(whole, scroll.clientHeight - BANNER_PX))}px`);
    setCrowded(chat < CHAT_MIN_PX + (makesWay() ? BACK_PX : 0));
  };
  // On the next frame: what it changes on the page would be a loop in the observer's own.
  const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
  // The box open and the page at its end, as last seen, it stays there with less room for it, and the chat's newest line in
  // sight: a private message comes to wait over it, a file to be sent under it. What comes above the chat, as the audio
  // settings I open or a share that starts, does not move it.
  let ended = false;
  let above = 0;
  const aboveChat = (scroll: HTMLElement) => (box?.isConnected ? box.offsetHeight : 0) + sharesIn(scroll);
  const seen = () => { const scroll = page(); if (scroll) { ended = atEnd(scroll); above = aboveChat(scroll); } };
  const sizes = new ResizeObserver(() => {
    const scroll = page();
    if (scroll && box?.isConnected && ended && above === aboveChat(scroll)) scroll.scrollTop = scroll.scrollHeight;
    seen();
    soon();
  });

  const isField = (t: EventTarget | null) => t instanceof Element && t.matches('.chat-input :is(textarea, input)');
  /** In the message box I am typing, unless the keyboard is away. */
  const inField = () => { clearTimeout(ends); setTyping(!keyboardAway()); };
  const doneTyping = () => { clearTimeout(ends); setTyping(false); };
  createEffect(() => {}, () => {
    if (isField(document.activeElement)) inField(); // a phone turned as I type
    for (const el of app()?.querySelectorAll(':scope > .scroll, :scope > .scroll > .chat') ?? []) sizes.observe(el);
    const focusIn = (e: FocusEvent) => { if (isField(e.target)) inField(); };
    const focusOut = (e: FocusEvent) => { if (isField(e.target)) { clearTimeout(ends); ends = setTimeout(doneTyping, TYPING_ENDS_MS); } };
    document.addEventListener('focusin', focusIn);
    document.addEventListener('focusout', focusOut);
    // Out of the message box the keyboard goes too, but there the wait above ends the typing
    const resized = () => { if (isField(document.activeElement)) inField(); };
    shown.addEventListener('resize', resized);
    const scroll = page();
    scroll?.addEventListener('scroll', seen, { passive: true });
    return () => {
      scroll?.removeEventListener('scroll', seen);
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('focusout', focusOut);
      shown.removeEventListener('resize', resized);
      clearTimeout(ends); cancelAnimationFrame(frame); sizes.disconnect();
    };
  });
  // The box folded or unfolded by itself, out of the way meanwhile, as the call empties: nothing changes size for it.
  createEffect(open, () => soon());
  /** Asked for while it is out of the way, the box comes back with the page at its top, not where I wrote. */
  let asked = false;
  const toTop = () => { const scroll = page(); if (scroll) scroll.scrollTop = 0; seen(); };
  // The box goes and comes back above the chat I write in, which stays where it is: the page keeps its distance from its
  // end, noted with the page still as it was.
  createEffect(() => {
    makesWay();
    const scroll = page();
    return { toEnd: scroll ? scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop : 0 };
  }, ({ toEnd }, was) => {
    const scroll = page();
    if (!scroll || was === undefined) return;
    if (asked) toTop(); else scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight - toEnd;
    asked = false;
  });

  return {
    makesWay,
    /** The box, each time it is made. */
    box: (el: HTMLElement) => { box = el; sizes.observe(el); },
    /** The box asked for, by a tap on the row or Invite: it comes, the page at its top, and the keyboard goes. */
    show: () => { asked = untrack(makesWay); const at = document.activeElement; if (at instanceof HTMLElement && isField(at)) at.blur(); doneTyping(); toTop(); },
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
