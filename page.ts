// The real game, as a friend plays it, twice in one page if asked: no Room, no links, their words go straight across.
import './clock';
import { mountGloam } from 'app/client/gloam';
type F = (from: string, data: unknown) => void;
const ears = new Map<string, Set<F>>(); let t0 = 1.77e12 - performance.now();
const late = new Map<string, number>();
(window as any).play = (names: string[], lateBy = 40) => {
  if ((window as any).SINCE !== undefined) t0 = 1.77e12 - (window as any).SINCE;
  for (const me of names) {
    const host = document.createElement('div');
    host.style.cssText = `position:absolute;inset:0;${names.length > 1 ? `left:${(names.indexOf(me) * 100) / names.length}%;width:${100 / names.length}%;` : ''}`;
    document.body.append(host);
    ears.set(me, new Set());
    const links = { broadcast: (text: string) => { for (const [k, fs] of ears) if (k !== me) setTimeout(() => fs.forEach((f) => f(me, text)), lateBy); }, listen: (f: F) => { ears.get(me)!.add(f); return () => ears.get(me)!.delete(f); }, onChange: () => () => undefined };
    const game = { roomNow: () => t0 + performance.now(), membersOf: () => names, leave: () => undefined };
    mountGloam(host, { game: game as any, me, links: links as any, faceOf: (key) => ({ name: key, picture: '' }) as any });
    (window as any)[`g_${me}`] = (window as any).__gloam;
  }
};
