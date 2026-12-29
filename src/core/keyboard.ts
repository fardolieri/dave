// A phone's keyboard says nowhere that it is out, or put away: Android's back button leaves the text field in focus as it
// goes. What it takes of the screen shows it: with it out, less of the page is on screen than without, at the same width.

/** A change of height that is a keyboard's: more than a browser's address bar or a keyboard's row of suggestions, less than any keyboard. */
export const KEYBOARD_PX = 120;

/**
 * Told the size of what is on screen as it changes, and whether a text field has the focus, for as long as the page lives:
 * a field left and entered again, for another app say, or a phone turned and back, says nothing of the keyboard by itself.
 * Answers whether the keyboard is away, on a device that has shown one; false where none was ever seen (a real keyboard, a
 * narrow window on a desktop).
 */
export function keyboardWatch(): (width: number, height: number, inField: boolean) => boolean {
  /** The height without a keyboard, by width: a phone has two, upright and on its side. */
  const full = new Map<number, number>();
  let seen = false;
  return (width, height, inField) => {
    const was = full.get(width);
    // With no field in focus no keyboard is out, and the height is the whole one, a window made smaller too
    const whole = inField ? Math.max(was ?? 0, height) : height;
    full.set(width, whole);
    const out = height < whole - KEYBOARD_PX;
    if (out || (inField && was !== undefined && height > was + KEYBOARD_PX)) seen = true; // or it was out from the start, and went
    return seen && !out;
  };
}
