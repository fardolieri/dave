// A controller in GLOAM (client/gloam.ts), the part that needs no browser: which of several is played, what its sticks and
// buttons mean, and when a button was pressed anew. The Gamepad API's standard layout, its buttons named by where they
// lie, since an Xbox pad and a PlayStation one print other letters on them.

/** What the browser tells of one controller: its sticks from -1 to 1, right and down being more, and its buttons. */
export type PadState = { readonly axes: readonly number[]; readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[] };

export const BUTTONS = { south: 0, east: 1, west: 2, north: 3, leftBumper: 4, rightBumper: 5, leftTrigger: 6, rightTrigger: 7, back: 8, start: 9, leftStick: 10, rightStick: 11, up: 12, down: 13, left: 14, right: 15 } as const;

/** How far a stick may rest off its middle, of its whole way. */
export const DEAD = 0.18;
/** The fastest the right stick turns the eye, in radians a second: round, and up and down. */
export const LOOK = { yaw: 3.2, pitch: 2 } as const;

/**
 * A stick without its slack, taken out all around and not along each axis, so that it is as fine askew as straight:
 * 0 at the dead zone's edge, 1 a little before its rim, which a worn one no longer reaches.
 */
export function stick(x: number, y: number): { x: number; y: number } {
  const l = Math.hypot(x, y);
  if (!(l > DEAD)) return { x: 0, y: 0 };
  const to = Math.min(1, (l - DEAD) / (0.95 - DEAD)) / l;
  return { x: x * to, y: y * to };
}

/** The same for looking about, in radians a second: fine near the middle, where one takes aim, and fast only at the rim. */
export function aim(x: number, y: number): { x: number; y: number } {
  const s = stick(x, y), by = Math.hypot(s.x, s.y) ** 1.2;
  return { x: s.x * by * LOOK.yaw, y: s.y * by * LOOK.pitch };
}

/** Whether somebody is at it: a button down, or a stick well off its middle. */
export const busy = (p: PadState): boolean => p.buttons.some((b) => b.pressed || b.value > 0.5) || p.axes.slice(0, 4).some((a) => Math.abs(a) > 0.5);

/** What a controller wants of the game in one picture. `jump` to `back` are true in the one picture their button went down in. */
export type Played = {
  /** Whether it was touched at all. */
  used: boolean;
  /** The left stick, as the touch stick is: at most 1 long. And the right one, in radians a second. */
  walk: { x: number; y: number }; look: { x: number; y: number };
  /** Held: the axe swings, and the eye goes nearer (-1) or farther off (1). */
  axe: boolean; zoom: number;
  jump: boolean; sneak: boolean; board: boolean; lamp: boolean; fire: boolean; menu: boolean;
  /** Which of the gestures (core/gloam.ts, `DOES`, and then sitting down), or -1. */
  act: number;
  /** In the menu: a step up or down, left or right, again and again while it is held; take what is lit; out of it. */
  go: { x: number; y: number }; ok: boolean; back: boolean;
};

const NONE: Played = { used: false, walk: { x: 0, y: 0 }, look: { x: 0, y: 0 }, axe: false, zoom: 0, jump: false, sneak: false, board: false, lamp: false, fire: false, menu: false, act: -1, go: { x: 0, y: 0 }, ok: false, back: false };
/** A held direction steps once, and after this long again and again. */
const AGAIN = { first: 0.38, then: 0.11 } as const;

/**
 * Reads the controllers, picture by picture: `pads` as the browser lists them (gaps and all), `dt` the seconds since the
 * last. The one that is used is the one: another takes over once it is touched while the first lies still. None listed
 * (the page is hidden, or not the one in front) is nothing held, and whatever is down when they come back counts anew.
 */
export function createPad(): { read(pads: readonly (PadState | null | undefined)[], dt: number): Played } {
  let mine = -1, was: boolean[] = [], way = { x: 0, y: 0 }, wait = 0, walked = false;
  return {
    read(pads, dt) {
      const now = pads[mine];
      if (!now || !busy(now)) {
        const other = pads.findIndex((p, i) => i !== mine && !!p && busy(p));
        if (other >= 0) { mine = other; was = []; } else if (!now) { mine = -1; was = []; way = { x: 0, y: 0 }; }
      }
      const p = pads[mine];
      if (!p) return NONE;
      const down = (i: number) => { const b = p.buttons[i]; return !!b && (b.pressed || b.value > 0.5); };
      const held = p.buttons.map((_, i) => down(i)), fresh = (i: number) => !!held[i] && !was[i];
      const walk = stick(p.axes[0] ?? 0, p.axes[1] ?? 0);
      // The cross or the left stick, whichever is off its middle: the stick counts along the axis it leans to most.
      const lean = { x: Math.abs(walk.x) > 0.55 && Math.abs(walk.x) >= Math.abs(walk.y) ? Math.sign(walk.x) : 0, y: Math.abs(walk.y) > 0.55 && Math.abs(walk.y) > Math.abs(walk.x) ? Math.sign(walk.y) : 0 };
      const to = { x: (held[BUTTONS.right] ? 1 : 0) - (held[BUTTONS.left] ? 1 : 0) || lean.x, y: (held[BUTTONS.down] ? 1 : 0) - (held[BUTTONS.up] ? 1 : 0) || lean.y };
      let go = { x: 0, y: 0 };
      // Who walks as they press Start does not mean the menu's rows: not before the stick was back in the middle.
      if (fresh(BUTTONS.start)) walked = true;
      if (!to.x && !to.y) walked = false;
      if (walked) way = to; else if (to.x !== way.x || to.y !== way.y) { way = go = to; wait = AGAIN.first; } else if ((to.x || to.y) && (wait -= dt) <= 0) { go = to; wait += AGAIN.then; }
      const act = [BUTTONS.up, BUTTONS.right, BUTTONS.left, BUTTONS.down].findIndex(fresh);
      const out: Played = {
        used: busy(p), walk, look: aim(p.axes[2] ?? 0, p.axes[3] ?? 0),
        axe: !!held[BUTTONS.west] || (p.buttons[BUTTONS.rightTrigger]?.value ?? 0) > 0.3 || !!held[BUTTONS.rightTrigger],
        zoom: (held[BUTTONS.leftBumper] ? 1 : 0) - (held[BUTTONS.rightBumper] ? 1 : 0),
        jump: fresh(BUTTONS.south), sneak: fresh(BUTTONS.east), board: fresh(BUTTONS.north),
        lamp: fresh(BUTTONS.back), fire: fresh(BUTTONS.rightStick), menu: fresh(BUTTONS.start),
        act, go, ok: fresh(BUTTONS.south), back: fresh(BUTTONS.east),
      };
      was = held;
      return out;
    },
  };
}
