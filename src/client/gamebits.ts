// What the games share that needs no three.js (client/gamekit.ts has the rest): Puff Puff Pow draws in a 2D canvas, and
// its chunk does not take three.js in through these.
import { cueAudio } from './sound';

export const isTyping = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/** A short thump for a bonk, as loud as it was hard, through the cues' audio (client/sound.ts). */
export function thump(hard: number, high = false): void {
  const c = cueAudio(0.25);
  if (!c) return;
  const t = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = high ? 'triangle' : 'sine';
  const f = high ? 520 : 170 + Math.min(hard, 15) * 8;
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(f * (high ? 1.6 : 0.45), t + 0.16);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(Math.min(0.5, 0.08 + hard * 0.03), t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + 0.25);
}
