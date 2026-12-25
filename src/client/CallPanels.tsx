import { createSignal, Switch, Match, For, Show, onCleanup, onSettled, untrack } from 'solid-js';
import { MIC_TEST_RECORD_MS, createCall, type ConnState, type PeerView } from './call';
import type { Person } from '../core/protocol';
import { SHARE_BUDGET_MAX_MBPS, SHARE_CEILING_MAX_MBPS } from '../core/mesh';
import {
  DEFAULT_VOICE_THRESHOLD, LOW_LATENCY_MS, MAX_VOICE_THRESHOLD, MAX_VOLUME, NOISE_REMOVAL_MODES, mbpsToBps, processingIsDefault,
  type AudioSettings, type Degradation, type FrameRate, type MaxHeight, type NoiseRemovalMode,
} from '../core/settings';
import { formatDelay, lagLevel } from '../core/lowvoice';
import { VOICE_REPAIRS, type VoiceRepair } from '../core/voicerepair';
import { faceOf } from './faceflight';
import { Avatar, type Label } from './Sidebar';
import { Icon } from './icons';

export type Call = ReturnType<typeof createCall>;

export function SharePanel(props: { call: Call }) {
  const s = () => props.call.shareSettings();
  // "200", not "200.0": the most the budget takes still fits the field, in the themes with wide digits too
  const mbps = (bps: number) => String(Math.round(bps / 100_000) / 10);
  return (
    <div class="panel">
      <label>Frame rate <select class="picker" value={String(s().frameRate)} onChange={(e) => props.call.changeShare({ frameRate: Number(e.currentTarget.value) as FrameRate })}>
        <option value="15">15 fps</option><option value="30">30 fps</option><option value="60">60 fps</option></select></label>
      <label>Resolution <select class="picker" value={String(s().maxHeight)} onChange={(e) => props.call.changeShare({ maxHeight: Number(e.currentTarget.value) as MaxHeight })}>
        <option value="0">native</option><option value="1080">up to 1080p</option><option value="720">up to 720p</option></select></label>
      <label>Under pressure keep <select class="picker" value={s().degradation} onChange={(e) => props.call.changeShare({ degradation: e.currentTarget.value as Degradation })}>
        <option value="maintain-resolution">resolution</option><option value="maintain-framerate">frame rate</option><option value="balanced">a balance</option></select></label>
      <label>Upload budget <input type="number" min="1" max={SHARE_BUDGET_MAX_MBPS} step="0.5" value={mbps(s().budgetBps)} onChange={(e) => props.call.changeShare({ budgetBps: mbpsToBps(e.currentTarget.value, s().budgetBps, 1, SHARE_BUDGET_MAX_MBPS) })} /> Mbps total</label>
      <label>Per viewer up to <input type="number" min="0.5" max={SHARE_CEILING_MAX_MBPS} step="0.5" value={mbps(s().ceilingBps)} onChange={(e) => props.call.changeShare({ ceilingBps: mbpsToBps(e.currentTarget.value, s().ceilingBps, 0.5, SHARE_CEILING_MAX_MBPS) })} /> Mbps</label>
    </div>
  );
}

// Audio and listening settings. Lives under Mute so it is reachable on phones too, where screen sharing (and its settings) is absent.
export function AudioPanel(props: { call: Call }) {
  const a = () => props.call.audioSettings();
  const set = (change: Partial<AudioSettings>) => void props.call.changeAudio(change);
  const label = (d: MediaDeviceInfo, i: number) => d.label || `${d.kind === 'audioinput' ? 'Microphone' : 'Speaker'} ${i + 1}`;
  const masterPercent = () => Math.round(a().masterVolume * 100);
  /** Noise removal is on and has not given up in this browser: the gate shows, the browser's suppression steps aside. */
  const removing = () => a().noiseRemoval !== 'off' && props.call.noiseRemoval() !== 'unavailable';
  return (
    <div class="panel">
      <label>Microphone <select class="picker" value={a().microphoneId} onChange={(e) => set({ microphoneId: e.currentTarget.value })}>
        <option value="">Default</option><For each={props.call.devices().microphones}>{(d, i) => <option value={d.deviceId}>{label(d, i())}</option>}</For></select></label>
      <Show when={props.call.canPickSpeaker}>
        <label>Speaker
          <Show when={props.call.devices().speakers.length > 0 || !props.call.canPickSpeakerDialog} fallback={<span class="dim">{a().speakerId ? 'chosen' : 'Default'}</span>}>
            <select class="picker" value={a().speakerId} onChange={(e) => set({ speakerId: e.currentTarget.value })}>
              <option value="">Default</option><For each={props.call.devices().speakers}>{(d, i) => <option value={d.deviceId}>{label(d, i())}</option>}</For></select>
          </Show>
        </label>
        <Show when={props.call.canPickSpeakerDialog}>
          <button onClick={() => void props.call.pickSpeaker()}>Choose speaker…</button>
        </Show>
      </Show>
      <Show when={!props.call.canPickSpeaker}><div class="hint">This browser cannot choose an output device; it uses the system default.</div></Show>
      <label class="mvol" title="How loud everyone is for you, on top of each friend's own volume. Double-click to reset.">Volume
        <input type="range" min="0" max={MAX_VOLUME * 100} step="5" value={masterPercent()} onInput={(e) => set({ masterVolume: Number(e.currentTarget.value) / 100 })} onDblClick={() => set({ masterVolume: 1 })} />
        <span class="dim">{masterPercent()}%</span>
      </label>
      <MicTest call={props.call} />
      <div class={processingIsDefault(a()) ? 'hint' : 'warn'}>
        {processingIsDefault(a()) ? 'Turning these off usually makes you sound worse to others.' : 'Audio processing is off. Turn everything back on if friends complain.'}
      </div>
      <div class="vrepair" role="radiogroup" aria-label="Noise removal" title="Takes noise out of your voice, and lets it through only while you speak.">
        <span>Noise removal</span>
        <For each={NOISE_REMOVAL_MODES}>{(mode) => (
          <label class="check" title={NOISE_REMOVAL_TITLE[mode]}><input type="radio" name="nremoval" value={mode} checked={a().noiseRemoval === mode} onChange={() => set({ noiseRemoval: mode })} /> {NOISE_REMOVAL_LABEL[mode]}</label>
        )}</For>
      </div>
      <Show when={removing() && a().noiseRemoval === 'light'}>
        <div class="hint">Light is new: Full's neural network on a smaller copy of its weights. If you sound off with it, say so in Report a problem.</div>
      </Show>
      <Show when={removing()}>
        <div class="vgate" title="Your voice goes out while the bar passes the mark. Drag the mark left if your first words get cut off, right if noise still gets through; all the way left lets everything through. Double-click to reset.">
          <span>Voice gate</span>
          <span class="vtrack">
            <span class="vmeter"><span class={['fill', { open: props.call.voiceLevel().open }]} style={{ width: `${props.call.voiceLevel().voice * 100}%` }} /></span>
            <input type="range" aria-label="Voice gate" min="0" max="100" step="5" value={Math.round(a().voiceThreshold * 100)}
              onInput={(e) => set({ voiceThreshold: Math.min(MAX_VOICE_THRESHOLD, Number(e.currentTarget.value) / 100) })} onDblClick={() => set({ voiceThreshold: DEFAULT_VOICE_THRESHOLD })} />
          </span>
        </div>
      </Show>
      <Show when={a().noiseRemoval !== 'off' && props.call.noiseRemoval() === 'unavailable'}>
        <div class="hint">
          <Switch fallback="Noise removal cannot run in this browser, so the browser's own noise suppression is used.">
            <Match when={props.call.noiseRemovalStop() === 'drift'}>Noise removal stopped: with it your voice went out too fast or too slow on this device, which friends hear as a weird voice. The browser's own noise suppression is used instead.</Match>
            <Match when={props.call.noiseRemovalStop() === 'overload'}>Noise removal stopped: this device could not keep up with it, which friends hear as a choppy voice. The browser's own noise suppression is used instead.</Match>
          </Switch>
        </div>
      </Show>
      <label class="check"><input type="checkbox" checked={a().echoCancellation} onChange={(e) => set({ echoCancellation: e.currentTarget.checked })} /> Echo cancellation</label>
      <label class="check" title={removing() ? 'Noise removal takes its place while it is on.' : undefined}>
        <input type="checkbox" checked={a().noiseSuppression} disabled={removing()} onChange={(e) => set({ noiseSuppression: e.currentTarget.checked })} /> Noise suppression
      </label>
      <label class="check"><input type="checkbox" checked={a().autoGainControl} onChange={(e) => set({ autoGainControl: e.currentTarget.checked })} /> Automatic gain</label>
      <label class="check" title="For a slow or overloaded internet connection: your voice, and every voice sent to you, travels with about a third of the data, so it stops arriving seconds late, and friends' voices wait a moment longer before they play, which smooths out an uneven line. Voices sound a little duller. Switched on by the friend with the slow line, it helps all their connections; switched on by you, the one between you.">
        <input type="checkbox" checked={a().lowBandwidthVoice} onChange={(e) => set({ lowBandwidthVoice: e.currentTarget.checked })} /> Low bandwidth voice
      </label>
      <div class="vrepair" role="radiogroup" aria-label="Voice repair" title="How lost bits of voice are made up for. Opus FEC, the usual: a rough copy of each packet rides in the next one, at little extra data. RED: a full copy of the previous packet in every packet, about double the voice data, for a line that drops many. Chosen by either side, it holds both ways between the two; off on either side switches both off.">
        <span>Voice repair</span>
        <For each={VOICE_REPAIRS}>{(mode) => (
          <label class="check"><input type="radio" name="vrepair" value={mode} checked={a().voiceRepair === mode} onChange={() => set({ voiceRepair: mode })} /> {VOICE_REPAIR_LABEL[mode]}</label>
        )}</For>
      </div>
      <label class="check"><input type="checkbox" checked={props.call.viewerSettings().jitterBufferTargetMs > 0} onChange={(e) => props.call.setViewerSettings({ jitterBufferTargetMs: e.currentTarget.checked ? LOW_LATENCY_MS : 0 })} /> Low latency when watching shares</label>
    </div>
  );
}

/**
 * The mic test (ticket 40): hear yourself live, or record 5 s and hear them back, as friends would get your voice, while
 * the settings below change. Friends meanwhile get silence and you hear none of them; closing the panel ends it.
 */
function MicTest(props: { call: Call }) {
  const t = () => props.call.micTest();
  const toggle = (phase: MicTestPhase, start: () => void) => (t() === phase ? props.call.stopMicTest() : start());
  onCleanup(() => props.call.stopMicTest('panel'));
  return (
    <>
      <div class="mictest">
        <span>Mic test</span>
        <button class={{ on: t() === 'live' }} disabled={props.call.micProblem() !== null} onClick={() => toggle('live', props.call.hearYourself)}
          title="Hear your voice as friends get it while you change the settings below. Use headphones: through speakers it comes back as an echo or a howl.">Hear yourself</button>
        <Show when={props.call.canRecordMicTest}>
          <button class={{ recording: t() === 'recording' }} style={{ '--record-ms': `${MIC_TEST_RECORD_MS}ms` }} disabled={props.call.micProblem() !== null} onClick={() => toggle('recording', props.call.recordMicTest)}
            title="Records 5 seconds of your voice as friends get it, then plays them back. Works through speakers too.">{t() === 'recording' ? 'Recording…' : 'Record 5 s'}</button>
          <Show when={props.call.hasMicTestClip()}>
            <button class={{ on: t() === 'playing' }} onClick={() => toggle('playing', props.call.playMicTest)} title="Plays the last recording again">Play</button>
          </Show>
        </Show>
      </div>
      <Show when={t()}>{(phase) => (
        <div class="warn">
          {MIC_TEST_NOTE[phase()]} Friends can't hear you and you hear none of them until the test ends.
        </div>
      )}</Show>
    </>
  );
}
type MicTestPhase = NonNullable<ReturnType<Call['micTest']>>;
const MIC_TEST_NOTE: Record<MicTestPhase, string> = {
  live: 'You hear yourself as friends would, but with echo cancellation off: here it would only cut into your own voice. Use headphones, or your voice comes back as an echo.',
  recording: 'Recording: say something.',
  playing: 'Playing back what friends would have heard.',
};

const VOICE_REPAIR_LABEL: Record<VoiceRepair, string> ={ off: 'Off', fec: 'Opus FEC', red: 'RED' };
const NOISE_REMOVAL_LABEL: Record<NoiseRemovalMode, string> = { full: 'Full', light: 'Light', off: 'Off' };
const NOISE_REMOVAL_TITLE: Record<NoiseRemovalMode, string> = {
  full: 'A small neural network (RNNoise): takes out keyboard clicks, fans, voices in the room and other noise.',
  light: 'The same neural network as Full on a smaller copy of its weights, as its makers ship it: a little less memory, about the same work for the device. New, to compare with Full.',
  off: "Your voice goes out as the microphone gives it, with the browser's own noise suppression below.",
};

export const CONN_LABEL: Record<ConnState, string> = { connecting: 'connecting…', direct: 'direct', relayed: 'via relay', reconnecting: 'reconnecting…', unreachable: 'unreachable' };

/** The round trip to one friend (ticket 27): quiet while it is small, a warning once a call gets hard to follow. */
function Lag(props: { ms: number }) {
  const level = () => lagLevel(props.ms);
  const title = () => `Round trip: ${formatDelay(props.ms)}. You hear them about half of that late.`
    + (level() === 'ok' ? '' : ' A line this slow usually queues up at one end; Low bandwidth voice in the audio settings may help, on either side.');
  return <span class={['lag', `lag-${level()}`]} title={title()}>{formatDelay(props.ms)}</span>;
}

const NAME_FLOOR_CH = 8;
const TIGHT_NAME_FLOOR_CH = 3; // .plist .tight .pname .nm's min-width in styles.css
let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Whether a participant line holds every badge at full width beside a name of at least NAME_FLOOR_CH characters (and its
 *  "new"), and how narrow who it is may get: its picture, unread count, the name's floor and "new". Below that its parts
 *  would spill over the badges, so the line sets it as the least width of who it is.
 *  Measured from the badges' natural widths, so the answer does not depend on whether the line is tight right now. */
function measureLine(line: HTMLElement): { fits: boolean; whoFloor: (tight: boolean) => number } | null {
  // The line: who it is (picture, unread count, name), then the flags.
  const [who, flags] = [...line.children] as HTMLElement[];
  const avatar = who?.querySelector<HTMLElement>('.avatar');
  const name = who?.querySelector<HTMLElement>('.pname');
  if (!who || !avatar || !name || !flags) return null;
  const gap = (el: HTMLElement) => parseFloat(getComputedStyle(el).columnGap) || 0;
  const count = who.querySelector<HTMLElement>('.unread');
  const fresh = name.querySelector<HTMLElement>('.new');
  let need = 0;
  for (const badge of flags.children as HTMLCollectionOf<HTMLElement>) {
    const label = badge.querySelector<HTMLElement>('.conn-label');
    const dot = badge.querySelector<HTMLElement>('i');
    need += label && dot ? dot.offsetWidth + gap(badge) + label.offsetWidth : badge.scrollWidth + badge.offsetWidth - badge.clientWidth;
  }
  need += gap(flags) * Math.max(0, flags.children.length - 1);
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (measureCtx) measureCtx.font = getComputedStyle(name).font;
  const ch = measureCtx?.measureText('0').width ?? 8;
  const besides = avatar.offsetWidth + (count ? count.offsetWidth + gap(who) : 0) + gap(who) + (fresh ? gap(name) + (parseFloat(getComputedStyle(fresh).marginLeft) || 0) + fresh.offsetWidth : 0);
  return {
    fits: besides + ch * NAME_FLOOR_CH + need + gap(line) <= line.clientWidth,
    whoFloor: (tight) => Math.ceil(besides + ch * (tight ? TIGHT_NAME_FLOOR_CH : NAME_FLOOR_CH)),
  };
}

/** `vt`: in the box under the phone's call row, the name its avatar shares with the friend's face on the row (stripmove.ts). */
export function ParticipantRow(props: { p: Person; vt?: string; isMe: boolean; label: Label; view?: PeerView; speaking: boolean; onVolume?: (v: number) => void; onProfile: (anchor: HTMLElement) => void; unread?: number; onUnread?: () => void }) {
  const [sliderOpen, setSliderOpen] = createSignal(false);
  let row: HTMLLIElement | undefined;
  const volume = () => props.view?.volume ?? 1;
  const percent = () => Math.round(volume() * 100);
  const [tight, setTight] = createSignal(false);
  let line: HTMLDivElement | undefined;
  onSettled(() => {
    if (!line) return;
    const fit = line;
    const check = () => {
      const m = measureLine(fit), who = fit.firstElementChild as HTMLElement | null;
      if (!m || !who) return;
      setTight(!m.fits);
      who.style.minWidth = `${m.whoFloor(!m.fits)}px`; // a style, not watched: no loop
    };
    const resize = new ResizeObserver(check), mutation = new MutationObserver(check);
    resize.observe(fit);
    mutation.observe(fit, { childList: true, subtree: true, characterData: true });
    // Another font leaves the line's box as it was but not the widths measured in it: a look picked (the room's, the
    // page's), a web font arriving.
    const look = fit.closest('[data-theme]');
    if (look) mutation.observe(look, { attributes: true, attributeFilter: ['data-theme'] });
    mutation.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.fonts.addEventListener('loadingdone', check);
    return () => { resize.disconnect(); mutation.disconnect(); document.fonts.removeEventListener('loadingdone', check); };
  });
  return (
    <li class="prow ph-no-autocapture" ref={(el) => { row = el; faceOf(el, untrack(() => props.p.publicKey)); }} data-me={props.isMe ? '' : undefined} style={{ '--vt': props.vt }}>
      {/* Who it is (picture, unread count, name) opens the profile card, beside the row, but for the count, which goes
          straight to the private conversation it counts; the rest of the line is the room's. One handler for both, not
          a picture or a count that stops the click: it goes on to the window, where the first one unlocks the cues (sound.ts).
          The second click of a double click does nothing: on a room's name, the first can bring this row under the pointer */}
      <div class={['pline', { tight: tight() }]} ref={line}>
      <span class="who" onClick={(e) => { if (e.detail > 1) return; if (props.onUnread && (e.target as Element).closest('.unread')) props.onUnread(); else props.onProfile(row!); }}>
        <Avatar initial={props.label.shown[0]!} picture={props.label.picture} speaking={props.speaking} title={props.isMe ? 'Your profile' : `${props.label.shown}'s profile`} />
        <Show when={props.unread}><b class="unread" title="New private messages: open the conversation">{props.unread}</b></Show>
        <span class="pname" title={props.label.title}><span class="nm">{props.label.shown}{props.isMe ? ' (you)' : ''}</span>
          <Show when={!props.label.known}><b class="new">new</b></Show>
        </span>
      </span>
      <span class="pflags">
        <Show when={props.p.muted}><em>muted</em></Show>
        <Show when={props.p.sharing}><em>sharing</em></Show>
        <Show when={props.view}>{(v) => <span class={['conn', `conn-${v().conn}`]} title={CONN_LABEL[v().conn]}><i /><span class="conn-label">{CONN_LABEL[v().conn]}</span></span>}</Show>
        <Show when={props.view && props.view.rttMs !== null}><Lag ms={props.view!.rttMs!} /></Show>
        <Show when={props.onVolume && props.view}>
          <button class={['vol', { on: percent() !== 100 }]} title={`Their voice for you: ${percent()}%`} onClick={(e) => { e.stopPropagation(); setSliderOpen(!sliderOpen()); }}>
            <Icon name={percent() === 0 ? 'speaker-off' : 'speaker'} /><Show when={percent() !== 100}><small>{percent()}%</small></Show>
          </button>
        </Show>
      </span>
      </div>
      <Show when={sliderOpen() && props.onVolume}>
        <label class="volrow">
          <input type="range" min="0" max={MAX_VOLUME * 100} step="5" value={percent()} onInput={(e) => props.onVolume?.(Number(e.currentTarget.value) / 100)} title="Double-click to reset" onDblClick={() => props.onVolume?.(1)} />
          <span class="dim">{percent()}%</span>
        </label>
      </Show>
    </li>
  );
}
