import { createSignal, Switch, Match, createMemo, createEffect, For, Show, untrack, onCleanup, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { FileMeta } from '../core/attachment';
import type { ConnState, OutgoingShare, PeerView } from './call';
import { partyMuted, partyVolume, setPartyVolume, syncPlayer, type PartyHandle } from './party';
import { MAX_QUEUE } from '../core/party';
import { exitFullscreenSafely, fullscreenElement, requestFullscreenSafely } from './fullscreen';
import type { Person } from '../core/protocol';
import { MAX_VOLUME } from '../core/settings';
import { formatBitrate, formatStream } from '../core/format';
import { RELAY_SAVE_FROM } from '../core/relayusage';
import { relaySaving } from './relay';
import { shareTileState } from '../core/invariants';
import type { Still } from '../core/still';
import { sameLabel, type Label } from './Sidebar';
import { CONN_LABEL } from './CallPanels';
import { Icon } from './icons';

type ShareTileProps = {
  /** The sharer as this browser names them. */
  p: Person; name: string; isMe: boolean; inCall: boolean; view?: PeerView; stream?: MediaStream;
  /** What the share showed a while ago, for its card while I do not watch. */
  still?: Still;
  outgoing?: OutgoingShare | null;
  /** How a viewer of the share is shown, and my connection to them; none for a friend not here. */
  faceOf: (publicKey: string) => Label | undefined; connOf: (publicKey: string) => ConnState | undefined;
  onWatch: (on: boolean) => void; onFullscreen: () => void; onVolume?: (v: number) => void;
  /** The tile has been live for a while and still shows no frame (ticket 12). */
  onBlack?: (element: Record<string, unknown>) => void;
};

/** The share volume's tooltip while nothing confirms the share carries sound; on its container too, as Firefox shows none on a disabled control. */
const NO_SHARE_SOUND = 'This video has no audio';
/** The volume each friend's share had when its speaker muted it, for the speaker to give back; until a reload. */
const unmutedShares = new Map<string, number>();

/** A live tile must have shown a frame this long after going live, or it is reported as black. */
const BLACK_CHECK_MS = 4000;

/**
 * One share. Click: closed → watch, running → fullscreen, fullscreen → back. The tile itself goes
 * fullscreen (not the video), so the header, the stats bar and our own controls stay and the browser's
 * playback controls, meaningless for a live stream, never appear (spec §6.5).
 */
export function ShareTile(props: ShareTileProps) {
  let root: HTMLDivElement | undefined;
  let video: HTMLVideoElement | undefined;
  // Playback is started explicitly and the element carries no `autoplay` attribute, on purpose. Brave with
  // autoplay set to Block ignores the attribute even for a muted MediaStream and refuses play() outside a
  // user gesture; worse, its patch to Blink's autoplay policy clears the page's user activation whenever
  // a paused `autoplay` video re-checks the policy, which happens on every click, so with the attribute
  // present not even a click could start the picture (reproduced in headless Brave, Sep 10; the friend's
  // share_black event showed a paused element with frames decoding). Chrome and Firefox play a muted
  // stream either way. So play() runs inside the click that starts watching, while the gesture counts,
  // again when the tile turns live or my own capture arrives, and after every source reset (the load
  // algorithm pauses the element). A refusal is logged, so problem reports carry it, and the tile says
  // "Click to play": that click is the gesture play() needs.
  const [needsClick, setNeedsClick] = createSignal(false);
  const play = (why: 'click' | 'live' | 'own' | 'reset'): void => {
    if (!video) return;
    setNeedsClick(false);
    const gesture = navigator.userActivation?.isActive ?? null;
    video.play().catch((e: unknown) => {
      const name = e instanceof Error ? e.name : String(e);
      if (name === 'AbortError') return; // a newer load or pause superseded this call; not a refusal
      console.warn(`share video play() refused (${why}, gesture ${gesture}):`, name);
      setNeedsClick(true);
    });
  };
  // Frames the element has actually presented, counted with requestVideoFrameCallback (Chrome, Safari,
  // Firefox 132+): getVideoPlaybackQuality() stays at zero for a MediaStream in Firefox, which made the
  // black check below fire on every Firefox viewer. The count is mirrored to data-frames so a problem
  // report reads the same number (diagnostics.ts, core/report.ts).
  let framesShown = 0;
  const countFrames = (): void => {
    if (!video || typeof video.requestVideoFrameCallback !== 'function') return;
    video.dataset['frames'] = '0';
    const tick = (): void => { framesShown++; if (video) { video.dataset['frames'] = String(framesShown); video.requestVideoFrameCallback(tick); } };
    video.requestVideoFrameCallback(tick);
  };
  // The picture's width by its height, as the element last showed it: the tile has that shape (styles.css, `--ratio`), and
  // takes another as the window shared is made larger or smaller.
  const [shown, setShown] = createSignal<number | null>(null);
  const onSize = (e: Event & { currentTarget: HTMLVideoElement }): void => {
    const { videoWidth: w, videoHeight: h } = e.currentTarget;
    if (w && h) setShown(w / h);
  };
  // Mirror the stream into the element; never read state off the media object in JSX (spec §2.1).
  createEffect(() => props.stream, (stream) => {
    if (!video || video.srcObject === (stream ?? null)) return;
    if (video.dataset['frames'] === undefined) countFrames();
    video.srcObject = stream ?? null;
    if (stream && props.isMe) play('own'); // a viewer's tile plays from the click that starts watching
  });
  // The invariant watchdog reads the same rule (quality ticket 04).
  const state = () => shareTileState(props.isMe, props.inCall, props.view, relaySaving());
  const running = () => state() === 'live' || state() === 'opening' || state() === 'own';
  const showsVideo = () => state() === 'live' || state() === 'own';
  const ratio = () => ((showsVideo() ? shown() : null) ?? props.still?.ratio ?? shown() ?? 16 / 9).toFixed(3);
  // Black-tile check: bytes arrive (the tile is live) but nothing shows. Report it with what the
  // element says, nudge the element (re-attach the source, play), and let the call re-subscribe.
  // At most two rounds per subscription so a genuinely broken share does not loop forever.
  let blackChecks = 0;
  // A memo, so the effect runs on the transition only: an effect on a plain expression reruns with every
  // view update (kbps, speaking), which would re-arm the timer forever and call play() in a loop.
  const live = createMemo(() => state() === 'live' && !props.isMe);
  createEffect(live, (on) => {
    if (!on) { setNeedsClick(false); return; }
    play('live');
    const framesAtLive = framesShown;
    const blackTimer = setTimeout(() => {
      if (!video || untrack(state) !== 'live' || blackChecks >= 2) return;
      const q = typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null;
      const counted = video.dataset['frames'] !== undefined; // requestVideoFrameCallback available
      const framed = counted ? framesShown > framesAtLive : q === null || q.totalVideoFrames > 0;
      const shows = video.videoWidth > 0 && framed && !video.paused;
      if (shows) { blackChecks = 0; return; }
      const element = { readyState: video.readyState, width: video.videoWidth, height: video.videoHeight, paused: video.paused, frames: counted ? framesShown - framesAtLive : q?.totalVideoFrames ?? null, error: video.error?.code ?? null, attempt: blackChecks };
      blackChecks++;
      const source = video.srcObject; video.srcObject = null; video.srcObject = source; play('reset');
      props.onBlack?.(element);
    }, BLACK_CHECK_MS);
    return () => clearTimeout(blackTimer);
  });
  // Whether this tile is the fullscreen element, mirrored from the document event.
  const [fullscreen, setFullscreen] = createSignal(false);
  // In fullscreen the overlays fade after a moment without pointer movement, so the picture is all
  // there is; any movement brings them back, and they stay while the pointer rests on the controls.
  const [idle, setIdle] = createSignal(false);
  const [onControls, setOnControls] = createSignal(false);
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const wake = () => { setIdle(false); clearTimeout(idleTimer); idleTimer = setTimeout(() => { setIdle(true); }, OVERLAY_HIDE_MS); };
  const onFsChange = () => {
    const on = root !== undefined && fullscreenElement() === root;
    setFullscreen(on);
    if (on) wake(); else { clearTimeout(idleTimer); setIdle(false); }
  };
  const holdsFullscreen = () => root !== undefined && fullscreenElement() === root;
  // Fullscreen ends the moment the share can no longer show anything (sharer quit, I stopped, peer
  // unreachable, I left the call, tile gone); the page must never stay stuck black.
  const isRunning = createMemo(running);
  createEffect(isRunning, (on) => { if (!on && holdsFullscreen()) exitFullscreenSafely(); });
  onSettled(() => {
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      clearTimeout(idleTimer);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      if (holdsFullscreen()) exitFullscreenSafely();
    };
  });
  const enterFullscreen = () => {
    if (!root) return;
    if (!props.isMe) props.onFullscreen(); // drops every other share (spec §6.5)
    requestFullscreenSafely(root, video);
  };
  const onTileClick = () => {
    if (fullscreen()) exitFullscreenSafely();
    else if (state() === 'closed') { props.onWatch(true); play('click'); }
    else if (needsClick()) play('click');
    else if (running()) enterFullscreen();
  };
  const stopWatching = (e: MouseEvent) => { e.stopPropagation(); props.onWatch(false); };
  const percent = () => Math.round((props.view?.shareVolume ?? 1) * 100);
  // The speaker mutes (0 %) and gives back the volume it took, also to a tile made anew when the share started again.
  const toggleMute = () => {
    const v = props.view?.shareVolume ?? 1;
    if (v > 0) { unmutedShares.set(props.p.publicKey, v); props.onVolume?.(0); } else props.onVolume?.(unmutedShares.get(props.p.publicKey) ?? 1);
  };
  // Who watches, as pictures before the numbers: mine from my browser, which each subscribe reaches, a friend's as the
  // friend declares it through presence (me among them).
  const viewers = () => (props.isMe ? props.outgoing?.each.map((e) => e.publicKey) ?? [] : props.p.viewers ?? []);
  const stats = () => {
    if (props.isMe) {
      const each = props.outgoing?.each ?? [];
      if (each.length === 0) return 'you are sharing · nobody watching yet';
      return each.length === 1 ? formatStream(each[0]!.kbps, each[0]!.format) : formatBitrate(props.outgoing!.kbps);
    }
    const v = props.view;
    if (!v) return '';
    if (state() !== 'live') return CONN_LABEL[v.conn];
    return formatStream(v.shareKbps, v.shareFormat);
  };
  // On my own share, a viewer's picture shows on hover what goes to them and how we are connected.
  const viewerTip = (key: string) => {
    const e = props.outgoing?.each.find((x) => x.publicKey === key);
    const conn = props.connOf(key);
    return <>{e ? formatStream(e.kbps, e.format) : ''}<Show when={conn}>{(c) => <span class={['conn', `conn-${c()}`]} aria-label={CONN_LABEL[c()]}><i /></span>}</Show></>;
  };
  return (
    <div class={['share', `share-${state()}`, { 'share-fs': fullscreen(), 'share-idle': fullscreen() && idle() && !onControls() }]} style={{ '--ratio': ratio() }} ref={root} onClick={onTileClick}
      onPointerMove={() => { if (fullscreen()) wake(); }} onPointerDown={() => { if (fullscreen()) wake(); }}>
      <div class="share-head" onPointerEnter={() => setOnControls(true)} onPointerLeave={() => setOnControls(false)}>
        <span>{props.isMe ? 'Your screen' : `${props.name}'s screen`}</span>
        <Show when={!props.isMe && props.view ? props.view : undefined}>{(v) => <span class={['conn', `conn-${v().conn}`]}><i />{CONN_LABEL[v().conn]}</span>}</Show>
        <Show when={!props.isMe && (state() === 'live' || state() === 'opening')}><button class="stop" title="Stop receiving this share" onClick={stopWatching}>Stop watching</button></Show>
      </div>
      <video ref={video} playsinline muted hidden={!showsVideo()} onResize={onSize} />
      <Show when={showsVideo() && needsClick()}><div class="share-note share-play">Click to play</div></Show>
      <Switch>
        <Match when={state() === 'locked'}><div class="share-note">Join to watch</div></Match>
        <Match when={state() === 'closed'}><div class={['share-note', { pictured: !!props.still }]}>
          <Show when={props.still}>{(s) => <img class="ph-no-capture" src={s().pic} alt="" draggable={false} />}</Show>
          <span>Click to watch</span>
        </div></Match>
        <Match when={state() === 'opening'}><div class="share-note"><span class="spinner" /> Opening…</div></Match>
        <Match when={state() === 'unreachable'}><div class="share-note">No connection to {props.name}</div></Match>
        <Match when={state() === 'saved'}><div class="share-note">Paused: your connection to {props.name} goes through the relay, and this month has used {RELAY_SAVE_FROM * 100}% of its free terabyte. Voice still goes through.</div></Match>
      </Switch>
      <Show when={running()}>
        <div class="share-bar" onClick={(e) => e.stopPropagation()} onPointerEnter={() => setOnControls(true)} onPointerLeave={() => setOnControls(false)}>
          <Show when={viewers().length > 0}><ShareFaces keys={viewers()} label={props.faceOf} tip={props.isMe ? viewerTip : undefined} /></Show>
          <span class="share-stats">{stats()}</span>
          {/* Disabled until sound has arrived: a window, or anything shared from Firefox, has none to set. Always there, so
              the bar does not jump when it comes. */}
          <Show when={!props.isMe && props.onVolume}>
            <div class={['share-vol', { 'share-vol-none': !props.view?.shareSound }]} title={props.view?.shareSound ? `${percent()}%. Double-click the slider to reset.` : NO_SHARE_SOUND}>
              <button class="share-mute" disabled={!props.view?.shareSound} onClick={toggleMute} aria-label={percent() === 0 ? "Unmute this share's sound" : "Mute this share's sound"}><Icon name={percent() === 0 ? 'speaker-off' : 'speaker'} /></button>
              <input type="range" min="0" max={MAX_VOLUME * 100} step="5" value={percent()} disabled={!props.view?.shareSound} aria-label="This share's sound" title={props.view?.shareSound ? undefined : NO_SHARE_SOUND} onInput={(e) => props.onVolume?.(Number(e.currentTarget.value) / 100)} onDblClick={() => props.onVolume?.(1)} />
              <span class="share-vol-pct">{percent()}%</span>
            </div>
          </Show>
          <button class="fs" title={fullscreen() ? 'Leave fullscreen' : 'Fullscreen'} onClick={(e) => { e.stopPropagation(); if (fullscreen()) exitFullscreenSafely(); else enterFullscreen(); }}><Icon name={fullscreen() ? 'fullscreen-exit' : 'fullscreen'} /></button>
        </div>
      </Show>
    </div>
  );
}

/**
 * The room's watch party (client/party.ts), beside the shares: the card's thumbnail until I am in it, which a click puts
 * me in (only in the call, as a share), then YouTube's player, in step with everyone in it. Whoever is in it is shown as
 * faces, as a share's viewers are.
 */
/**
 * A watch party, beside the shares: its card's thumbnail and title, or only the title for a friend whose chat does not
 * have the card (new to the room since), whose browser does not ask YouTube for a picture before they choose to watch.
 */
export function PartyTile(props: { party: PartyHandle; title: string | undefined; video: string; tall: boolean; inCall: boolean; thumb: string | undefined; faceOf: (publicKey: string) => Label | undefined; queuedBy: (start: string) => string | undefined }) {
  const title = () => props.title ?? 'A YouTube video';
  const joined = () => props.party.joined();
  return (
    <div class={['share', 'party', joined() ? 'share-live' : props.inCall ? 'share-closed' : 'share-locked']} style={{ '--ratio': props.tall ? '9 / 16' : '16 / 9' }} onClick={() => { if (!joined() && props.inCall) props.party.join(); }}>
      <div class="share-head">
        <span class="party-title" title={title()}><Icon name="play" /> {title()}</span>
        <Show when={joined() && props.party.queue().length > 0}><button class="stop skip" title="Play the next video of the queue now" onClick={(e) => { e.stopPropagation(); props.party.skip(); }}>Skip</button></Show>
        <Show when={joined()}><button class="stop" title="Leave the watch party; it goes on for the others" onClick={(e) => { e.stopPropagation(); props.party.leave(); }}>Stop watching</button></Show>
      </div>
      <Show when={joined()} fallback={
        <>
          <Show when={props.thumb}>{(src) => <img class="party-thumb" src={src()} alt="" />}</Show>
          <div class="share-note">{props.inCall ? 'Click to watch together' : 'Join to watch'}</div>
        </>
      }>
        <PartyPlayer party={props.party} video={props.video} />
        <Show when={props.party.queue().length > 0}>
          <PartyQueue party={props.party} faceOf={props.faceOf} queuedBy={props.queuedBy} />
        </Show>
      </Show>
      <Show when={props.party.members().length > 0}>
        <div class="share-bar party-bar" onClick={(e) => e.stopPropagation()}>
          <ShareFaces keys={props.party.members()} label={props.faceOf} /><span class="share-stats">watching together</span>
          <Show when={joined()}><PartyVolume /></Show>
        </div>
      </Show>
    </div>
  );
}

/** The volume the watch party's speaker took, for it to give back; until a reload. */
let unmutedParty = 100;

/**
 * The watch party's volume on this device, beside the player: YouTube's own slider shows only to a pointer held over its
 * speaker, which a phone does not have (owner, 2026-12-04). As a share's: the speaker mutes (0 %) and gives back what it
 * took, a double-click puts it back to full. A player muted with YouTube's own speaker shows 0, and is unmuted by either.
 */
function PartyVolume() {
  const shown = () => (partyMuted() ? 0 : partyVolume());
  const toggleMute = () => {
    const v = partyVolume();
    if (shown() > 0) { unmutedParty = v; setPartyVolume(0); } else setPartyVolume(v > 0 ? v : unmutedParty);
  };
  return (
    <div class="share-vol" title={`${shown()}%. Double-click the slider to reset.`}>
      <button class="share-mute" onClick={toggleMute} aria-label={shown() === 0 ? "Unmute the video's sound" : "Mute the video's sound"}><Icon name={shown() === 0 ? 'speaker-off' : 'speaker'} /></button>
      <input type="range" min="0" max="100" step="5" value={shown()} aria-label="The video's sound" onInput={(e) => setPartyVolume(Number(e.currentTarget.value))} onDblClick={() => setPartyVolume(100)} />
      <span class="share-vol-pct">{shown()}%</span>
    </div>
  );
}

/**
 * Up next in a watch party, for whoever is in it: each video with the face of who put it there, moved up or down, or
 * taken out, by anyone in it.
 */
function PartyQueue(props: { party: PartyHandle; faceOf: (publicKey: string) => Label | undefined; queuedBy: (start: string) => string | undefined }) {
  const queue = () => props.party.queue();
  return (
    <ol class="party-queue" aria-label="Up next" onClick={(e) => e.stopPropagation()}>
      {/* By id, so a row stays (and its button keeps the focus) through every change of the party, which comes parsed anew */}
      <For each={queue()} keyed={(q) => q.id}>{(q, at) => {
        const id = untrack(q).id;
        const title = () => props.party.titleOf(q()) ?? 'A YouTube video';
        const by = () => props.queuedBy(q().by);
        return (
          <li>
            <span class="queued-title" title={title()}>{title()}</span>
            <Show when={by()}>{(k) => <ShareFaces keys={[k()]} label={props.faceOf} />}</Show>
            {/* Not disabled at the ends, which would drop the keyboard's focus from a row just moved there: no change */}
            <button type="button" class="queued-move" aria-disabled={at() === 0 ? 'true' : 'false'} onClick={() => props.party.move(id, -1)} title="Earlier" aria-label={`Move ${title()} up`}><Icon name="arrow-up" /></button>
            <button type="button" class="queued-move" aria-disabled={at() === queue().length - 1 ? 'true' : 'false'} onClick={() => props.party.move(id, 1)} title="Later" aria-label={`Move ${title()} down`}><Icon name="arrow-down" /></button>
            <button type="button" class="queued-move" onClick={() => props.party.unqueue(id)} title="Take it out of the queue" aria-label={`Remove ${title()}`}><Icon name="close" /></button>
          </li>
        );
      }}</For>
    </ol>
  );
}

/** YouTube's player in a watch party, made once for the video the party played then: other videos it loads in place. */
function PartyPlayer(props: { party: PartyHandle; video: string }) {
  let frame: HTMLIFrameElement | undefined;
  const video = untrack(() => props.video);
  /** The video YouTube refused to play here: its note goes with it, when the party goes on to another (the queue's next). */
  const [refused, setRefused] = createSignal<string | null>(null);
  let sync: ReturnType<typeof syncPlayer> | undefined;
  onSettled(() => {
    if (!frame) return;
    sync = syncPlayer(frame, video, props.party, (code) => { if (code === 101 || code === 150) setRefused(untrack(props.party.now)?.video ?? null); });
    return () => { sync?.dispose(); sync = undefined; };
  });
  createEffect(() => props.party.now(), (p) => { sync?.follow(p); });
  createEffect(partyVolume, (v) => { sync?.volume(v); });
  return (
    <>
      <iframe ref={frame} class="party-player" title="YouTube video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" />
      <Show when={refused() !== null && refused() === props.party.now()?.video}><div class="share-note">YouTube does not let this video play here</div></Show>
    </>
  );
}

/**
 * A YouTube card's buttons while I am in the watch party, in place of Watch together (owner, 2026-11-17): Play now puts
 * it on in place of the video playing, the queue left as it is; Add to queue puts it last, and says ✓ for a moment once
 * it took. A full queue takes no more.
 */
export function QueueButtons(props: { party: PartyHandle; file: FileMeta; onPlayNow: () => void }) {
  const [took, setTook] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const add = () => {
    if (!props.party.enqueue(props.file)) return;
    setTook(true);
    clearTimeout(timer);
    timer = setTimeout(() => setTook(false), QUEUED_TICK_MS);
  };
  const full = () => props.party.full();
  return (
    <>
      <button type="button" class="att-together" onClick={() => { props.onPlayNow(); props.party.playNow(props.file); }} title="Play it now in the watch party, in place of the video playing">Play now</button>
      {/* Both words in one place, one shown: the button keeps its width, so Play now beside it does not move under the pointer */}
      <button type="button" class={['att-together', 'att-queue', { done: took() }]} aria-disabled={full() ? 'true' : 'false'} onClick={add}
              title={full() ? `The watch party's queue is full (${MAX_QUEUE} videos)` : "Add it to the watch party's queue"}>
        <span class="att-queue-words"><span aria-hidden={took() ? 'true' : 'false'}>Add to queue</span><span aria-hidden={took() ? 'false' : 'true'}>Added <Icon name="check" /></span></span>
      </button>
    </>
  );
}
/** How long Add to queue says ✓ after it took. */
const QUEUED_TICK_MS = 1500;

/** Who watches a share, as overlapping pictures like the faces on a room's line; with `tip`, each shows it on hover (and on keyboard focus). */
export function ShareFaces(props: { keys: string[]; label: (publicKey: string) => Label | undefined; tip?: (publicKey: string) => JSX.Element }) {
  return (
    <span class="share-faces ph-no-capture">
      <For each={props.keys}>{(key) => {
        const label = createMemo(() => props.label(key), { equals: sameLabel });
        return <Show when={label()}>{(l) => (
          <span class={['face', { tipped: !!props.tip }]} role="group" tabindex={props.tip ? 0 : undefined} aria-label={l().shown}>
            <span class={['avatar', { pic: !!l().picture }]}>{l().picture ?? l().shown[0]}</span>
            <Show when={props.tip}>{(tip) => <span class="share-tip" role="tooltip">{tip()(key)}</span>}</Show>
          </span>
        )}</Show>;
      }}</For>
    </span>
  );
}

/** Fullscreen overlays hide this long after the pointer last moved. */
const OVERLAY_HIDE_MS = 2500;
