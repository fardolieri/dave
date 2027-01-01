// The room's games on screen (client/game.ts, ADR 0014): the card to pick one from in the call, and a tile for each
// game going on beside the shares, which a click puts me in. The game itself is loaded only then (client/bonk.ts, client/clink.ts): three.js
// is big, and most visits never play.
import { For, Show, createEffect, createSignal, onCleanup, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import posthog from './posthog';
import type { GameHandle } from './game';
import type { Face } from './gamekit';
import { GAME_NAMES, type GameName } from '../core/game';
import type { GameLinks } from './gamelinks';
import { canFullscreen, exitFullscreenSafely, fullscreenElement, requestFullscreenSafely } from './fullscreen';
import { Icon } from './icons';
import { sidebarMenu } from './Sidebar';
import bonkCover from './covers/bonk.webp';
import brawlCover from './covers/brawl.webp';
import clinkCover from './covers/clink.webp';
import gloamCover from './covers/gloam.webp';
import haulCover from './covers/haul.webp';

/**
 * The games, as the call offers them. `tag`: what it is, in the few words its cover has room for. `cover`: a shot of the
 * game itself, 600 by 400, with no name of a player and nothing of a season in it; what counts is in its upper two
 * thirds, as the words lie over its foot.
 */
const TITLES: Record<GameName, { title: string; icon: string; tag: string; cover: string; blurb: string }> = {
  gloam: { title: 'GLOAM', icon: '🏮', tag: 'Walk the island · early demo', cover: gloamCover, blurb: 'An island at the end of the day, to walk together. An early demo.' },
  haul: { title: 'HAUL', icon: '🎣', tag: 'Fish the impossible', cover: haulCover, blurb: 'Cast a line, grow your fleet and haul up the impossible together.' },
  bonk: { title: 'Bonk', icon: '🧊', tag: 'Knock them off the ice', cover: bonkCover, blurb: 'Bonk your friends off a shrinking ice floe. Last one on it wins.' },
  clink: { title: 'Clink', icon: '🪙', tag: 'Grab before it falls', cover: clinkCover, blurb: 'A tower of coins, everyone\'s chips on it. Grab before it falls. Most chips after ten climbs wins.' },
  brawl: { title: 'Puff Puff Pow', icon: '🚬', tag: 'Brawl side by side', cover: brawlCover, blurb: 'Pick a fighter (a bong, a lighter, a pack of smokes …) and beat your way through the stages together, boss and all.' },
};

/** Each game, as loaded when someone plays it: a chunk of its own, three.js shared. */
type Mount = (host: HTMLElement, opts: { game: GameHandle; me: string; links: GameLinks; faceOf: (key: string) => Face }) => () => void;
const LOAD: Record<GameName, () => Promise<Mount>> = {
  gloam: () => import('./gloam').then((m) => m.mountGloam),
  haul: () => import('./haul').then((m) => m.mountHaul),
  bonk: () => import('./bonk').then((m) => m.mountBonk),
  clink: () => import('./clink').then((m) => m.mountClink),
  brawl: () => import('./brawl').then((m) => m.mountBrawl),
};

/** The games card's width, at most: two covers side by side. */
const CARD_W = 420;

/**
 * In the call's controls: one button, whatever the number of games, that opens a card with a cover for each; a click on
 * one starts it for everyone in the call. A game going on already has a way into it on the row, in one click, and the
 * button beside it is its icon then, as the settings beside Mute are. None while I play: I play one at a time.
 */
export function GameButtons(props: { game: GameHandle }) {
  const card = sidebarMenu({ width: CARD_W, beside: true });
  const going = () => props.game.names().length > 0;
  const join = (name: GameName) => { props.game.join(name); posthog.capture('game_joined', { game: name }); };
  const start = (name: GameName) => { props.game.start(name); posthog.capture('game_started', { game: name }); };
  return (
    <Show when={!props.game.playing()}>
      <div class="row games">
        <For each={props.game.names()}>{(name) => (
          <button class="play" title={TITLES[name].blurb} onClick={() => join(name)}>{TITLES[name].icon} Join {TITLES[name].title}</button>
        )}</For>
        <button class={{ gear: going() }} ref={card.anchor} popovertarget="games-card" title={going() ? 'Games' : undefined} aria-label="Games">{going() ? <Icon name="gamepad" /> : 'Games'}</button>
      </div>
      {/* The card's frame is the room's look's; the covers wear the default one (`data-theme`), whose rules for buttons end at them */}
      <div class="room-menu games-card" id="games-card" popover="auto" role="group" aria-label="Games" ref={card.menu} onBeforeToggle={card.beforeToggle} onToggle={card.toggle}>
        <div class="covers" data-theme="default">
          <For each={[...GAME_NAMES]}>{(name) => {
            const t = TITLES[name];
            const on = () => props.game.of(name) !== null;
            return (
              <button type="button" class="cover" title={t.blurb} aria-label={`${on() ? 'Join' : 'Play'} ${t.title}`} onClick={() => (on() ? join : start)(name)}>
                <img src={t.cover} alt="" width="600" height="400" loading="lazy" draggable={false} />
                <Show when={on()}><span class="cover-on">{props.game.membersOf(name).length} playing</span></Show>
                <span class="cover-words"><b>{t.title}</b><span>{t.tag}</span></span>
              </button>
            );
          }}</For>
        </div>
      </div>
    </Show>
  );
}

/**
 * One of the call's games, among the shares: who plays it, and a click to play too (out of mine, if I play another);
 * while I play it, the game itself. `faces` shows the players' faces under it, as a share's viewers are shown.
 */
export function GameTile(props: { name: GameName; game: GameHandle; inCall: boolean; faceOf: (key: string) => Face; faces: (keys: () => string[]) => JSX.Element }) {
  const name = untrack(() => props.name);
  const t = TITLES[name];
  const joined = () => props.game.playing() === name;
  const members = () => props.game.membersOf(name);
  const count = () => members().length;
  // Fullscreen: the tile, the game in it filling the screen, as a share's tile does (client/ShareTile.tsx); left with the game.
  let root: HTMLDivElement | undefined;
  const [fullscreen, setFullscreen] = createSignal(false);
  const onFsChange = () => {
    const on = root !== undefined && fullscreenElement() === root;
    setFullscreen(on);
    // The keys go to the game, not to the button that put it there.
    if (on) root?.querySelector<HTMLElement>('.bonk')?.focus({ preventScroll: true });
  };
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  const holds = () => root !== undefined && fullscreenElement() === root;
  onCleanup(() => {
    document.removeEventListener('fullscreenchange', onFsChange);
    document.removeEventListener('webkitfullscreenchange', onFsChange);
    if (holds()) exitFullscreenSafely();
  });
  // Out of the game however it went (Leave game, another game, the call left, another tab): out of fullscreen with it.
  createEffect(joined, (on) => { if (!on && holds()) exitFullscreenSafely(); });
  return (
    <div ref={root} class={['share', 'game', joined() ? 'share-live' : props.inCall ? 'share-closed' : 'share-locked', { 'share-fs': fullscreen() }]} data-game={name} style={{ '--ratio': '16 / 9' }} onClick={() => { if (!joined() && props.inCall) { props.game.join(name); posthog.capture('game_joined', { game: name }); } }}>
      <div class="share-head">
        <span class="game-title">{t.icon} {t.title}</span>
        <Show when={joined() && canFullscreen()}>
          <button class="stop fs" title={fullscreen() ? 'Leave fullscreen' : 'Fullscreen'} aria-label={fullscreen() ? 'Leave fullscreen' : 'Fullscreen'}
                  onClick={(e) => { e.stopPropagation(); if (fullscreen()) exitFullscreenSafely(); else if (root) requestFullscreenSafely(root); }}><Icon name={fullscreen() ? 'fullscreen-exit' : 'fullscreen'} /></button>
        </Show>
        <Show when={joined()}><button class="stop" title="Leave the game; it goes on for the others" onClick={(e) => { e.stopPropagation(); props.game.leave(); }}>Leave game</button></Show>
      </div>
      <Show when={joined()} fallback={
        <div class="share-note pictured">
          <img src={t.cover} alt="" draggable={false} />
          <span>{count() === 1 ? '1 friend plays' : `${count()} friends play`}. {props.inCall ? (props.game.playing() ? 'Click to play this instead' : 'Click to play') : 'Join the call to play'}</span>
        </div>
      }>
        {/* Made anew for another game of this kind: moved over to one started since (core/game.ts, `current`), I come in
            as a newcomer to it, never with the round of the one that ended */}
        <Show when={props.game.mine()?.id} keyed>{(_id) => <GameView name={name} game={props.game} faceOf={props.faceOf} />}</Show>
      </Show>
      <Show when={count() > 0}>
        <div class="share-bar game-bar" onClick={(e) => e.stopPropagation()}>{props.faces(members)}<span class="share-stats">playing</span></div>
      </Show>
    </div>
  );
}

/** The game, loaded and mounted while I play it. */
function GameView(props: { name: GameName; game: GameHandle; faceOf: (key: string) => Face }) {
  let host: HTMLDivElement | undefined;
  const name = untrack(() => props.name);
  onSettled(() => {
    let gone = false;
    let stop: (() => void) | undefined;
    const el = host;
    if (!el) return;
    void LOAD[name]().then((mount) => {
      if (gone) return;
      stop = mount(el, { game: props.game, me: props.game.me, links: props.game.links, faceOf: (key) => untrack(() => props.faceOf(key)) });
    }, (e: unknown) => console.error('loading the game failed', e));
    return () => { gone = true; stop?.(); };
  });
  // Stop the room's button and heading rules at HAUL's edge, and at GLOAM's. Their controls are sized for their own lettering.
  return <div ref={host} class="bonk" data-theme={name === 'haul' || name === 'gloam' ? 'default' : undefined} onClick={(e) => e.stopPropagation()} />;
}
