import {
  addPull, beyond, BOATS, bossFish, breaks, buy, chart as progressOf, chest, claim, closeCall, collect, companion, creature, crewCatches, depthOf, dread, fight, FIGHT, GEAR, gulping, hook, income, jackpot, land, lanternTime, LIMIT, packBoat, parseBoat, PASSAGE, price,
  duckTime, gilds, heat, HORN_MS, OUTFITS, outfitOf, rankName, RARITY, showdown, SHOW_MS, SPECIES, standing, sunAt, swallower, TARGET, tideAt, total, wardrobe, WATERS, type BoatFrame, type Gear, type Prize, type Pulls,
} from '../core/haul';
import { ATLAS, credits, dive, joinable, LEGS, needed, pearlRate, RESCUE, ROUTES, type Dive, type Diver } from '../core/hauldive';
import { atlasTrack, bounty, contract, FIRST, forgeCost, frontier, logCatch, onRoute, SEAS, TITANS } from '../core/haulatlas';
import { CHARMS, dayOf, dealAgain, due, hear, hearts as heartsOf, HOME, KEEPSAKES, keeps, notices, offer, powers, setOut, shellsToday, take, tally, weatherOf, weekday, worth, type Deed } from '../core/haulday';
import { sailor } from '../core/haulsave';
import { aloft, BOAT, CROSSING, nightfall, over, RISE, VOYAGE, WHOLE_ATLAS, type Show } from '../core/haulshow';
import { whoOf } from '../core/rounds';
import type { GameHandle } from './game';
import type { Face } from './gamekit';
import { cueAudio } from './sound';
import { ambient, makeHaulSound, SAMPLE_RATE, type HaulSound } from '../core/haulsound';
import { harbour } from './haulview';
import { icon } from './haulicons';
import { exposeHooks } from './hooks';
import { local } from './storage';
import './haul.css';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function button(cls: string, text: string, press: () => void) {
  const b = el('button', cls, text);
  b.onclick = press;
  return b;
}
const kg = (weight: number) => `${(weight / 10).toLocaleString('en-US')} kg`;
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const compact = (n: number) => short.format(n);
const coin = (n: number) => n.toLocaleString('en-US');
const rarity = (id: number) => bossFish(id) ? id >= TITANS ? 'Titan' : 'Guardian' : depthOf(id) === 5 ? 'Crew salvage' : RARITY[id % 5]!;
const nameOf = (id: number) => SPECIES[id]![0];
// What the screen says while something passes below. None of them says what.
const WHISPERS = ['Something passes below…', 'Something vast moves under the boats…', 'The sea holds its breath…'];
// And what a friend has done, under their fireworks, by what those are for (core/haulshow.ts).
const FEATS = ['has a new boat!', 'completed the voyage!', 'cleared a crossing!', 'completed the Atlas!'];
function label(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

function markedButton(mark: 'yard' | 'book', name: string, press: () => void) {
  const b = button('haul-tool', '', press);
  b.title = name;
  b.append(icon(mark), el('span', 'haul-sr', name));
  return b;
}

type Panel = 'Shipyard' | 'Logbook' | 'Crew' | 'Chart' | 'Voyage';
export function mountHaul(host: HTMLElement, { game, faceOf }: { game: GameHandle; faceOf: (key: string) => Face }) {
  const { me, links } = game;
  // Share the call's cue context and its sleep timer. Only keep samples while the game is open.
  const sounds = new Map<HaulSound, AudioBuffer>();
  const playing = new Set<AudioBufferSourceNode>();
  function play(sound: HaulSound, rate = 1, gain = 1) {
    let buffer = sounds.get(sound);
    if (!buffer) {
      const { left, right } = makeHaulSound(sound);
      buffer = new AudioBuffer({ numberOfChannels: 2, length: left.length, sampleRate: SAMPLE_RATE });
      buffer.copyToChannel(left, 0);
      buffer.copyToChannel(right, 1);
      sounds.set(sound, buffer);
    }
    const audio = cueAudio(buffer.duration / rate);
    if (!audio) return false;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    if (gain === 1) source.connect(audio.destination);
    else {
      const volume = audio.createGain();
      volume.gain.value = gain;
      source.connect(volume).connect(audio.destination);
    }
    source.onended = () => { playing.delete(source); };
    playing.add(source);
    source.start();
    return true;
  }
  // A phone lets the hand feel the line: the bite, each pull, a strain, the snap and the landing. Where there is
  // no motor, or the browser will not have it, nothing happens.
  function buzz(pattern: number | number[]) {
    try { navigator.vibrate?.(pattern); } catch { /* not here */ }
  }

  const { at, id } = game.mine()!;
  const who = whoOf(me);
  // Every day is a voyage of its own (core/haulday.ts). It turns when the skipper comes to the harbour on a new day, or
  // sets sail for it: never in the middle of a game. Saves from before that stay on disk as they were.
  const today = () => exposeHooks && (window as { __daveHaulDay?: number }).__daveHaulDay || dayOf(game.roomNow() ?? Date.now());
  const stored = local.read('haulSkipper'), expedition = stored ? null : local.read('haulExpedition');
  const s = stored ?? sailor(expedition, local.has('haul'));
  // What the page of the day tells of the last one.
  let morning = '';
  function newDay() {
    const { day, haul, hull } = s, shells = day && shellsToday(s);
    setOut(s, today());
    if (day) morning = `Last voyage: ${coin(haul)} coins with the ${BOATS[hull]}, ${shells === 1 ? '1 shell' : `${shells} shells`}.`;
    else if (expedition) morning = `Every day is a new voyage now: boat, gear and coins start over each morning.${
      s.shells ? ` Your ${BOATS[s.top]} brought you ${s.shells === 1 ? '1 shell' : `${s.shells} shells`}.` : ''}`;
    else if (local.has('haulVoyage') || local.has('haul')) morning = 'Everyone has started over since you were here, and every day is a new voyage now: boat, gear and coins start over each morning.';
    if (day || expedition) morning += ' The logbook, rank, outfits and the Atlas stay.';
  }
  if (s.day < today()) newDay();
  let odds = powers(s.day, s.charms);
  let choice = local.read('haulCompanion');
  let buddy = companion(s, choice);
  function choose(id: number) {
    buddy = choice = id;
    local.set('haulCompanion', String(id));
  }
  if (choice === null && buddy >= 0) choose(buddy);
  const atlas = local.read('haulAtlas');
  const unlocked = () => s.hull === 4 && !!s.best[HOME];
  if (!unlocked() || atlas.sea > frontier(atlas) + 1) atlas.sea = 0;
  function save() {
    local.set('haulSkipper', JSON.stringify(s));
    local.set('haulAtlas', JSON.stringify(atlas));
  }
  const away = collect(s, Date.now(), odds.nets);
  save();
  let outfit = local.read('haulOutfit');
  const outfits = () => wardrobe(s.top, atlas.route === ROUTES);
  const look = () => outfitOf(me, outfit, outfits());

  const root = el('div', 'haul');
  const canvas = el('canvas', 'haul-world');
  const view = harbour(canvas);
  const top = el('div', 'haul-top');
  const wallet = el('div', 'haul-wallet');
  const money = el('b', ''), rate = el('small', '');
  // A run of catches takes the nets' line while it lasts.
  const ran = el('small', 'haul-run'), ranCount = el('b', ''), ranBonus = el('span', '');
  ran.append(icon('flame'), ranCount, ranBonus);
  ran.hidden = true;
  wallet.append(icon('coin'), money, rate, ran);
  if (s.beta) {
    const badge = el('span', 'haul-beta', '★ Beta');
    badge.title = 'Beta tester';
    wallet.append(badge);
  }
  const chart = button('haul-chart', '', () => open('Chart'));
  const crew = button('haul-crew', '', () => open('Crew'));
  const routeBar = el('small', 'haul-route');
  const place = el('span', ''), count = el('span', '');
  chart.append(icon('map'), place, routeBar);
  crew.title = 'Crew';
  crew.append(icon('crew'), count);
  const horn = button('haul-horn', '', honk);
  horn.title = 'Sound horn';
  horn.setAttribute('aria-label', horn.title);
  horn.append(icon('horn'));
  const dayButton = button('haul-horn haul-day', '', () => open('Voyage'));
  dayButton.append(icon('sun'));
  // A friend's catch worth a fuss can be cheered for a few seconds: the heart takes the horn's place meanwhile.
  const cheer = button('haul-horn haul-cheer', '', applaud);
  cheer.append(icon('heart'));
  cheer.hidden = true;
  top.append(wallet, chart, crew, horn, cheer, dayButton);
  const beacon = button('haul-beacon', '', toggleTow);
  const join = el('span', ''), clock = el('span', 'haul-clock'), together = el('span', 'haul-pips');
  beacon.append(icon('wreck'), join, together, clock);
  // A guardian or a Titan on the line takes the beacon's place, and its rules for small tiles (haul.css).
  const foe = el('div', 'haul-beacon haul-boss');
  const foeTier = el('small', ''), foeName = el('strong', ''), foeLife = el('i', '');
  const life = el('span', 'haul-life');
  life.append(foeLife);
  foe.append(foeTier, foeName, life);
  foe.setAttribute('role', 'status');
  foe.hidden = true;
  const shade = el('div', 'haul-shade');
  const edge = el('div', 'haul-dread');
  const omen = el('div', 'haul-omen');
  const cheers = el('div', 'haul-cheers');
  cheers.setAttribute('role', 'status');
  cheers.hidden = true;
  const message = el('div', 'haul-news');
  message.setAttribute('role', 'status');
  const friend = el('div', view ? 'haul-sr' : 'haul-friend');
  friend.setAttribute('role', 'status');
  const controls = el('div', 'haul-controls');
  const gauge = el('div', 'haul-gauge');
  const zone = el('div', 'haul-zone'), marker = el('div', 'haul-marker');
  gauge.append(zone, marker);
  const effortBar = el('div', 'haul-effort');
  const progressBar = el('span', 'haul-pips'), countdown = el('span', 'haul-clock');
  const hint = el('span', 'haul-hint');
  countdown.setAttribute('role', 'timer');
  countdown.setAttribute('aria-label', 'Seconds left');
  const hearts = el('span', 'haul-hearts');
  effortBar.append(progressBar, gauge, hearts, countdown);
  const action = button('haul-action', '', act);
  const verb = el('span', '', 'Cast');
  const boost = el('span', 'haul-boost');
  boost.append(icon('boost'));
  const stars = el('span', 'haul-stars');
  stars.setAttribute('aria-hidden', 'true');
  stars.append(icon('star'), icon('star'));
  action.append(icon('hook'), icon('fish'), verb, boost, stars);
  const yard = markedButton('yard', 'Shipyard', () => open('Shipyard'));
  const log = markedButton('book', 'Logbook', () => open('Logbook'));
  controls.append(yard, action, log);
  const bottom = el('div', 'haul-bottom');
  bottom.append(hint, effortBar, controls);
  const panel = el('div', 'haul-panel');
  const title = el('strong', '');
  const header = el('div', 'haul-header');
  const closeButton = button('', 'Back', close);
  header.append(title, closeButton);
  const body = el('div', 'haul-body');
  const shellNote = el('div', 'haul-shells');
  shellNote.setAttribute('role', 'status');
  shellNote.hidden = true;
  let shellUntil = 0;
  panel.append(header, shellNote, body);
  panel.hidden = true;
  const plunge = button('haul-plunge', '', startDive);
  const diveName = el('span', '', 'Dive');
  plunge.append(icon('manta'), diveName);
  const reef = el('div', 'haul-reef');
  const ascent = button('haul-ascent', '↑', () => surface(false));
  ascent.setAttribute('aria-label', 'Surface');
  const score = el('div', 'haul-score');
  const pearls = el('strong', ''), sync = el('span', ''), goal = el('small', '');
  score.append(icon('pearl'), pearls, sync, goal);
  const turn = el('div', 'haul-turn');
  const prompt = el('div', 'haul-instruction');
  const instruction = el('b', '');
  const rescue = el('span', 'haul-rescue');
  const lights = Array.from({ length: RESCUE }, () => el('i', ''));
  rescue.setAttribute('role', 'img');
  rescue.append(icon('calf'), ...lights);
  prompt.append(rescue, instruction);
  const lanes = ['Left', 'Middle', 'Right'].map((name, i) => {
    const b = button('haul-lane', ['←', '↑', '→'][i]!, () => steer(i - 1));
    b.setAttribute('aria-label', name);
    turn.append(b);
    return b;
  });
  const upcoming = el('div', 'haul-upcoming');
  upcoming.setAttribute('aria-hidden', 'true');
  const signs = Array.from({ length: 4 }, () => el('i', ''));
  upcoming.append(...signs);
  const result = el('div', 'haul-finish');
  reef.append(ascent, score, prompt, turn, result, upcoming);
  reef.hidden = true;
  root.append(canvas, shade, edge, omen, top, beacon, foe, message, friend, bottom, panel, plunge, reef);
  if (!view) root.append(el('div', 'haul-blind', 'Text mode · 3D needs WebGL 2'));
  // Last, so it is over the catch's banner on a short tile and over the text mode's label.
  root.append(cheers);
  host.classList.add('haul-host');
  host.tabIndex = 0;
  host.append(root);
  host.focus({ preventScroll: true });

  const others = new Map<string, BoatFrame>();
  const catches = crewCatches();
  const pauses = breaks();
  let settled = false, kettles = 0;
  const discoveries = new Set<number>();
  let freshCatch = false, landing = 0;
  const pulls: Pulls = new Map();
  // Venturing: fishing the water beyond the boat's own, until the skipper sails home or the page closes. `fished`:
  // which of the home waters the next cast goes into.
  let far = false;
  const fished = () => far && beyond(s.hull) >= 0 ? beyond(s.hull) : depth;
  let depth = s.hull, pin = SPECIES.findIndex((_, i) => !!s.best[i]);
  let page: Panel | null = null, tank = -1, fitting = -1, rotation = 0;
  // `inside`: what the fish on the line has swallowed on the way up, first to last.
  let cast: { prize: Prize; inside: Prize[]; bite: number; left: number; sounded: boolean; beats: number; challenge?: BoatFrame['challenge']; gulped?: number } | null = null;
  // How long the fight has lasted, in ms. A test holds it (`__daveHaulFight`), as it holds the room's clock.
  let heldFight: number | undefined, fear = 0, thumps = 0;
  const fought = (now: number) => heldFight ?? now - cast!.bite;
  let trophy: Prize | null = null, raisedAt = 0, newsUntil = 0, again = 0;
  let towing = false, stroke = '', towStart = 0, mend = 0;
  let line = fight(0, 0), painted = line.meter(0, s, false);
  let perfectPulls = 0;
  // The run lasts as long as the game stays open. Only its record is kept. The golden casts it has earned are owed
  // until casts that can take them: a guardian or a Titan in such a place is what it is.
  let streak = 0, owed = 0, bestRun = local.read('haulRun');
  let rig = 0;
  const glass = () => atlas.sea && rig === 2;
  // One heart: the glass rig's bargain, and a line out of its depth (not a boss's or the crew's salvage out there).
  const brittle = () => !!glass() || (far && !!cast && cast.prize.id < 25);
  const lives = () => heartsOf(odds, brittle()) - line.misses;
  // What a line out of its depth takes: a spare heart is worth one slip out there as well.
  const slip = () => heartsOf(odds, true) > 1 ? 'two slips lose the fish' : 'one slip loses the fish';
  const rigNames = ['Balanced', 'Prism', 'Glass cannon'];
  let heardShower = -1, passed = -1, groans = 0;
  let paintedAt = -Infinity;
  function aim(now: number) {
    return line.meter((now - (cast?.bite ?? towStart)) / 1000, s, catches.boosted);
  }
  let run: Dive | null = null, guardian: Prize | null = null;
  let lit = 0;
  // Risk another dive for a heavier guardian, or cash in by landing it. Only landed records persist.
  let rounds = 0, stake = 0, gilded = false;
  function track() {
    return atlas.sea ? onRoute(atlas) ? atlasTrack(atlas) : ATLAS + (atlas.sea - 1) * 30 :
      Math.min(ATLAS - 1, depth + rounds);
  }
  const titanReady = () => onRoute(atlas) && contract(atlas).boss;
  // Any friend's dive can be joined, but only one that asks as much as my own moves my voyage along.
  // With a guardian at stake the button names a risk, so it offers no other course than that one.
  const counts = (course: number) => credits(course, track());
  const offered = (d: Diver) => !rounds || (d.track ?? 0) === track();
  let testTide: number | undefined;
  let testAge: number | undefined;
  const age = () => testAge ?? Math.max(0, (game.roomNow() ?? Date.now()) - at);
  const tide = () => tideAt(testTide ?? age(), at);
  let current = tide().tide;
  let wreckAt: number | undefined, heardLanterns = -1;
  let honked: number | undefined, lastQuack = -Infinity;
  // Every show over the harbour that is not over yet, mine and my friends', whether or not they are still here.
  // `from`: when I first heard of it.
  let shows: (Show & { key: string; name: string; from: number })[] = [];
  let fired = -Infinity, opened = -Infinity;
  let booms = 0;
  function celebrate(key: string, { at, of }: Show) {
    const now = age() / 1000;
    // Not one that is long over or far off, by a clock that is not the room's.
    if (over({ at, of }, now) || at / 1000 > now + 10 || shows.some(show => show.key === key && show.at === at)) return;
    shows.push({ key, at, of, name: faceOf(key).name, from: now });
  }
  // Mine. A salute for a boat is not worth another while one of mine is still on.
  // Nobody settles down for a cocoa in the middle of it. Whoever has one already keeps it.
  const spellbound = (key: string, now: number) => shows.length > 0 && pauses.cocoa(key, now) < 0;
  function fireworks(of: number, wait: number) {
    if (of === BOAT && shows.some(show => show.key === me)) return;
    celebrate(me, { at: Math.round(age() + wait), of });
    send();
  }
  const known = (i: number) => !!s.best[i] || s.shared.includes(i);
  const mine = () => pulls.get(who) ?? 0;
  const frame = (): BoatFrame => {
    const caught = trophy && performance.now() - raisedAt < SHOW_MS ? trophy.id : -1;
    return {
      hull: s.hull, net: s.net, cast: !!cast, pin, best: s.best[pin] ?? 0,
      challenge: cast?.challenge, honk: honked !== undefined && age() - honked < HORN_MS ? honked : undefined,
      buddy: buddy >= 0 ? buddy : undefined, buddyGold: s.gold.includes(buddy) || undefined, look: look(),
      run: streak >= 2 ? Math.min(9999, streak) : undefined,
      rank: standing(s.landed).rank || undefined,
      gulped: cast?.gulped,
      show: shows.filter(show => show.key === me).map(({ at, of }) => ({ at, of })).at(-1),
      sail: { day: s.day, haul: s.haul, charms: s.charms },
      cheer: sent && performance.now() - sent.at < 4000 ? { to: sent.to, landing: sent.landing } : undefined,
      caught,
      landing, gold: !!trophy?.gold, beta: s.beta, dive: run?.me,
      tide: current, pulls: [...pulls], pulling: towing, raised: wreckAt,
    };
  };
  let sequence = 0;
  const send = () => links.broadcast(packBoat(frame(), ++sequence));
  function canAnswer(now: number) {
    for (const f of others.values()) {
      if (f.honk !== undefined && now >= f.honk && now - f.honk < HORN_MS / 2) return true;
    }
    return false;
  }
  // Cheering: what I last cheered (told to the room for a few seconds), and who has cheered my latest landing.
  let sent: { to: string; landing: number; at: number } | null = null, fansAt = 0;
  const fans = new Set<string>();
  function applaud() {
    const now = performance.now(), fuss = catches.cheerable(now);
    if (!fuss) return;
    catches.cheered();
    sent = { to: whoOf(fuss.key), landing: fuss.landing, at: now };
    play('perfect');
    host.focus({ preventScroll: true });
    send();
    hud();
  }
  function honk() {
    const now = Math.floor(age());
    if (run || page || cast || towing || (honked !== undefined && now - honked < HORN_MS)) return;
    honked = now;
    lastQuack = performance.now();
    play(canAnswer(now) ? 'chorus' : 'quack');
    host.focus({ preventScroll: true });
    send();
  }
  const unlisten = links.listen((key, raw) => {
    const before = others.get(key);
    const f = parseBoat(raw, before);
    if (!f) return;
    others.set(key, f);
    pauses.note(key, { ...f, cast: f.cast || spellbound(key, performance.now()) }, performance.now());
    // The link repeats a boat every quarter second. Never replay a greeting on rejoin
    // or let a whole flock drown out a bite.
    if (before && f.honk !== undefined && f.honk !== before.honk && Math.abs(age() - f.honk) < 1200
      && !cast && !towing && !page && !run && performance.now() - lastQuack > 900) {
      lastQuack = performance.now();
      play(honked !== undefined && Math.abs(f.honk - honked) < HORN_MS / 2 ? 'chorus' : 'quack', .88);
    }
    if (run && f.dive) {
      // If two friends dive together before either invitation arrives, use the earlier start.
      const now = age();
      if (!run.next && (f.dive.track ?? 0) === run.track && f.dive.start < run.me.start && now - f.dive.start < 3300) {
        run = dive(f.dive.start, now, run.track);
      }
      run.meet(f.dive);
    }
    if (f.sail && hear(s, whoOf(key), faceOf(key).name, f.sail, f.hull)) {
      save();
      if (page === 'Voyage') open(page);
    }
    catches.report(key, f, performance.now());
    if (f.show) celebrate(key, f.show);
    // A friend cheers the fish I just landed: once each, however often the link repeats it.
    if (f.cheer && f.cheer.to === who && f.cheer.landing === landing && !fans.has(key)) {
      fans.add(key);
      fansAt = performance.now();
      play('gift');
      buzz([25, 40, 25]);
    }
    if (f.tide === current) {
      for (const [k, n] of f.pulls) addPull(pulls, k, n);
      if (f.raised !== undefined && total(pulls) >= TARGET) wreckAt = Math.min(wreckAt ?? Infinity, f.raised);
    }
    if (page === 'Crew' && tank < 0 && (!before || f.pin !== before.pin || f.hull !== before.hull || f.best !== before.best || f.buddy !== before.buddy || f.rank !== before.rank)) open(page);
  });
  const unwatch = links.onChange(() => {
    const keys = links.connected();
    for (const k of others.keys()) if (!keys.includes(k)) { others.delete(k); catches.leave(k); pauses.leave(k); fans.delete(k); }
    if (page === 'Crew' && tank < 0) open(page);
    send();
  });

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let payout: { node: HTMLElement; pay: number } | null = null;
  function announce(line: string, detail: string, duration = SHOW_MS) {
    payout = null;
    message.classList.remove('discovery', 'jackpot', 'mythic', 'gulped');
    message.classList.toggle('with-crew', !!others.size);
    message.replaceChildren(el('strong', '', line), el('span', '', detail));
    newsUntil = performance.now() + duration;
    message.hidden = false;
  }
  if (away) announce('Nets', `+${coin(away)} coins`, 5000);
  // Something the notices of the day may ask for. Those it finishes are told together: on the banner of the landing or
  // the dive that did it, or for a few seconds on the page that is open.
  let done: string[] = [];
  function deed(name: Deed, n?: number) { done.push(...tally(s, name, n)); }
  function tellShells() {
    if (!done.length) return;
    const notes = done.map(text => {
      const note = el('div', 'haul-shell');
      note.append(icon('shell'), `Shell · ${text}`);
      return note;
    });
    done = [];
    play('gift');
    if (!page) { message.append(...notes); return; }
    shellNote.replaceChildren(...notes);
    shellUntil = performance.now() + 5000;
  }
  function reward(prize: Prize, perfect: boolean, close = false, inside: Prize[] = []) {
    const fresh = !s.best[prize.id];
    const record = prize.weight > (s.best[prize.id] ?? 0);
    const wreck = depthOf(prize.id) === 5;
    const before = standing(s.landed).rank;
    const out = far && prize.id < 25, home = prize.id === HOME && !s.today.includes(HOME);
    const times = (prize.id >= FIRST ? bounty(atlas) * (glass() ? 5 : rig === 1 ? .5 : 1) : 1) * (wreck ? 1 : heat(streak, .05 + odds.heat));
    let pay = land(s, prize, perfect, times * worth(odds, prize, { perfect, close, far: out }));
    // What it had swallowed comes aboard with it.
    for (const fish of inside) {
      if (!s.best[fish.id]) { discoveries.add(fish.id); log.classList.add('unseen'); }
      pay += land(s, fish, false, times * worth(odds, fish, { far: out }));
    }
    // The day's haul is what the home waters paid. Everyone starts in the same dinghy there, and the Atlas has its crossings.
    if (prize.id < FIRST) s.haul += pay;
    // The fish that makes a rank brings its chest up with it, counted into the one figure on the banner.
    const { rank, name: title } = standing(s.landed);
    const promoted = rank > before;
    if (promoted) {
      const coins = chest(rank, atlas.sea ? 6 + atlas.sea : depth);
      s.coins += coins;
      pay += coins;
    }
    if (!wreck && gilds(++streak)) owed++;
    if (wreck) deed('crew');
    else {
      for (const { id } of [...inside, prize]) {
        const tier = bossFish(id) ? -1 : id % 5;
        deed('land');
        if (out || (id >= FIRST && tier >= 0)) deed('far');
        if (tier < 0) deed('boss');
        if (tier >= 2) deed('rare');
        if (tier >= 3) deed('epic');
      }
      deed('run', streak);
      if (prize.gold) deed('gold');
      if (perfect) deed('perfect');
      if (close) deed('close');
      if (home) deed('home');
    }
    deed('haul', s.haul);
    if (!wreck && streak > bestRun) local.set('haulRun', String(bestRun = Math.min(9999, streak)));
    for (const fish of inside) logCatch(atlas, fish.id, fish.weight >= SPECIES[fish.id]![3], false, false, false, 0);
    const cleared = logCatch(atlas, prize.id, prize.weight >= SPECIES[prize.id]![3], prize.gold, !line.misses, perfect, perfectPulls);
    if (choice === null && creature(prize.id)) choose(prize.id);
    pin = prize.id;
    landing++;
    fans.clear();
    freshCatch = fresh;
    if (fresh) {
      discoveries.add(prize.id);
      log.classList.add('unseen');
    }
    save();
    // A friend's last pull can land this while I am looking at my log, the chart or the crew.
    if (page && tank < 0 && page !== 'Shipyard') open(page);
    raisedAt = performance.now();
    trophy = prize;
    announce(`${prize.gold ? 'Golden ' : ''}${nameOf(prize.id)}`, kg(prize.weight));
    const details = message.lastElementChild!;
    if (fresh) {
      message.classList.add('discovery');
      const badge = el('em', '');
      badge.append(icon('star'), 'New discovery', icon('star'));
      message.prepend(badge);
    } else if (record) details.prepend(el('b', '', 'Record'));
    // Landed with the fish all but away: a ribbon in the red of the fight's last seconds, under a discovery's.
    if (close) details.previousElementSibling!.before(el('em', 'haul-close', 'Close call'));
    if (perfect) details.append(icon('star'), el('span', 'haul-sr', 'Perfect'));
    if (inside.length) message.append(el('small', 'haul-inside', `${inside.map(fish => nameOf(fish.id)).join(' and ')} inside`));
    if (jackpot(prize) || promoted) {
      message.classList.add('jackpot');
      message.classList.toggle('mythic', promoted || bossFish(prize.id) || prize.id % 5 === 4 || prize.gold);
      const tier = cleared ? atlas.route === ROUTES ? 'Atlas complete!' : `Crossing ${atlas.route} cleared` :
        home ? 'Voyage complete!' : promoted ? `Rank up · ${title}` : rarity(prize.id);
      details.prepend(el('b', 'haul-tier', tier));
      if ((cleared || home) && promoted) details.append(el('b', '', title));
      const total = el('div', 'haul-total');
      const node = el('strong', '', '+' + coin(pay));
      node.setAttribute('aria-hidden', 'true');
      total.append(icon('coin'), node, el('span', 'haul-sr', `+${coin(pay)} coins`));
      message.append(total);
      if (!still) payout = { node, pay };
      if (jackpot(prize)) play('jackpot', prize.id % 5 === 4 || bossFish(prize.id) ? 1 : 1.18);
      else play('treasure');
    } else {
      details.append(icon('coin'), '+' + coin(pay), el('span', 'haul-sr', 'coins'));
      play(depthOf(prize.id) === 5 ? 'crew' : fresh || record ? 'discovery' : 'catch');
    }
    buzz(promoted ? [35, 40, 35, 40, 35, 40, 160] : jackpot(prize) ? [35, 40, 35, 40, 120] : 30);
    if (!wreck && streak >= 2) {
      // A jackpot's line is full already: the count alone, as in the wallet.
      if (jackpot(prize)) details.append(icon('flame'), String(streak), el('span', 'haul-sr', 'catches in a row'));
      else details.append(icon('flame'), `${streak} in a row`);
      if (!still) ran.animate([{ scale: 1.45 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
    }
    tellShells();
    send();
    // Once the banner has had its moment.
    if (cleared || home) fireworks(!cleared ? VOYAGE : atlas.route === ROUTES ? WHOLE_ATLAS : CROSSING, 2400);
  }

  // The page of the day waits for the salvage line (`tied` below).
  function letGo() {
    if (!towing) return;
    towing = false;
    if (page === 'Voyage') open(page);
  }
  // Pulls from a late frame still count after time runs out. The same tide pays each contributor just once,
  // even if they leave the game, join again and hear back their own pulls.
  function settle() {
    const t = tide();
    if (current !== t.tide) {
      current = t.tide; pulls.clear(); wreckAt = undefined;
      letGo();
    }
    const key = `${id}/${current}`;
    if (total(pulls) >= TARGET) {
      letGo();
      wreckAt ??= Math.floor(testTide ?? age());
      if (mine() && claim(s, key)) {
        catches.won(current);
        again = performance.now() + 850;
        reward(t.prize, false);
      }
    } else if (towing && !t.active) {
      letGo();
      play('lost');
      announce('Lost at sea', 'Next tide soon');
    }
    return t;
  }

  function invitation(now: number) {
    let first: Diver | undefined;
    for (const { dive } of others.values()) if (dive && offered(dive) && joinable(now - dive.start, dive.track ?? 0)
      && (!first || dive.start < first.start)) first = dive;
    return first;
  }
  function startDive() {
    if (cast || towing || page || run || guardian && atlas.sea) return;
    guardian = null;
    const now = age();
    const invite = invitation(now);
    // A friend on the app from before the Atlas names no course: theirs is the first reef, not mine.
    run = dive(invite?.start ?? Math.floor(now), now, invite ? invite.track ?? 0 : track());
    lit = -1;
    newsUntil = 0; trophy = null;
    root.classList.add('diving');
    reef.hidden = false;
    play('dive');
    host.focus({ preventScroll: true });
    swim(now);
    send();
  }
  function steer(lane: number) {
    if (!run) return;
    swim(age(), lane);
    host.focus({ preventScroll: true });
    send();
  }
  function surface(automatic: boolean) {
    if (!run) return;
    run.advance(age());
    const { target, gates, track: course } = run;
    const finished = run.next === gates.length && (!course || !run.failed);
    // Keep broadcasting the final ring through the celebration. A quick exit would erase the last
    // hit before the other diver hears about it, and bank the reward before their reply arrives.
    if (finished && !automatic) { send(); return; }
    const returnFocus = !automatic || root.contains(document.activeElement);
    const { count, points, together: tandem } = run.score();
    const own = counts(course);
    run = null;
    root.classList.remove('diving');
    reef.hidden = true;
    if (finished) {
      const rate = atlas.sea ? 200 * 2 ** (atlas.sea - 1) : 2 ** depth;
      const pay = Math.round(points * (own ? rate : Math.min(rate, pearlRate(course))) * odds.dive);
      s.coins += pay;
      if (!atlas.sea) s.haul += pay;
      if (count >= target) deed('dive');
      if (tandem) deed('crew');
      deed('haul', s.haul);
      save();
      if (count >= target && own && atlas.sea) {
        if (onRoute(atlas) && atlas.leg < LEGS) atlas.leg++;
        if (!onRoute(atlas)) {
          const id = TITANS + atlas.sea - 1;
          guardian = { id, weight: Math.round(SPECIES[id]![3] * (1 + points / gates.length)), gold: count === gates.length };
        }
        save();
        announce(guardian || titanReady() ? 'Titan awakened!' : `Leg ${atlas.leg}/${LEGS} complete`, `${count}/${gates.length} pearls · +${coin(pay)} coins`);
        play('treasure');
      } else if (count >= target && own) {
        const id = 30 + depth;
        rounds++;
        stake += points;
        gilded ||= count === gates.length;
        guardian = { id, weight: Math.round(SPECIES[id]![3] * (0.6 + stake / 24)), gold: gilded };
        announce(nameOf(id), `${kg(guardian.weight)} · Land it or risk another dive`, 5500);
        play('treasure');
      } else {
        announce(`${count}/${gates.length} pearls`, `+${coin(pay)} coins` + (count < target ? ` · Needed ${target}` : ''));
        play('gift');
      }
      tellShells();
    }
    if (!finished && automatic) {
      announce('Dive lost', `${count}/${target} pearls · Try again`);
      play('lost');
    }
    if (!guardian) { rounds = stake = 0; gilded = false; }
    if (returnFocus) host.focus({ preventScroll: true });
    again = performance.now() + 400;
    hud();
    send();
  }
  function swim(now: number, lane?: number) {
    if (!run) return;
    const elapsed = now - run.me.start;
    const before = run.next;
    run.advance(now, lane);
    if (run.next !== before) {
      if (run.chain) play('pearl', 2 ** ([0, 2, 4, 7, 9, 12][(run.chain - 1) % 6]! / 12));
      else play('strain');
      send();
    }
    if (run.track && run.failed && run.next < run.gates.length) { surface(true); return; }
    if (elapsed >= run.finish) { surface(true); return; }
    const { count, together, split, beacons, bonus } = run.score();
    if (beacons !== lit) {
      if (beacons > 0) play(beacons === RESCUE ? 'rescue' : 'gift', beacons === 2 ? 1.25 : 1);
      lit = beacons;
      lights.forEach((light, i) => light.classList.toggle('lit', i < lit));
      rescue.setAttribute('aria-label', `Calf rescue · ${lit} of ${RESCUE} beacons`);
    }
    const { target, gates } = run;
    label(pearls, `${count}/${gates.length}`);
    label(sync, split ? `✦ ${split} split` : together ? `+ ${together} synced` : '');
    const left = gates.length - target - run.next + count;
    label(goal, left < 0 ? 'Lost' : count >= target ? '✓' : `${left} misses left`);
    goal.classList.toggle('danger', left <= 1);
    const next = run.gates[run.next];
    ascent.hidden = !next;
    result.hidden = !!next;
    turn.hidden = !next;
    upcoming.hidden = !next || !run.track;
    if (!upcoming.hidden && (before !== run.next || !before)) {
      const arrow = (lane: number) => ['←','↑','→'][lane + 1]!;
      signs.forEach((sign, i) => {
        const g = gates[run!.next + i];
        sign.className = g?.rule ?? '';
        label(sign, !g ? '' : g.rule === 'drift' ? '✕' : g.rule === 'pulse' ? '◷' + arrow(g.lane) :
          g.rule === 'switch' ? arrow(g.first) + arrow(g.lane) : arrow(g.lane) + (g.fork === null ? '' : '/' + arrow(g.fork)));
      });
    }
    const tandem = [...others.values()].some(f => f.dive?.start === run!.me.start && (f.dive.track ?? 0) === run!.track);
    const twin = next && next.fork !== null;
    let hint = '';
    if (elapsed < 4000) hint = run.track ? '✕ Drift  ·  ◷ Wait for green' : 'One tap per ring';
    else if (next?.rule === 'drift') hint = '✕  Drift · don’t tap';
    else if (next?.rule === 'pulse') hint = next.at - elapsed > next.window ? 'Wait for green' : 'Go!';
    else if (next?.rule === 'switch') hint = `Double · ${['←','↑','→'][next.first + 1]} then ${['←','↑','→'][next.lane + 1]}`;
    else if (twin && tandem) hint = beacons === RESCUE ? 'Split up · +3' : 'Split to rescue';
    else if (beacons === RESCUE) hint = bonus ? `Calf saved! +${bonus}` : 'Calf saved!';
    else if (twin) hint = run.chain >= 3 ? 'Blue to rescue' : 'Either ring';
    else if (next && run.next >= 4 && run.chain > 1) hint = `×${run.chain}`;
    else if (run.next < 16) hint = tandem ? 'Split to rescue' : '3 in a row → blue';
    rescue.hidden = elapsed < 4000;
    prompt.hidden = !hint;
    label(instruction, hint);
    if (!next) {
      const won = !counts(run.track) ? 'Dive complete!' : !atlas.sea ? 'Guardian awakened!' : onRoute(atlas) ? 'Leg complete!' : 'Titan awakened!';
      label(result, count === gates.length ? 'Perfect dive!' : count >= target ? won : `${count} pearls`);
      return;
    }
    const gap = next.at - (run.gates[run.next - 1]?.at ?? 0);
    lanes.forEach((b, i) => {
      const fork = next.fork === i - 1;
      const wait = next.rule === 'pulse' && next.at - elapsed > next.window;
      const aim = next.rule === 'switch' && !run!.steered ? next.first : next.lane;
      const target = next.rule !== 'drift' && (aim === i - 1 || fork);
      b.classList.toggle('stop', next.rule === 'drift' || (target && wait));
      b.classList.toggle('go', target && !wait && next.rule === 'pulse');
      b.classList.toggle('fork', fork);
      b.classList.toggle('target', target);
      b.classList.toggle('here', run!.steered && run!.me.lane === i - 1);
      if (target) b.style.setProperty('--until', `${Math.min(1, (next.at - elapsed) / gap)}turn`);
    });
  }

  function toggleTow() {
    const t = settle();
    if (!t.active || total(pulls) >= TARGET || cast || performance.now() < mend) return;
    towing = !towing;
    if (towing) {
      towStart = performance.now();
      line = fight(25, Math.random() * 6.28, false, odds);
      play('hook');
    }
    stroke = '';
    hud();
    send();
    host.focus({ preventScroll: true });
  }
  const golden = () => owed > 0 && !cast && !towing && !guardian && !titanReady();
  function act() {
    const now = performance.now();
    const wasTowing = towing;
    const t = settle();
    if (run || page || now < again || (wasTowing && !towing) || (towing && mine() >= LIMIT)) return;
    host.focus({ preventScroll: true });
    if (cast && now < cast.bite) return;
    if (cast && fought(now) >= FIGHT * 1000) { escaped(); return; }
    again = now + 190;
    if (!cast && !towing) {
      const titan = contract(atlas).id;
      const lucky = golden();
      const prize = guardian ?? (titanReady() ? { id: titan, weight: Math.round(SPECIES[titan]![3] * (1 + atlas.route % 10 / 6)), gold: atlas.route % 10 === 9 }
        : hook(atlas.sea ? 6 + atlas.sea : fished(), s.luck + odds.luck + (atlas.sea && rig === 1 ? 6 : 0), Math.random, odds.gold));
      if (lucky) { prize.gold = true; owed--; }
      perfectPulls = 0;
      guardian = null; rounds = stake = 0; gilded = false;
      line = fight(prize.id, Math.random() * 6.28, t.starfall !== null, odds);
      const delay = (1550 + Math.random() * 1550) * odds.wait;
      heldFight = undefined;
      cast = { prize, inside: [], bite: now + delay, left: line.max, sounded: false, beats: 0 };
      if (bossFish(prize.id)) {
        cast.challenge = { id: prize.id, bite: Math.round(age() + delay) };
        play('warhorn');
      }
      newsUntil = 0; trophy = null; stroke = '';
      play('cast', 0.98 + Math.random() * 0.04);
    } else {
      // Judge the marker the player actually saw, unless the page has been asleep.
      const before = line.stars;
      const n = line.strike(now - paintedAt < 100 ? painted : aim(now));
      catches.pull();
      if (!n) {
        stroke = 'Line strained!';
        if (lives() <= 0) {
          if (towing) { towing = false; mend = now + 6000; }
          escaped(true);
          return;
        }
        play('strain');
        buzz(55);
        hud();
        return;
      }
      buzz(n >= 2 ? 22 : 12);
      const perfect = n >= 2;
      if (perfect) perfectPulls++;
      stroke = n === 3 ? 'Counter! +3' : perfect ? 'Perfect!' : 'Nice!';
      // Climb the same scale as the landing tune as the line comes in.
      const pulled = cast ? line.max - cast.left : mine();
      const semitones = [0, 2, 4, 7, 9][Math.min(4, pulled)]!;
      play(n === 3 ? 'counter' : perfect ? 'perfect' : 'reel', 2 ** (semitones / 12));
      if (cast) {
        if (line.stars === 2 && before < 2) {
          cast.prize.gold = true;
          stroke = 'Golden!';
          if (cast.left > n) play('upgrade');
        }
        cast.left -= n;
        if (cast.left <= 0) {
          const { prize, inside } = cast, close = closeCall(fought(now) / 1000);
          const bigger = swallower(prize, chance);
          if (bigger) gulp(bigger, now);
          else {
            cast = null;
            reward(prize, perfect, close, inside);
            again = now + 850;
          }
        }
      } else if (t.active) {
        addPull(pulls, who, mine() + n);
        settle();
      }
    }
    send();
    hud();
  }

  // Something bigger has the fish that was as good as aboard: a new fight, with a new line and all its time.
  const chance = () => exposeHooks ? (window as { __daveHaulGulp?: number }).__daveHaulGulp ?? 1 : Math.random();
  function gulp(prize: Prize, now: number) {
    const gone = cast!.prize;
    line = fight(prize.id, Math.random() * 6.28, line.starlit, odds);
    heldFight = undefined;
    cast = { prize, inside: [...cast!.inside, { ...gone, gold: false }], bite: now + 1100, left: line.max, sounded: false, beats: 0, gulped: Math.round(age() + 1100) };
    stroke = '';
    const n = cast.inside.length + 1;
    announce(`${nameOf(gone.id)} swallowed!`, `Something bigger is on your line. Land ${n > 2 ? `all ${n}` : 'both'}!`, 2600);
    message.classList.add('gulped');
    play('gulp');
    buzz([90, 40, 140]);
  }

  function escaped(snapped = false) {
    // A salvage line that snaps loses no fish, and a run does not end with a fish that was as good as aboard.
    const spared = cast?.inside.length ?? 0;
    const all = spared > 1 ? `all ${spared + 1} fish` : 'both fish';
    const lost = cast && !spared ? streak : 0;
    if (cast && !spared) streak = owed = 0;
    cast = null;
    again = performance.now() + 900;
    if (page === 'Chart' || page === 'Voyage') open(page);
    play('lost');
    buzz([110, 50, 110]);
    announce(snapped ? 'Line snapped' : 'Got away', lost >= 2 ? `Run of ${lost} ended${bestRun > lost ? ` · best ${bestRun}` : ''}`
      : spared ? streak >= 2 ? `With ${all} · your run of ${streak} keeps` : `With ${all}`
      : snapped ? 'Once per sweep · aim for green' : 'Reel within 15s');
    send();
  }

  const upgrades = new Map<Gear, HTMLButtonElement>();
  let launched = false;
  function prices() {
    label(title, `Shipyard · ◉ ${coin(s.coins)}`);
    for (const [part, b] of upgrades) {
      const cost = price(s, part, odds.cost);
      b.disabled = cost === undefined || cost > s.coins || (part === 'hull' && !progressOf(s).ready);
    }
  }
  function close() {
    if (tank >= 0) { open('Logbook'); return; }
    if (fitting >= 0) { open('Shipyard'); return; }
    page = null;
    panel.hidden = true;
    root.classList.remove('in-menu', 'in-tank');
    // A new boat's salute waits until its skipper is back on deck.
    if (launched) { launched = false; fireworks(BOAT, 300); }
    host.focus({ preventScroll: true });
  }
  function row(name: string, detail: string, price: string, press: () => void) {
    const b = button('haul-row', '', press);
    const left = el('span', '');
    left.append(el('b', '', name), el('small', '', detail));
    b.append(left, el('strong', '', price));
    body.append(b);
    return b;
  }
  function aquarium(i: number) {
    tank = i;
    discoveries.delete(i);
    log.classList.toggle('unseen', discoveries.size > 0);
    root.classList.add('in-tank');
    label(title, 'Aquarium');
    const info = el('div', 'haul-specimen');
    info.append(el('strong', '', `${s.gold.includes(i) ? 'Golden ' : ''}${nameOf(i)}`),
      el('small', '', `${rarity(i)} · ${s.best[i] ? kg(s.best[i]!) : 'From a friend'}`));
    const actions = el('div', 'haul-keepsakes');
    if (s.best[i]) actions.append(button('', pin === i ? 'On display' : 'Show to crew', () => { pin = i; send(); aquarium(i); }));
    if (creature(i)) {
      const take = button('haul-buddy', 'Buddy', () => {
        choose(buddy === i ? -1 : i);
        take.setAttribute('aria-pressed', String(buddy === i));
        if (buddy === i) play('gift');
        send();
      });
      take.setAttribute('aria-pressed', String(buddy === i));
      take.title = 'Swim beside your boat';
      take.prepend(icon('heart'));
      actions.append(take);
    }
    info.append(actions);
    const ids = SPECIES.map((_, n) => n).filter(known);
    const cycle = (n: number) => aquarium(ids[(ids.indexOf(i) + n + ids.length) % ids.length]!);
    body.replaceChildren(button('', '‹', () => cycle(-1)), info, button('', '›', () => cycle(1)));
  }
  // Every outfit can be looked at, also the ones a bigger boat brings.
  function fit(i: number) {
    fitting = i;
    root.classList.add('in-tank');
    label(title, 'Wardrobe');
    const mine = i < outfits(), worn = i === look();
    const info = el('div', 'haul-specimen');
    info.append(el('strong', '', OUTFITS[i]), el('small', '', worn ? 'Wearing' : mine ? 'Yours'
      : i < 6 ? `Comes with the ${BOATS[i - 1]}` : 'For completing the Atlas'));
    const wear = button('', worn ? 'Wearing' : 'Wear', () => {
      outfit = i;
      local.set('haulOutfit', String(i));
      play('upgrade');
      send();
      fit(i);
    });
    wear.disabled = !mine || worn;
    info.append(wear);
    const cycle = (n: number) => fit((i + n + OUTFITS.length) % OUTFITS.length);
    body.replaceChildren(button('', '‹', () => cycle(-1)), info, button('', '›', () => cycle(1)));
  }
  function objective() {
    const c = contract(atlas);
    if (!c.ready) return c.progress < c.goal ? `${c.task} · ${c.progress}/${c.goal}` : `Land fish · ${atlas.fish}/${c.fish}`;
    return c.boss ? nameOf(c.id) : `Dive · Leg ${atlas.leg + 1}/3 · ${needed(track())} pearls`;
  }
  function open(p: Panel) {
    const scroll = p === page ? body.scrollTop : 0;
    page = p; tank = fitting = -1;
    root.classList.add('in-menu');
    root.classList.remove('in-tank');
    panel.hidden = false;
    label(title, p);
    body.replaceChildren();
    upgrades.clear();
    if (p === 'Shipyard') {
      const next = BOATS[s.hull + 1];
      const { found, need, guardian: won } = progressOf(s);
      const route = found < need ? `${found}/${need} species in ${WATERS[s.hull]} today`
        : won ? `opens ${WATERS[s.hull + 1]}` : `Dive in ${WATERS[s.hull]} · land the guardian`;
      const details = {
        hull: next ? `${next} · ${route}` : BOATS[s.hull]!,
        net: `${coin(income(s) * odds.nets)} coins/min · up to 2 hours away`,
        reel: 'Wider perfect zone', luck: 'More rare and golden finds',
      };
      for (const part of Object.keys(GEAR) as Gear[]) {
        const g = GEAR[part];
        const cost = price(s, part, odds.cost);
        const had = s[part];
        upgrades.set(part, row(`${g.name} · ${s[part]}/${g.cost.length}`, details[part], cost === undefined ? 'Max' : `◉ ${coin(cost)}`, () => {
          const sailed = buy(s, part, Date.now(), odds) && part === 'hull';
          if (s[part] > had) { deed('gear'); play('upgrade'); tellShells(); send(); }
          if (sailed) {
            launched = true;
            far = false;
            s.top = Math.max(s.top, s.hull);
            if (!guardian) depth = s.hull;
          }
          save();
          // A new boat brings a charm.
          open(sailed ? 'Voyage' : p);
        }));
      }
      prices();
      row(`Outfit · ${OUTFITS[look()]}`, `${outfits()} of ${OUTFITS.length} · ${s.top < 4 ? 'A new one with every new boat' : 'The last one is for the whole Atlas'}`,
        'Wardrobe', () => fit(look()));
      if (unlocked()) {
        const cost = forgeCost(atlas);
        row(`Forge · ${atlas.forge}/20`, `×${bounty(atlas)} Atlas payouts · +25% per level, for good`, atlas.forge === 20 ? 'Max' : '◉ ' + compact(cost), () => {
          if (atlas.forge < 20 && s.coins >= cost) {
            s.coins -= cost; atlas.forge++; save(); play('upgrade'); open(p);
          }
        }).disabled = atlas.forge === 20 || s.coins < cost;
        body.append(el('h3', '', 'Atlas tackle · This trip'));
        rigNames.forEach((name, i) => {
          row(name, ['Standard line', '+6 lure levels · Half pay', '×5 pay · One heart less'][i]!,
            rig === i ? 'Equipped' : 'Equip', () => { rig = i; play('upgrade'); open(p); }).disabled = rig === i || !!cast;
        });
      }
      body.append(el('p', '', 'Boats and gear last for the day. Land local species and dive for each guardian to sail on.'));
    } else if (p === 'Chart') {
      body.append(el('h3', '', `Atlas · ${atlas.route}/${ROUTES} crossings`));
      if (!unlocked()) body.append(el('p', '', s.best[HOME] ? 'Your crossings are kept. Sail the Leviathan again to go on.' : 'Land the Midnight Trench guardian to open 10 more seas.'));
      else {
        const c = contract(atlas);
        if (atlas.route < ROUTES) {
          const card = el('div', 'haul-contract');
          card.append(el('strong', '', `#${atlas.route + 1} · ${c.name} · ${SEAS[frontier(atlas)]![0]}`),
            el('small', '', `◆ ${atlas.leg}/3 dives · ${Math.min(atlas.fish, c.fish)}/${c.fish} fish · ${c.task} ${c.progress}/${c.goal}`),
            el('span', '', c.boss ? `Challenge ${nameOf(c.id)}` : 'Complete all three to face the Titan'));
          body.append(card);
        } else body.append(el('p', '', '★ Atlas complete · Master of the ten seas'));
        for (let i = frontier(atlas); i >= 0; i--) {
          const here = atlas.sea === i + 1;
          row(SEAS[i]![0], `${Math.min(10, atlas.route - i * 10)}/10 crossings`, here ? 'Here' : 'Sail', () => {
            atlas.sea = i + 1; far = false; save(); close();
          }).disabled = here || !!cast || !!guardian;
        }
      }
      body.append(el('h3', '', 'Home waters'));
      WATERS.slice(0, 5).forEach((water, i) => {
        const found = s.best.slice(5 * i, 5 * i + 5).filter(Boolean).length;
        // The first water the boat is not built for can be ventured into: its fish, on a line with a heart less.
        const out = i === beyond(s.hull);
        row(water, out ? `Uncharted · ${heartsOf(odds, true) > 1 ? 'two hearts' : 'one heart'} · ${found}/5 landed` : `${BOATS[i]} · ${found}/5 landed · ${s.best[i + 30] ? '★' : '☆'}`,
          !atlas.sea && i === fished() ? 'Here' : out ? 'Venture' : i > s.hull ? 'Locked' : 'Sail', () => {
            const set = out && !far;
            far = out; atlas.sea = 0;
            if (!out) depth = i;
            save(); close();
            if (set) {
              announce('Uncharted waters', `Your ${BOATS[s.hull]} is out of its depth · ${slip()}`, 5000);
              play('warhorn');
            }
          }).disabled = (i > s.hull && !out) || !!cast || !!guardian;
      });
      if (guardian) body.prepend(el('p', '', 'Finish the challenge before sailing.'));
      if (cast) body.prepend(el('p', '', 'Finish your cast to sail.'));
    } else if (p === 'Voyage') {
      const weather = weatherOf(s.day);
      label(title, `${weekday(s.day)} · ${weather.name}`);
      body.append(el('p', 'haul-weather', weather.about));
      // The line that is out was made for the charms on board, and it belongs to this day.
      const tied = cast ? 'Finish your cast' : towing ? 'Let go of the salvage' : '';
      if (today() > s.day) row('A new day has begun', 'Another weather, a new dinghy, new notices', 'Set sail', () => {
        newDay();
        odds = powers(s.day, s.charms);
        far = false; depth = atlas.sea = rig = streak = owed = 0;
        save(); play('dive'); send(); open(p);
      }).disabled = !!tied || !!guardian;
      if (today() > s.day && (tied || guardian)) body.append(el('p', '', `${tied || 'Finish the challenge'} before setting sail.`));
      if (morning) body.append(el('p', '', morning));
      const lay = String(s.cards), cards = offer(s);
      if (cards.length) {
        if (String(cards) !== lay) save();
        body.append(el('h3', '', 'Choose a charm for today'));
        for (const i of cards) {
          const card = row(CHARMS[i]!.name, CHARMS[i]!.about, 'Take', () => {
            if (!take(s, i)) return;
            odds = powers(s.day, s.charms);
            save(); play('upgrade'); send(); open(p);
          });
          card.classList.add('haul-card');
          card.disabled = !!tied;
        }
        if (tied) body.append(el('p', '', `${tied} before taking one.`));
        if (keeps(s.shells, 'again') && !s.dealt) row('Second look', 'Other charms, once for each pick', 'Deal again', () => {
          dealAgain(s); save(); play('cast'); open(p);
        });
      }
      const line = (mark: Node | string, name: string, about: string, end = '') => {
        const item = el('div', 'haul-line'), text = el('span', '');
        text.append(el('b', '', name), el('small', '', about));
        item.append(mark, text, el('strong', '', end));
        body.append(item);
        return item;
      };
      if (s.charms.length) {
        body.append(el('h3', '', 'On board'));
        for (const i of s.charms) line(icon('charm'), CHARMS[i]?.name ?? '?', CHARMS[i]?.about ?? '');
      }
      body.append(el('h3', '', `Notices of the day · ${shellsToday(s)}/5`));
      notices(s.day).forEach(({ goal, text }, i) => {
        const n = s.done[i] ?? 0, done = n >= goal;
        line(icon('shell'), text, '', done ? '✓' : `${compact(n)}/${compact(goal)}`).classList.toggle('done', done);
      });
      body.append(el('h3', '', 'Today’s haul'));
      [{ name: 'You', haul: s.haul, hull: s.hull }, ...s.heard].sort((a, b) => b.haul - a.haul)
        .forEach((h, i) => line(`${i + 1}`, h.name, BOATS[h.hull]!, `◉ ${compact(h.haul)}`));
      const next = KEEPSAKES.find(k => k.at > s.shells);
      body.append(el('h3', '', `Shells · ${s.shells}`),
        el('p', '', next ? `They stay, and bring something for good. ${next.at - s.shells} more: ${next.name}.` : 'They stay. You have found everything they bring.'));
      for (const k of KEEPSAKES) line(icon('shell'), k.name, k.charm === undefined ? k.about : `New charm · ${CHARMS[k.charm]!.about}`,
        s.shells >= k.at ? '✓' : String(k.at)).classList.toggle('done', s.shells >= k.at);
      if (s.log.length) {
        const best = Math.max(...s.log.map(l => l.haul));
        body.append(el('h3', '', `Past voyages · best ◉ ${compact(best)}`));
        for (const l of s.log.slice(-7).reverse()) line(icon('sun'), `${weekday(l.day)} · ${weatherOf(l.day).name}`,
          `${BOATS[l.hull]} · ${l.shells}/5 shells`, `◉ ${compact(l.haul)}`);
      }
    } else if (p === 'Logbook') {
      label(title, `Logbook · ${SPECIES.filter((_, i) => known(i)).length}/${SPECIES.length}`);
      const { rank, name, next } = standing(s.landed);
      body.append(el('p', '', `${name} · ${s.landed} landed · ${next - s.landed} to ${rankName(rank + 1)}`));
      SPECIES.forEach((_, i) => {
        if (i % 5 === 0 && i <= TITANS) body.append(el('h3', '', WATERS[depthOf(i)]));
        if (i === 30) body.append(el('p', '', 'Dive in each sea. A perfect run draws out gold.'));
        if (!known(i)) { body.append(el('div', 'haul-unknown', '· · ·')); return; }
        const entry = row(`${s.gold.includes(i) ? '★ ' : ''}${nameOf(i)}`, buddy === i ? `♥ Buddy · ${rarity(i)}` : rarity(i),
          s.best[i] ? kg(s.best[i]!) : 'Gift', () => aquarium(i));
        if (discoveries.has(i)) {
          entry.classList.add('unseen');
          entry.prepend(el('span', 'haul-sr', 'New discovery'));
        }
      });
    } else {
      body.append(el('p', '', 'Collect a copy for your logbook. Gifts don’t count for records.'));
      const tip = el('p', 'haul-boost-tip', 'A friend’s catch widens the green zone for your next pull.');
      tip.prepend(icon('boost'));
      body.append(tip);
      for (const [key, f] of [[me, frame()] as const, ...others]) {
        const own = key === me, found = f.pin >= 0;
        const member = row(`${own ? 'You' : faceOf(key).name} · ${BOATS[f.hull]}`, found ? `${nameOf(f.pin)} · ${kg(f.best)}` : 'No catch yet',
          own ? 'Logbook' : found && !known(f.pin) ? 'Collect' : '—', () => {
            if (own) { open('Logbook'); return; }
            if (!known(f.pin)) {
              s.shared.push(f.pin);
              if (choice === null && creature(f.pin)) choose(f.pin);
              save(); send(); play('gift');
            }
            aquarium(f.pin);
          });
        member.disabled = !own && (!found || known(f.pin));
        if (f.buddy !== undefined) member.firstElementChild!.append(el('small', 'haul-companion', `♥ ${nameOf(f.buddy)}`));
        if (f.sail?.day === s.day) member.firstElementChild!.append(el('small', 'haul-build',
          [`◉ ${compact(f.sail.haul)} today`, ...f.sail.charms.flatMap(i => CHARMS[i]?.name ?? [])].join(' · ')));
        const badge = [f.beta && '★ Beta tester', f.rank && rankName(f.rank)].filter(Boolean).join(' · ');
        if (badge) member.firstElementChild!.prepend(el('span', 'haul-beta', badge));
      }
      if (!others.size) body.append(el('p', '', 'Invite a friend to salvage together.'));
    }
    body.scrollTop = scroll;
  }

  function pips(node: HTMLElement, n: number, max: number) {
    if (node.childElementCount !== max) {
      node.replaceChildren(...Array.from({ length: max }, () => el('i', '')));
      node.setAttribute('role', 'progressbar');
      node.setAttribute('aria-label', node === together ? 'Crew pulls' : 'Your pulls');
      node.setAttribute('aria-valuemax', String(max));
    } else if (node.getAttribute('aria-valuenow') === String(n)) return;
    node.setAttribute('aria-valuenow', String(n));
    for (let i = 0; i < max; i++) node.children[i]!.classList.toggle('filled', i < n);
  }
  function timerRing(node: HTMLElement, left: number, max: number) {
    label(node, String(Math.ceil(left)));
    node.style.setProperty('--remaining', (Math.ceil(left * 5) / (max * 5)) + 'turn');
    node.classList.toggle('urgent', left <= 5);
  }
  function hud() {
    const now = performance.now();
    const t = settle();
    // Something vast passes below (`tideAt`): a call from the deep, and a line that explains nothing. Not for a
    // diver, who has a sea of their own, not over a page, and not while a boss has the water (as in the scene). Whoever
    // comes to it in its last seconds gets the line without the call, which would outlast the shadow.
    const passing = !run && !page && t.below !== null && !cast?.challenge && ![...others.values()].some(f => f.challenge);
    // What the fireworks are for, under a friend's: they cannot see that friend's banner.
    const sky = age() / 1000;
    shows = shows.filter(show => !over(show, sky));
    const news = !run && !page ? shows.find(({ key, at }) => key !== me && sky >= at / 1000 + 1 && sky < at / 1000 + 7) : undefined;
    if (news || passing) {
      label(omen, news ? `${news.name} ${FEATS[news.of]}` : WHISPERS[t.tide % WHISPERS.length]!);
      omen.classList.toggle('feast', !!news);
    }
    if (passing && passed !== t.tide && t.below! < PASSAGE - 4) {
      passed = t.tide;
      if (play('deep', 1, .85)) groans++;
    }
    omen.classList.toggle('shown', message.hidden === true && (!!news || passing && t.below! < PASSAGE - 3));
    // Nothing to do for a while, so the kettle goes on. It is heard as I settle down, and not over a page.
    pauses.note(me, { cast: !!cast || spellbound(me, now), pulling: towing, dive: run }, now);
    const resting = pauses.cocoa(me, now) >= 0;
    if (resting !== settled) {
      settled = resting;
      if (resting && !page && play('cocoa', 1, .7)) kettles++;
    }
    // The heart is there whatever I am doing, in the horn's place: a cheer costs no cast.
    const fuss = catches.cheerable(now);
    cheer.hidden = !fuss;
    if (fuss) {
      const name = `Cheer ${faceOf(fuss.key).name}`;
      if (cheer.title !== name) { cheer.title = name; cheer.setAttribute('aria-label', name); }
    }
    // Who cheered my catch, for a few seconds after the latest of them.
    const clapping = fans.size > 0 && now - fansAt < 4000;
    if (clapping) label(cheers, `♥ ${[...fans].map(key => faceOf(key).name).join(', ')} ${fans.size > 1 ? 'cheer' : 'cheers'}!`);
    if (cheers.hidden === clapping) cheers.hidden = !clapping;
    if (run) { swim(age()); return; }
    const busy = !!cast || towing || !!guardian && !!atlas.sea;
    horn.hidden = busy || !!fuss;
    dayButton.hidden = busy;
    const dawn = today() > s.day, picking = due(s) > 0;
    const dayName = dawn ? 'A new day has begun' : picking ? 'Today’s voyage · a charm is waiting' : 'Today’s voyage';
    if (dayButton.title !== dayName) { dayButton.title = dayName; dayButton.setAttribute('aria-label', dayName); }
    dayButton.classList.toggle('unseen', dawn || picking);
    if (shellNote.hidden !== (now >= shellUntil)) shellNote.hidden = now >= shellUntil;
    // Nobody has charted a dive out there.
    plunge.hidden = busy || far;
    const ms = age();
    const remaining = honked === undefined ? 0 : Math.max(0, honked + HORN_MS - ms);
    if (horn.disabled !== (remaining > 0)) horn.disabled = remaining > 0;
    if (remaining) horn.style.setProperty('--cooldown', Math.ceil(remaining / 100) * 100 / HORN_MS + 'turn');
    const answering = canAnswer(ms);
    horn.classList.toggle('answer', !remaining && answering);
    plunge.classList.toggle('risk', !!guardian);
    const invite = invitation(age());
    label(diveName, guardian ? `Risk · ${needed(track())}` : !invite ? 'Dive' : counts(invite.track ?? 0) ? 'Join dive' : 'Ride along');
    plunge.classList.toggle('invited', !!invite);
    if (cast && now >= cast.bite && fought(now) >= FIGHT * 1000) escaped();
    if (cast && now >= cast.bite && !cast.sounded) { cast.sounded = true; play('bite'); buzz([40, 50, 40]); }
    // The fish is nearly away: red closes in from the edges, and a heart beats ever faster, in the ear and in the hand.
    const peril = cast && now >= cast.bite ? dread(fought(now) / 1000, lives() <= 1) : null;
    if ((peril?.level ?? 0) !== fear) edge.style.setProperty('--dread', String(fear = peril?.level ?? 0));
    if (cast && peril && peril.beats > cast.beats) {
      cast.beats = peril.beats;
      if (play('heart', 1, .55 + .45 * peril.level)) thumps++;
      buzz([20, 60, 30]);
      if (!still) edge.animate([{ opacity: Math.min(1, peril.level + .3) }, { opacity: .85 * peril.level }], { duration: 380, easing: 'ease-out' });
    }
    if (message.hidden !== (now >= newsUntil)) message.hidden = now >= newsUntil;
    if (payout) {
      const f = Math.min(1, (now - raisedAt) / 790);
      label(payout.node, '+' + coin(Math.floor(payout.pay * (1 - (1 - f) ** 3))));
      if (f >= 1) payout = null;
    }
    label(money, s.coins >= 1000000 ? compact(s.coins) : coin(s.coins));
    label(rate, s.net ? `+${compact(income(s) * odds.nets)}/min` : '');
    rate.hidden = streak >= 2;
    ran.hidden = streak < 2;
    if (streak >= 2) {
      label(ranCount, String(streak));
      label(ranBonus, `+${Math.round(100 * (heat(streak, .05 + odds.heat) - 1))}%`);
      const name = `Run of ${streak} catches · coins +${ranBonus.textContent!.slice(1)}`;
      if (ran.title !== name) ran.title = name;
    }
    label(count, String(1 + others.size));
    const crewName = `Crew ${count.textContent}`;
    if (crew.getAttribute('aria-label') !== crewName) crew.setAttribute('aria-label', crewName);
    label(place, atlas.sea ? SEAS[atlas.sea - 1]![0] : WATERS[fished()]!);
    chart.classList.toggle('far', far);
    label(routeBar, onRoute(atlas) ? `#${atlas.route + 1} · ◆ ${atlas.leg}/3` :
      unlocked() ? atlas.route === ROUTES ? '★ Atlas' : 'Open Atlas' : '');
    wallet.title = coin(s.coins);
    if (page === 'Shipyard' && fitting < 0) prices();
    const progress = total(pulls);
    const waiting = !!cast && now < cast.bite;
    const maxed = towing && mine() >= LIMIT;
    const starlit = cast ? line.starlit : !guardian && !titanReady() && !towing && t.starfall !== null;
    if (t.starfall !== null && heardShower !== t.tide && !page) {
      heardShower = t.tide;
      play('starfall');
    }
    stars.hidden = !starlit;
    action.classList.toggle('starlit', starlit);
    if (starlit) {
      stars.firstElementChild!.classList.toggle('lit', !!cast && line.stars > 0);
      stars.lastElementChild!.classList.toggle('lit', !!cast && line.stars === 2);
    }
    zone.classList.toggle('starlit', starlit);
    const boss = cast && bossFish(cast.prize.id) ? cast.prize.id : -1;
    foe.hidden = boss < 0;
    root.classList.toggle('showdown', boss >= 0);
    if (boss >= 0) {
      label(foeTier, `${rarity(boss)} · ${place.textContent}`);
      label(foeName, nameOf(boss));
      foeLife.style.width = `${100 * Math.max(0, cast!.left) / line.max}%`;
    }
    beacon.hidden = boss >= 0 || !t.active || !others.size && !towing || progress >= TARGET;
    beacon.disabled = !!cast || now < mend;
    if (!beacon.hidden) {
      label(join, now < mend ? `Repair ${Math.ceil((mend - now) / 1000)}` : towing ? 'Let go' : cast ? '' : 'Join');
      timerRing(clock, 38 - t.since, 38);
      pips(together, progress, TARGET);
      const name = `${now < mend ? 'Repairing' : towing ? 'Let go' : cast ? 'Finish cast to help' : 'Join salvage'} · ${progress}/${TARGET} · ${clock.textContent}s`;
      if (beacon.getAttribute('aria-label') !== name) beacon.setAttribute('aria-label', name);
    }
    action.disabled = waiting || maxed;
    label(verb, waiting ? cast!.inside.length ? 'Swallowed!' : 'Casting…' : cast ? 'Reel' : towing ? maxed ? 'Holding' : 'Haul!' : guardian || titanReady() ? 'Challenge' : 'Cast');
    action.classList.toggle('challenge', !!guardian || titanReady() || !!cast && bossFish(cast.prize.id));
    action.classList.toggle('reeling', !!cast || towing);
    if (boost.hidden === catches.boosted) {
      boost.hidden = !catches.boosted;
      zone.classList.toggle('boosted', catches.boosted);
    }
    const description = [starlit ? 'Starfall. Two perfect pulls in a row turn the fish golden.' : '',
      catches.boosted ? 'Crew boost. Wider green zone for your next pull.' : ''].filter(Boolean).join(' ');
    if (description !== (action.getAttribute('aria-description') ?? '')) {
      if (description) action.setAttribute('aria-description', description);
      else action.removeAttribute('aria-description');
    }
    effortBar.hidden = waiting || maxed || !(cast || towing);
    if (!effortBar.hidden) {
      paintedAt = now;
      const previous = painted;
      painted = aim(now);
      if (painted.surge && (!previous.surge || previous.lap !== painted.lap)) play('surge');
      // A drum for every sweep of a boss, two notes turn about.
      else if (boss >= 0 && previous.lap !== painted.lap) play('drum', painted.lap % 2 ? 1 : .84);
      gauge.classList.toggle('surge', painted.surge);
      marker.style.left = `${painted.position * 100}%`;
      zone.style.width = `${painted.width * 100}%`;
      zone.style.left = `${painted.center * 100}%`;
      zone.style.setProperty('--sweet', `${40 * odds.sweet}%`);
      gauge.classList.toggle('spent', !painted.ready);
      gauge.classList.toggle('on-star', starlit && painted.ready && painted.perfect);
      gauge.classList.toggle('in-zone', painted.ready && Math.abs(painted.position - painted.center) < painted.width / 2);
      label(hearts, '♥'.repeat(Math.max(1, lives())));
      hearts.classList.toggle('strained', !!line.misses);
      pips(progressBar, cast ? line.max - cast.left : mine(), cast ? line.max : LIMIT);
      countdown.hidden = !cast;
      if (cast) timerRing(countdown, FIGHT - fought(now) / 1000, FIGHT);
    }
    const starHint = !cast ? (message.hidden ? 'Starfall · Cast now' : '') :
      line.stars === 2 ? 'Golden! Reel it in' : 'Gold · 2 perfect pulls in a row';
    const target = painted.surge ? 'Wait or hit gold · +3' : 'Tap on green';
    const mission = onRoute(atlas) && !cast && !towing && message.hidden ? objective() : '';
    const lucky = golden();
    action.classList.toggle('gilded', lucky);
    // With nothing else to say between casts, the next rank when it is three fish away or nearer.
    const { rank, next } = standing(s.landed);
    const climb = next - s.landed <= 3 && message.hidden ? `${next - s.landed === 1 ? '1 catch' : `${next - s.landed} catches`} to ${rankName(rank + 1)}` : '';
    // On a break, who else is on theirs, and that a run waits for its skipper.
    const company = [...others.keys()].filter(key => pauses.cocoa(key, now) >= 0);
    const cocoa = resting && message.hidden ? `Cocoa break${!company.length ? '' : ` with ${company.length > 1 ? `${company.length} friends` : faceOf(company[0]!).name}`}${
      streak >= 2 ? ` · your run of ${streak} keeps` : ''}` : '';
    label(hint, (lucky && message.hidden ? 'Next cast is golden' : '') || mission || (maxed ? 'Waiting for crew' : starlit && (effortBar.hidden || painted.ready) ? starHint :
      effortBar.hidden ? climb || (far && message.hidden ? `Uncharted waters · ${slip()}` : cocoa || (message.hidden ? dawn ? 'A new day has begun' : picking ? 'A charm is waiting for you' : '' : '')) : painted.ready ? target : stroke));
    catches.expire(now);
    const calls = [...catches.active].map(([key, lift]) => {
      const run = depthOf(lift.id) === 5 ? 0 : others.get(key)?.run ?? 0;
      return `${faceOf(key).name} · ${lift.gold ? 'Golden ' : ''}${nameOf(lift.id)}${run >= 3 ? ` · ${run} in a row` : ''}`;
    });
    for (const [key, f] of others) if (f.challenge && showdown(f.challenge.id, (age() - f.challenge.bite) / 1000)) {
      calls.push(`${faceOf(key).name} · challenges ${nameOf(f.challenge.id)}`);
    }
    for (const [key, f] of others) if (gulping(f, age() / 1000)) calls.push(`${faceOf(key).name} · something bigger swallowed the catch`);
    if (news) calls.push(omen.textContent!);
    if (!busy && (answering || remaining > HORN_MS / 2)) {
      const mine = { honk: honked };
      const flock = [mine, ...others.values()];
      calls.push(flock.some(f => duckTime(ms, f, flock)?.together) ? 'Duck parade!' : 'Quack!');
    }
    label(friend, calls.join(' / '));
  }

  function keydown(e: KeyboardEvent) {
    if (run) {
      if (e.key === 'Escape') surface(false);
      const keys = [['ArrowLeft','KeyA','Digit1'], ['ArrowUp','ArrowDown','KeyS','KeyW','Digit2'], ['ArrowRight','KeyD','Digit3']];
      const lane = keys.findIndex(list => list.includes(e.code));
      if (lane >= 0) { e.preventDefault(); if (!e.repeat) steer(lane - 1); }
      return;
    }
    if (e.key === 'Escape' && page) close();
    if (e.code === 'Space' && !page && (e.target === host || e.target === action)) {
      e.preventDefault();
      if (!e.repeat) act();
    }
  }
  host.addEventListener('keydown', keydown);
  canvas.onclick = e => {
    if (run) steer(Math.min(2, Math.floor(3 * e.offsetX / canvas.clientWidth)) - 1);
    else if (!page) act();
  };
  let drag = 0;
  canvas.onpointerdown = e => {
    if (tank >= 0 || fitting >= 0) { canvas.setPointerCapture(e.pointerId); drag = e.clientX; }
  };
  canvas.onpointermove = e => {
    if ((tank >= 0 || fitting >= 0) && canvas.hasPointerCapture(e.pointerId)) { rotation += (e.clientX - drag) / 70; drag = e.clientX; }
  };

  // Thunder for every bolt in the room, quieter for a friend's. A frame heard twice or late brings no second one,
  // and whoever arrives between two bolts waits for the next.
  const heard = new Map<string, number>();
  function thunder() {
    const at = age();
    for (const [key, c] of [[me, cast?.challenge] as const, ...[...others].map(([key, f]) => [key, f.challenge] as const)]) {
      const fight = c && showdown(c.id, (at - c.bite) / 1000);
      if (!fight) continue;
      const strike = `${key} ${c.bite}`;
      if (fight.bolts <= (heard.get(strike) ?? 0)) continue;
      if (heard.size > 40) heard.clear();
      heard.set(strike, fight.bolts);
      if (fight.flash > .1) play('thunder', 1.06 - .05 * (fight.bolts % 4), key === me ? 1 : .5);
    }
  }
  // A rocket's whistle and its bang, softer for a friend's show. One that went by unheard, under water or behind a page,
  // stays unheard.
  function crackle(flying: ReturnType<typeof aloft>) {
    const loud = shows.some(show => show.key === me) ? 1 : .6;
    for (const { opens, age, x, size, shape } of flying) {
      if (age < 0 && opens > fired) {
        fired = opens;
        if (!run && !page && age < .4 - RISE) play('rocket', .9 + .25 * Math.abs(x), .3 * loud);
      }
      if (age >= 0 && opens > opened) {
        opened = opens;
        if (!run && !page && age < .4 && play(shape === 'willow' ? 'willow' : 'firework', 1.25 - .25 * size, .6 * loud)) booms++;
      }
    }
  }
  // The harbour is never silent (`ambient`): something of it every few seconds, by this loop's clock, so not while
  // the page is hidden. Under water the dive has sounds of its own. `ambience`: what of it started, for the tests.
  let ambientAt = performance.now() + 2500;
  const ambience: string[] = [];
  function murmur(now: number) {
    if (now < ambientAt) return;
    const weather = tide().storm && others.size > 0 && wreckAt === undefined
      || !!cast?.challenge || [...others.values()].some(f => f.challenge);
    const a = ambient(weather, sunAt(age() / 1000) < -.2, Math.random(), Math.random());
    ambientAt = now + a.next;
    if (run) return;
    if (play(a.sound, a.rate, a.gain) && exposeHooks) ambience.push(a.sound);
  }
  let raf = 0, lastHud = 0;
  function loop(now: number) {
    if (now - lastHud >= 30) { hud(); lastHud = now; }
    const t = tide();
    const lanterns = lanternTime(testTide ?? age(), wreckAt);
    if (lanterns !== null && lanterns >= 2 && lanterns < 5 && heardLanterns !== current && !run && tank < 0) {
      heardLanterns = current;
      play('lanterns');
    }
    if (!run) thunder();
    const flying = shows.length ? aloft(shows, age() / 1000) : [];
    crackle(flying);
    murmur(now);
    const prize = tank >= 0 ? tank : trophy && now - raisedAt < SHOW_MS ? trophy.id : -1;
    view?.draw({
      age: age() / 1000, run, storm: t.storm && others.size > 0 && wreckAt === undefined, starfall: t.starfall, below: t.below, lanterns, depth: atlas.sea ? 4 + atlas.sea : fished(),
      boats: [[me, frame()] as const, ...others].map(([key, f]) => ({ ...f, key, name: (f.beta ? '★ ' : '') + faceOf(key).name, lift: catches.active.get(key), cocoa: pauses.cocoa(key, now) })),
      prize, jackpot: message.classList.contains('jackpot'), gold: tank >= 0 ? s.gold.includes(tank) : !!trophy?.gold, tank: tank >= 0 || fitting >= 0, rotation,
      fitting: fitting < 0 ? null : fitting, hue: weatherOf(s.day).hue, show: { flying, dark: nightfall(shows, age() / 1000) },
      fresh: tank < 0 && freshCatch, raised: Math.max(0, now - raisedAt) / 1000, salvage: t.active && others.size > 0 && total(pulls) < TARGET,
    }, now);
    raf = requestAnimationFrame(loop);
  }
  const timer = setInterval(() => {
    settle();
    if (collect(s, Date.now(), odds.nets)) save();
    send();
  }, 250);
  if (exposeHooks) Object.assign(window, {
    __daveHaulAge: (ms: number) => { testAge = ms; },
    __daveHaulTime: (ms: number) => { testTide = ms; return tide().starfall; },
    __daveHaulCatches: () => view?.catches() ?? null,
    __daveHaulBuddies: () => view?.buddies() ?? null,
    __daveHaulOutfits: () => view?.outfits() ?? null,
    __daveHaulStorm: () => view?.storm() ?? null,
    __daveHaulRun: (n: number) => { streak = n; owed = Number(gilds(n)); },
    __daveHaulLanded: (n: number) => { s.landed = n; },
    __daveHaulFight: (ms?: number) => { heldFight = ms; },
    __daveHaulDread: () => ({ level: fear, beats: cast?.beats ?? 0 }),
    __daveHaulHearts: () => thumps,
    __daveHaulRuns: () => view?.runs() ?? null,
    // Who has cheered my latest landing, and whose catch I could cheer now.
    __daveHaulCheers: () => ({ fans: [...fans].map(key => faceOf(key).name), can: catches.cheerable(performance.now())?.key ?? null }),
    // The room's clock held at `ms`, as `__daveHaulTime` does it, for what passes below: how far in it is, how often
    // its call started here, the line on the screen and the shadow's size in the water (null without a scene).
    __daveHaulBelow: (ms?: number) => {
      if (ms !== undefined) testTide = ms;
      return { at: tide().below, calls: groans, shown: omen.classList.contains('shown'), shadow: view?.shadow() ?? null };
    },
    // The mugs in the scene (null without one), and how often the kettle was started here.
    __daveHaulCocoa: () => ({ mugs: view?.mugs() ?? null, kettles }),
    __daveHaulAmbience: () => ambience,
    // The shows I know of, how many bursts the scene has open (null without one) and how many bangs were heard here.
    __daveHaulShow: () => ({ shows: shows.map(({ name, at, of }) => ({ name, at, of })), open: view?.show() ?? null, booms }),
    __daveHaulDucks: () => view?.ducks() ?? null,
    __daveHaulLanterns: () => lanternTime(testTide ?? age(), wreckAt),
  });
  // The first thing of a new day is what it brings. Whoever is new here goes fishing first.
  if (morning) open('Voyage');
  hud();
  raf = requestAnimationFrame(loop);
  return () => {
    clearInterval(timer); cancelAnimationFrame(raf);
    unlisten(); unwatch();
    for (const source of playing) source.stop();
    host.removeEventListener('keydown', keydown);
    host.classList.remove('haul-host');
    root.remove(); view?.close();
    if (exposeHooks) {
      const hooks = window as unknown as { __daveHaulAge?: unknown; __daveHaulTime?: unknown; __daveHaulCatches?: unknown; __daveHaulDucks?: unknown };
      delete hooks.__daveHaulAge;
      delete hooks.__daveHaulTime;
      delete hooks.__daveHaulCatches;
      delete hooks.__daveHaulDucks;
    }
  };
}
