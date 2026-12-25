// On the phone a face flies when its friend, or I, join or leave a call: from Online in the bar into the call's row under
// it, or into their row in the box when that is open, and back. The same flight as the faces' own between the row and the
// box (stripmove.ts), but no view transition: a friend joins at any moment, while I type, scroll or talk, and nothing on
// the page may wait for that or be redone for it. So the change is made at once, and what flies is a copy of the face,
// from where it was to where it now is, whose place there stays empty until it lands. Those beside it slide along.

const FLIGHT_MS = 400;
/** A little past its place and back to it, as the faces fly between the row and the box (styles.css). */
const FLIGHT_EASING = 'cubic-bezier(.34, 1.36, .64, 1)';
const SLIDE_EASING = 'cubic-bezier(.2, .8, .2, 1)';
/** Several at once leave one after the other, this far apart. */
export const FACE_STAGGER_MS = 28;

/** Whose face it is. Kept here and not on the page, whose attributes PostHog records: who joins whom is ours. */
const whose = new WeakMap<Element, string>();
export const faceOf = (el: Element, key: string): void => { whose.set(el, key); };

/** Where somebody's face is: its middle, and how wide the picture is. */
interface Place { el: Element; x: number; y: number; width: number }
const flights = new Map<string, { copy: HTMLElement; to: Element; aim: () => void; land: () => void }>();
let slides: Animation[] = [];

/** Everything is at its place at once: the flights under way end where they were going. */
export function landFaces(): void {
  for (const flight of [...flights.values()]) flight.land();
  for (const slide of slides) slide.cancel();
  slides = [];
}

/** Nothing is to move: less motion asked for, a hidden tab, which gets no frames, or something open over the page. */
export const holdStill = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.visibilityState !== 'visible' || !!document.querySelector(':popover-open, dialog[open]');

// Something opening over the page (the menu, a card, a dialog) has no faces flying behind it, or over it. `beforetoggle`
// does not bubble: heard on its way down.
document.addEventListener('beforetoggle', (e) => { if ((e as ToggleEvent).newState === 'open') landFaces(); }, true);

const placeOf = (el: Element, picture: Element): Place => {
  const r = picture.getBoundingClientRect();
  return { el, x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width };
};
/** Not scrolled away under the call's row, nor behind the composer or a game or a share that fills the screen. */
const inSight = ({ el, x, y }: Place): boolean => {
  const hit = document.elementFromPoint(x, y);
  return !!hit?.closest('.topbar, .callstrip, .strip-box') && (el.contains(hit) || hit.contains(el));
};
const picture = (el: Element) => el.querySelector<HTMLElement>('.avatar');
/** What moves: a face with its badges, or in the box the picture alone, the name at its place at once. */
const mover = (el: Element) => (el.matches('.face') ? el : picture(el)!);
/** Everybody's face in the bar and in the call under it; `.prow`: their row in the box. */
const faces = (app: HTMLElement) => app.querySelectorAll(':scope > :is(.topbar, .callstrip) .face, :scope > .scroll > .strip-box .prow');

/** Where everybody is, before somebody moves (`moveFaces`); one still flying is where the flight has got to. */
export function placeFaces(app: HTMLElement): Map<string, Place> | null {
  // As the box opens or shuts, its own flight has the faces.
  if (holdStill() || document.documentElement.classList.contains('strip-moving')) return null;
  const places = new Map<string, Place>();
  for (const el of faces(app)) {
    const key = whose.get(el);
    const avatar = picture(el);
    if (key === undefined || !avatar) continue;
    const flying = flights.get(key);
    const place = placeOf(el, flying?.copy ?? avatar);
    if (flying || inSight(place)) places.set(key, place);
  }
  return places;
}

/** The page has changed: whoever has a face somewhere else than `before` flies there, the rest slide along. */
export function moveFaces(app: HTMLElement, before: Map<string, Place>): void {
  const flying = new Set(flights.keys());
  landFaces();
  const fly: { key: string; from: Place; to: Place }[] = [];
  const slide: { from: Place; to: Place }[] = [];
  for (const el of faces(app)) {
    const key = whose.get(el);
    const from = key === undefined ? undefined : before.get(key);
    const avatar = picture(el);
    if (key === undefined || !from || !avatar) continue;
    const moved = from.el !== el || flying.has(key);
    if (moved) for (const a of el.getAnimations()) a.cancel(); // popping in, as somebody just come online does
    const to = placeOf(el, avatar);
    if (!inSight(to)) continue;
    if (moved) fly.push({ key, from, to });
    else if (Math.hypot(from.x - to.x, from.y - to.y) > .5) slide.push({ from, to });
  }
  slides = slide.map(({ from, to }) => mover(to.el).animate({ translate: [`${from.x - to.x}px ${from.y - to.y}px`, '0 0'] }, { duration: FLIGHT_MS, easing: SLIDE_EASING }));
  fly.forEach(({ key, from, to }, i) => takeOff(app, key, from, to.el, i * FACE_STAGGER_MS));
  if (fly.length > 0) requestAnimationFrame(watch);
}

function takeOff(app: HTMLElement, key: string, from: Place, to: Element, delay: number): void {
  const avatar = picture(to)!;
  const { offsetWidth: width, offsetHeight: height } = avatar;
  const copy = document.createElement('span');
  copy.className = avatar.className;
  copy.classList.add('ph-no-capture');
  copy.textContent = avatar.textContent;
  copy.setAttribute('aria-hidden', 'true');
  // In the page's look already, by its class; what it has of the place it is going to (its size, its ring) goes with it.
  const css = getComputedStyle(avatar);
  let opacity = 1;
  for (let el: Element | null = avatar; el && el !== app; el = el.parentElement) opacity *= Number(getComputedStyle(el).opacity);
  Object.assign(copy.style, {
    position: 'fixed', zIndex: '40', width: `${width}px`, height: `${height}px`, margin: '0', pointerEvents: 'none', opacity: String(opacity),
    fontFamily: css.fontFamily, fontSize: css.fontSize, fontWeight: css.fontWeight, lineHeight: css.lineHeight, letterSpacing: css.letterSpacing,
    textTransform: css.textTransform, textShadow: css.textShadow, color: css.color, borderColor: css.borderTopColor, boxShadow: css.boxShadow,
  });
  app.append(copy);
  const hidden = mover(to).animate({ opacity: [0, 0] }, { duration: 1e6 });
  const flight = copy.animate(null, { duration: FLIGHT_MS, delay, fill: 'backwards', easing: FLIGHT_EASING });
  let goal: Place | undefined;
  const aim = () => {
    const at = placeOf(to, avatar);
    if (goal && at.x === goal.x && at.y === goal.y) return;
    goal = at;
    copy.style.left = `${at.x - width / 2}px`;
    copy.style.top = `${at.y - height / 2}px`;
    (flight.effect as KeyframeEffect).setKeyframes([
      { translate: `${from.x - at.x}px ${from.y - at.y}px`, scale: from.width / at.width }, { translate: '0 0', scale: 1 },
    ]);
  };
  aim();
  const land = () => { flight.onfinish = null; flight.cancel(); hidden.cancel(); copy.remove(); flights.delete(key); };
  flight.onfinish = land;
  flights.set(key, { copy, to, aim, land });
}

/**
 * Where one is going can move before it lands: Mute and Leave come as I join, and the row has room for fewer faces. Or it
 * is gone: the friend left again, the box folded, another room came on screen.
 */
function watch(): void {
  for (const flight of [...flights.values()]) if (flight.to.isConnected) flight.aim(); else flight.land();
  if (flights.size > 0) requestAnimationFrame(watch);
}
