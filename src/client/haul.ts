import {
  addPull, beyond, BOATS, bossFish, breaks, buy, chart as progressOf, chest, claim, closeCall, collect, common, companion, creature, crewCatches, depthOf, dread, fight, FIGHT, GEAR, gulping, hook, income, jackpot, land, lanternTime, LIMIT, packBoat, parseBoat, PASSAGE, price,
  duckTime, gilds, heat, HORN_MS, OUTFITS, outfitOf, rankName, RARITY, showdown, SHOW_MS, SPECIES, standing, mistAt, sunAt, swallower, TARGET, tideAt, total, wardrobe, WATERS, type BoatFrame, type Gear, type Prize, type Pulls,
} from '../core/haul';
import { ATLAS, credits, dive, joinable, LEGS, needed, pearlRate, RESCUE, ROUTES, type Dive, type Diver } from '../core/hauldive';
import { atlasTrack, bounty, contract, FIRST, forgeCost, frontier, logCatch, onRoute, SEAS, TITANS } from '../core/haulatlas';
import { CHARMS, dayOf, dealAgain, due, hear, hearts as heartsOf, HOME, KEEPSAKES, keeps, notices, offer, powers, setOut, shellsToday, take, tally, weatherOf, worth, type Deed } from '../core/haulday';
import { CALL, derbyAt, LASTS, points, score as scored, scoreboard, type Entry } from '../core/haulderby';
import { DRIFTERS, drifterAt, FALL, FLIGHT, FULL, pilewatch, toppled, toss, VISIT, type Pile } from '../core/hauldrift';
import { climb } from '../core/haulfeel';
import { HATCH, isEgg } from '../core/haulchick';
import { fits, FULL as CRATE, matches, price as worthOf, type Crated } from '../core/haulcrate';
import { COW, flyers, GOLD, loot, type Flyer } from '../core/haulnado';
import { sailor } from '../core/haulsave';
import { aloft, BOAT, CROSSING, nightfall, over, RISE, skywatch, VOYAGE, WHOLE_ATLAS, type Show } from '../core/haulshow';
import { FLIGHT as TOSS, HUES, lacks, rainbow, splat, washed, type Coat, type Fling } from '../core/haulpaint';
import { whoOf } from '../core/rounds';
import type { GameHandle } from './game';
import type { Face } from './gamekit';
import { AHEAD, audience, calm, ENOUGH, ends, into, LEAD, onStage, pitch, sung, tuneOf, TUNES, voices, type Gig } from '../core/haultune';
import { answers, bow, bowedTo, emperorAt, near, stately, type Bow } from '../core/haulemperor';
import { enough, hear as told, holding, LEAVES, OPENS, plastered, pull as tugAt, settled as through, sharkAt, SHUTS, soreTooth, TEETH, tell as passOn, treated, TUG, type Mouth, type Treated } from '../core/haulshark';
import { caped, holds, past, release, whacked, type Grab, type Whacks } from '../core/haulhero';
import { ANTICS, comes, follow as trail, HOP, hostOf, shoo, type Gnome } from '../core/haulgnome';
import { follow as recall, freed, heave as strainAt, looseAt, OPENS as STANDS, SINKS, stoneAt, TUG as HEAVE, wields, worthy, type Claim } from '../core/haulstone';
import { AIR, BANG, burns, ends as goesOut, follow as handOn, HUSH, light, over as burnt, since as banged, sooty, stake as loadOf, ticks, toss as hurl, victim as hitBy, type Bomb } from '../core/haulbomb';
import { COUNTS, follow, GRACE, hit, inPlay, LOOKS, lookOf, where, type Ball } from '../core/haulball';
import { cueAudio } from './sound';
import { ambient, makeHaulSound, SAMPLE_RATE, type HaulSound } from '../core/haulsound';
import { packed } from './haulgnome';
import { acting, home as aboardAgain, lands, noticeable, RESTS, SPARED, starred, told as spared, type Shove, type Spotted } from '../core/haulshove';
import { BORED, DOZES, hopping, lullaby } from '../core/haulnap';
import { director, opening, POSES, RUNS, posing, staring, type Shot } from '../core/haulfilm';
import { current as standingTree, DROPPED, FLY, follow as trimmed, FULL as LADEN, hang, HOPS, LATE, LIT, share as fishOn, shining, SUIT, suited, yule, type Tree } from '../core/haultree';
import { AIRS, COMES, DAZED, FAIR, graded, HEARD, OPENS as SWELLS, SHUTS as SPENT, SPOT_ON, told as leapt, waveAt, worth as leapWorth, type Leap } from '../core/haulwave';
import { comes as setsOut, CREEPS, dropped, eerie, gone, hides, nightOf, reaches, RESTS as CALM, spooking, TOLD, type Haunt } from '../core/haulghost';
import { GRAPHICS } from '../core/haulgraphics';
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
// Whether the first shot (core/haulfilm.ts) was shown since the page was loaded, and whether a new day is still to be told of: whoever leaves in
// the middle of the shot is told the next time.
let premiered = false, dawned = false;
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
function label(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

function markedButton(mark: 'yard' | 'book', name: string, press: () => void) {
  const b = button('haul-tool', '', press);
  b.title = name;
  b.append(icon(mark), el('span', 'haul-sr', name));
  return b;
}

type Panel = 'Shipyard' | 'Logbook' | 'Crew' | 'Chart' | 'Voyage' | 'Graphics';
// What I have grabbed out of the latest fishnado. Whoever leaves the game and comes back does not find it all up there again.
const plunder = { storm: '', got: new Set<number>() };
// Up to which hit I was paid for a volley of the beach ball. A friend's late hit can still save it, and whoever leaves is
// paid at once and may come back to it.
// `game`: the one I got my last present in, `gift` when the last fish it was for set off for the Christmas tree, and `santa` when the present was with me.
const wages = { volley: '', n: 0, game: '', gift: 0, santa: 0 };
// My bow to the Emperor on his latest visit, since when he bows back, whether he has paid for it, and whether my next fish is
// to be a golden one.
const favour = { visit: '', bow: undefined as Bow | undefined, answer: null as number | null, paid: false, blest: false };
// The shark's visits, by their game and number: what everybody pulled, which of it was mine, whether I had my share, and until when it
// can last, by my own clock. They outlive the game: whoever closes it and comes back neither loses their teeth nor has them paid twice.
type Visit = { mouth: Mouth; mine: Set<number>; sore: number; paid: boolean; until: number };
const visits = new Map<string, Visit>();
// The last night a ghost was behind me in, and the game: there is one a night, also for whoever closes the game and comes back.
const haunted = { game: '', night: -1 };

export function mountHaul(host: HTMLElement, { game, faceOf }: { game: GameHandle; faceOf: (key: string) => Face }) {
  const { me, links } = game;
  // Share the call's cue context and its sleep timer. Only keep samples while the game is open.
  const sounds = new Map<HaulSound, AudioBuffer>();
  const playing = new Set<AudioBufferSourceNode>();
  // Made once, which takes a tenth of a second for a long one.
  function mix(sound: HaulSound) {
    let buffer = sounds.get(sound);
    if (!buffer) {
      const { left, right } = makeHaulSound(sound);
      buffer = new AudioBuffer({ numberOfChannels: 2, length: left.length, sampleRate: SAMPLE_RATE });
      buffer.copyToChannel(left, 0);
      buffer.copyToChannel(right, 1);
      sounds.set(sound, buffer);
    }
    return buffer;
  }
  // `when`: on the clock of the cues' context, 0 for now. Gives back what fades it out before its end, and nothing if there is no sound.
  function play(sound: HaulSound, rate = 1, gain = 1, when = 0) {
    const buffer = mix(sound);
    const audio = cueAudio(buffer.duration / rate);
    if (!audio) return null;
    const source = audio.createBufferSource(), volume = audio.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    volume.gain.value = gain;
    source.connect(volume).connect(audio.destination);
    source.onended = () => { playing.delete(source); };
    playing.add(source);
    source.start(when);
    return () => { volume.gain.setTargetAtTime(0, audio.currentTime, .1); source.stop(audio.currentTime + .5); };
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
  // Whoever has sailed before is shown what the new day brings.
  let morning = false;
  function newDay() {
    morning = !!s.day || !!expedition || local.has('haulVoyage') || local.has('haul');
    setOut(s, today());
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
  const view = harbour(canvas, local.read('haulGraphics'));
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
  const graphics = button('haul-horn haul-graphics', '', () => open('Graphics'));
  graphics.title = 'Graphics';
  graphics.setAttribute('aria-label', graphics.title);
  graphics.append(icon('gear'));
  // A friend's catch worth a fuss can be cheered for a few seconds: the heart takes the horn's place meanwhile.
  const cheer = button('haul-horn haul-cheer', '', applaud);
  cheer.append(icon('heart'));
  cheer.hidden = true;
  top.append(wallet, chart, crew, horn, cheer, dayButton, graphics);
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
  // The derby's standings go there too: what is left of its minute, and who has how many points.
  const derbyBar = el('div', 'haul-beacon haul-derby');
  const derbyClock = el('span', 'haul-clock'), derbyList = el('span', 'haul-racers');
  derbyBar.setAttribute('role', 'group');
  derbyBar.setAttribute('aria-label', 'Derby');
  derbyClock.setAttribute('role', 'timer');
  derbyClock.setAttribute('aria-label', 'Seconds left');
  derbyBar.append(derbyClock, derbyList);
  derbyBar.hidden = true;
  // Whoever is drifting by, for a finger or a key to poke. The scene shows them; without one they are an icon here.
  const poke = button('haul-poke', '', () => {});
  poke.hidden = true;
  // The same over my chick, to stroke it. It is there with a scene only.
  const pet = button('haul-pet', '', () => {});
  pet.hidden = true;
  // And over the gnome, to shoo him.
  const imp = button('haul-imp', '', () => {});
  imp.hidden = true;
  // And over my present under the Christmas tree, to open it.
  const gift = button('haul-gift', view ? '' : '🎁', () => {});
  gift.setAttribute('aria-label', 'Open your present');
  gift.hidden = true;
  // And over the beach ball, with the longest volley I had a flipper in. It is hit the moment it is touched: by the time
  // the finger is up again it is somewhere else.
  const toy = button('haul-toy', '', () => {}), toyIcon = el('span', ''), toyBest = el('b', '');
  toy.append(toyIcon, toyBest);
  toy.hidden = true;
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
  // What a pull leaves on the gauge, where it was made, and how many perfect ones there have been in a row.
  const stamp = el('div', 'haul-stamp'), chained = el('b', 'haul-chain');
  gauge.append(zone, stamp, marker, chained);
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
  const closing = el('span', 'haul-closing');
  closing.setAttribute('aria-hidden', 'true');
  action.append(icon('hook'), icon('fish'), verb, boost, stars, closing);
  const yard = markedButton('yard', 'Shipyard', () => open('Shipyard'));
  const log = markedButton('book', 'Logbook', () => open('Logbook'));
  controls.append(yard, action, log);
  // The crate has the gauge's place while there is no fight: five slots, and what it would bring.
  const crateBox = el('div', 'haul-crate');
  crateBox.setAttribute('role', 'group');
  crateBox.setAttribute('aria-label', 'Crate');
  const slots = Array.from({ length: CRATE }, (_, i) => {
    const node = button('haul-slot', '', () => mark(i)), picture = document.createElement('canvas');
    picture.width = picture.height = 96;
    node.append(picture, icon('fish'));
    return { node, picture, fish: null as Crated | undefined | null };
  });
  const deal = button('haul-sell', '', () => sell()), dealt = el('b', '');
  deal.append(icon('coin'), dealt);
  crateBox.append(...slots.map(slot => slot.node), deal);
  crateBox.hidden = true;
  // After a tap or a click the keys are the reel's again.
  crateBox.addEventListener('click', e => { if (e.detail) host.focus({ preventScroll: true }); });
  const sold = el('strong', 'haul-sold');
  sold.setAttribute('role', 'status');
  // The paint I have (core/haulpaint.ts): a drop of it over every boat it could go on.
  const drops = el('div', 'haul-drops');
  const bottom = el('div', 'haul-bottom');
  bottom.append(hint, effortBar, crateBox, controls);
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
  // What the fishnado has brought so far, big enough to be seen past the fish.
  const spoils = el('strong', 'haul-spoils');
  spoils.hidden = true;
  // The shark's teeth, each for a finger to pull, and what mine are worth so far.
  const teeth = Array.from({ length: TEETH }, (_, i) => {
    const node = button('haul-tooth', view ? '' : '🦷', () => {});
    node.setAttribute('aria-label', `Pull tooth ${i + 1}`);
    node.onclick = e => { extract(e.detail ? nearest(e) ?? i : i, !e.detail); };
    // One that is held down does not pull them all.
    node.onkeydown = e => { if (e.repeat && e.key !== 'Tab') e.preventDefault(); };
    node.hidden = true;
    return node;
  });
  const purse = el('strong', 'haul-purse');
  purse.hidden = true;
  // The handle of the golden rod, to tug at it.
  const grip = button('haul-grip', view ? '' : '🎣', () => {});
  grip.setAttribute('aria-label', 'Pull the golden rod');
  grip.hidden = true;
  // The bomb, to throw it, and what is in it so far.
  const bombe = button('haul-bomb', view ? '' : '💣', () => {});
  bombe.setAttribute('aria-label', 'Throw the bomb');
  bombe.hidden = true;
  // What my skipper is thinking of (core/haulshove.ts), and whoever comes up behind them.
  const scheme = button('haul-plot', '', () => {}), snorkel = button('haul-peeper', view ? '' : '🤿', () => {});
  scheme.append(icon('goggles'));
  scheme.setAttribute('aria-label', 'Push a friend into the sea');
  snorkel.setAttribute('aria-label', 'Somebody is behind you');
  // Over everything while I am asleep (core/haulnap.ts): whatever is touched, I am up.
  const cover = button('haul-nap', view ? '' : '🦩💤', () => uncover());
  cover.hidden = true;
  // Whoever is not sure that they are alone in the mist (core/haulghost.ts). It has the place of the other thought.
  const eyes = button('haul-eyes', '', () => {});
  eyes.append(icon('eyes'));
  eyes.setAttribute('aria-label', 'Look behind you');
  scheme.hidden = snorkel.hidden = eyes.hidden = true;
  const loaded = el('strong', 'haul-pot');
  loaded.hidden = true;
  root.append(canvas, el('div', 'haul-bars'), spoils, scheme, imp, poke, pet, drops, eyes, gift, ...teeth, purse, grip, toy, snorkel, bombe, loaded, shade, edge, omen, top, beacon, foe, derbyBar, message, friend, bottom, sold, panel, plunge, reef);
  if (!view) root.append(el('div', 'haul-blind', 'Text mode · 3D needs WebGL 2'));
  // Last, so it is over the catch's banner on a short tile and over the text mode's label.
  root.append(cheers, cover);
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
  // The last pull, for the scene to feel (core/haulfeel.ts), and the perfect ones in a row, from one fish to the next.
  let tug = { n: 0, at: -Infinity, power: 0, tones: [] as number[] }, chain = 0;
  // My entry in the derby that is on or was the last one, the standings as this screen knows them, a result still to be
  // told, who was ahead a moment ago and whose head the crown is over.
  let race: Entry | null = null, cups = local.read('haulCups'), second = 0, ahead: string | undefined, crowned: string | undefined;
  let verdict: { n: number; place: number; winner: string; pay: number } | null = null, aheadIn = 0;
  const board = scoreboard(), names = new Map<string, string>();
  // The run lasts as long as the game stays open. Only its record is kept. The golden casts it has earned are owed
  // until casts that can take them: a guardian or a Titan in such a place is what it is.
  let streak = 0, owed = 0, bestRun = local.read('haulRun');
  let rig = 0;
  const glass = () => atlas.sea && rig === 2;
  // One heart: the glass rig's bargain, and a line out of its depth (not a boss's or the crew's salvage out there).
  const brittle = () => !!glass() || (far && !!cast && cast.prize.id < 25);
  const lives = () => heartsOf(odds, brittle()) - line.misses;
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
  const sky = skywatch();
  function celebrate(key: string, { at, of }: Show) {
    const now = age() / 1000;
    // Not one that is long over or far off, by a clock that is not the room's.
    if (over({ at, of }, now) || at / 1000 > now + 10 || shows.some(show => show.key === key && show.at === at)) return;
    shows.push({ key, at, of, name: faceOf(key).name, from: now });
  }
  // Mine. A salute for a boat is not worth another while one of mine is still on.
  // Nobody settles down for a cocoa in the middle of it. Whoever has one already keeps it, but not to hit a beach ball, nor to pull a tooth.
  const spellbound = (key: string, now: number) => (shows.length > 0 || gale !== null || singer !== null || !!plight() || !!bomb || !!stone || lurking()) && pauses.cocoa(key, now) < 0 || inPlay(ball, age()) && ball.by === whoOf(key)
    || lurking() && shark!.out.some(({ by }) => by === whoOf(key)) || !!stone && tugged(key === me ? heaved : others.get(key)?.heave);
  function fireworks(of: number, wait: number) {
    if (of === BOAT && shows.some(show => show.key === me)) return;
    celebrate(me, { at: Math.round(age() + wait), of });
    send();
  }
  // The tune (core/haultune.ts). `next`: the note of this water's (`tuning`) that the next good pull plays. `played`: how
  // many there have been since a choir last sang. `called`: every choir of late, and whose. `singer`: the one that is on.
  let next = 0, tuning = -1, played = 0, called: (Gig & { key: string })[] = [], singer: typeof called[number] | null = null;
  // How much of its tune is set to be heard, in notes, roots and the beats before it, how many notes were heard here, and
  // what the clock of the cues' context showed as the tune began.
  let cues = [0, 0, 0], heardNotes = 0, zero = 0;
  const melody = () => tuneOf(atlas.sea ? 4 + atlas.sea : fished(), s.day);
  function call(key: string, { of, at }: Gig) {
    // Not one by a clock that is not the room's, nor one that is over.
    if (at > age() + 10000 || age() >= ends({ of, at }) || called.some(gig => gig.key === key && gig.at === at)) return;
    called = [...called.filter(gig => age() < ends(gig) + 30000), { key, of, at }];
    // Everybody starts over with it, whoever is not looking too.
    played = 0;
  }
  // Whoever has played enough of the tune calls the choir up with the next fish, once nothing else has the harbour.
  function encore() {
    if (played < ENOUGH || !quiet()) return;
    call(me, { of: melody(), at: Math.round(age() + 1000 * AHEAD) });
    chorus();
    send();
  }
  // A good pull plays the next note, a perfect one two of them. While the choir sings, they are its own.
  function strum(perfect: boolean) {
    const second = singer ? into(singer, age()) : -1, of = melody(), audio = cueAudio(1);
    if (of !== tuning) { tuning = of; next = 0; }
    const tones = [0, .3].slice(0, perfect ? 2 : 1).map(later => second >= 0 ? sung(TUNES[singer!.of]!, second + later).tone : TUNES[of]!.notes[next++ % TUNES[of]!.notes.length]!.tone);
    if (!singer) played += tones.length;
    tones.forEach((tone, i) => play('note', pitch(tone), .8, i && audio ? audio.currentTime + .11 * i : 0));
    play('reel', perfect ? 1.2 : 1, .4);
    return tones;
  }
  // What of the choir is heard next. It is set a little ahead, on the context's own clock, so that a slow picture does not
  // make it stumble. All of it together is softer than a cue, as friends may be talking, and it is silent under water and
  // behind a page.
  function chorus() {
    const gig = onStage(called, age());
    if (gig !== singer) {
      singer = gig;
      cues = [0, 0, 0];
      next = 0;
    }
    if (!gig) return;
    const tune = TUNES[gig.of]!, second = into(gig, age());
    [tune.notes, tune.bass, [-2, -1].map(n => ({ tone: 0, at: n * tune.beat }))].forEach((part, i) => {
      for (let note; (note = part[cues[i]!]) && note.at < second + .4; cues[i]!++) {
        const audio = note.at < second - .05 || run || page ? null : cueAudio(1);
        if (!audio) continue;
        if (Math.abs(audio.currentTime - second - zero) > .05) zero = audio.currentTime - second;
        const when = zero + note.at, rate = pitch(note.tone);
        if (i === 0) { play('doo', rate, .32, when); play('note', rate, .2, when); heardNotes++; }
        if (i === 1) play('tuba', rate, .3, when);
        if (i) play('shaker', 1, .22, when + (i === 1 ? tune.beat / 2 : 0));
      }
    });
  }
  // The rescue (core/haulhero.ts): the octopus that has my chick, my latest whacks, since when I wear a cape, and from when
  // on the next octopus or bomb may come (`raid`), turn about (`prank`: a bomb). Everybody waits anew with each of them, so that more
  // friends do not bring more of them. Tests ask for theirs.
  let taken: Grab | undefined, whacks: Whacks | undefined, cape: number | undefined, raid = exposeHooks ? Infinity : performance.now() + 150000, prank = true;
  const later = () => { raid = exposeHooks ? Infinity : performance.now() + 120000 + 60000 * Math.random(); };
  // What of each was heard here: that it came, how many whacks it had, and that it let go.
  const plights = new Map<string, { hits: number; done: boolean }>();
  // Until when whoever whacked is taken to be still at it: that press shall not cast a line, nor take on a guardian, nor mark a fish in the crate.
  let mashing = 0;
  const captives = () => [[me, taken] as const, ...[...others].map(([key, f]) => [key, f.grab] as const)].flatMap(([key, g]) => g && !past(g, age()) ? [{ key, to: whoOf(key), grab: g }] : []);
  const blows = () => [[who, whacks] as [string, Whacks | undefined], ...[...others].map(([key, f]) => [whoOf(key), f.whacks] as [string, Whacks | undefined])];
  const hitsOn = (key: string, g: Grab | undefined) => g ? whacked(g, whoOf(key), blows()).n : 0;
  // The chick to save: mine before a friend's.
  const plight = () => captives().find(({ grab }) => holds(grab, age()));
  // Nothing that is there for everybody is on, or about to be.
  const quiet = () => {
    const { call, left } = derbyAt(age() / 1000);
    return !wave() && !(haunt && spooking(haunt, age())) && !singer && !shows.length && calm(tide().nado) && (call === null && left === null || racers().size < 2) && !captives().length && !bomb && !inPlay(ball, age()) && !emperor && !emperorAt(age() / 1000 + 25) && !shark && !sharkAt(age() / 1000 + 25) && !stone && !stoneAt(age() / 1000 + 25);
  };
  // It is quicker than the hook.
  function ambush(now: number) {
    if (now < raid || !prank && isEgg(fed) || guardian || titanReady() || tide().active || !quiet()) return false;
    if (prank) bomb = light(who, age());
    else taken = { at: Math.round(age()) };
    newsUntil = 0; trophy = null;
    return true;
  }
  function whack({ to, grab: { at } }: { to: string; grab: Grab }) {
    whacks = { to, at, n: whacks?.to === to && whacks.at === at ? Math.min(999, whacks.n + 1) : 1 };
    buzz(18);
    rally();
    send();
    hud();
  }
  function rally() {
    const ms = age(), now = performance.now();
    if (taken) {
      const before = taken;
      taken = past(taken, ms) ? undefined : release(taken, who, blows(), ms);
      if (taken !== before) send();
    }
    for (const { key, to, grab: g } of captives()) {
      const name = `${key} ${g.at}`, { n, by } = whacked(g, to, blows()), here = !run && !page && !document.hidden;
      let known = plights.get(name);
      if (!known) {
        if (plights.size > 20) plights.clear();
        // Whoever comes later hears only what is still to come.
        plights.set(name, known = { hits: n, done: g.freed !== undefined && ms > g.freed + 1000 });
        later();
        prank = true;
        if (here && ms - g.at < 1500) { play('gulp', 1.15, .8); play('peep', 1.25); play('peep', 1.4, .8, (cueAudio(1)?.currentTime ?? 0) + .4); buzz([30, 50, 30]); }
      }
      if (n > known.hits) {
        known.hits = n;
        const at = view?.lair(key);
        if (here) { play('bonk', .9 + .04 * Math.min(12, n), .9); if (at) pop('💥', '', at.x + 50 * (Math.random() - .5), at.y + 30 + 40 * Math.random(), 380); }
      }
      if (known.done || g.freed === undefined || ms < g.freed) continue;
      known.done = true;
      if (here) play('hero');
      if (!by.some(([helper]) => helper === who)) continue;
      cape = g.freed;
      const pay = 2 * loot(COW, atlas.sea ? 6 + atlas.sea : depth), at = view?.lair(key);
      s.coins += pay;
      save();
      if (here) pop(`+${coin(pay)}`, 'cow gold', at?.x ?? canvas.clientWidth / 2, at?.y ?? canvas.clientHeight / 2, 1800);
      buzz([35, 40, 35, 40, 35, 40, 160]);
      send();
    }
  }
  // Hot potato (core/haulbomb.ts): the bomb that everybody follows, when one last went off in my face, and what of this one was heard
  // here: how often it was thrown, its ticks, and that it went off.
  let bomb: Bomb | undefined, soot: number | undefined, fizz = { lit: -1, n: -1, ticks: 0, off: false };
  const mineToThrow = () => !!bomb && burns(bomb, age()) && bomb.on === who;
  // Whoever wants to be rid of it does nothing else by that: not when its fuse is out, nor by pulling at a fish that has only just bitten.
  const clutching = () => !!bomb && hitBy(bomb) === who && banged(bomb, age()) < .5 && !towing && !(cast && performance.now() >= cast.bite + 350);
  function offload() {
    mashing = performance.now() + 700;
    const next = bomb && hurl(bomb, who, [...others].flatMap(([key, f]) => f.dive || f.nap !== undefined ? [] : [whoOf(key)]), Math.random(), age());
    if (!next) return;
    bomb = next;
    buzz(20);
    sizzle();
    send();
    hud();
  }
  bombe.onclick = e => { if (e.detail) host.focus({ preventScroll: true }); offload(); };
  function sizzle() {
    const now = age();
    if (!bomb) return;
    const here = !run && !page && !document.hidden, ago = banged(bomb, now), hot = bomb.on === who;
    if (fizz.lit !== bomb.lit) {
      // Whoever comes later hears only what is still to come, and has no part in one that has gone off.
      fizz = { lit: bomb.lit, n: -1, ticks: ticks(bomb, now), off: ago > .5 };
      later();
      prank = false;
    }
    if (fizz.n !== bomb.n) {
      fizz.n = bomb.n;
      if (here && Math.abs(now - bomb.at) < 1000) play(bomb.n ? 'toss' : 'gulp', bomb.n ? .95 + .1 * Math.random() : 1.3, hot || bomb.by === who ? .9 : .6);
    }
    if (burns(bomb, now) && ticks(bomb, now) > fizz.ticks) {
      fizz.ticks = ticks(bomb, now);
      if (here) play('tick', 1 + .02 * fizz.ticks, hot ? .9 : .45);
      if (here && hot) buzz(8);
    }
    if (ago >= 0 && !fizz.off) {
      fizz.off = true;
      const by = hitBy(bomb), x = canvas.clientWidth / 2, y = .45 * canvas.clientHeight;
      if (here) play('kaboom', by ? 1 : 1.12);
      buzz(by === who ? [300, 40, 200] : [120, 50, 40]);
      if (by === who) soot = Math.round(goesOut(bomb) + 1000 * HUSH);
      else {
        const pay = Math.ceil(common(water()) * loadOf(bomb, now));
        s.coins += pay;
        save();
        if (here) pop(`+${coin(pay)}`, 'cow gold', x, y, 2400);
      }
      send();
      hud();
    }
    if (burnt(bomb, now)) bomb = undefined;
  }
  function handle() {
    const now = age(), up = !run && !page, spot = !mineToThrow() || !up || now < bomb!.at + 1000 * AIR ? null : view ? view.hotspot() : { x: canvas.clientWidth / 2, y: .5 * canvas.clientHeight, r: 0 };
    if (!spot && document.activeElement === bombe) host.focus({ preventScroll: true });
    if (bombe.hidden === !!spot) bombe.hidden = !spot;
    if (spot) lay(bombe, spot, 4, 72);
    const rising = up && !!bomb && banged(bomb, now) < 0;
    if (loaded.hidden === rising) loaded.hidden = !rising;
    if (!rising) return;
    label(loaded, `+${coin(Math.ceil(common(water()) * loadOf(bomb!, now)))}`);
    loaded.classList.toggle('hot', bomb!.on === who);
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
      derby: race ?? undefined, cups, pile: pile ?? undefined, chick: { fed, pet: stroked },
      sail: { day: s.day, haul: s.haul, charms: s.charms },
      cheer: sent && performance.now() - sent.at < 4000 ? { to: sent.to, landing: sent.landing } : undefined,
      coat, fling: fling && age() - fling.at < 3000 ? fling : undefined,
      gig: singer?.key === me ? { of: singer.of, at: singer.at } : undefined,
      grab: taken, whacks, hero: caped(cape, age()) ? cape : undefined, ball, gnome, bomb, soot: sooty(soot, age()) ? soot : undefined, heave: stone ? heaved : undefined, rod, tree: yule(s.day) && (fir.from || fir.hung.length) ? fir : undefined, santa: santa !== undefined && age() < santa + 1000 * SUIT ? santa : undefined, shove: shove && spared(shove, age()) ? shove : undefined, spotted: spotted.length ? spotted : undefined, dunked: starred(dunked, age()) ? dunked : undefined, bow: emperor ? favour.bow : undefined,
      teeth: shark && visit?.mouth.size ? passOn(visit.mouth, shark.n) : undefined, bitten: plastered(bitten, age()) ? bitten : undefined,
      caught,
      landing, gold: !!trophy?.gold, beta: s.beta, dive: run?.me,
      nap, leap: leap && leapt(leap, age()) ? leap : undefined, haunt, peek: peek !== undefined && age() < peek + 1000 * CALM ? peek : undefined, tide: current, pulls: [...pulls], pulling: towing, raised: wreckAt,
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
  // What is on my head, whose toss I heard last, and who is passing.
  let pile: Pile | null = null, drifter = drifterAt(age() / 1000), greeted = 0;
  const ago = pilewatch(), tossed = new Map<string, number>();
  const VOICES = ['meow', 'baa', 'toot', 'ribbit'] as const;
  function prod() {
    if (emperor) { kneel(); return; }
    const now = age() / 1000, next = drifter && toss(pile, ago(me, pile, now), drifter.kind, now);
    if (!next) return;
    pile = next;
    buzz(15);
    send();
    hud();
  }
  // After a tap or a click the keys are the reel's again. Whoever came to it by key keeps it.
  poke.onclick = e => {
    prod();
    if (e.detail) host.focus({ preventScroll: true });
  };
  // Everybody hears who was poked, and a pile that comes down: mine loud, a friend's softer. Whoever comes by says so.
  function giggles(second: number) {
    if (drifter && drifter.n !== greeted && drifter.across > .08) {
      greeted = drifter.n;
      if (!run && !page && drifter.across < .2) play(VOICES[drifter.kind]!, 1, .35);
    }
    for (const [key, p] of [[me, pile] as const, ...[...others].map(([key, f]) => [key, f.pile] as const)]) {
      if (!p) continue;
      const since = ago(key, p, second), down = p.on.length > FULL && since >= FLIGHT, heard = 2 * p.at + Number(down);
      if (tossed.get(key) === heard || since > FLIGHT + FALL) continue;
      tossed.set(key, heard);
      if (run || page || !down && since > .5) continue;
      play(down ? 'clatter' : VOICES[p.on.at(-1)!]!, down ? 1 : .94 + .12 * Math.random(), key === me ? 1 : .5);
    }
    if (pile && toppled(pile.on, ago(me, pile, second))) pile = null;
  }
  // The Emperor (core/haulemperor.ts), while he is here, which visit of his was heard, and since when he bows back.
  let emperor = emperorAt(age() / 1000), hailed = 0, thanked = 0;
  const bowing = () => [[me, favour.bow] as const, ...[...others].map(([key, f]) => [key, f.bow] as const)]
    .flatMap(([key, b]) => b && emperor && bowedTo(b) === emperor.n ? [{ key, bow: b }] : []);
  function kneel() {
    const next = bow(favour.bow, age() / 1000);
    if (!next) return;
    const first = !favour.bow;
    if (first) favour.blest = true;
    play(first ? 'blessing' : 'hook', 1, first ? .9 : .4);
    favour.bow = next;
    buzz([20, 60, 20]);
    send();
    hud();
  }
  function attend() {
    const now = age();
    emperor = emperorAt(now / 1000);
    if (!emperor) return;
    const { n, across } = emperor, name = `${id} ${n}`, here = !run && !page && !document.hidden;
    if (favour.visit !== name) Object.assign(favour, { visit: name, bow: undefined, answer: null, paid: false });
    if (hailed !== n && across > .02) { hailed = n; if (here && across < .15) play('fanfare'); }
    const answer = favour.answer = answers(bowing().map(b => b.bow), n, favour.answer);
    if (answer === null || now < answer) return;
    if (thanked !== n) { thanked = n; if (here && now - answer < 1500) { play('jackpot', .85, .8); buzz([40, 60, 40, 60, 200]); } }
    if (!favour.bow || favour.paid) return;
    favour.paid = true;
    const pay = 2 * loot(COW, atlas.sea ? 6 + atlas.sea : depth), at = view?.spot();
    s.coins += pay;
    save();
    if (here) pop(`+${coin(pay)}`, 'cow gold', at?.x ?? canvas.clientWidth / 2, at?.y ?? canvas.clientHeight / 2, 2200);
    hud();
  }
  // The shark with the toothache (core/haulshark.ts), while it is here, what of its visit was heard here (`heard`: a tooth, and
  // whether it was heard to come out), and when it last bit me.
  let shark: ({ n: number; since: number } & Treated) | null = null, visit: Visit | undefined, bitten: number | undefined;
  let checkup = { n: 0, came: false, heard: new Map<number, boolean>(), over: false };
  const patient = (by: string) => { const key = [me, ...others.keys()].find(key => whoOf(key) === by); return key === me ? 'You' : key ? faceOf(key).name : 'A friend'; };
  const lurking = () => !!shark && enough(shark, age()) < LEAVES;
  const water = () => atlas.sea ? 6 + atlas.sea : depth;
  // Where a tooth is, or was. Without a scene they are in two rows.
  const socketAt = (i: number) => view ? view.teeth().find(({ tooth }) => tooth === i)
    : { x: canvas.clientWidth * (.23 + .18 * (i % 4)), y: canvas.clientHeight * (i < TEETH / 2 ? .44 : .58), r: 0 };
  // On a small tile the buttons lie across each other: the tooth that is meant is the nearest to the finger.
  function nearest(e: MouseEvent) {
    const { left, top } = canvas.getBoundingClientRect();
    const far = (i: number) => { const spot = socketAt(i); return spot ? Math.hypot(left + spot.x - e.clientX, top + spot.y - e.clientY) : Infinity; };
    return teeth.flatMap((node, i) => node.hidden ? [] : [i]).sort((a, b) => far(a) - far(b))[0];
  }
  // What is mine of it. A pull of mine from before the page was loaded anew is not: it may have been paid.
  const share = ({ mine }: Visit, it: Treated, now: number) => holding({ ...it, out: it.out.filter(({ tooth }) => mine.has(tooth)) }, who, water(), now);
  function extract(tooth: number, byKey: boolean) {
    // One tap too many on a fish that is in or gone by now is not for a tooth.
    const when = visit && performance.now() >= again ? tugAt(visit.mouth, who, tooth, age() / 1000, visit.sore) : null;
    if (when !== null) {
      visit!.mouth.set(tooth, { by: who, at: when });
      visit!.mine.add(tooth);
      buzz([15, 40, 15, 40, 15, 40, 15, 40, 15]);
      send();
      operate();
      chair();
    }
    if (!byKey) host.focus({ preventScroll: true });
    // Whoever pulls with the keys is at the next tooth then, and stays where they are if it was too soon.
    else if (when !== null) (teeth.find(node => !node.hidden) ?? host).focus({ preventScroll: true });
  }
  // What I hold, once nothing can change it any more.
  function fee(visit: Visit) {
    if (visit.paid) return;
    visit.paid = true;
    const it = treated(visit.mouth, visit.sore), pay = share(visit, it, Infinity);
    if (!pay) return;
    s.coins += pay;
    save();
    if (!run && !page && !document.hidden) {
      const cured = it.end && !it.end.snap;
      play(cured ? 'jackpot' : 'counter', 1, cured ? 1 : .8);
      pop(`+${coin(pay)}`, 'cow gold', canvas.clientWidth / 2, .45 * canvas.clientHeight, 2200);
      buzz([40, 60, 40, 60, 160]);
    }
    hud();
  }
  function operate() {
    const now = age(), it = sharkAt(now / 1000), name = it && `${id} ${it.n}`, here = !run && !page && !document.hidden;
    // One that I left before its end. By my own clock, as the room's can be set back to before it came.
    for (const [key, old] of visits) if (key !== name && performance.now() >= old.until) { visits.delete(key); fee(old); }
    if (!it || !name) { shark = null; return; }
    const { n, since } = it;
    visit = visits.get(name);
    if (!visit) visits.set(name, visit = { mouth: new Map(), mine: new Set(), sore: soreTooth(at, n), paid: false, until: 0 });
    visit.until = performance.now() + 1000 * (VISIT - since);
    treat(visit, n, since, now, here);
  }
  function treat(visit: Visit, n: number, since: number, now: number, here: boolean) {
    if (checkup.n !== n) checkup = { n, came: false, heard: new Map(), over: false };
    const { mouth, sore } = visit;
    for (const f of others.values()) told(mouth, f.teeth, n);
    const it = shark = { n, since, ...treated(mouth, sore) }, { out, end } = it;
    if (!checkup.came) { checkup.came = true; if (here && since < 1) play('lurk'); }
    // Whoever comes later hears only what is still to come.
    for (const [i, { tooth, by, at, worth }] of out.entries()) {
      const ago = (now - at) / 1000, mine = by === who;
      if (!checkup.heard.has(tooth)) { checkup.heard.set(tooth, false); if (here && ago < TUG) play('creak', 1 + .05 * i, mine ? .9 : .6); }
      if (ago < TUG || !worth || checkup.heard.get(tooth)) continue;
      checkup.heard.set(tooth, true);
      if (!here || ago > TUG + 1) continue;
      play('tooth', pitch([0, 2, 4, 7, 9, 12, 14][i]!), mine ? 1 : .6);
      const spot = socketAt(tooth);
      if (!mine) continue;
      buzz(30);
      if (spot) pop(`+${coin(Math.ceil(common(water()) * worth))}`, 'gold', spot.x, spot.y, 1100);
      if (!still) purse.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 260, easing: 'ease-out' });
    }
    if (end && now >= end.at && !checkup.over) {
      checkup.over = true;
      const late = now > end.at + 1500;
      if (end.snap && end.by === who) bitten = end.at;
      if (here && !late) {
        play(end.snap ? 'chomp' : 'rainbow');
        const lost = end.snap && end.by === who ? share(visit, { out, end: null }, now) : 0;
        if (end.snap) pop('💥', 'cow', canvas.clientWidth / 2, .4 * canvas.clientHeight, 500);
        if (lost) pop(`−${coin(lost)}`, 'cow', canvas.clientWidth / 2, .6 * canvas.clientHeight, 2200);
      }
      if (!late) buzz(end.snap ? end.by === who ? [250, 40, 120] : 60 : [30, 40, 30, 40, 30, 40, 160]);
      send();
    }
    if (through(it, since, now)) fee(visit);
  }
  // Its teeth can be pulled while its mouth is open and no tap is meant for something else. Nobody sees by them that it is about to snap.
  function chair() {
    const now = age(), open = !!shark && !(shark.end && now >= shark.end.at) && shark.since >= OPENS && shark.since < SHUTS - TUG && !run && !page && !fighting() && !plight() && !batting();
    teeth.forEach((node, i) => {
      const spot = open && !visit!.mouth.has(i) ? socketAt(i) : undefined;
      if (!spot && document.activeElement === node) host.focus({ preventScroll: true });
      if (node.hidden === !!spot) node.hidden = !spot;
      if (!spot) return;
      node.classList.toggle('unknown', !visit!.mine.size);
      lay(node, spot, 2, 44);
    });
    const held = shark && !run && !page && lurking() ? share(visit!, shark, now) : 0;
    if (purse.hidden === !!held) purse.hidden = !held;
    if (held) label(purse, `+${coin(held)}`);
  }
  // Whoever misses a tooth casts no line by that, nor pulls at a fish that has only just bitten.
  const probing = (x: number, y: number) => !towing && !(cast && performance.now() >= cast.bite + 350) && (nearHandle(x, y) || nearGift(x, y) || lurking() && teeth.some((_, i) => { const spot = socketAt(i); return !!spot && Math.hypot(spot.x - x, spot.y - y) < 2.2 * Math.max(22, spot.r); }));
  const nearHandle = (x: number, y: number) => { const spot = stone && !plight() && view?.grip(); return !!spot && Math.hypot(spot.x - x, spot.y - y) < 1.5 * Math.max(40, spot.r); };
  // Its button is gone as soon as a fish bites. Until then it takes the tap itself.
  const nearGift = (x: number, y: number) => { const spot = cast && performance.now() >= cast.bite && owedGift(fir) && present(); return !!spot && Math.hypot(spot.x - x, spot.y - y) < 1.5 * Math.max(38, spot.r); };
  // The stone with the golden rod (core/haulstone.ts), while it is here, my last tug at it, whose the rod is as far as anybody knows, and what
  // was heard of it here: which stone, everybody's last tug, and the tug that got it out.
  let stone = stoneAt(age() / 1000), heaved: number | undefined, rod: Claim | undefined, tale = { n: -1, tugs: new Map<string, number>(), out: -1 };
  const tugged = (last: number | undefined) => last !== undefined && stoneAt(last / 1000)?.n === stone?.n;
  const wielding = () => wields(rod, who, age());
  // Whoever is at it has nothing else about them to tap, from their first tug until it is out or gone.
  const straining = () => !grip.hidden && tugged(heaved);
  function strain(byKey: boolean) {
    // Whoever is still at it as the rod comes out casts no line by that. Nor is one tap too many on a fish that is in or gone by now for the rod.
    mashing = performance.now() + 700;
    const when = performance.now() >= again ? strainAt(heaved, rod, age() / 1000) : null;
    if (!byKey) host.focus({ preventScroll: true });
    if (when === null) return;
    heaved = when;
    if (worthy(when, at)) rod = recall(rod, { at: when, by: who }, at, when);
    buzz([15, 30, 15, 30, 40]);
    recount();
    send();
    haft();
  }
  function recount() {
    const now = age(), here = !run && !page && !document.hidden;
    stone = stoneAt(now / 1000);
    rod = recall(rod, undefined, at, now);
    for (const f of others.values()) rod = recall(rod, f.rod, at, now);
    if (stone && tale.n !== stone.n) {
      tale = { n: stone.n, tugs: new Map(), out: tale.out };
      if (here && stone.since < 1) play('grind');
    }
    if (stone) for (const [key, last] of [[me, heaved] as const, ...[...others].map(([key, f]) => [key, f.heave] as const)]) {
      if (last === undefined || tale.tugs.get(key) === last) continue;
      tale.tugs.set(key, last);
      if (here && Math.abs(now - last) < 600) play('creak', .72 + .12 * Math.random(), key === me ? .9 : .5);
    }
    if (!rod || freed(rod, now) < 0 || tale.out === rod.at) return;
    // Whoever comes later has missed it.
    tale.out = rod.at;
    if (freed(rod, now) > 1.5) return;
    if (here) play('legend');
    buzz(rod.by === who ? [60, 40, 60, 40, 60, 40, 400] : [40, 40, 120]);
    hud();
  }
  // It can be tugged at until it is out, and while no tap is meant for something else. Nobody sees by it whether its time has come.
  function haft() {
    const now = age(), open = !!stone && stone.since >= STANDS && stone.since < SINKS - HEAVE && !(rod && freed(rod, now) >= 0) && !run && !page && !fighting() && !plight() && !batting();
    const spot = !open ? null : view ? view.grip() : { x: canvas.clientWidth / 2, y: .5 * canvas.clientHeight, r: 0 };
    if (!spot && document.activeElement === grip) host.focus({ preventScroll: true });
    if (grip.hidden === !!spot) {
      grip.hidden = !spot;
      // As it comes out the next tap of whoever was still at it goes to the water, and casts no line either.
      if (!spot && rod && freed(rod, now) >= 0 && heaved !== undefined && Math.abs(now - heaved) < 2000) mashing = performance.now() + 700;
    }
    if (!spot) return;
    grip.classList.toggle('unknown', !tugged(heaved));
    lay(grip, spot, 4, 80);
  }
  grip.onclick = e => strain(!e.detail);
  // The Christmas tree (core/haultree.ts), while it is the time for one, when my last present was with me, what there was in it for as long as it
  // is on its way, and what was heard of the tree here: which one, how many fish were on it, and that it was lit.
  let fir: Tree = { from: 0, hung: [] }, santa = wages.game === id ? wages.santa : undefined, gifted = 0, carol = { of: -1, hung: 0, lit: false };
  // For how many of my fish there is a present under it that I have not opened. Each fish counts once, whatever tree it is on: one
  // friend's late fish may have it lit at another time than it was.
  const owedGift = (tree: Tree) => shining(tree, age()) === null ? 0 : fishOn(tree, who, wages.game === id ? wages.gift : undefined);
  function unwrap(tree = fir) {
    const mine = owedGift(tree);
    if (!mine) return;
    Object.assign(wages, { game: id, gift: tree.hung.findLast(([by]) => by === who)![1] });
    // As much as two common fish of my water for each of them.
    const pay = Math.ceil(2 * mine * common(water()));
    s.coins += pay;
    save();
    gifted += pay;
    santa = wages.santa = Math.round(age() + 1000 * HOPS);
    if (!run && !page && !document.hidden) {
      buzz([20, 30, 20]);
      play('toss', 1.1, .6);
    }
    send();
  }
  gift.onclick = e => {
    if (e.detail) host.focus({ preventScroll: true });
    // One tap or one press too many goes to the water, and casts no line.
    touched = performance.now();
    mashing = touched + 700;
    unwrap();
    wrapped();
  };
  // Whichever tree there is now. Nobody loses a present because they were looking at something else until it was over.
  function plant(next: Tree) {
    if (next.from !== fir.from) unwrap(fir);
    fir = next;
  }
  function trim() {
    const now = age(), here = !run && !page && !document.hidden;
    if (!yule(s.day)) return;
    plant(standingTree(fir, now));
    const on = fir.hung.filter(([, at]) => at + 1000 * FLY <= now), lit = shining(fir, now);
    if (carol.of !== fir.from) carol = { of: fir.from, hung: 0, lit: false };
    // Whoever comes later, or has just heard of the tree, hears only what is still to come.
    if (on.length > carol.hung) {
      // Up a scale, the last one right before the star.
      const n = carol.hung = on.length;
      if (here && on.at(-1)![1] + 1000 * FLY > now - 1000) play('jingle', pitch([0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19][n - 1]! - 7), on.at(-1)![0] === who ? .9 : .55);
    }
    if (lit !== null && !carol.lit) {
      carol.lit = true;
      if (lit < 1) {
        if (here) play('noel');
        buzz([40, 60, 40, 60, 40, 60, 40, 60, 160]);
      }
      hud();
    }
    if (lit !== null && lit > LIT - LATE) unwrap();
    if (!gifted || now < santa!) return;
    if (here) {
      play('gift', 1.1);
      play('counter', 1.05, .7);
      pop(`+${coin(gifted)}`, 'cow gold', canvas.clientWidth * .5, canvas.clientHeight * .5, 1900);
    }
    gifted = 0;
    hud();
  }
  const present = () => view ? view.present() : { x: canvas.clientWidth / 2, y: .5 * canvas.clientHeight, r: 0 };
  // Not while a tap is meant for something else.
  function wrapped() {
    const lit = shining(fir, age()), open = lit !== null && lit > DROPPED && yule(s.day) && owedGift(fir) && !run && !page && gale === null && !fighting() && !plight() && !lurking() && !straining() && !batting() && performance.now() >= mashing;
    const spot = open ? present() : null;
    if (!spot && document.activeElement === gift) host.focus({ preventScroll: true });
    if (gift.hidden === !!spot) gift.hidden = !spot;
    if (spot) lay(gift, spot, 4, 76);
  }
  // Mischief (core/haulshove.ts): whom I last went to push into the sea, whom I noticed coming for me of late, and when I last went in. `rogue`: when
  // a stranger set off for me, which only whoever is alone has to fear. `robbed`: my last one that was settled. `spat`: when I last spotted somebody. `hushed`: what was heard here of each.
  let shove: Shove | undefined, spotted: Spotted[] = [], dunked: number | undefined, rogue: number | undefined, robbed = -1, spat = -Infinity;
  const idle = () => performance.now() + 110000 + 90000 * Math.random(), hushed = new Map<string, { noticed: boolean; landed: boolean; laughed: boolean }>();
  let prowls = exposeHooks ? Infinity : idle();
  // Everybody who is out, by whom and for whom, and since when they are noticed.
  const raids = () => {
    const noticed = (on: string, by: string, at: number) => (on === me ? spotted : others.get(on)?.spotted)?.find(n => n.by === by && n.at === at)?.seen;
    const now = age(), all = [[me, shove] as const, ...[...others].map(([key, f]) => [key, f.shove] as const)].flatMap(([key, it]) => {
      // Nobody knows any more how one went that is long over.
      const on = it && spared(it, now) ? aboard().find(k => whoOf(k) === it.to) : undefined;
      return it && on !== undefined && on !== key ? [{ by: key as string | null, on, at: it.at, seen: noticed(on, whoOf(key), it.at) }] : [];
    });
    return rogue === undefined ? all : [...all, { by: null, on: me, at: rogue, seen: noticed(me, who, rogue) }];
  };
  // Whom I could push now: not somebody who is away or has just been in.
  const prey = () => {
    const now = age(), all = raids();
    return shove && now < shove.at + 1000 * RESTS || all.some(({ on, at, seen }) => on === me && acting(at, seen, now)) ? []
      : [...others].filter(([key, f]) => !f.dive && f.nap === undefined && !all.some(({ by, on, at }) => (on === key || by === key) && now < at + 1000 * SPARED)).map(([key]) => key);
  };
  scheme.onclick = e => {
    if (e.detail) host.focus({ preventScroll: true });
    // One tap too many goes to the water, and casts no line.
    touched = performance.now();
    mashing = touched + 700;
    const them = prey(), other = them.filter(key => whoOf(key) !== shove?.to), from = other.length ? other : them, next = from[Math.floor(Math.random() * from.length)];
    if (next === undefined) return;
    shove = { to: whoOf(next), at: Math.round(age()) };
    buzz(15);
    prowl();
    plot();
    send();
  };
  const threat = () => raids().find(({ on, at, seen }) => on === me && seen === undefined && noticeable(at, age()));
  snorkel.onclick = e => {
    if (e.detail) host.focus({ preventScroll: true });
    touched = performance.now();
    const it = threat();
    if (!it) return;
    spat = touched;
    spotted = [...spotted.slice(-3), { by: it.by === null ? who : whoOf(it.by), at: it.at, seen: Math.round(age()) }];
    earn(3, view?.peeper());
    prowl();
    plot();
    send();
  };
  // As much as `n` common fish of my water.
  function earn(n: number, at?: { x: number; y: number } | null, looks = 'cow gold') {
    const pay = Math.ceil(n * common(water()));
    s.coins += pay;
    save();
    if (!run && !page && !document.hidden) pop(`+${coin(pay)}`, looks, at?.x ?? canvas.clientWidth / 2, at?.y ?? .45 * canvas.clientHeight, 1500);
    hud();
  }
  function prowl() {
    const now = age(), here = !run && !page && !document.hidden;
    // The stranger comes when nothing else does, and only for whoever is alone and has been fishing just now.
    if (rogue !== undefined && (others.size || now >= aboardAgain(rogue, spotted.find(({ at }) => at === rogue)?.seen))) rogue = undefined;
    if (spotted.some(({ at }) => now >= at + 1000 * SPARED)) spotted = spotted.filter(({ at }) => now < at + 1000 * SPARED);
    if (performance.now() >= prowls) {
      prowls = idle();
      if (here && !others.size && nap === undefined && performance.now() < again + 45000 && quiet() && !fighting()) rogue = Math.round(now);
    }
    for (const { by, on, at, seen } of raids()) {
      const name = `${by} ${at}`, close = by === me || on === me;
      let known = hushed.get(name);
      if (!known) {
        if (hushed.size > 40) hushed.clear();
        hushed.set(name, known = { noticed: false, landed: false, laughed: false });
        // Whoever is meant hears it too, if they listen.
        if (here && now - at < 1200) play('sneak', 1, by === me ? .8 : .3);
      }
      if (seen !== undefined) {
        if (known.noticed || now < seen) continue;
        known.noticed = true;
        if (by === me) robbed = at;
        if (here && now - seen < 1200) { play('bonk', 1.25, close ? .8 : .4); play('quack', 1.5, close ? .8 : .4); }
        if (close) buzz([15, 30, 15]);
        continue;
      }
      if (now < lands(at)) continue;
      if (!known.landed) {
        known.landed = true;
        // An older app may still push somebody who is asleep: nobody sleeps through that.
        if (on === me && now - lands(at) < 3000) { dunked = lands(at); wake(); send(); }
        if (here && now - lands(at) < 1200) { play('boing', .8, close ? .8 : .45); play('plop', .8, close ? 1 : .5); }
        if (close && now - lands(at) < 1200) buzz(on === me ? [40, 30, 160] : [20, 60, 20]);
      }
      // By now it would be known if they had been noticed.
      if (known.laughed || now < lands(at) + 900) continue;
      known.laughed = true;
      if (here && now < lands(at) + 2400) play('giggle', by === null ? .8 : 1.15, close ? .8 : .4);
      if (by !== me || robbed === at) continue;
      robbed = at;
      // Not for somebody who had left, and is back only now.
      if (now < lands(at) + 5000) earn(2);
    }
  }
  // The flamingo (core/haulnap.ts): since when I am asleep on it, in the room's ms, and when I last touched anything. `snack`: the last fish that
  // jumped aboard by itself. `box`: what the music box plays, and `tooth` how many notes of it there were. The cover stays for a moment once I am up,
  // so that one tap too many does nothing either.
  let nap: number | undefined, stirred = performance.now(), risen = -Infinity, snack = -1, box: ReturnType<typeof lullaby> = [], tooth = 0;
  let patience = exposeHooks ? Infinity : 1000 * DOZES;
  function stir() { if (!document.hidden) stirred = performance.now(); }
  function wake() {
    stir();
    if (nap === undefined) return;
    nap = undefined;
    risen = performance.now();
    root.classList.remove('napping');
    if (!run && !page) play('plop', 1.15, .7);
    buzz(15);
    send();
    hud();
  }
  function lieDown() {
    nap = Math.round(age());
    snack = -1;
    box = lullaby(TUNES[melody()]!);
    tooth = 0;
    // What is about to fade away no longer has the keys.
    if (root.contains(document.activeElement)) host.focus({ preventScroll: true });
    cover.setAttribute('aria-label', 'Get up');
    cover.hidden = false;
    root.classList.add('napping');
    play('puff', 1, .6);
    send();
  }
  function doze() {
    const now = performance.now(), here = !run && !page && !document.hidden;
    if (!here || premiere !== undefined) stir();
    if (nap === undefined) {
      if (!cover.hidden && now >= risen + 700) {
        if (document.activeElement === cover) host.focus({ preventScroll: true });
        cover.hidden = true;
      }
      // Not while anything goes on, a wreck or a lit tree included, and nobody falls asleep with a snorkel behind them.
      if (now < stirred + patience || !here || pauses.cocoa(me, now) < 0 || !quiet() || tide().active && others.size || yule(s.day) && shining(fir, age()) !== null || raids().some(({ by, on, at }) => (by === me || on === me) && age() < aboardAgain(at))) return;
      lieDown();
    }
    // Nothing else can be done in one's sleep.
    if (run || page || cast || towing) { wake(); return; }
    const second = (age() - nap!) / 1000, hop = hopping(nap!, age());
    for (let note; (note = box[tooth]) && note.at < second + .4; tooth++) {
      const audio = note.at < second - .05 || singer || !here ? null : cueAudio(1);
      if (audio) play('chime', pitch(note.tone), .3, audio.currentTime + Math.max(0, note.at - second));
    }
    // Only those that somebody sees.
    if (!hop || hop.n === snack || hop.since < BORED) return;
    snack = hop.n;
    if (!here || hop.since > BORED + 2) return;
    play('plop', 1.3, .3);
    earn(1, { x: .34 * canvas.clientWidth, y: .5 * canvas.clientHeight }, '');
  }
  // The film (core/haulfilm.ts): whether there is one here, the first shot since `premiere` with a cover over it as over a nap, whether its first picture is
  // out yet, and what is on now.
  let filmed = false, premiere: number | undefined, rolling = false, overture: (() => void) | null = null, scene = '', film: Shot | null = null;
  const direct = director();
  function raiseCurtain() {
    premiere = performance.now();
    rolling = false;
    risen = Infinity;
    cover.setAttribute('aria-label', 'Skip');
    cover.hidden = false;
    root.classList.add('opening');
  }
  function cut() {
    premiere = undefined;
    // One tap too many is let go here as well, but the game is there at once.
    risen = performance.now() - 400;
    root.classList.remove('opening');
    for (const node of [top, bottom]) node.animate([{ opacity: 0 }, { opacity: 1 }], 700);
    overture?.();
    overture = null;
    // Nobody has seen yet what the nets brought.
    tellNets();
    greet();
  }
  // The first thing of a new day is what it brings. Whoever is new here goes fishing first.
  function greet() {
    if (dawned) open('Voyage');
    dawned = false;
  }
  const uncover = () => { if (premiere === undefined) wake(); else cut(); };
  function shoot(now: number) {
    if (premiere !== undefined) {
      // The first picture takes its time: nobody should miss anything meanwhile.
      if (!rolling) { premiere = now; if (film) { rolling = true; overture = play('overture', 1, .7); } }
      // Whoever is about to be pushed into the sea has no time for a film.
      if (now >= premiere + 1000 * RUNS || threat()) cut();
    }
    const bite = cast?.challenge?.bite, raised = (now - raisedAt) / 1000, free = filmed && !run && !page && tank < 0 && fitting < 0 && nap === undefined;
    let shot: Shot | null = null;
    scene = '';
    if (premiere !== undefined) { scene = 'opening'; shot = opening((now - premiere) / 1000); }
    else if (free && bite !== undefined && age() >= bite) { scene = `boss ${bite}`; shot = staring((age() - bite) / 1000, canvas.clientWidth / Math.max(1, canvas.clientHeight)); }
    else if (free && trophy && raised < POSES && message.classList.contains('mythic')) { scene = `catch ${landing}`; shot = posing(raised); }
    film = direct(scene, shot, now / 1000);
    if (root.classList.contains('film') === !scene) root.classList.toggle('film', !!scene);
  }
  // A click may come without a pointer. And whoever comes back to the page has only just come.
  for (const what of ['pointerdown', 'click', 'wheel']) root.addEventListener(what, stir, { passive: true, capture: true });
  document.addEventListener('visibilitychange', stir);
  // The ghost (core/haulghost.ts): the one behind me, when I last looked round, for which night the next is planned and
  // when it comes, how often I have heard the one that is there, which one I have jumped at, and which of my friends' I
  // know of. In the tests there is one only where one asks for it.
  let eery = !exposeHooks, stalked = eery, haunt: Haunt | undefined, peek: number | undefined, night = -1, stalks = Infinity, whispers = 0, frights = 0;
  const met = (second: number) => haunted.game === id && haunted.night === nightOf(second);
  const setOff = (ms: number) => {
    haunt = { at: Math.round(ms) };
    Object.assign(haunted, { game: id, night: nightOf(ms / 1000) });
    stalks = Infinity;
    whispers = 0;
  };
  const heardOf = new Map<string, { at: number; done: boolean }>();
  eyes.onclick = e => {
    if (e.detail) host.focus({ preventScroll: true });
    // One tap too many goes to the water, and casts no line.
    touched = performance.now();
    mashing = touched + 700;
    const now = Math.round(age());
    if (peek !== undefined && now >= peek && now < peek + 1000 * CALM) return;
    peek = now;
    if (haunt && haunt.seen === undefined && now >= haunt.at && now < reaches(haunt)) {
      haunt = { ...haunt, seen: now };
      play('boing', 1.5); play('giggle', .75, .9);
      buzz([15, 30, 15]);
      earn(dropped(haunt), view?.thought());
    } else {
      stalks = hides(stalks, now / 1000, Math.random());
      play('sneak', 1.3, .4);
    }
    send();
    hud();
  };
  function stalk() {
    const ms = age(), second = ms / 1000, here = !run && !page && !document.hidden && nap === undefined && premiere === undefined;
    if (stalked && night !== nightOf(second)) { night = nightOf(second); stalks = met(second) ? Infinity : setsOut(second, Math.random()); }
    if (second >= stalks && !eerie(second + CREEPS)) stalks = Infinity;
    if (second >= stalks && here && !fighting() && !cast?.challenge && !(tide().active && others.size) && quiet()) {
      setOff(ms);
      send();
    }
    if (haunt) {
      const it = spooking(haunt, ms);
      // Somewhere else nobody can be frightened.
      if (gone(haunt, ms) || it?.doing === 'creeping' && !here) { haunt = undefined; send(); }
      else if (it?.doing === 'creeping' && whispers < 2 && it.way > (whispers ? .66 : .3)) play('whisper', 1, whispers++ ? .75 : .4);
      else if (it?.doing === 'boo' && frights !== haunt.at) {
        frights = haunt.at;
        if (here) { play('boo'); buzz([90, 40, 160]); }
        send();
      }
    }
    // A friend's, which I can see: it is heard as it sets out, and there is something in it for all who were there as it drops what it has.
    for (const [key, { haunt: it }] of others) {
      if (!it || !here) continue;
      let known = heardOf.get(key);
      if (known?.at !== it.at) {
        heardOf.set(key, known = { at: it.at, done: false });
        if (ms < it.at + 2000) play('whisper', 1.2, .3);
      }
      // They may have looked round at the last moment, and that is still on its way.
      if (known.done || it.seen === undefined && ms < reaches(it) + 300) continue;
      known.done = true;
      if (it.seen === undefined) { if (ms < reaches(it) + 2000) play('boo', 1.15, .35); }
      else if (ms < it.seen + 3000) { play('giggle', .75, .5); earn(TOLD); }
    }
  }
  // Not while a tap is meant for something else. Whoever comes for me can be tapped even with a fish on the line.
  function plot() {
    const up = !run && !page, still = up && !fighting() && gale === null && !plight() && !lurking() && !straining() && !batting() && !mineToThrow() && !wave() && gift.hidden && performance.now() >= Math.max(mashing, again);
    const w = canvas.clientWidth, h = canvas.clientHeight, around = up && eery && eerie(age() / 1000) && nap === undefined && premiere === undefined && gale === null && (!haunt ? !met(age() / 1000) : spooking(haunt, age())?.doing === 'creeping'), free = still && !around && prey().length > 0, coming = up && !!threat();
    const thought = view?.thought(), guest = view?.spot();
    // Nor in front of a drop of paint, or of whoever drifts by.
    const covers = thought && (view!.docks().some(({ x, y }) => Math.hypot(x - thought.x, y - thought.y) < 52) || !!guest && Math.hypot(guest.x - thought.x, guest.y - thought.y) < 26 + Math.max(28, guest.r));
    const spots = [[scheme, !free || covers || thought?.duck ? null : view ? thought! : { x: .5 * w, y: .32 * h, r: 0 }, 48], [snorkel, !coming ? null : view ? view.peeper() : { x: .3 * w, y: .5 * h, r: 0 }, 64],
      [eyes, !around ? null : view ? thought! : { x: .5 * w, y: .32 * h, r: 0 }, 48]] as const;
    for (const [node, spot, least] of spots) {
      if (!spot && document.activeElement === node) host.focus({ preventScroll: true });
      if (node.hidden === !!spot) node.hidden = !spot;
      if (spot) lay(node, spot, 4, least);
    }
  }
  // Over whoever it is, wherever the scene has them. Not while a fish is on the line or friends are hauling: then every
  // tap is the reel's.
  function pass(second: number) {
    drifter = drifterAt(second);
    const guest = drifter ?? (emperor && near(emperor.across) ? emperor : null);
    // The next one is not poked where the last one was, before a picture has them.
    const drawn = view?.spot(), spot = drawn && drawn.n === guest?.n ? drawn : null;
    const shown = !!guest && !run && !page && !towing && !(cast && performance.now() >= cast.bite) && (!view || !!spot);
    if (!shown && document.activeElement === poke) host.focus({ preventScroll: true });
    if (poke.hidden === shown) poke.hidden = !shown;
    if (!shown) return;
    // Until I have poked one, or have bowed on this visit, a ring says that this can be done.
    poke.classList.toggle('unknown', drifter ? !pile : !favour.bow);
    const { n } = guest!, across = drifter ? drifter.across : (stately(guest!.across) + 1) / 2, { name, icon } = drifter ? DRIFTERS[drifter.kind]! : { name: 'Bow to the Emperor', icon: '👑' };
    if (poke.getAttribute('aria-label') !== name) { poke.setAttribute('aria-label', name); label(poke, view ? '' : icon); }
    lay(poke, spot ?? { x: (still ? .5 : n % 2 ? across : 1 - across) * canvas.clientWidth, y: .55 * canvas.clientHeight, r: 0 });
  }
  // In steps, so that it is laid out a few times a second and not in every picture.
  function lay(node: HTMLElement, { x, y, r }: { x: number; y: number; r: number }, fine = 4, least = 56) {
    const step = (px: number) => fine * Math.round(px / fine), size = step(Math.max(least, 2 * r));
    node.style.width = node.style.height = `${size}px`;
    node.style.translate = `${step(x - size / 2)}px ${step(y - size / 2)}px`;
  }
  // The chick in tow (core/haulchick.ts): the catches it was there for, when I last stroked it by the room's clock and by
  // my own, and when whose egg hatched.
  let fed = local.read('haulChick'), stroked: number | undefined, strokedAt = -Infinity;
  const hatched = new Map<string, number>();
  function feed() {
    local.set('haulChick', String(fed = Math.min(9999, fed + 1)));
    if (fed !== HATCH) return;
    hatched.set(me, performance.now());
    play('hatch');
  }
  pet.onclick = e => {
    if (e.detail) host.focus({ preventScroll: true });
    if (performance.now() - strokedAt < 450) return;
    strokedAt = performance.now();
    stroked = Math.round(age());
    // One still in its egg answers from inside.
    play('peep', isEgg(fed) ? .8 : .94 + .14 * Math.random(), isEgg(fed) ? .3 : .8);
    buzz(12);
    send();
  };
  // Not while a tap or a finger is meant for something else.
  function nestle() {
    const spot = view?.nest() ?? null, shown = !!spot && !run && !page && gale === null && !fighting() && !taken;
    if (!shown && document.activeElement === pet) host.focus({ preventScroll: true });
    if (pet.hidden === shown) pet.hidden = !shown;
    if (!shown) return;
    const name = isEgg(fed) ? 'Pet the egg' : 'Pet the chick';
    if (pet.getAttribute('aria-label') !== name) pet.setAttribute('aria-label', name);
    // From when it hatches to its next bite a ring says that it can be stroked, until it was.
    pet.classList.toggle('unknown', fed === HATCH && stroked === undefined);
    lay(pet, spot);
  }
  // The gnome (core/haulgnome.ts) as everybody has him, what he is up to here and in which order that goes on, whether I was looking the last
  // time, and when he snickers behind my back. `hop`: when he last set off, from whose boat to whose, and whether he has come down.
  let gnome: Gnome | undefined, antic = Math.floor(ANTICS.length * Math.random()), looking = true, snicker = Infinity;
  let hop = { at: -1, from: me, to: me, down: true };
  const step = 1 + 2 * Math.floor(ANTICS.length / 2 * Math.random());
  const aboard = () => [me, ...others.keys()];
  // Something else, unless it is still to be built.
  function shift() {
    const next = comes(antic, step);
    if (packed(next)) antic = next;
  }
  function stow() {
    const now = age(), all = aboard(), on = hostOf(gnome, all.map(whoOf)), to = all.find(key => whoOf(key) === on)!;
    // Without a scene he is not there.
    const eyes = !!view && !run && !page && !document.hidden && !fighting();
    if (gnome && gnome.at !== hop.at) {
      const fresh = Math.abs(now - gnome.at) < 1000 * HOP;
      if (fresh && eyes) play('giggle', .96 + .1 * Math.random(), .8);
      // With motion reduced he is there at once, and up to something else as he appears.
      if (fresh && still) shift();
      const down = !fresh || still;
      hop = { at: gnome.at, from: down ? to : hop.to, to, down };
    }
    hop.to = to;
    if (!hop.down) {
      if (Math.abs(now - hop.at) < 1000 * HOP) return;
      hop.down = true;
      shift();
      if (eyes) play('plop', 1.25, .5);
    }
    if (looking && !eyes) {
      shift();
      snicker = Math.random() < .3 ? performance.now() + 1500 : Infinity;
    }
    looking = eyes;
    if (eyes && message.hidden && performance.now() >= snicker) { snicker = Infinity; play('giggle', 1.1, .25); }
  }
  imp.onclick = e => {
    if (e.detail) host.focus({ preventScroll: true });
    const next = shoo(gnome, aboard().map(whoOf), Math.random(), age());
    if (!next) return;
    gnome = next;
    // The second tap of two goes to the water, where he was.
    touched = performance.now();
    buzz(15);
    stow();
    send();
  };
  // Not while a tap is meant for something else.
  function perch() {
    const spot = view?.perch() ?? null, shown = !!spot && hop.down && !run && !page && gale === null && !fighting() && !plight() && !lurking() && !straining() && !batting() && performance.now() >= mashing;
    if (!shown && document.activeElement === imp) host.focus({ preventScroll: true });
    if (imp.hidden === shown) imp.hidden = !shown;
    if (!shown) return;
    if (imp.getAttribute('aria-label') !== ANTICS[antic]) imp.setAttribute('aria-label', ANTICS[antic]!);
    lay(imp, spot);
  }
  // The beach ball (core/haulball.ts): the one that everybody follows, and what of it was seen and heard here. `volley`:
  // the one I have a flipper in and how far it got, `at` when I last hit the ball, in the room's ms. `ended`: how that went.
  let ball: Ball | undefined, seen = { of: 0, n: 0, fell: true }, volley: { of: number; n: number; at: number } | null = null, ended: { n: number; at: number } | null = null;
  let longest = local.read('haulVolley'), touched = -Infinity;
  function bat() {
    // What came of the one before, if that is not known yet.
    bounce();
    const next = hit(ball, age(), who);
    if (!next) return;
    ball = next;
    volley = { of: next.of, n: next.n, at: next.at };
    buzz(14);
    bounce();
    send();
  }
  toy.onpointerdown = e => {
    if (e.button) return;
    // The keys stay the reel's.
    e.preventDefault();
    host.focus({ preventScroll: true });
    touched = performance.now();
    bat();
  };
  // For a key, and for whatever else clicks without a finger. A key that is held down does not play by itself.
  toy.onclick = () => { if (!grazed()) bat(); };
  toy.onkeydown = e => { if (e.repeat) e.preventDefault(); };
  // The click of a touch on the ball, or one tap too many on the gnome. It can go to the water, where they were.
  const grazed = () => performance.now() - touched < 700;
  // Nor is it a pull at a fish that has only just bitten.
  const stray = () => grazed() && !(cast && performance.now() >= cast.bite + 350);
  // Whoever is at it and misses the ball casts no line by that.
  const batting = () => !!volley && inPlay(ball, age()) && ball.of === volley.of && age() - volley.at < 5000
    && !towing && gale === null && !plight() && !(cast && performance.now() >= cast.bite + 350);
  function bounce() {
    const ms = age(), here = !run && !page;
    if (!ball) return;
    const { x, y } = view?.toy() ?? toyAt();
    if (ball.of !== seen.of || ball.n !== seen.n) {
      seen = { of: ball.of, n: ball.n, fell: false };
      const { n } = ball, kind = lookOf(n), from = LOOKS[kind]![2];
      // Whoever comes later hears only what is still to come. It goes up a scale, and starts over as something new.
      if (here && ms - ball.at < 1000) {
        const step = Math.max(0, n - Math.max(1, from));
        play('boing', pitch([0, 2, 4, 7, 9][step % 5]! + 12 * Math.min(2, Math.floor(step / 5)) - 5), ball.by === who ? .9 : .55);
        if (n > 1) pop(`${volley && n > longest && n >= COUNTS ? '👑 ' : ''}${n}`, 'gold', x, y, 800);
        if (kind && n === from) play('gift', 1.15, .6);
      }
    }
    const { wet } = where(ball, ms);
    if (wet !== null && wet >= GRACE && !seen.fell) {
      seen.fell = true;
      if (here && wet < 1) play('plop', 1, .7);
    }
    if (!volley || ball.of === volley.of && inPlay(ball, ms)) return;
    const pay = settleVolley();
    if (!pay) return;
    if (here) { play('counter', 1.1, .7); pop(`+${coin(pay)}`, 'cow gold', x, y - 20, 1500); }
    hud();
  }
  // A common fish of my water for every ten hits in it, whoever's they were.
  function settleVolley() {
    if (!volley) return 0;
    const { n } = volley, name = `${id} ${volley.of}`, before = wages.volley === name ? wages.n : 0;
    volley = null;
    if (n < COUNTS || n <= before) return 0;
    const pay = Math.ceil((n - before) * loot(GOLD, atlas.sea ? 6 + atlas.sea : depth) / 10);
    Object.assign(wages, { volley: name, n });
    s.coins += pay;
    save();
    ended = { n, at: performance.now() };
    if (n > longest) local.set('haulVolley', String(longest = n));
    return pay;
  }
  // Without a scene it is an icon that goes the same way.
  function toyAt() {
    const { x, y } = where(ball, age());
    return { x: canvas.clientWidth * (.5 + .36 * x), y: canvas.clientHeight * (.68 - .4 * y), r: 0 };
  }
  // Not while a tap is meant for something else.
  function juggle() {
    const ms = age(), spot = view ? view.toy() : toyAt(), { near, ripe, wet } = where(ball, ms), on = inPlay(ball, ms), up = wet === null;
    const shown = !!spot && !run && !page && gale === null && !fighting() && !plight() && (on || !lurking()) && performance.now() >= mashing;
    if (!shown && document.activeElement === toy) host.focus({ preventScroll: true });
    if (toy.hidden === shown) toy.hidden = !shown;
    if (!shown) return;
    const [name, picture] = LOOKS[on ? lookOf(ball!.n) : 0]!;
    if (toy.getAttribute('aria-label') !== name) { toy.setAttribute('aria-label', name); label(toyIcon, view ? '' : picture); }
    label(toyBest, !on && longest ? `👑 ${longest}` : '');
    // In the air a ring closes in on it until it can be hit. None as it floats: without a GPU one that moves all the time has
    // the whole page drawn anew for every step of it. There the ball hops by itself, in the scene.
    toy.classList.toggle('up', up && near > 0);
    toy.classList.toggle('ripe', ripe);
    toy.style.setProperty('--near', near.toFixed(2));
    lay(toy, { ...spot, r: on ? Math.max(1.5 * spot.r, 44) : spot.r }, on ? 1 : 4);
  }
  // Paint (core/haulpaint.ts): the colour the last catch left me, what is on my boat, what I flung last, whose splat I
  // heard last, and since when whose rainbow stands.
  let pot: number | null = null, coat: Coat = [], fling: Fling | undefined;
  const splats = new Map<string, number>(), bows = new Map<string, number>();
  const stain = (hue: number, at: number) => { coat = splat(coat, hue, Math.round(at + TOSS * 1000)); };
  const arched = () => [coat, ...[...others.values()].map(f => f.coat)].some(c => rainbow(c, age()) !== null);
  // Not while a rainbow stands, so that it stays something special, nor while a tap is meant for something else.
  const flingable = () => run || page || gale !== null || !gift.hidden || !snorkel.hidden || fighting() || arched() || plight() || batting() || lurking() || straining() || performance.now() < mashing ? null : pot;
  function daub(key: string) {
    if (pot === null) return;
    fling = { to: whoOf(key), hue: pot, at: Math.round(age()) };
    if (key === me) stain(pot, fling.at);
    pot = null;
    play('snatch', .7);
    buzz(12);
    send();
  }
  function dabble(ms: number) {
    for (const [key, c = []] of [[me, coat] as const, ...[...others].map(([key, f]) => [key, f.coat] as const)]) {
      const last = Math.max(0, ...c.map(([, at]) => at).filter(at => at <= ms));
      if (!last || splats.get(key) === last) continue;
      splats.set(key, last);
      // Whoever comes later finds it there.
      if (ms - last > 1500) continue;
      const whole = rainbow(c, ms) !== null;
      if (whole) bows.set(key, performance.now());
      if (key === me) buzz(whole ? [30, 40, 30, 40, 30, 40, 120] : 25);
      if (run || page) continue;
      play('splat', .9 + .2 * Math.random(), key === me ? .9 : .5);
      if (whole) play('rainbow', 1, key === me ? 1 : .7);
    }
    const { clientWidth: w, clientHeight: h } = canvas, all = [me, ...others.keys()], hue = flingable();
    const spots = hue === null ? [] : view ? view.docks()
      : all.filter(key => lacks(key === me ? coat : others.get(key)!.coat, hue)).map((key, i, { length }) => ({ key, x: w * (i + 1) / (length + 1), y: .5 * h }));
    for (const node of [...drops.children] as HTMLElement[]) if (!spots.some(({ key }) => key === node.dataset.key)) {
      if (node === document.activeElement) host.focus({ preventScroll: true });
      node.remove();
    }
    for (const { key, x, y } of spots) {
      let node = [...drops.children].find(node => (node as HTMLElement).dataset.key === key) as HTMLElement | undefined;
      const [name, hex] = HUES[hue!]!, title = `Throw ${name} paint at ${key === me ? 'my boat' : faceOf(key).name}`;
      if (!node) {
        node = button('haul-drop', '', () => {});
        node.dataset.key = key;
        node.onclick = e => { daub(key); if (e.detail) host.focus({ preventScroll: true }); };
        drops.append(node);
      }
      if (node.getAttribute('aria-label') !== title) {
        node.setAttribute('aria-label', title);
        node.style.setProperty('--pot', `#${hex.toString(16).padStart(6, '0')}`);
      }
      lay(node, { x, y, r: 0 });
    }
  }
  // The fishnado (core/haulnado.ts): how long it has blown, which one of them it is, what I have grabbed out of it and
  // what that was worth.
  let gale: number | null = null, roared = 0, grabs = 0, earned = 0, unsaved = false, blewAt = 0;
  const { got } = plunder;
  const fighting = () => towing || !!cast && performance.now() >= cast.bite;
  // The big wave (core/haulwave.ts). In the tests there is one only where one asks for it.
  let rollers = !exposeHooks;
  const wave = () => rollers ? waveAt((testTide ?? age()) / 1000, at) : null;
  // My last leap off one, until when I am in the air (Infinity: I am not) and until when I am good for nothing but a bomb, which wave I have heard coming
  // and what ends that sound, and since when the button is there for a leap (Infinity: it is not).
  let leap: Leap | undefined, airborne = Infinity, dazed = -Infinity, rolled = -1, roar: (() => void) | null = null, nears = Infinity;
  // The wave the button is for: once each, from when it is close until it is past, unless there is something I would rather do. A tap counts from
  // `readyAt` on, and where that is too late for a good leap none is offered.
  const readyAt = (now: number) => Math.max(Math.min(now, nears) + 400, again, mashing);
  const surf = (now = performance.now()) => {
    const w = wave();
    return w && w.since >= COMES - SWELLS && w.since < COMES + SPENT && leap?.n !== w.n && (nears < Infinity || readyAt(now) < now + 1000 * (COMES + FAIR - w.since))
      && !run && !page && nap === undefined && premiere === undefined && gale === null && !cast?.challenge && !fighting() && !clutching() && !mineToThrow() && !plight() ? w : null;
  };
  function roll() {
    const now = performance.now(), w = wave(), here = !run && !page && !document.hidden;
    const heard = w ? w.since - (COMES - HEARD) : -1;
    // Its sound is made ahead, and never with a fish on the line: it would stop the marker for a moment. Then there is none.
    if (w && heard < 0 && here && !fighting()) mix('roller');
    if (w && heard >= 0 && rolled !== w.n) {
      rolled = w.n;
      // It breaks when the wave does, so whoever comes too late for its beginning does without.
      if (here && heard < .3 && (sounds.has('roller') || !fighting())) roar = play('roller', 1, nap === undefined ? .9 : .4);
    }
    if (roar && !here) { roar(); roar = null; }
    const mine = surf();
    if (mine && nears === Infinity) {
      nears = now;
      // Ever harder, and hardest at the top, 2.2 seconds on.
      if (mine.since < COMES - SWELLS + .2) buzz([15, 680, 25, 560, 40, 430, 60, 340, 100]);
    } else if (!mine && nears < Infinity) {
      nears = Infinity;
      // Whoever is late shall not cast a line by it.
      if (leap?.n !== rolled) again = Math.max(again, now + 700);
    }
    // Whatever is about to bite waits until it is past.
    if (mine && cast) cast.bite = Math.max(cast.bite, now + 1000 * (COMES + 2.2 - mine.since));
    if (now < airborne) return;
    airborne = Infinity;
    const { n, good } = leap!, along = [...others.values()].filter(f => f.leap?.n === n && f.leap.good).length;
    if (here) play(good ? 'plop' : 'splat', good ? .8 : 1);
    if (good) earn(leapWorth(good, along), null, good === 2 || along ? 'cow gold' : 'gold');
    else if (here) buzz(70);
  }
  function jump({ n, since }: { n: number; since: number }) {
    const now = performance.now(), good = graded(since - COMES);
    leap = { n, at: Math.round(age()), good };
    airborne = now + 1000 * AIRS[good];
    dazed = airborne + (good ? 100 : 1000 * DAZED);
    play('boing', good === 2 ? 1.2 : good ? 1 : .7);
    if (good === 2) play('perfect');
    buzz(good ? 35 : 12);
    send();
    hud();
  }
  function storm() {
    const { tide: n, nado } = tide(), now = performance.now(), here = !run && !page;
    if (nado !== null && nado > -2 && here && now >= roared) { roared = now + 2700; play('twister', 1, nado < 0 ? .4 : .8); }
    // Whoever is still pressing away as it goes shall not cast a line by it.
    if (gale !== null && nado === null && !cast && !towing) again = Math.max(again, now + 900);
    gale = nado !== null && nado >= 0 ? nado : null;
    if (gale !== null) {
      blewAt = now;
      if (plunder.storm !== `${id} ${n}`) { plunder.storm = `${id} ${n}`; got.clear(); grabs = earned = 0; }
    }
    // What it brought stands there for a moment after it has gone.
    const shown = here && grabs > 0 && now < blewAt + 1800;
    if (spoils.hidden === shown) spoils.hidden = !shown;
  }
  function snatch({ key, kind }: Pick<Flyer, 'key' | 'kind'>, x: number, y: number) {
    const pay = loot(kind, atlas.sea ? 6 + atlas.sea : depth);
    got.add(key);
    s.coins += pay;
    earned += pay;
    grabs++;
    unsaved = true;
    label(spoils, `+${coin(earned)}`);
    play(kind === COW ? 'moo' : 'snatch', kind === COW ? 1 : (kind === GOLD ? 1.5 : 1) * (.9 + .02 * Math.min(25, grabs)));
    buzz(kind === COW ? [30, 40, 90] : kind === GOLD ? 25 : 10);
    pop(`+${coin(pay)}`, kind === COW ? 'cow' : kind === GOLD ? 'gold' : '', x, y, kind === COW ? 1300 : 750);
    if (!still) spoils.animate([{ scale: kind === COW ? 1.7 : 1.2 }, { scale: 1 }], { duration: 200, easing: 'ease-out' });
  }
  // Something that jumps out of the scene and is gone.
  function pop(text: string, looks: string, x: number, y: number, duration: number) {
    const node = el('b', `haul-snatch ${looks}`, text);
    node.setAttribute('aria-hidden', 'true');
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    root.append(node);
    node.animate(still ? [{ opacity: 1 }, { opacity: 1, offset: .7 }, { opacity: 0 }]
      : [{ scale: .3, translate: '-50% -50%' }, { scale: 1.25, translate: '-50% -90%', offset: .25 }, { scale: 1, translate: '-50% -160%', opacity: 1, offset: .65 }, { translate: '-50% -230%', opacity: 0 }],
    { duration, easing: 'ease-out' }).finished.then(() => node.remove(), () => node.remove());
  }
  // The next one in reach of the button or the space bar, wherever the scene has it.
  function grab() {
    const next = gale === null ? undefined : view ? view.airborne().find(({ key }) => !got.has(key)) : flyers(gale).find(({ key }) => !got.has(key));
    if (!next) return;
    const { x, y } = 'x' in next ? next : { x: (.2 + .6 * Math.random()) * canvas.clientWidth, y: .4 * canvas.clientHeight };
    snatch(next, x, y);
    hud();
  }
  // Whatever a finger goes over, from where it was to where it is. Answers whether that was anything.
  function sweepUp(from: { x: number; y: number }, x: number, y: number) {
    const before = grabs;
    const dx = x - from.x, dy = y - from.y, long = dx * dx + dy * dy;
    for (const spot of view?.airborne() ?? []) {
      const f = long ? Math.max(0, Math.min(1, ((spot.x - from.x) * dx + (spot.y - from.y) * dy) / long)) : 0;
      if (!got.has(spot.key) && Math.hypot(from.x + f * dx - spot.x, from.y + f * dy - spot.y) < spot.r) snatch(spot, spot.x, spot.y);
    }
    return grabs > before;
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
    ball = follow(ball, f.ball, age());
    gnome = trail(gnome, f.gnome, age());
    rod = recall(rod, f.rod, at, age());
    if (yule(s.day)) plant(trimmed(fir, f.tree, age()));
    // What came of it here, before it is forgotten.
    sizzle();
    bomb = handOn(bomb, f.bomb, age());
    if (volley && ball?.of === volley.of) volley.n = ball.n;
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
    if (before?.chick && isEgg(before.chick.fed) && f.chick && !isEgg(f.chick.fed)) hatched.set(key, performance.now());
    catches.report(key, f, performance.now());
    if (f.show) celebrate(key, f.show);
    if (f.gig) call(key, f.gig);
    // Somebody has painted me.
    if (f.fling && f.fling.to === who && f.fling.at !== before?.fling?.at && Math.abs(age() - f.fling.at) < 3000) { stain(f.fling.hue, f.fling.at); send(); }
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
    if (page === 'Crew' && tank < 0 && (!before || f.pin !== before.pin || f.hull !== before.hull || f.best !== before.best || f.buddy !== before.buddy || f.rank !== before.rank || f.cups !== before.cups)) open(page);
  });
  const unwatch = links.onChange(() => {
    const keys = links.connected();
    for (const k of others.keys()) if (!keys.includes(k)) { others.delete(k); catches.leave(k); pauses.leave(k); fans.delete(k); }
    if (page === 'Crew' && tank < 0) open(page);
    send();
  });

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let payout: { node: HTMLElement; pay: number } | null = null;
  // Whoever listens hears the word for a sign.
  function tell(tag: 'strong' | 'span', text: string) {
    const node = el(tag, ''), words = text.replace(/♥+/g, all => `Hearts ${all.length}`).replace(/◆/g, 'Pearls').replace(/◉/g, 'Coins');
    if (words === text) { node.textContent = text; return node; }
    const signs = el('span', '', text);
    signs.setAttribute('aria-hidden', 'true');
    node.append(signs, el('span', 'haul-sr', words));
    return node;
  }
  function announce(line: string, detail = '', duration = SHOW_MS) {
    payout = null;
    message.classList.remove('discovery', 'jackpot', 'mythic', 'gulped');
    message.classList.toggle('with-crew', !!others.size);
    message.replaceChildren(tell('strong', line), tell('span', detail));
    newsUntil = performance.now() + duration;
    message.hidden = false;
  }
  const tellNets = () => { if (away) announce('Nets', `◉ +${coin(away)}`, 5000); };
  tellNets();
  // Something the notices of the day may ask for. Those it finishes are told together: on the banner of the landing or
  // the dive that did it, or for a few seconds on the page that is open.
  let done: string[] = [];
  function deed(name: Deed, n?: number) { done.push(...tally(s, name, n)); }
  function tellShells(where: HTMLElement = message) {
    if (!done.length) return;
    const notes = done.map(text => {
      const note = el('div', 'haul-shell');
      note.append(icon('shell'), el('span', 'haul-sr', 'Shell · '), text);
      return note;
    });
    done = [];
    play('gift');
    if (!page) { where.append(...notes); return; }
    shellNote.replaceChildren(...notes);
    shellUntil = performance.now() + 5000;
  }
  // The crate (core/haulcrate.ts): what is in it, and what goes back into the sea with the next cast. `stale`: the screen
  // has not caught up with it. `until`: when it has finished showing how it was emptied.
  let crate: Crated[] = [], stale = false, until = 0;
  const back = new Set<Crated>();
  function mark(i: number) {
    const fish = crate[i];
    if (!fish) return;
    if (!back.delete(fish)) back.add(fish);
    play('reel', back.has(fish) ? .7 : 1.2, .6);
    stale = true;
    hud();
  }
  // Paid like any catch, and what home fish bring is part of the day's haul.
  function bank() {
    const found = matches(crate), pay = found.reduce((sum, m) => sum + m.pay, 0);
    s.coins += pay;
    s.haul += found.reduce((sum, m) => sum + m.home, 0);
    deed('haul', s.haul);
    empty();
    save();
    return { pay, most: Math.max(0, ...found.map(m => m.at.length)), rare: found.some(m => m.at.length >= CRATE && m.id % 5 >= 2) };
  }
  function empty() {
    crate = [];
    back.clear();
    stale = true;
  }
  function sell() {
    // A second tap finds it gone.
    if (!crate.length) return;
    const { pay, most, rare } = bank();
    leave(pay ? 'sold' : 'tipped');
    if (pay) {
      newsUntil = 0;
      sold.replaceChildren(icon('coin'), '+' + coin(pay), el('span', 'haul-sr', 'coins for the crate'));
      soldUntil = performance.now() + (done.length ? 4000 : 1700);
      tellShells(sold);
      if (!still) sold.animate([{ scale: .4, translate: '-50% 30px' }, { scale: 1.12, translate: '-50% 0', offset: .5 }, { scale: 1, translate: '-50% 0' }], { duration: 160 + 90 * most, easing: 'ease-out' });
      play(most >= CRATE ? 'jackpot' : most > 3 ? 'treasure' : 'gift');
      buzz(most >= CRATE ? [35, 40, 35, 40, 35, 40, 160] : [20, 30, 40]);
      // Five of a kind is worth a salute, if they are not everyday fish: it darkens every friend's sky.
      if (rare) fireworks(BOAT, 300);
    }
    hud();
  }
  let soldUntil = 0;
  // As the line goes out: what was marked is thrown back, and a crate that is full all the same is sold.
  function ship() {
    if (back.size) {
      crate = crate.filter(fish => !back.has(fish));
      back.clear();
      stale = true;
      play('snatch', .75, .8);
    }
    if (crate.length >= CRATE) sell();
  }
  // It is seen going: up in coins, or over the side.
  function leave(how: 'sold' | 'tipped') {
    if (still) return;
    until = performance.now() + 560;
    crateBox.animate(how === 'sold' ? [{ scale: 1 }, { scale: 1.08, offset: .3 }, { scale: .3, opacity: 0, translate: '0 -40px' }]
      : [{ rotate: '0deg' }, { rotate: '-9deg', offset: .35 }, { rotate: '34deg', translate: '30px 90px', opacity: 0 }], { duration: 560, easing: 'ease-in' });
  }
  function showCrate(now: number) {
    // An octopus comes up right behind it, and whoever still taps at that one shall not mark a fish.
    const shown = now < until || (crate.length > 0 && effortBar.hidden && !plight() && !straining() && now >= mashing);
    if (!shown && crateBox.contains(document.activeElement)) host.focus({ preventScroll: true });
    if (crateBox.hidden === shown) crateBox.hidden = !shown;
    if (sold.hidden !== (now >= soldUntil)) sold.hidden = now >= soldUntil;
    // A banner told over it stays up there when it goes.
    if (message.hidden || shown) message.classList.toggle('lifted', !!shown);
    if (!stale || now < until) return;
    stale = false;
    const found = matches(crate), pay = found.reduce((sum, m) => sum + m.pay, 0), text = pay ? `+${pay >= 100000 ? compact(pay) : coin(pay)}` : '';
    slots.forEach((slot, i) => {
      const fish = crate[i], { node } = slot;
      node.disabled = !fish;
      node.setAttribute('aria-pressed', String(!!fish && back.has(fish)));
      // Like and like have the same rim.
      const group = found.findIndex(m => m.at.includes(i));
      node.classList.toggle('alike', group === 0);
      node.classList.toggle('alike-too', group > 0);
      if (fish === slot.fish) return;
      const landed = !!fish && fish === crate.at(-1) && !slots.some(other => other.fish === fish);
      slot.fish = fish;
      node.classList.remove('drawn');
      const name = fish ? `Throw back ${fish.gold ? 'golden ' : ''}${nameOf(fish.id)}` : 'Empty';
      node.title = name;
      node.setAttribute('aria-label', name);
      node.style.color = fish ? fish.gold ? '#ffce58' : `#${SPECIES[fish.id]![2].toString(16).padStart(6, '0')}` : '';
      if (!fish) return;
      void view?.portrait(fish.id, fish.gold).then(picture => {
        if (!picture || slot.fish !== fish) return;
        slot.picture.getContext('2d')!.putImageData(picture, 0, 0);
        node.classList.add('drawn');
      });
      if (landed && !still) node.animate([{ scale: 2.2, translate: '0 -70px', opacity: 0 }, { scale: 1, translate: '0 0', opacity: 1, offset: .7 }, { scale: '1.15 .85' }, { scale: 1 }], { duration: 480, easing: 'ease-in' });
    });
    deal.disabled = !pay;
    deal.title = pay ? `Sell for ${coin(pay)} coins` : 'Nothing alike yet';
    deal.setAttribute('aria-label', deal.title);
    if (dealt.textContent !== text) {
      dealt.textContent = text;
      if (pay && !still) dealt.animate([{ scale: 1.7 }, { scale: 1 }], { duration: 380, delay: 300, easing: 'cubic-bezier(.3,1.7,.5,1)' });
    }
  }
  function reward(prize: Prize, perfect: boolean, close = false, inside: Prize[] = []) {
    const fresh = !s.best[prize.id];
    const record = prize.weight > (s.best[prize.id] ?? 0);
    const wreck = depthOf(prize.id) === 5;
    const before = standing(s.landed).rank;
    const out = far && prize.id < 25, home = prize.id === HOME && !s.today.includes(HOME);
    const times = (prize.id >= FIRST ? bounty(atlas) * (glass() ? 5 : rig === 1 ? .5 : 1) : 1) * (wreck ? 1 : heat(streak, .05 + odds.heat));
    let pay = land(s, prize, perfect, times * worth(odds, prize, { perfect, close, far: out }));
    if (fits(prize.id)) {
      crate.push({ id: prize.id, gold: prize.gold, plain: pay / (prize.gold ? 4 * odds.gilt : 1) });
      stale = true;
    }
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
    const { n, left } = derbyAt(age() / 1000);
    const got = points(prize, perfect) + inside.reduce((sum, fish) => sum + points(fish), 0);
    if (left !== null && racers().size > 1 && got) race = scored(race, n, got, Math.round(age()));
    if (!wreck && streak > bestRun) local.set('haulRun', String(bestRun = Math.min(9999, streak)));
    for (const fish of inside) logCatch(atlas, fish.id, fish.weight >= SPECIES[fish.id]![3], false, false, false, 0);
    const cleared = logCatch(atlas, prize.id, prize.weight >= SPECIES[prize.id]![3], prize.gold, !line.misses, perfect, perfectPulls);
    if (choice === null && creature(prize.id)) choose(prize.id);
    pin = prize.id;
    landing++;
    fans.clear();
    feed();
    // The crew's catch out of the wreck is nobody's own.
    if (!wreck && yule(s.day)) plant(hang(fir, who, prize.gold ? -1 : prize.id, age()));
    pot = Math.floor(Math.random() * HUES.length);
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
      badge.append(icon('star'), 'New!', icon('star'));
      message.prepend(badge);
    } else if (record) details.prepend(el('b', '', 'Record'));
    // Landed with the fish all but away: a ribbon in the red of the fight's last seconds, under a discovery's.
    if (close) details.previousElementSibling!.before(el('em', 'haul-close', 'Close call'));
    if (perfect) details.append(icon('star'), el('span', 'haul-sr', 'Perfect'));
    if (inside.length) message.append(el('small', 'haul-inside', `+ ${inside.map(fish => nameOf(fish.id)).join(' + ')}`));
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
    // The one that hatches the chick is felt as the taps from inside.
    buzz(fed === HATCH ? [15, 180, 15, 320, 40] : promoted ? [35, 40, 35, 40, 35, 40, 160] : jackpot(prize) ? [35, 40, 35, 40, 120] : 30);
    if (!wreck && streak >= 2) {
      details.append(icon('flame'), String(streak), el('span', 'haul-sr', 'catches in a row'));
      if (!still) ran.animate([{ scale: 1.45 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
    }
    tellShells();
    send();
    // Once the banner has had its moment.
    if (cleared || home) fireworks(!cleared ? VOYAGE : atlas.route === ROUTES ? WHOLE_ATLAS : CROSSING, 2400);
    encore();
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
      announce('Lost at sea');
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
        announce(guardian || titanReady() ? 'Titan!' : `Dive ${atlas.leg}/${LEGS}`, `◆ ${count}/${gates.length} · ◉ +${coin(pay)}`);
        play('treasure');
      } else if (count >= target && own) {
        const id = 30 + depth;
        rounds++;
        stake += points;
        gilded ||= count === gates.length;
        guardian = { id, weight: Math.round(SPECIES[id]![3] * (0.6 + stake / 24)), gold: gilded };
        announce(nameOf(id), kg(guardian.weight), 5500);
        play('treasure');
      } else {
        announce(`◆ ${count}/${count < target ? target : gates.length}`, `◉ +${coin(pay)}`);
        play('gift');
      }
      tellShells();
    }
    if (!finished && automatic) {
      announce('Dive lost', `◆ ${count}/${target}`);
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
    label(sync, split ? `✦ ${split}` : together ? `+${together}` : '');
    const left = gates.length - target - run.next + count;
    // As on a line, the last heart is the last chance.
    label(goal, left < 0 ? 'Lost' : count >= target ? '✓' : `♥ ${left + 1}`);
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
    if (elapsed < 4000) hint = run.track ? '✕ Don’t  ·  ◷ Wait' : 'One tap per ring';
    else if (next?.rule === 'drift') hint = '✕';
    else if (next?.rule === 'pulse') hint = next.at - elapsed > next.window ? '◷' : 'Go!';
    else if (next?.rule === 'switch') hint = `${['←','↑','→'][next.first + 1]} ${['←','↑','→'][next.lane + 1]}`;
    else if (twin && tandem) hint = beacons === RESCUE ? 'Split +3' : 'Split!';
    else if (beacons === RESCUE) hint = bonus ? `Calf saved! +${bonus}` : 'Calf saved!';
    else if (twin && run.chain >= 3) hint = 'Blue!';
    else if (next && run.chain > 1) hint = `×${run.chain}`;
    rescue.hidden = elapsed < 4000;
    prompt.hidden = !hint;
    label(instruction, hint);
    if (!next) {
      const won = !counts(run.track) || onRoute(atlas) ? 'Done!' : atlas.sea ? 'Titan!' : 'Guardian!';
      label(result, count === gates.length ? 'Perfect!' : count >= target ? won : `◆ ${count}/${target}`);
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
  const golden = () => (owed > 0 || favour.blest || wielding()) && !cast && !towing && !guardian && !titanReady();
  function act() {
    const now = performance.now();
    const wasTowing = towing;
    const t = settle();
    if (gale !== null && !cast && !towing && !run && !page) { grab(); return; }
    // A tap that was meant for what the button said before is not a leap.
    const swell = surf();
    if (swell) {
      host.focus({ preventScroll: true });
      if (nears < Infinity && now > readyAt(now)) jump(swell);
      return;
    }
    if (run || page || now < again || now < dazed && !clutching() || (wasTowing && !towing) || (towing && mine() >= LIMIT)) return;
    host.focus({ preventScroll: true });
    if (clutching()) { again = now + 110; offload(); return; }
    if (cast && now < cast.bite) return;
    const victim = cast || towing ? undefined : plight();
    if (victim) { again = now + 110; mashing = now + 1000; whack(victim); return; }
    if (!cast && !towing && now < mashing) return;
    if (cast && fought(now) >= FIGHT * 1000) { escaped(); return; }
    again = now + 190;
    if (!cast && !towing) {
      if (ambush(now)) { rally(); sizzle(); send(); hud(); return; }
      ship();
      const titan = contract(atlas).id;
      const lucky = golden();
      const prize = guardian ?? (titanReady() ? { id: titan, weight: Math.round(SPECIES[titan]![3] * (1 + atlas.route % 10 / 6)), gold: atlas.route % 10 === 9 }
        : hook(atlas.sea ? 6 + atlas.sea : fished(), s.luck + odds.luck + (atlas.sea && rig === 1 ? 6 : 0), Math.random, odds.gold));
      if (lucky) { prize.gold = true; if (!wielding()) { if (favour.blest) favour.blest = false; else owed--; } }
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
      // Judge the marker the player actually saw, on a machine that takes long over a picture too, unless the page has
      // been asleep.
      const before = line.stars;
      const hit = now - paintedAt < 500 ? painted : aim(now);
      const n = line.strike(hit);
      catches.pull();
      // Of the whole fish, how much was in before this pull.
      const done = cast ? 1 - cast.left / line.max : mine() / LIMIT;
      felt(n, hit.position, cast ? line.max - cast.left : mine());
      if (!n) {
        stroke = 'Strained!';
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
      stroke = n === 3 ? 'Counter +3' : perfect ? 'Perfect!' : 'Nice!';
      if (cast && !bossFish(cast.prize.id)) tug.tones = strum(perfect);
      // Climb the same scale as the landing tune as the line comes in.
      else play(n === 3 ? 'counter' : perfect ? 'perfect' : 'reel', climb(done));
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

  // Let a pull be seen: a mark where it was made, and the green, the button and the pips it filled jump. A miss shakes
  // the gauge. With reduced motion the words, the pips and the count tell it alone.
  function felt(n: number, where: number, pulled: number) {
    tug = { n: tug.n + 1, at: performance.now(), power: n, tones: [] };
    chain = n > 1 ? chain + 1 : 0;
    label(chained, chain > 1 ? `×${chain}` : '');
    chained.style.setProperty('--n', String(Math.min(chain, 10)));
    if (still) return;
    stamp.style.left = `${where * 100}%`;
    stamp.dataset['power'] = String(n);
    stamp.animate([{ opacity: 1, scale: .4 }, { opacity: 1, scale: 1.1, offset: .3 }, { opacity: 0, scale: 1.5 }], { duration: 300 + 130 * n, easing: 'ease-out' });
    if (!n) {
      gauge.animate([0, -6, 5, -4, 2, 0].map(x => ({ translate: `${x}px 0`, borderColor: '#ff6a4d' })), 280);
      hearts.animate([{ scale: 1.9 }, { scale: 1 }], { duration: 320, easing: 'ease-out' });
      return;
    }
    zone.animate([{ scale: `1 ${1.3 + .3 * n}`, opacity: 1, filter: 'brightness(1.5)' }, { scale: '1 1', opacity: 1, filter: 'none' }], { duration: 260, easing: 'ease-out' });
    action.animate([{ scale: .93 }, { scale: 1 + .02 * n }, { scale: 1 }], { duration: 230, easing: 'ease-out' });
    if (chain > 1) chained.animate([{ scale: 1.9 }, { scale: 1 }], { duration: 340, easing: 'cubic-bezier(.3,1.7,.5,1)' });
    [...progressBar.children].slice(pulled, pulled + n).forEach((pip, i) =>
      pip.animate([{ scale: '2.4 1.7', filter: 'brightness(1.6)' }, { scale: '1 1', filter: 'none' }], { duration: 330, delay: 55 * i, easing: 'ease-out' }));
  }

  // Something bigger has the fish that was as good as aboard: a new fight, with a new line and all its time.
  const chance = () => exposeHooks ? (window as { __daveHaulGulp?: number }).__daveHaulGulp ?? 1 : Math.random();
  function gulp(prize: Prize, now: number) {
    const gone = cast!.prize;
    line = fight(prize.id, Math.random() * 6.28, line.starlit, odds);
    heldFight = undefined;
    cast = { prize, inside: [...cast!.inside, { ...gone, gold: false }], bite: now + 1100, left: line.max, sounded: false, beats: 0, gulped: Math.round(age() + 1100) };
    stroke = '';
    announce('Swallowed!', '', 2600);
    message.classList.add('gulped');
    play('gulp');
    buzz([90, 40, 140]);
  }

  function escaped(snapped = false) {
    // A salvage line that snaps loses no fish, and a run does not end with a fish that was as good as aboard.
    const spared = cast?.inside.length ?? 0;
    const lost = cast && !spared ? streak : 0;
    chain = 0;
    label(chained, '');
    if (cast && !spared) {
      streak = owed = 0;
      if (crate.length) { empty(); leave('tipped'); }
    }
    cast = null;
    again = performance.now() + 900;
    if (page === 'Chart' || page === 'Voyage') open(page);
    play('lost');
    buzz([110, 50, 110]);
    announce(snapped ? 'Line snapped' : 'Got away', lost >= 2 ? `Run ${lost}${bestRun > lost ? ` · best ${bestRun}` : ''}` : '');
    send();
    // The banner goes to its place before anyone sees it.
    hud();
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
    if (s.best[i]) actions.append(button('', pin === i ? 'Shown' : 'Show', () => { pin = i; send(); aquarium(i); }));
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
    info.append(el('strong', '', OUTFITS[i]), el('small', '', mine ? '' : i < 6 ? `With the ${BOATS[i - 1]}` : 'With the whole Atlas'));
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
    if (!c.ready) return c.progress < c.goal ? `${c.task} ${c.progress}/${c.goal}` : `Fish ${atlas.fish}/${c.fish}`;
    return c.boss ? '' : `Dive ${atlas.leg}/${LEGS}`;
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
      // Only the water the boat is made for counts.
      const where = !atlas.sea && fished() === s.hull ? '' : ` · ${WATERS[s.hull]}`;
      const details = {
        hull: !next ? BOATS[s.hull]! : next + (found < need ? ` · ${found}/${need} species${where}` : won ? '' : ` · Dive first${where}`),
        net: `◉ ${coin(income(s) * odds.nets)}/min`, reel: 'Wider gold zone', luck: 'Rarer fish',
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
      row(`Outfit · ${OUTFITS[look()]}`, `${outfits()}/${OUTFITS.length}`, 'Change', () => fit(look()));
      if (unlocked()) {
        const cost = forgeCost(atlas);
        row(`Forge · ${atlas.forge}/20`, `Atlas pays ×${bounty(atlas)}`, atlas.forge === 20 ? 'Max' : '◉ ' + compact(cost), () => {
          if (atlas.forge < 20 && s.coins >= cost) {
            s.coins -= cost; atlas.forge++; save(); play('upgrade'); open(p);
          }
        }).disabled = atlas.forge === 20 || s.coins < cost;
        body.append(el('h3', '', 'Atlas tackle'));
        rigNames.forEach((name, i) => {
          row(name, ['', 'Rarer fish, pay ×½', 'Pay ×5, −1 ♥'][i]!,
            rig === i ? 'Equipped' : 'Equip', () => { rig = i; play('upgrade'); open(p); }).disabled = rig === i || !!cast;
        });
      }
    } else if (p === 'Chart') {
      body.append(el('h3', '', `Atlas · ${atlas.route}/${ROUTES}`));
      if (!unlocked()) body.append(el('p', '', s.best[HOME] ? `Needs the ${BOATS[4]}` : `Needs the ${nameOf(HOME)}`));
      else {
        const c = contract(atlas);
        if (atlas.route < ROUTES) {
          const card = el('div', 'haul-contract');
          card.append(el('strong', '', `#${atlas.route + 1} · ${c.name}`), el('small', '', c.boss ? nameOf(c.id)
            : [`Dive ${atlas.leg}/${LEGS}`, ...c.task === 'Fish' ? [] : [`Fish ${Math.min(atlas.fish, c.fish)}/${c.fish}`], `${c.task} ${c.progress}/${c.goal}`].join(' · ')));
          body.append(card);
        } else body.append(el('p', '', '★ Atlas complete'));
        for (let i = frontier(atlas); i >= 0; i--) {
          const here = atlas.sea === i + 1;
          row(SEAS[i]![0], `${Math.min(10, atlas.route - i * 10)}/10`, here ? 'Here' : 'Sail', () => {
            atlas.sea = i + 1; far = false; save(); close();
          }).disabled = here || !!cast || !!guardian;
        }
      }
      body.append(el('h3', '', 'Home waters'));
      WATERS.slice(0, 5).forEach((water, i) => {
        const found = s.best.slice(5 * i, 5 * i + 5).filter(Boolean).length;
        // The first water the boat is not built for can be ventured into: its fish, on a line with a heart less.
        const out = i === beyond(s.hull);
        row(water, out ? `${'♥'.repeat(heartsOf(odds, true))} · ${found}/5` : `${found}/5 ${s.best[i + 30] ? '★' : '☆'}`,
          !atlas.sea && i === fished() ? 'Here' : out ? 'Venture' : i > s.hull ? 'Locked' : 'Sail', () => {
            const set = out && !far;
            far = out; atlas.sea = 0;
            if (!out) depth = i;
            save(); close();
            if (set) {
              announce('Far waters', '♥'.repeat(heartsOf(odds, true)));
              play('warhorn');
            }
          }).disabled = (i > s.hull && !out) || !!cast || !!guardian;
      });
      if (guardian || cast) body.prepend(el('p', '', cast ? 'Reel in first' : 'Challenge first'));
    } else if (p === 'Voyage') {
      const weather = weatherOf(s.day);
      label(title, weather.name);
      body.append(el('p', 'haul-weather', weather.about));
      // The line that is out was made for the charms on board, and it belongs to this day.
      const tied = cast ? 'Reel in first' : towing ? 'Let go first' : '';
      if (today() > s.day) row('New day', '', tied || (guardian ? 'Challenge first' : 'Set sail'), () => {
        newDay();
        odds = powers(s.day, s.charms);
        far = false; depth = atlas.sea = rig = streak = owed = 0;
        empty();
        save(); play('dive'); send(); open(p);
      }).disabled = !!tied || !!guardian;
      const lay = String(s.cards), cards = offer(s);
      if (cards.length) {
        if (String(cards) !== lay) save();
        const table = el('div', 'haul-cards');
        for (const i of cards) {
          const card = button('haul-row haul-card', '', () => {
            if (!take(s, i)) return;
            odds = powers(s.day, s.charms);
            save(); play('upgrade'); send(); open(p);
          });
          card.append(icon('charm'), el('b', '', CHARMS[i]!.name), el('small', '', CHARMS[i]!.about));
          card.disabled = !!tied;
          table.append(card);
        }
        body.append(el('h3', '', tied || 'Pick one'), table);
        if (keeps(s.shells, 'again') && !s.dealt) row('Deal again', '', '↻', () => {
          dealAgain(s); save(); play('cast'); open(p);
        });
      }
      const line = (mark: Node | string, name: string, end = '') => {
        const item = el('div', 'haul-line');
        item.append(mark, el('span', '', name), el('strong', '', end));
        body.append(item);
        return item;
      };
      for (const i of s.charms) line(icon('charm'), CHARMS[i]?.name ?? '?', CHARMS[i]?.about);
      body.append(el('h3', '', `Today · ${shellsToday(s)}/5`));
      notices(s.day).forEach(({ goal, text }, i) => {
        const n = s.done[i] ?? 0, done = n >= goal;
        line(icon('shell'), text, done ? '✓' : `${compact(n)}/${compact(goal)}`).classList.add(done ? 'done' : 'todo');
      });
      const next = KEEPSAKES.find(k => k.at > s.shells);
      if (next) line(icon(next.charm === undefined ? 'star' : 'charm'), next.name, `${s.shells}/${next.at}`).classList.add('todo');
      body.append(el('h3', '', 'Haul'));
      [{ name: 'You', haul: s.haul }, ...s.heard].sort((a, b) => b.haul - a.haul)
        .forEach((h, i) => line(`${i + 1}`, h.name, `◉ ${compact(h.haul)}`));
      const best = Math.max(0, ...s.log.map(l => l.haul));
      if (best) line('★', 'Your best', `◉ ${compact(best)}`);
    } else if (p === 'Logbook') {
      label(title, `Logbook · ${SPECIES.filter((_, i) => known(i)).length}/${SPECIES.length}`);
      const { name, next } = standing(s.landed);
      body.append(el('p', '', `${name} · ${s.landed}/${next}`));
      SPECIES.forEach((_, i) => {
        if (i % 5 === 0 && i <= TITANS) body.append(el('h3', '', WATERS[depthOf(i)]));
        if (!known(i)) { body.append(el('div', 'haul-unknown', '· · ·')); return; }
        const entry = row(`${s.gold.includes(i) ? '★ ' : ''}${nameOf(i)}`, (buddy === i ? '♥ ' : '') + rarity(i),
          s.best[i] ? kg(s.best[i]!) : 'Gift', () => aquarium(i));
        if (discoveries.has(i)) {
          entry.classList.add('unseen');
          entry.prepend(el('span', 'haul-sr', 'New discovery'));
        }
      });
    } else if (p === 'Graphics') {
      const about = { high: 'Sharpest', medium: 'Softer', low: 'Softest, half the frames' };
      for (const g of GRAPHICS) {
        const on = view!.graphics() === g;
        row(g[0]!.toUpperCase() + g.slice(1), about[g], on ? 'On' : 'Choose', () => {
          local.set('haulGraphics', g);
          view!.setGraphics(g);
          play('upgrade');
          open(p);
          // The row that was pressed is gone, and the keys with it, Escape too.
          body.querySelector<HTMLElement>('[aria-pressed="true"]')!.focus({ preventScroll: true });
        }).setAttribute('aria-pressed', String(on));
      }
      // `smooth`: there is a GPU.
      body.append(el('p', '', view!.smooth ? 'If the picture is jerky, go down a step.' : 'This browser draws without a GPU: more than Low is slow.'));
    } else {
      for (const [key, f] of [[me, frame()] as const, ...others]) {
        const own = key === me, found = f.pin >= 0;
        const member = row(`${own ? 'You' : faceOf(key).name} · ${BOATS[f.hull]}`, found ? `${nameOf(f.pin)} · ${kg(f.best)}` : '',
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
        if (f.buddy !== undefined && f.buddy !== f.pin) member.firstElementChild!.append(el('small', 'haul-companion', `♥ ${nameOf(f.buddy)}`));
        if (f.cups) {
          const won = el('small', 'haul-cups');
          won.append(icon('crown'), String(f.cups), el('span', 'haul-sr', 'derbies won'));
          member.firstElementChild!.append(won);
        }
        if (f.sail?.day === s.day) member.firstElementChild!.append(el('small', 'haul-build', `◉ ${compact(f.sail.haul)}`));
        const badge = [f.beta && '★ Beta', f.rank && rankName(f.rank)].filter(Boolean).join(' · ');
        if (badge) member.firstElementChild!.prepend(el('span', 'haul-beta', badge));
      }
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
  // Asked from the timer too, which a hidden tab still has: the cup is won all the same.
  const racers = () => new Map([[me, race ?? undefined] as const, ...[...others].flatMap(([key, f]) => f.cups === undefined ? [] : [[key, f.derby] as const])]);
  function judge() {
    const derby = board(age() / 1000, racers());
    for (const { key } of derby.list) if (key === me || others.has(key)) names.set(key, faceOf(key).name);
    if (derby.result) {
      verdict = { n: derby.n, place: derby.result.findIndex(({ key }) => key === me) + 1, winner: names.get(derby.first!)!, pay: chest(1, depth) };
      if (verdict.place === 1) {
        local.set('haulCups', String(cups = Math.min(9999, cups + 1)));
        s.coins += verdict.pay;
        save();
        fireworks(BOAT, 300);
      }
    }
    return derby;
  }
  // The seconds before it begins and before it ends, its bugle, the standings, and who has won.
  function derby() {
    const { n, left, call, list, first } = judge();
    const rivals = racers().size > 1, open = !run && !page;
    if (left === null || n !== aheadIn) ahead = undefined;
    aheadIn = n;
    if (left !== null && first !== ahead) {
      if (open && first === me) play('perfect', 1.25);
      else if (open && ahead === me) play('quack', 1.1, .5);
      ahead = first;
    }
    // Told on deck, after a dive or a page and what the last catch brought, unless the next one has begun by then.
    if (verdict && verdict.n !== n) verdict = null;
    if (verdict && open && performance.now() >= newsUntil) {
      const { place, winner, pay } = verdict, won = place === 1;
      verdict = null;
      announce(won ? 'You win!' : `${winner} wins!`, won ? `◉ +${coin(pay)}` : place ? `#${place}` : '', 4500);
      message.classList.add('discovery');
      const badge = el('em', 'haul-crowned');
      badge.append(icon('crown'));
      message.prepend(badge);
      play('cup', 1, won ? 1 : .6);
      buzz(won ? [35, 40, 35, 40, 35, 40, 160] : 30);
    }
    derbyBar.hidden = !rivals || !!run || !foe.hidden || left === null && call === null;
    // Three, two, one, at both ends.
    const tick = rivals ? Math.ceil(call ?? (left !== null && left <= 5 ? left : 0)) : 0;
    if (tick !== second) {
      if (tick && open) play('drum', tick === 1 ? 1.5 : 1.2, .7);
      else if (second === 1 && left !== null && open) play('derby');
      second = tick;
    }
    if (derbyBar.hidden) return first;
    timerRing(derbyClock, left ?? call!, left === null ? CALL : LASTS);
    // The first three and me, those without a catch at nought.
    const all = [...list, ...[...racers().keys()].filter(key => !list.some(e => e.key === key)).map(key => ({ key, points: 0 }))];
    const shown = all.slice(0, 4);
    if (!shown.some(({ key }) => key === me)) shown[3] = all.find(({ key }) => key === me)!;
    const text = left === null ? '' : shown.map(({ key, points }) => `${key} ${points} ${faceOf(key).name}`).join('/');
    if (derbyList.dataset.shown !== text) {
      derbyList.dataset.shown = text;
      derbyList.replaceChildren(...(left === null ? [icon('crown')] : shown.map(({ key, points }) => {
        const racer = el('span', key === me ? 'haul-racer me' : 'haul-racer');
        if (key === first) racer.append(icon('crown'));
        racer.append(el('i', '', key === me ? 'You' : faceOf(key).name), el('b', '', String(points)));
        return racer;
      })));
    }
    return first;
  }
  function timerRing(node: HTMLElement, left: number, max: number) {
    label(node, String(Math.ceil(left)));
    node.style.setProperty('--remaining', (Math.ceil(left * 5) / (max * 5)) + 'turn');
    node.classList.toggle('urgent', left <= 5);
  }
  function hud() {
    const now = performance.now();
    const t = settle();
    // Something vast passes below (`tideAt`), and calls. Not for a diver, who has a sea of their own, not over a page,
    // and not while a boss has the water (as in the scene). Whoever comes to it in its last seconds hears nothing, as
    // the call would outlast the shadow.
    const passing = !run && !page && t.below !== null && !cast?.challenge && ![...others.values()].some(f => f.challenge);
    // Whose fireworks these are, under a friend's: they cannot see that friend's banner.
    const second = age() / 1000;
    shows = shows.filter(show => !over(show, second));
    const news = !run && !page ? shows.find(({ key, at }) => key !== me && second >= at / 1000 + 1 && second < at / 1000 + 7) : undefined;
    if (news) label(omen, `★ ${news.name} ★`);
    if (passing && passed !== t.tide && t.below! < PASSAGE - 4) {
      passed = t.tide;
      if (play('deep', 1, .85)) groans++;
    }
    omen.classList.toggle('shown', message.hidden === true && !!news);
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
    crowned = derby();
    if (run) { swim(age()); return; }
    const busy = !!cast || towing || !!guardian && !!atlas.sea;
    horn.hidden = busy || !!fuss;
    dayButton.hidden = busy;
    graphics.hidden = busy || !view;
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
      label(foeTier, rarity(boss));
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
    const victim = cast || towing || gale !== null ? undefined : plight();
    const hot = !fighting() && mineToThrow();
    const swell = surf(), off = swell ? swell.since - COMES : 0;
    // A ring closes in on the button and is on it as the wave is under the boat.
    if (swell) closing.style.setProperty('--off', Math.abs(off).toFixed(2));
    action.classList.toggle('surf', !!swell);
    action.classList.toggle('now', !!swell && Math.abs(off) <= SPOT_ON);
    action.disabled = !hot && !swell && (waiting || maxed);
    label(verb, swell ? 'Jump!' : hot ? 'Throw!' : now < dazed ? leap!.good ? 'Whee!' : 'Ouch!' : waiting ? cast!.inside.length ? '…' : 'Casting…' : cast ? 'Reel' : towing ? maxed ? 'Holding' : 'Haul!' : gale !== null ? 'Grab!' : victim ? 'Save!' : guardian || titanReady() ? 'Challenge' : 'Cast');
    action.classList.toggle('challenge', hot || !!victim || !!guardian || titanReady() || !!cast && bossFish(cast.prize.id));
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
      gauge.classList.toggle('sweet', painted.ready && painted.perfect);
      gauge.classList.toggle('in-zone', painted.ready && Math.abs(painted.position - painted.center) < painted.width / 2);
      label(hearts, '♥'.repeat(Math.max(1, lives())));
      hearts.classList.toggle('strained', !!line.misses);
      pips(progressBar, cast ? line.max - cast.left : mine(), cast ? line.max : LIMIT);
      countdown.hidden = !cast;
      if (cast) timerRing(countdown, FIGHT - fought(now) / 1000, FIGHT);
    }
    action.classList.toggle('gilded', golden());
    // The next step of a crossing between casts, and what a pull did. Only a newcomer is told where to tap.
    const mission = onRoute(atlas) && !cast && !towing && message.hidden ? objective() : '';
    label(hint, mission || (effortBar.hidden ? '' : !painted.ready ? stroke : painted.surge ? 'Gold +3' : s.landed < 3 ? 'Tap on green' : ''));
    showCrate(now);
    catches.expire(now);
    const calls = [...catches.active].map(([key, lift]) => {
      const run = depthOf(lift.id) === 5 ? 0 : others.get(key)?.run ?? 0;
      return `${faceOf(key).name} · ${lift.gold ? 'Golden ' : ''}${nameOf(lift.id)}${run >= 3 ? ` · ${run} in a row` : ''}`;
    });
    for (const [key, f] of others) if (f.challenge && showdown(f.challenge.id, (age() - f.challenge.bite) / 1000)) {
      calls.push(`${faceOf(key).name} · challenges ${nameOf(f.challenge.id)}`);
    }
    for (const [key, f] of others) if (gulping(f, age() / 1000)) calls.push(`${faceOf(key).name} · something bigger swallowed the catch`);
    if (news) calls.push(`${news.name} · Fireworks!`);
    if (!derbyBar.hidden && !derbyList.firstElementChild?.matches('.haul-racer')) calls.push('Derby!');
    if (!busy && (answering || remaining > HORN_MS / 2)) {
      const mine = { honk: honked };
      const flock = [mine, ...others.values()];
      calls.push(flock.some(f => duckTime(ms, f, flock)?.together) ? 'Duck parade!' : 'Quack!');
    }
    // Who comes by, and who got what, for whoever hears the game or has no scene.
    if (gale !== null && gale < 3) calls.push('Fishnado!');
    if ((wave()?.since ?? Infinity) < 4) calls.push('Big wave!');
    // Not for whoever it is behind.
    for (const [key, h] of [[me, haunt] as const, ...[...others].map(([key, f]) => [key, f.haunt] as const)]) {
      const it = h && spooking(h, ms);
      if (it && (key !== me || it.doing !== 'creeping')) calls.push(`${key === me ? 'You' : faceOf(key).name} · ${it.doing === 'creeping' ? 'A ghost!' : it.doing === 'boo' ? 'Boo!' : 'Peekaboo!'}`);
    }
    for (const [key, l] of [[me, leap] as const, ...[...others].map(([key, f]) => [key, f.leap] as const)]) if (l && ms >= l.at && ms < l.at + 3000) calls.push(`${key === me ? 'You' : faceOf(key).name} · ${l.good ? 'Whee!' : 'Splat!'}`);
    if (drifter && drifter.across < .15) calls.push(`${DRIFTERS[drifter.kind]!.name}!`);
    for (const [key, p] of [[me, pile] as const, ...[...others].map(([key, f]) => [key, f.pile] as const)]) {
      if (p && ago(key, p, ms / 1000) < 3) calls.push(`${key === me ? 'You' : faceOf(key).name} · ${p.on.length > FULL ? 'Splash!' : DRIFTERS[p.on.at(-1)!]!.gift}`);
    }
    if (bomb && burns(bomb, ms)) calls.push(`${patient(bomb.on)} · Bomb!`);
    else if (bomb && banged(bomb, ms) >= 0) calls.push(hitBy(bomb) ? `${patient(bomb.on)} · Boom!` : 'Boom!');
    if (shark && shark.since < 4) calls.push('Shark!');
    if (stone && stone.since < 4) calls.push('A golden rod in a stone!');
    if (rod && freed(rod, ms) >= 0 && freed(rod, ms) < 5) calls.push(`${patient(rod.by)} · Golden rod!`);
    const jolly = yule(s.day) ? shining(fir, ms) : null;
    if (jolly !== null && jolly < 5) calls.push('The Christmas tree is lit!');
    for (const [key, at] of [[me, santa] as const, ...[...others].map(([key, f]) => [key, f.santa] as const)]) if (suited(at, ms) && ms - at! < 4000) calls.push(`${key === me ? 'You' : faceOf(key).name} · Ho ho ho!`);
    for (const [key, { nap }] of others) if (nap !== undefined && ms - nap < 4000) calls.push(`${faceOf(key).name} · Zzz`);
    for (const { on, at, seen } of raids()) {
      const name = on === me ? 'You' : faceOf(on).name;
      if (seen === undefined ? ms >= lands(at) && ms < lands(at) + 4000 : ms < seen + 4000) calls.push(`${name} · ${seen === undefined ? 'Splash!' : 'Caught you!'}`);
    }
    if (shark) for (const { by, at, tooth, worth } of shark.out) if (worth && ms >= at + 1000 * TUG && ms - at < 3500) calls.push(`${patient(by)} · Tooth ${tooth + 1}`);
    if (shark?.end && ms >= shark.end.at && ms - shark.end.at < 4000) calls.push(shark.end.snap ? `${patient(shark.end.by)} · Snap!` : 'No more toothache!');
    if (emperor && emperor.across < .15) calls.push('The Emperor!');
    for (const { key, bow: b } of bowing()) if (ms - b.last < 3000) calls.push(`${key === me ? 'You' : faceOf(key).name} · Bow`);
    if (emperor && favour.answer !== null && ms >= favour.answer && ms < favour.answer + 4000) calls.push('The Emperor bows back!');
    for (const key of [me, ...others.keys()]) if (now - (hatched.get(key) ?? -Infinity) < 4000) calls.push(`${key === me ? 'You' : faceOf(key).name} · Hatched!`);
    for (const [key, at] of bows) if (now - at < 4000) calls.push(`${key === me ? 'You' : faceOf(key).name} · Rainbow!`);
    for (const { key, grab: g } of captives()) {
      const name = key === me ? 'You' : faceOf(key).name, hero = [me, ...others.keys()].find(k => whoOf(k) === g.by);
      if (holds(g, ms)) calls.push(`${name} · Save the chick!`);
      else if (hero !== undefined && ms >= g.freed!) calls.push(`${hero === me ? 'You' : faceOf(hero).name} · Hero!`);
    }
    if (ended && now - ended.at < 4000) calls.push(`Beach ball · ${ended.n}!`);
    if (singer && into(singer, ms) > -LEAD) calls.push(`♪ ${TUNES[singer.of]!.name}`);
    label(friend, calls.join(' / '));
  }

  function keydown(e: KeyboardEvent) {
    stir();
    if (!cover.hidden) {
      if (['Space', 'Enter', 'Escape'].includes(e.code)) e.preventDefault();
      uncover();
      return;
    }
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
    // A fish on the line has every tap, but a finger on its way through the fishnado is not one. Without one the
    // finger has already done what it came for, or missed.
    else if (!page && !swept && !batting() && performance.now() > spat + 400 && !stray() && !probing(e.offsetX, e.offsetY) && (gale === null || !view || fighting())) act();
  };
  let drag = 0, swept = false;
  const fingers = new Map<number, { x: number; y: number; far: number }>();
  canvas.onpointerdown = e => {
    if (tank >= 0 || fitting >= 0) { canvas.setPointerCapture(e.pointerId); drag = e.clientX; }
    swept = false;
    if (gale === null || run || page || e.button) return;
    canvas.setPointerCapture(e.pointerId);
    const at = { x: e.offsetX, y: e.offsetY, far: 0 };
    fingers.set(e.pointerId, at);
    // Meant for that fish, and not for the one that has only just bitten.
    if (sweepUp(at, at.x, at.y) && cast && performance.now() < cast.bite + 350) swept = true;
  };
  canvas.onpointermove = e => {
    if ((tank >= 0 || fitting >= 0) && canvas.hasPointerCapture(e.pointerId)) { rotation += (e.clientX - drag) / 70; drag = e.clientX; }
    const at = fingers.get(e.pointerId);
    if (!at || !e.buttons || gale === null || run || page) return;
    const { offsetX: x, offsetY: y } = e;
    at.far += Math.hypot(x - at.x, y - at.y);
    if (at.far > 14) swept = true;
    sweepUp(at, x, y);
    at.x = x; at.y = y;
  };
  canvas.onpointerup = canvas.onpointercancel = e => { fingers.delete(e.pointerId); };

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
    // A clock that jumped back has those rockets ahead of it again.
    const now = age() / 1000;
    fired = Math.min(fired, now + RISE);
    opened = Math.min(opened, now);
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
    const at = age() / 1000, a = ambient(weather, mistAt(at) > .4 ? 'mist' : sunAt(at) < -.2 ? 'night' : 'day', Math.random(), Math.random());
    ambientAt = now + a.next;
    if (run) return;
    if (play(a.sound, a.rate, a.gain) && exposeHooks) ambience.push(a.sound);
  }
  // For the scene: until it sings, the more of my own tune was played the more of it is there.
  function choir() {
    const tune = TUNES[singer?.of ?? melody()]!, all = voices(tune).length, second = singer ? into(singer, age()) : -Infinity;
    return { tune, heads: singer ? all : audience(played, all), second: second > -LEAD ? second : null };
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
    const flying = sky(shows, age() / 1000, testAge === undefined ? performance.now() / 1000 : undefined);
    crackle(flying);
    giggles(age() / 1000);
    attend();
    operate();
    chair();
    recount();
    haft();
    trim();
    wrapped();
    prowl();
    plot();
    doze();
    pass(age() / 1000);
    storm();
    roll();
    stalk();
    nestle();
    stow();
    perch();
    sizzle();
    handle();
    bounce();
    juggle();
    dabble(age());
    chorus();
    rally();
    murmur(now);
    const prize = tank >= 0 ? tank : trophy && now - raisedAt < SHOW_MS ? trophy.id : -1;
    shoot(performance.now());
    view?.draw({
      film, wave: wave()?.since ?? null,
      age: age() / 1000, run, storm: t.storm && others.size > 0 && wreckAt === undefined, starfall: t.starfall, below: t.below, lanterns, depth: atlas.sea ? 4 + atlas.sea : fished(),
      boats: [[me, frame()] as const, ...others].map(([key, f]) => ({ ...f, key, name: (f.beta ? '★ ' : '') + faceOf(key).name, lift: catches.active.get(key), cocoa: pauses.cocoa(key, now), crowned: key === crowned, tossed: ago(key, f.pile, age() / 1000), aim: f.fling && [me, ...others.keys()].find(k => whoOf(k) === f.fling!.to), hits: hitsOn(key, f.grab) })),
      prize, jackpot: message.classList.contains('jackpot'), gold: tank >= 0 ? s.gold.includes(tank) : !!trophy?.gold, tank: tank >= 0 || fitting >= 0, rotation,
      fitting: fitting < 0 ? null : fitting, hue: weatherOf(s.day).hue, show: { flying, dark: nightfall(shows, age() / 1000) },
      fresh: tank < 0 && freshCatch, raised: Math.max(0, now - raisedAt) / 1000, salvage: t.active && others.size > 0 && total(pulls) < TARGET, standings: !derbyBar.hidden, drifter,
      tug: { n: tug.n, since: (now - tug.at) / 1000, power: tug.power, on: !!cast && now >= cast.bite, done: cast ? 1 - cast.left / line.max : 1, tones: tug.tones },
      choir: choir(),
      nado: t.nado, got, pot: flingable(), ball, gnome: { host: hop.to, from: hop.from, since: hop.down ? HOP : (age() - hop.at) / 1000, antic, next: comes(antic, step) }, bomb, emperor, answers: emperor && favour.answer, shark: lurking() ? shark : null, stone, rod, tree: yule(s.day) ? fir : null, raids: raids(),
    }, now);
    raf = requestAnimationFrame(loop);
  }
  const timer = setInterval(() => {
    settle();
    judge();
    // My chick can be saved while I look at something else.
    rally();
    attend();
    operate();
    recount();
    trim();
    prowl();
    stalk();
    stow();
    sizzle();
    if (washed(coat, age())) coat = [];
    if (collect(s, Date.now(), odds.nets) || unsaved) { save(); unsaved = false; }
    send();
  }, 250);
  if (exposeHooks) Object.assign(window, {
    __daveHaulAge: (ms: number) => { testAge = ms; },
    __daveHaulTime: (ms: number) => { testTide = ms; return tide().starfall; },
    __daveHaulCatches: () => view?.catches() ?? null,
    __daveHaulBuddies: () => view?.buddies() ?? null,
    __daveHaulOutfits: () => view?.outfits() ?? null,
    __daveHaulStorm: () => view?.storm() ?? null,
    __daveHaulLamps: () => view?.lamps() ?? null,
    __daveHaulRun: (n: number) => { streak = n; owed = Number(gilds(n)); },
    __daveHaulLanded: (n: number) => { s.landed = n; },
    __daveHaulFight: (ms?: number) => { heldFight = ms; },
    // The fish bites in so many ms.
    __daveHaulBite: (ms: number) => { if (cast) cast.bite = performance.now() + ms; },
    __daveHaulDread: () => ({ level: fear, beats: cast?.beats ?? 0 }),
    __daveHaulHearts: () => thumps,
    // The last pull, the perfect ones in a row, and how far out the float is in the scene (null without one).
    __daveHaulTug: () => ({ n: tug.n, power: tug.power, chain, out: view?.out() ?? null }),
    __daveHaulRuns: () => view?.runs() ?? null,
    // Who has cheered my latest landing, and whose catch I could cheer now.
    __daveHaulCheers: () => ({ fans: [...fans].map(key => faceOf(key).name), can: catches.cheerable(performance.now())?.key ?? null }),
    // The room's clock held at `ms`, as `__daveHaulTime` does it, for what passes below: how far in it is, how often
    // its call started here and the shadow's size in the water (null without a scene).
    __daveHaulBelow: (ms?: number) => {
      if (ms !== undefined) testTide = ms;
      return { at: tide().below, noticed: passed === tide().tide, calls: groans, shadow: view?.shadow() ?? null };
    },
    // Whether I have a mug, the mugs in the scene (null without one), and how often the kettle was started here.
    __daveHaulCocoa: () => ({ settled, mugs: view?.mugs() ?? null, kettles }),
    __daveHaulAmbience: () => ambience,
    // The standings of the derby, whose heads the scene has the crown over (null without one) and my cups.
    __daveHaulDerby: () => ({ list: judge().list.map(({ key, points }) => [names.get(key), points]), crowns: view?.crowns().map(key => faceOf(key).name) ?? null, cups }),
    // The shows I know of, how many bursts the scene has open (null without one) and how many bangs were heard here.
    __daveHaulShow: () => ({ shows: shows.map(({ name, at, of }) => ({ name, at, of })), open: view?.show() ?? null, booms }),
    __daveHaulDucks: () => view?.ducks() ?? null,
    // What is on my head, and what the scene has on everybody's (null without one), mine first.
    __daveHaulPiles: () => ({ mine: pile?.on ?? [], seen: view?.piles() ?? null }),
    // What is in the crate (or shall be), and what it would bring.
    __daveHaulCrate: (fish?: Crated[]) => {
      if (fish) { empty(); crate = fish; }
      return { crate, back: crate.filter(f => back.has(f)).length, price: worthOf(crate) };
    },
    // How much my chick was fed (or shall have been), when it was last stroked, and what the scene has in tow behind each
    // boat (null without one), mine first.
    __daveHaulChick: (n?: number) => {
      if (n !== undefined) fed = n;
      return { fed, stroked, seen: view?.chicks() ?? null };
    },
    // The paint I have and what is on my boat, set or told, and whether there is a rainbow.
    __daveHaulPaint: (hue?: number | null, on?: number[]) => {
      if (hue !== undefined) pot = hue;
      if (on) coat = on.map(hue => [hue, Math.round(age())]);
      return { pot, on: coat.map(([hue]) => hue), arched: arched() };
    },
    // How many notes I have played (or shall have) towards the next choir, the last pull's, the tune that is sung and how
    // far it is, how many of its notes were heard here, and what the scene shows of it (null without one).
    __daveHaulTune: (n?: number) => {
      if (n !== undefined) played = n;
      return { played, tones: tug.tones, name: singer && TUNES[singer.of]!.name, second: choir().second, heard: heardNotes, seen: view?.sings() ?? null };
    },
    // Whose chick an octopus has, how often it was whacked and how often by me, who wears a cape by their boats, and what the scene shows of it
    // (null without one). With `now` the next cast brings one.
    __daveHaulHero: (now?: boolean) => {
      if (now) { raid = 0; prank = false; }
      const [first] = captives(), name = (key: string) => faceOf(key).name, seen = view?.heroes();
      return { of: first ? name(first.key) : null, grab: first?.grab ?? null, hits: first ? hitsOn(first.key, first.grab) : 0, mine: first && whacks?.to === first.to && whacks.at === first.grab.at ? whacks.n : 0,
        capes: [[me, cape] as const, ...[...others].map(([key, f]) => [key, f.hero] as const)].filter(([, at]) => caped(at, age())).map(([key]) => name(key)),
        seen: seen ? { held: seen.held.map(name), capes: seen.capes.map(name) } : null };
    },
    // Whether the Emperor is here, who bowed to him, since when he bows back, whether my next fish is golden, and whether the scene has him
    // (null without one).
    __daveHaulEmperor: () => ({ here: !!emperor, bows: bowing().map(({ key }) => faceOf(key).name), answer: favour.answer, blest: favour.blest, paid: favour.paid, seen: view?.courtly() ?? null }),
    // The shark, if it is here: which tooth is sore, how many are out, how it ended, what I hold, whether I was paid, who wears a plaster,
    // and how many teeth the scene has (null without one).
    __daveHaulShark: () => ({ here: lurking(), sore: visit?.sore ?? -1, out: shark?.out.map(({ tooth, by }) => [tooth, by === who]) ?? [], end: shark?.end && age() >= shark.end.at ? shark.end.snap ? 'snap' : 'cured' : null,
      held: shark ? share(visit!, shark, age()) : 0, paid: !!visit?.paid, plasters: [[me, bitten] as const, ...[...others].map(([key, f]) => [key, f.bitten] as const)].flatMap(([key, at]) => plastered(at, age()) ? [faceOf(key).name] : []), seen: view?.teeth().length ?? null }),
    // The stone, if it is there: when it lets go of the rod in seconds of its visit, whose that is by now, whether it is mine to fish with, and
    // what the scene has of it (null without one).
    __daveHaulStone: () => {
      const seen = view?.lore(), names = (keys: string[]) => keys.map(key => faceOf(key).name);
      return { here: !!stone, loose: stone ? looseAt(at, stone.n) : -1, rod: rod && freed(rod, age()) >= 0 ? patient(rod.by) : null, golden: golden(),
        seen: seen ? { ready: seen.ready, out: seen.out, on: names(seen.on), gilt: names(seen.gilt) } : null };
    },
    // The Christmas tree (null when it is not the time for one): how many fish hang on it and how many of them are mine, for how long it has been
    // lit, whether a present waits for me, who is Santa Claus by their boats, and what the scene has of it (null without one). With `n` that many hang there,
    // the first `own` of them mine and the rest somebody else's.
    __daveHaulTree: (n?: number, own = 0) => {
      if (!yule(s.day)) return null;
      const ms = age(), away = 'x'.repeat(who.length);
      if (n !== undefined) fir = { from: fir.from, hung: Array.from({ length: n }, (_, i): Tree['hung'][number] => [i < own ? who : away, Math.max(fir.from, Math.round(ms) - 5000) + i, i]) };
      return { hung: fir.hung.filter(([, at]) => at + 1000 * FLY <= ms).length, mine: fishOn(fir, who), full: fir.hung.length === LADEN, lit: shining(fir, ms), waits: owedGift(fir) > 0,
        santas: [[me, santa] as const, ...[...others].map(([key, f]) => [key, f.santa] as const)].flatMap(([key, at]) => suited(at, ms) ? [faceOf(key).name] : []), seen: view?.jolly() ?? null };
    },
    // The bomb: who has it, how often it was thrown, how long its fuse still burns and since when it has gone off, in seconds, who is black
    // by their boats, and what the scene has of it (null without one). With `now` the next cast brings one.
    // Who is out to push whom, and whether they were noticed. `now`: the stranger sets off for me.
    __daveHaulShove: (now?: boolean) => {
      if (now) rogue = Math.round(age());
      const name = (key: string | null) => key === null ? null : faceOf(key).name, seen = view?.shoved();
      return { raids: raids().map(({ by, on, seen }) => ({ by: name(by), on: name(on), seen: seen !== undefined })), wet: starred(dunked, age()), prey: prey().map(name),
        seen: seen ? { out: seen.out.map(name).sort(), wet: seen.wet.map(name).sort(), stranger: seen.stranger } : null };
    },
    // Who is asleep on a flamingo, for how many seconds I am, for how many I have touched nothing, whether my line is out, how many fish have jumped aboard meanwhile, how much of its tune the music box has
    // played, and what the scene has of it (null without one). `ms`: for how long I have to leave it all alone from now on, 0 to lie down at once.
    __daveHaulNap: (ms?: number) => {
      if (ms) patience = ms;
      else if (ms === 0 && nap === undefined) lieDown();
      const seen = view?.dozers();
      return { on: [[me, nap] as const, ...[...others].map(([key, f]) => [key, f.nap] as const)].flatMap(([key, at]) => at === undefined ? [] : [faceOf(key).name]), since: nap === undefined ? null : (age() - nap) / 1000,
        idle: (performance.now() - stirred) / 1000, cast: !!cast, fish: snack + 1, notes: tooth, seen: seen?.map(key => faceOf(key).name) ?? null };
    },
    // What is being filmed (nothing: ''), and where the scene's camera is (null without one). Told anything there is a film here from now on, and with `opens` the first shot starts.
    __daveHaulFilm: (opens?: boolean) => {
      if (opens !== undefined) filmed = !!view && !still;
      if (opens && filmed) raiseCurtain();
      return { scene: scene.split(' ')[0]!, on: film?.on ?? 0, lens: view?.lens() ?? null };
    },
    // The ghost: whether I can look behind me, which one is there, behind whom the scene has one, on whom its sheet, and whether the ship is there (null without a
    // scene). With `now` one sets off for me, with 'soon' it comes when it likes, as it does for everybody.
    __daveHaulGhost: (now?: boolean | 'soon') => {
      eery = true;
      if (now === 'soon') stalked = true;
      else if (now) setOff(age());
      const seen = view?.spooks(), names = (keys: string[]) => keys.map(key => faceOf(key).name);
      return { haunt: haunt ?? null, doing: haunt ? spooking(haunt, age())?.doing ?? null : null, seen: seen ? { ghosts: names(seen.ghosts), sheets: names(seen.sheets), ship: seen.ship } : null };
    },
    // The big wave, which comes by the room's clock from the first time this is asked: for how long it has been on its way, how my last leap off one went, by whose boats
    // somebody leaps, and what the scene has of it (null without one).
    __daveHaulWave: () => {
      rollers = true;
      const seen = view?.surf();
      return { since: wave()?.since ?? null, good: leap?.good ?? null, seen: seen ? { high: seen.high, up: seen.up.map(key => faceOf(key).name) } : null };
    },
    __daveHaulBomb: (now?: boolean) => {
      if (now) { raid = 0; prank = true; }
      const ms = age(), seen = view?.soot();
      return { on: bomb ? patient(bomb.on) : null, n: bomb?.n ?? 0, left: bomb ? (goesOut(bomb) - ms) / 1000 : 0, off: bomb ? banged(bomb, ms) : null,
        black: [[me, soot] as const, ...[...others].map(([key, f]) => [key, f.soot] as const)].flatMap(([key, at]) => sooty(at, ms) ? [faceOf(key).name] : []),
        seen: seen ? { ready: seen.ready, bomb: seen.bomb, black: seen.black.map(key => faceOf(key).name) } : null };
    },
    // By whose boat the gnome is, what he is up to here, or shall be, whether what comes next is built, and what the scene has of him
    // (null without one, or while he is in the air).
    __daveHaulGnome: (n?: number) => {
      if (n !== undefined) antic = n;
      return { by: faceOf(hop.to).name, antic, ready: packed(comes(antic, step)), down: hop.down, seen: view?.perch() ? view.antics() : null };
    },
    // The beach ball as everybody has it, whether it can be hit, my longest volley and what the scene has it as (null without one).
    __daveHaulBall: () => ({ ball: ball ?? null, ...where(ball, age()), longest, seen: view?.toys() ?? null }),
    // The room's clock held at `ms`, as `__daveHaulTime` does it, for the fishnado: how long it has blown, what I have
    // grabbed out of it, what it was worth, and where on the canvas the rest is (null without a scene).
    __daveHaulNado: (ms?: number) => {
      if (ms !== undefined) testTide = ms;
      return { at: tide().nado, grabs, earned, spots: view?.airborne().filter(({ key }) => !got.has(key)) ?? null };
    },
    __daveHaulLanterns: () => lanternTime(testTide ?? age(), wreckAt),
  });
  // In the tests there is a film only where one asks for it.
  filmed = !!view && !still && (exposeHooks ? !!(window as { __daveHaulPremiere?: boolean }).__daveHaulPremiere : view.smooth);
  dawned ||= morning;
  if (filmed && !premiered) { premiered = true; raiseCurtain(); }
  else greet();
  hud();
  raf = requestAnimationFrame(loop);
  return () => {
    clearInterval(timer); cancelAnimationFrame(raf);
    // Whoever leaves has the crate sold for them, and is paid for the ball they were at and for a present they did not open.
    settleVolley();
    unwrap();
    if (unsaved || crate.length) { bank(); send(); }
    unlisten(); unwatch();
    for (const source of playing) source.stop();
    host.removeEventListener('keydown', keydown);
    document.removeEventListener('visibilitychange', stir);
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
