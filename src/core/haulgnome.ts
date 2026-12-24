// The garden gnome who stows away in the harbour, on a raft beside somebody's boat. He never moves while anybody watches, but
// whenever they look away he is up to something else: which of these, each app decides for itself and tells nobody, so
// that friends have something to argue about. Whoever taps him shoos him over to another boat, and that everybody sees.
import { isWho } from './rounds';

export const ANTICS = ['Gnome', 'Gnome, posing', 'Gnome on the loo', 'Gnome on a flamingo', 'Gnome, floating', 'Gnome, upside down', 'Definitely a penguin', 'Gnome, lifting'] as const;
// How long he is in the air, in seconds.
export const HOP = 1.1;
// Whose boat he was last shooed to, and when that was, in the room's ms.
export type Gnome = { on: string; at: number };

// In this order each of them turns up once before any comes again. `step`, an odd number, is each app's own.
export const comes = (antic: number, step: number) => (antic + step) % ANTICS.length;

// Whose boat he is at: of `crew`, everybody who is out here. Before anybody shooed him, and once whoever had him has left, it
// is the same one for everybody.
export const hostOf = (gnome: Gnome | undefined, crew: readonly string[]) => gnome && crew.includes(gnome.on) ? gnome.on : [...crew].sort()[0]!;

// To any boat but the one he is at, by `roll`, from 0 to 1. With nobody else about he comes down where he was. Not while he
// is in the air.
export function shoo(gnome: Gnome | undefined, crew: readonly string[], roll: number, now: number): Gnome | null {
  const at = Math.round(now), host = hostOf(gnome, crew), rest = crew.filter(who => who !== host).sort();
  if (gnome && Math.abs(now - gnome.at) < 1000 * HOP) return null;
  return { on: rest[Math.floor(roll * rest.length)] ?? host, at };
}

// Everybody passes on what they know of him, and nothing else that came with it. The last to shoo him has it. What is still to
// come by my clock waits: a friend sends it again, and if it is mine, my clock was wrong.
export function follow(mine: Gnome | undefined, heard: Gnome | undefined, now: number): Gnome | undefined {
  const ahead = now + 1000 * HOP;
  if (!heard || heard.at >= ahead) return mine;
  return !mine || mine.at >= ahead || heard.at > mine.at || heard.at === mine.at && heard.on < mine.on ? { on: heard.on, at: heard.at } : mine;
}

export function isGnome(g: unknown): g is Gnome {
  const { on, at } = (g ?? {}) as Partial<Gnome>;
  return isWho(on) && Number.isSafeInteger(at) && at! >= 0;
}
