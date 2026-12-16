import type { createRoom } from './room';

const VISIT = 'grove.stag';
const VISITS = [180_000, 500_000, 900_000] as const, CYCLE = 1_000_000;
const WALK = 20_000, BEAT = 125; // 160 frames on the same beat as the water
type Room = ReturnType<typeof createRoom>;

/** The chat scrolls over the lanterns. Only count clicks through bare space, never on a message or its controls. */
export function listenForStag(call: Room | null, here: () => boolean, clock: { origin: number; start?: number }) {
  const scene = document.querySelector<HTMLElement>('.ambient')!;
  const lamps = [...scene.querySelectorAll<HTMLElement>(':scope > i:is(:nth-child(5), :nth-child(6))')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let hovered: HTMLElement | undefined, chosen: HTMLElement | undefined;
  let taps = 0, reset: ReturnType<typeof setTimeout> | undefined;
  let wake: ReturnType<typeof setTimeout> | undefined;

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
  // The water's CSS clock already stops when the window is away. Only wake at the
  // next entrance or exit. Between visits neither of the large layers is drawn or animated.
  function sync() {
    clearTimeout(wake);
    const water = scene.children[1]!.getAnimations().find((a) => a instanceof CSSAnimation && a.animationName === 'fd-pixel-grove-water');
    if (!water || reduced.matches) {
      // A new motion preference cancels the visit, even if the water resumes halfway through it.
      if (water) clock.origin = Math.floor(Number(water.currentTime) / BEAT) * BEAT;
      scene.removeAttribute('data-visit');
      return;
    }
    const time = Number(water.currentTime);
    if (clock.start !== undefined) {
      // A shared visit follows room time, even across a pause. Snap its start to the
      // nearest water frame so the two sheets never repaint between each other's steps.
      const age = Date.now() - clock.start;
      const beat = age < WALK ? Math.round((time - age) / BEAT) : Math.floor(time / BEAT) - WALK / BEAT;
      clock.origin = beat * BEAT - VISITS[0];
      if (time - beat * BEAT >= WALK) clock.start = undefined;
    }
    const phase = (time - clock.origin) % CYCLE;
    const next = VISITS.find((at) => at + WALK > phase) ?? CYCLE + VISITS[0];
    const visiting = phase >= next;
    scene.toggleAttribute('data-visit', visiting);
    if (visiting || clock.start !== undefined) {
      hover();
      if (taps && taps !== 3) clear();
    }
    if (visiting) {
      for (const a of scene.getAnimations({ subtree: true })) {
        if (!(a instanceof CSSAnimation) || a.animationName !== 'fd-pixel-grove-visit') continue;
        // Seeking a newly shown animation starts it on the next paint, a frame or more too late.
        if (water.startTime !== null && water.playState === 'running') a.startTime = Number(water.startTime) + time - phase + next;
        else a.currentTime = phase - next;
      }
    }
    if (!document.hidden && document.hasFocus()) wake = setTimeout(sync, next + (visiting ? WALK : 0) - phase + 20);
  }
  function visit(age = 0) {
    // Store the start on this device’s clock so a switch of calls cannot change its age.
    if (reduced.matches || age >= WALK) return;
    clock.start = Date.now() - age;
    sync();
  }

  function lampAt(e: MouseEvent) {
    const target = e.target;
    if (reduced.matches || !here() || !(target instanceof Element) || !target.matches('.chat, .chat-log, .msg') ||
        !target.closest('.chat:not([data-theme]):not(.private)')) return;
    if (scene.hasAttribute('data-visit') || (clock.start !== undefined && Date.now() < clock.start + WALK)) return;
    return lamps.find((lamp) => {
      const r = lamp.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
    });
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
      if (!call) visit();
      else void call.events.send(VISIT).then((sent) => {
        if (!sent && !signal.aborted) visit();
      });
    }
  }

  // Only another summons in this call can overlap its first one. A walk started
  // alone or in a previous call gives way to the shared visit.
  let sharedUntil = 0;
  const off = call?.events.on(VISIT, ({ at }) => {
    if (reduced.matches || at < sharedUntil) return;
    sharedUntil = at + WALK;
    visit((call.roomNow() ?? Date.now()) - (at + 250));
  });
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
  window.addEventListener('blur', sync, { signal });
  document.addEventListener('visibilitychange', sync, { signal });
  reduced.addEventListener('change', () => {
    // A tap can see motion restored before this event arrives. Keep taps made since it came back.
    if (reduced.matches) { clock.start = undefined; clear(); hover(); }
    sync();
  }, { signal });
  sync();
  return () => {
    off?.();
    clearTimeout(wake);
    abort.abort();
    scene.removeAttribute('data-visit');
    clear(); hover();
  };
}
