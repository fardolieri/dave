import {
  addPull, BOATS, buy, claim, collect, crewCatches, depthOf, effort, GEAR, hook, income, land, LIMIT, needle, parseBoat,
  RARITY, SHOW_MS, SPECIES, TARGET, tideAt, total, WATERS, zoneWidth, type BoatFrame, type Gear, type Prize, type Pulls,
} from '../core/haul';
import { whoOf } from '../core/rounds';
import type { GameHandle } from './game';
import type { Face } from './gamekit';
import { cueAudio } from './sound';
import { makeHaulSound, SAMPLE_RATE, type HaulSound } from '../core/haulsound';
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
const coin = (n: number) => n.toLocaleString('en-US');
const nameOf = (id: number) => SPECIES[id]![0];
function label(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

function markedButton(mark: 'yard' | 'book', name: string, press: () => void) {
  const b = button('haul-tool', '', press);
  b.title = name;
  b.append(icon(mark), el('span', 'haul-sr', name));
  return b;
}

type Panel = 'Shipyard' | 'Logbook' | 'Crew' | 'Chart';
export function mountHaul(host: HTMLElement, { game, faceOf }: { game: GameHandle; faceOf: (key: string) => Face }) {
  const { me, links } = game;
  // Share the call's cue context and its sleep timer. Only keep samples while the game is open.
  const sounds = new Map<HaulSound, AudioBuffer>();
  const playing = new Set<AudioBufferSourceNode>();
  function play(sound: HaulSound, rate = 1) {
    let buffer = sounds.get(sound);
    if (!buffer) {
      const { left, right } = makeHaulSound(sound);
      buffer = new AudioBuffer({ numberOfChannels: 2, length: left.length, sampleRate: SAMPLE_RATE });
      buffer.copyToChannel(left, 0);
      buffer.copyToChannel(right, 1);
      sounds.set(sound, buffer);
    }
    const audio = cueAudio(buffer.duration / rate);
    if (!audio) return;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(audio.destination);
    source.onended = () => { playing.delete(source); };
    playing.add(source);
    source.start();
  }

  const { at, id } = game.mine()!;
  const who = whoOf(me);
  const s = local.read('haul');
  const save = () => local.set('haul', JSON.stringify(s));
  const away = collect(s, Date.now());
  save();

  const root = el('div', 'haul');
  const canvas = el('canvas', 'haul-world');
  const view = harbour(canvas);
  const top = el('div', 'haul-top');
  const wallet = el('div', 'haul-wallet');
  const money = el('b', ''), rate = el('small', '');
  wallet.append(icon('coin'), money, rate);
  const chart = button('haul-chart', '', () => open('Chart'));
  const crew = button('haul-crew', '', () => open('Crew'));
  const place = el('span', ''), count = el('span', '');
  chart.append(icon('map'), place);
  crew.title = 'Crew';
  crew.append(icon('crew'), count);
  top.append(wallet, chart, crew);
  const beacon = button('haul-beacon', '', toggleTow);
  const join = el('span', ''), clock = el('span', 'haul-clock'), together = el('span', 'haul-pips');
  beacon.append(icon('wreck'), join, together, clock);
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
  effortBar.append(progressBar, gauge, countdown);
  const action = button('haul-action', '', act);
  const verb = el('span', '', 'Cast');
  const boost = el('span', 'haul-boost');
  boost.append(icon('boost'));
  action.append(icon('hook'), icon('fish'), verb, boost);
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
  panel.append(header, body);
  panel.hidden = true;
  root.append(canvas, top, beacon, message, friend, bottom, panel);
  if (!view) root.append(el('div', 'haul-blind', 'Text mode · 3D needs WebGL 2'));
  host.classList.add('haul-host');
  host.tabIndex = 0;
  host.append(root);
  host.focus({ preventScroll: true });

  const others = new Map<string, BoatFrame>();
  const catches = crewCatches();
  const discoveries = new Set<number>();
  let freshCatch = false, landing = 0;
  const pulls: Pulls = new Map();
  let depth = s.hull, pin = SPECIES.findIndex((_, i) => !!s.best[i]);
  let page: Panel | null = null, tank = -1, rotation = 0;
  let cast: { prize: Prize; bite: number; left: number; sounded: boolean } | null = null;
  let trophy: Prize | null = null, raisedAt = 0, newsUntil = 0, again = 0;
  let towing = false, stroke = '';
  let testTide: number | undefined;
  const age = () => Math.max(0, (game.roomNow() ?? Date.now()) - at);
  const tide = () => tideAt(testTide ?? age(), at);
  let current = tide().tide;
  const known = (i: number) => !!s.best[i] || s.shared.includes(i);
  const mine = () => pulls.get(who) ?? 0;
  const frame = (): BoatFrame => ({
    hull: s.hull, net: s.net, cast: !!cast, pin, best: s.best[pin] ?? 0,
    caught: trophy && performance.now() - raisedAt < SHOW_MS ? trophy.id : -1,
    landing, gold: !!trophy?.gold,
    tide: current, pulls: [...pulls], pulling: towing,
  });
  const send = () => links.broadcast(JSON.stringify(frame()));
  const unlisten = links.listen((key, raw) => {
    const f = parseBoat(raw);
    if (!f) return;
    const before = others.get(key);
    others.set(key, f);
    catches.report(key, f, performance.now());
    if (f.tide === current) for (const [k, n] of f.pulls) addPull(pulls, k, n);
    if (page === 'Crew' && tank < 0 && (!before || f.pin !== before.pin || f.hull !== before.hull || f.best !== before.best)) open(page);
  });
  const unwatch = links.onChange(() => {
    const keys = links.connected();
    for (const k of others.keys()) if (!keys.includes(k)) { others.delete(k); catches.leave(k); }
    if (page === 'Crew' && tank < 0) open(page);
    send();
  });

  function announce(line: string, detail: string, duration = SHOW_MS) {
    message.classList.remove('discovery');
    message.classList.toggle('with-crew', !!others.size);
    message.replaceChildren(el('strong', '', line), el('span', '', detail));
    newsUntil = performance.now() + duration;
    message.hidden = false;
  }
  if (away) announce('Nets', `+${coin(away)} coins`, 5000);
  function reward(prize: Prize, perfect: boolean) {
    const fresh = !s.best[prize.id];
    const record = prize.weight > (s.best[prize.id] ?? 0);
    const pay = land(s, prize, perfect);
    pin = prize.id;
    landing++;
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
    if (perfect) details.append(icon('star'), el('span', 'haul-sr', 'Perfect'));
    details.append(icon('coin'), '+' + coin(pay), el('span', 'haul-sr', 'coins'));
    play(depthOf(prize.id) === 5 ? 'crew' : prize.gold || prize.id % 5 >= 3 ? 'treasure' :
      fresh || record ? 'discovery' : 'catch');
    send();
  }

  // Pulls from a late frame still count after time runs out. The same tide pays each contributor just once,
  // even if they leave the game, join again and hear back their own pulls.
  function settle() {
    const t = tide();
    if (current !== t.tide) {
      current = t.tide; pulls.clear(); towing = false;
    }
    const key = `${id}/${current}`;
    if (total(pulls) >= TARGET) {
      towing = false;
      if (mine() && claim(s, key)) {
        catches.won(current);
        again = performance.now() + 850;
        reward(t.prize, false);
      }
    } else if (towing && !t.active) {
      towing = false;
      play('lost');
      announce('Lost at sea', 'Next tide soon');
    }
    return t;
  }

  function toggleTow() {
    const t = settle();
    if (!t.active || total(pulls) >= TARGET || cast) return;
    towing = !towing;
    if (towing) play('hook');
    stroke = '';
    hud();
    send();
    host.focus({ preventScroll: true });
  }
  function act() {
    const now = performance.now();
    const wasTowing = towing;
    const t = settle();
    if (page || now < again || (wasTowing && !towing) || (towing && mine() >= LIMIT)) return;
    host.focus({ preventScroll: true });
    if (cast && now < cast.bite) return;
    if (cast && now - cast.bite >= 15000) { escaped(); return; }
    again = now + 310;
    if (!cast && !towing) {
      const prize = hook(depth, s.luck, Math.random);
      cast = { prize, bite: now + 1550 + Math.random() * 1550, left: effort(prize.id), sounded: false };
      newsUntil = 0; trophy = null; stroke = '';
      play('cast', 0.98 + Math.random() * 0.04);
    } else {
      const perfect = catches.pull(s, needle((now - (cast?.bite ?? 0)) / 1000));
      const n = perfect ? 3 : 1;
      stroke = perfect ? 'Perfect!' : '';
      // Climb the same scale as the landing tune as the line comes in.
      const pulled = cast ? effort(cast.prize.id) - cast.left : mine();
      const semitones = [0, 2, 4, 7, 9][Math.min(4, pulled)]!;
      play(perfect ? 'perfect' : 'reel', 2 ** (semitones / 12));
      if (cast) {
        cast.left -= n;
        if (cast.left <= 0) {
          const prize = cast.prize;
          cast = null;
          reward(prize, perfect);
          again = now + 850;
        }
      } else if (t.active) {
        addPull(pulls, who, mine() + n);
        settle();
      }
    }
    send();
    hud();
  }

  function escaped() {
    cast = null;
    if (page === 'Chart') open(page);
    play('lost');
    announce('Got away', 'Reel within 15s');
    send();
  }

  const upgrades = new Map<Gear, HTMLButtonElement>();
  function prices() {
    label(title, `Shipyard · ◉ ${coin(s.coins)}`);
    for (const [part, b] of upgrades) {
      const cost = GEAR[part].cost[s[part]];
      b.disabled = cost === undefined || cost > s.coins;
    }
  }
  function close() {
    if (tank >= 0) { open('Logbook'); return; }
    page = null;
    panel.hidden = true;
    root.classList.remove('in-menu', 'in-tank');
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
      el('small', '', `${depthOf(i) === 5 ? 'Crew salvage' : RARITY[i % 5]} · ${s.best[i] ? kg(s.best[i]!) : 'From a friend'}`));
    if (s.best[i]) info.append(button('', pin === i ? 'On display' : 'Show to crew', () => { pin = i; send(); aquarium(i); }));
    const ids = SPECIES.map((_, n) => n).filter(known);
    const cycle = (n: number) => aquarium(ids[(ids.indexOf(i) + n + ids.length) % ids.length]!);
    body.replaceChildren(button('', '‹', () => cycle(-1)), info, button('', '›', () => cycle(1)));
  }
  function open(p: Panel) {
    const scroll = p === page ? body.scrollTop : 0;
    page = p; tank = -1;
    root.classList.add('in-menu');
    root.classList.remove('in-tank');
    panel.hidden = false;
    label(title, p);
    body.replaceChildren();
    upgrades.clear();
    if (p === 'Shipyard') {
      const next = BOATS[s.hull + 1];
      const details = {
        hull: next ? `${next} · opens ${WATERS[s.hull + 1]}` : BOATS[s.hull]!,
        net: `${income(s)} coins/min · up to 2 hours away`,
        reel: 'Wider perfect zone', luck: 'More rare and golden finds',
      };
      for (const part of Object.keys(GEAR) as Gear[]) {
        const g = GEAR[part];
        const cost = g.cost[s[part]];
        upgrades.set(part, row(`${g.name} · ${s[part]}/${g.cost.length}`, details[part], cost === undefined ? 'Max' : `◉ ${coin(cost)}`, () => {
          if (buy(s, part, Date.now())) {
            if (part === 'hull') depth = s.hull;
            play('upgrade'); send();
          }
          save(); open(p);
        }));
      }
      prices();
      body.append(el('p', '', 'Your boat, coins and logbook stay in this browser.'));
    } else if (p === 'Chart') {
      WATERS.slice(0, 5).forEach((water, i) => {
        const found = SPECIES.filter((_, n) => depthOf(n) === i && known(n)).length;
        row(water, `${BOATS[i]} · ${found}/5 found`, i === depth ? 'Here' : i > s.hull ? 'Locked' : 'Sail', () => {
          depth = i; close();
        }).disabled = i > s.hull || !!cast;
      });
      if (cast) body.prepend(el('p', '', 'Finish your cast to sail.'));
    } else if (p === 'Logbook') {
      label(title, `Logbook · ${SPECIES.filter((_, i) => known(i)).length}/${SPECIES.length}`);
      body.append(el('p', '', `${s.landed} landed`));
      SPECIES.forEach((_, i) => {
        if (i % 5 === 0) body.append(el('h3', '', WATERS[depthOf(i)]));
        if (!known(i)) { body.append(el('div', 'haul-unknown', '· · ·')); return; }
        const entry = row(`${s.gold.includes(i) ? '★ ' : ''}${nameOf(i)}`, depthOf(i) === 5 ? 'Together' : RARITY[i % 5]!,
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
        row(`${own ? 'You' : faceOf(key).name} · ${BOATS[f.hull]}`, found ? `${nameOf(f.pin)} · ${kg(f.best)}` : 'No catch yet',
          own ? 'Logbook' : found && !known(f.pin) ? 'Collect' : '—', () => {
            if (own) { open('Logbook'); return; }
            if (!known(f.pin)) { s.shared.push(f.pin); save(); play('gift'); }
            aquarium(f.pin);
          }).disabled = !own && (!found || known(f.pin));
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
    if (cast && now - cast.bite >= 15000) escaped();
    if (cast && now >= cast.bite && !cast.sounded) { cast.sounded = true; play('bite'); }
    if (message.hidden !== (now >= newsUntil)) message.hidden = now >= newsUntil;
    label(money, coin(s.coins));
    label(rate, s.net ? `+${income(s)}/min` : '');
    label(count, String(1 + others.size));
    const crewName = `Crew ${count.textContent}`;
    if (crew.getAttribute('aria-label') !== crewName) crew.setAttribute('aria-label', crewName);
    label(place, WATERS[depth]!);
    if (page === 'Shipyard') prices();
    const progress = total(pulls);
    const waiting = !!cast && now < cast.bite;
    const maxed = towing && mine() >= LIMIT;
    beacon.hidden = !t.active || !others.size && !towing || progress >= TARGET;
    beacon.disabled = !!cast;
    if (!beacon.hidden) {
      label(join, towing ? 'Let go' : cast ? '' : 'Join');
      timerRing(clock, 38 - t.since, 38);
      pips(together, progress, TARGET);
      const name = `${towing ? 'Let go' : cast ? 'Finish cast to help' : 'Join salvage'} · ${progress}/${TARGET} · ${clock.textContent}s`;
      if (beacon.getAttribute('aria-label') !== name) beacon.setAttribute('aria-label', name);
    }
    action.disabled = waiting || maxed;
    label(verb, waiting ? 'Casting…' : cast ? 'Reel' : towing ? maxed ? 'Holding' : 'Haul!' : 'Cast');
    action.classList.toggle('reeling', !!cast || towing);
    if (boost.hidden === catches.boosted) {
      boost.hidden = !catches.boosted;
      zone.classList.toggle('boosted', catches.boosted);
      if (catches.boosted) action.setAttribute('aria-description', 'Crew boost. Wider green zone for your next pull.');
      else action.removeAttribute('aria-description');
    }
    effortBar.hidden = waiting || maxed || !(cast || towing);
    if (!effortBar.hidden) {
      marker.style.left = `${needle((now - (cast?.bite ?? 0)) / 1000) * 100}%`;
      zone.style.width = `${zoneWidth(s, catches.boosted) * 100}%`;
      pips(progressBar, cast ? effort(cast.prize.id) - cast.left : mine(), cast ? effort(cast.prize.id) : LIMIT);
      countdown.hidden = !cast;
      if (cast) timerRing(countdown, 15 - (now - cast.bite) / 1000, 15);
    }
    label(hint, maxed ? 'Waiting for crew' : effortBar.hidden ? '' : stroke || (!s.landed ? 'Tap on green' : ''));
    catches.expire(now);
    label(friend, [...catches.active].map(([key, lift]) =>
      `${faceOf(key).name} · ${lift.gold ? 'Golden ' : ''}${nameOf(lift.id)}`).join(' / '));
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && page) close();
    if (e.code === 'Space' && !page && (e.target === host || e.target === action)) {
      e.preventDefault();
      if (!e.repeat) act();
    }
  }
  host.addEventListener('keydown', keydown);
  canvas.onclick = () => { if (!page) act(); };
  let drag = 0;
  canvas.onpointerdown = e => {
    if (tank >= 0) { canvas.setPointerCapture(e.pointerId); drag = e.clientX; }
  };
  canvas.onpointermove = e => {
    if (tank >= 0 && canvas.hasPointerCapture(e.pointerId)) { rotation += (e.clientX - drag) / 70; drag = e.clientX; }
  };

  let raf = 0, lastHud = 0;
  function loop(now: number) {
    if (now - lastHud >= 30) { hud(); lastHud = now; }
    const t = tide();
    const prize = tank >= 0 ? tank : trophy && now - raisedAt < SHOW_MS ? trophy.id : -1;
    view?.draw({
      age: age() / 1000, storm: t.storm && others.size > 0, depth,
      boats: [[me, frame()] as const, ...others].map(([key, f]) => ({ ...f, key, name: faceOf(key).name, lift: catches.active.get(key) })),
      prize, gold: tank >= 0 ? s.gold.includes(tank) : !!trophy?.gold, tank: tank >= 0, rotation,
      fresh: tank < 0 && freshCatch, raised: Math.max(0, now - raisedAt) / 1000, salvage: t.active && others.size > 0 && total(pulls) < TARGET,
    }, now);
    raf = requestAnimationFrame(loop);
  }
  const timer = setInterval(() => {
    settle();
    if (collect(s, Date.now())) save();
    send();
  }, 250);
  if (exposeHooks) Object.assign(window, {
    __daveHaulTime: (ms: number) => { testTide = ms; },
    __daveHaulCatches: () => view?.catches() ?? null,
  });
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
      const hooks = window as unknown as { __daveHaulTime?: unknown; __daveHaulCatches?: unknown };
      delete hooks.__daveHaulTime;
      delete hooks.__daveHaulCatches;
    }
  };
}
