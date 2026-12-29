// How finely HAUL's scene is drawn, and how often. The skipper chooses it, and nothing else ever changes it: on a device that
// is slow, for a moment or for good, the picture is jerky, never suddenly blurred.
export const GRAPHICS = ['high', 'medium', 'low'] as const;
export type Graphics = typeof GRAPHICS[number];

// Missing until one is chosen: that is High, or Low where there is no GPU (haulview.ts).
export const parseGraphics = (raw: string | null) => GRAPHICS.find(g => g === raw) ?? null;

// How many pixels are drawn for one of the page's, across a canvas of `w` by `h` of those on a screen that has `density`.
// Each step down has about two thirds of the pixels of the one before, on any screen, and Low only so many in all. Without a
// GPU (`software`) Low is what most have, so there it is as sharp as so few pixels allow, and Medium never less than that.
export function sharpness(graphics: Graphics, w: number, h: number, density: number, software: boolean) {
  const most = (ratio: number, pixels: number) => Math.min(density, ratio, Math.sqrt(pixels / (w * h)));
  const high = most(1.65, 2200000), low = software ? most(1, 150000) : Math.min(.6 * high, most(1, 360000));
  return graphics === 'high' ? high : graphics === 'low' ? low : Math.max(low, .8 * high);
}

// The shortest time from one picture to the next, in milliseconds: about sixty a second, on Low about thirty.
export const every = (graphics: Graphics) => graphics === 'low' ? 31 : 15;
