// When what happens in the clip, in seconds; and which second of which recording the phone shows (`along`).
export const RAW = '../raw10', DUR = 15.2;
export const T = { buzz: 2, tune: 2.5, pizza: 2.5, card: 2.85, tap: 4.5, chat: 4.72, zoom: 5.5, board: 5.72, type: 6, keys: [6.05, 6.2, 6.38, 6.75], send: 7.25, look: 8.5, picks: [9.35, 10, 10.65], enable: 11.25, end: 11.5, cta: 12.5 };
/** One of the three pictures picked: its notification lands, filmed five times slower. */
const picked = (at, s) => [[at, s + .1], [at + .04, s + .2], [at + .4, s + 1.3], [at + .62, s + 2.2]];
const [k1, k2, k3, k4] = T.keys;
/** From film second to the recording's. Two of the same film second are a cut. */
const shown = [
  { until: T.look - .02, from: 0, scene: '3-push', keys: [[0, 3], [2.1, 5.1], [2.1, 8.15], [2.16, 8.35], [2.75, 9.4], [3, 9.7], [99, 9.7]] },
  { until: 99, from: T.look - .02, scene: '1-ask', keys: [[8.4, 8], [T.picks[0], 8.9], ...picked(T.picks[0], 9.02), ...picked(T.picks[1], 12.24), ...picked(T.picks[2], 15.41), [T.picks[2] + .62, 17.6], [99, 17.6]] },
];
const chat = [[T.tap, 21.5], [T.board, 24], [T.board, 25.9], [k1, 25.9], [k1, 26.15], [k2, 26.15], [k2, 26.5], [k3, 26.5], [k3, 27.2], [k4, 27.2], [k4, 28.7], [T.send, 28.7], [T.send, 30.32], [T.send + .2, 30.45], [T.send + .24, 30.7], [99, 30.7]];
const along = (keys, t) => { for (let i = keys.length - 1; i >= 0; i--) if (t >= keys[i][0]) { const a = keys[i], b = keys[i + 1]; return b && b[0] > a[0] ? a[1] + ((t - a[0]) / (b[0] - a[0])) * (b[1] - a[1]) : a[1]; } return keys[0][1]; };
const FRAMES = 30, file = (scene, s) => `${RAW}-frames/${scene}/${String(Math.max(1, Math.floor(s * FRAMES) + 1)).padStart(5, '0')}.jpg`;
/** The pictures on the phone at `t`: the one below, the chat over it, and the chat with the keyboard as it comes up. */
export const pictures = (t) => {
  const inChat = t >= T.tap && t < T.look - .02, s = shown.find((x) => t < x.until);
  return { src: file(s.scene, along(s.keys, t)), next: inChat ? file('4-open', t >= T.board && t < T.board + .26 ? 24 : along(chat, t)) : null, board: t >= T.board && t < T.board + .26 ? file('4-open', 25.9) : null };
};
/** A point of the phone's screen in the picture, with the phone `k` as big about its `oy`. */
const at = (x, y, k = 1, oy = .5) => { const bx = 202 + x * 676 / 720, by = 336 + y * 1526 / 1600, o = 318 + oy * 1562; return { x: 540 + (bx - 540) * k, y: o + (by - o) * k }; };
export const Z = { chat: 1.46, look: 1.36, lookY: -.09 };
const dlg = (when, x, y) => ({ at: when, ...at(x, y, Z.look, Z.lookY) });
export const card = { x: 28, y: 396, w: 664, h: 154, r: 49, up: 120, src: 'card.png' };
const c = at(card.x + card.w / 2, card.y + card.h / 2);
export const tap = { x: c.x + 40, y: c.y + card.up + 30 };
export const dots = [{ at: T.tap, ...tap }, { at: T.send, ...at(646, 972, Z.chat, .5) }, dlg(T.picks[0], 360, 899), dlg(T.picks[1], 567, 899), dlg(T.picks[2], 153, 899), dlg(T.enable, 287, 1048)];
