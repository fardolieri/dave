import type { createRoom } from './room';

const VISIT = 'grove.stag';
const FIRST = 180_000, WALK = 20_000; // first crossing on fd-pixel-grove-visit
type Room = ReturnType<typeof createRoom>;

/** The chat scrolls over the lanterns. Only count clicks through bare space, never on a message or its controls. */
export function listenForStag(call: Room | null, here: () => boolean) {
  const scene = document.querySelector<HTMLElement>('.ambient')!;
  const lamps = [...scene.querySelectorAll<HTMLElement>(':scope > i:is(:nth-child(5), :nth-child(6))')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let hovered: HTMLElement | undefined, chosen: HTMLElement | undefined;
  let taps = 0, reset: ReturnType<typeof setTimeout> | undefined;
  let start: number | undefined, finish: ReturnType<typeof setTimeout> | undefined;
  const now = () => call?.roomNow() ?? Date.now();

  function hover(lamp?: HTMLElement) {
    if (hovered === lamp) return;
    hovered?.removeAttribute('data-hint');
    hovered = lamp;
    hovered?.setAttribute('data-hint', '');
  }
  function clear() {
    clearTimeout(reset);
    chosen?.removeAttribute('data-taps');
    chosen = undefined;
    taps = 0;
  }
  // Seek both layers of the existing animation. A window that was away catches up on focus,
  // or skips to the empty bridge if the others have already watched the whole walk.
  function sync() {
    if (start === undefined) return;
    const age = now() - start;
    for (const a of scene.getAnimations({ subtree: true })) {
      if (a instanceof CSSAnimation && a.animationName === 'fd-pixel-grove-visit') a.currentTime = FIRST + Math.min(age, WALK);
    }
    if (age >= WALK) start = undefined;
  }
  function visit(at: number) {
    if (reduced.matches || now() - at >= WALK || (start !== undefined && at < start + WALK)) return;
    hover();
    if (taps !== 3) clear();
    start = at;
    sync();
    clearTimeout(finish);
    finish = setTimeout(sync, WALK + at - now() + 50);
  }
  const off = call?.events.on(VISIT, ({ at }) => visit(at + 250));

  function lampAt(e: MouseEvent) {
    const target = e.target;
    if (reduced.matches || !here() || !(target instanceof Element) || !target.matches('.chat, .chat-log, .msg') ||
        !target.closest('.chat:not([data-theme]):not(.private)')) return;
    if (start !== undefined && now() < start + WALK) return;
    const hit = lamps.find((lamp) => {
      const r = lamp.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
    });
    if (!hit) return;
    const frame = Number(getComputedStyle(scene.firstElementChild!).getPropertyValue('--pg-frame'));
    return frame > 0 && frame < 160 ? undefined : hit;
  }
  function point(e: PointerEvent) {
    if (e.pointerType === 'mouse') hover(lampAt(e));
  }
  function tap(e: MouseEvent) {
    const lamp = lampAt(e);
    if (!lamp || e.button !== 0 || taps === 3 || getSelection()?.toString()) return;
    if ((e.target as Element).matches('.msg')) e.stopPropagation();
    if (chosen !== lamp) clear();
    chosen = lamp;
    lamp.dataset['taps'] = String(++taps);
    clearTimeout(reset);
    reset = setTimeout(clear, taps === 3 ? 1000 : 5000);
    if (taps === 3) {
      hover();
      // Voice can keep working while the Room is unreachable. Let the stag walk here
      // if the event could not go out, without inviting it again on reconnect.
      if (!call) visit(now());
      else void call.events.send(VISIT).then((sent) => {
        if (!sent && !signal.aborted) visit(now());
      });
    }
  }

  const abort = new AbortController();
  const signal = abort.signal;
  document.addEventListener('pointermove', point, { signal });
  document.addEventListener('pointerleave', () => hover(), { signal });
  // A double click on blank space can select the nearest line of chat before click fires.
  document.addEventListener('mousedown', (e) => {
    if (e.button === 0 && e.detail > 1 && lampAt(e)) e.preventDefault();
  }, { signal });
  document.addEventListener('click', tap, { signal, capture: true });
  window.addEventListener('focus', sync, { signal });
  document.addEventListener('visibilitychange', sync, { signal });
  reduced.addEventListener('change', () => { start = undefined; clear(); hover(); }, { signal });
  return () => { off?.(); clearTimeout(finish); abort.abort(); clear(); hover(); };
}
