import { createEffect, createSignal, onCleanup, untrack } from 'solid-js';
import { distinctFormats, type VideoFormat } from '../core/format';
import { transportPolicyFor } from '../core/mesh';
import { freshCounts, newLink, offerPath, step, stillRebuild, type Action as RecoveryAction, type Counts, type Event as RecoveryEvent, type Link, type Timer } from '../core/recovery';
import posthog from './posthog';
import { awayLost } from './away';
import { exposeHooks, failAudioContext } from './hooks';
import { isFreshConnection, signDescription, verifyDescription } from '../core/dtls';
import { CLOSED, closeLatch, keyedChain, unlessClosed } from '../core/signalchain';
import { LOW_VOICE_BUFFER_MS, asksLowVoice, lowVoiceSdp, shortPacketsSdp } from '../core/lowvoice';
import { asksFec, sendsRed, voiceRepairSdp, type VoiceRepair } from '../core/voicerepair';
import { INITIAL_BUFFER, VOICE_REPORT_EVERY, VOICE_SAMPLE_MS, bufferMs, nextBuffer, voiceWindow, type BufferState, type VoiceCounters, type VoiceWindow } from '../core/voicequality';
import type { LocalIdentity } from './identity';
import { bytesIn, candidateCounts, reportStats, summarise, voiceCounters, windowProps } from './peerstats';
import { createInvariantWatchdog } from './invariants';
import { gainFor, type CallFacts } from '../core/invariants';
import {
  ICE_REFRESH_AFTER_MS, SLOT_INDEX, initiatesTo, isPolite,
} from '../core/mesh';
import type { IceServer, Person, ServerMessage, SignalData } from '../core/protocol';
import {
  SMALL_SCREEN_QUERY, captureProcessing, clampVolume, contentHint, noiseRemovalFrom, shareEncoding, trackConstraints, withChange,
  type AudioSettings, type NoiseRemovalKind, type ShareSettings, type ViewerSettings,
} from '../core/settings';
import { REJOIN_HEARTBEAT_MS, rejoinFor, type RejoinMarker } from '../core/rejoin';
import type { createRoom } from './room';
import { cueContext, cueState, tryUnlockSound } from './sound';
import { restartOnFailure, type ContextStarter } from './audiofailure';
import { local, type LocalValue } from './storage';
import { holding } from './update';
import { refreshRelayUsage, relaySaving } from './relay';
import { canRemoveNoise, createVoiceProcessor, type VoiceLevel, type VoiceLoad, type VoiceProcessor } from './voice';
import { createVoiceGuard, sendRatePct, type ClockSample, type GuardFault } from '../core/voiceclock';

export type ConnState = 'connecting' | 'direct' | 'relayed' | 'reconnecting' | 'unreachable';
/** Noise removal as the Audio panel shows it (ticket 26): `starting` until the processed voice is what peers get. */
export type NoiseRemovalState = 'off' | 'starting' | 'on' | 'unavailable';
/** Why noise removal gave up mid-call (ticket 37): the voice it sent ran off real time, or the device could not keep up. */
export type NoiseRemovalStop = GuardFault['reason'];

/**
 * The mic test (ticket 40): hearing my own voice live, or recording 5 s of it and playing them back. While one runs,
 * friends get silence and see me muted, and I hear none of them.
 */
export type MicTest = 'live' | 'recording' | 'playing';
export const MIC_TEST_RECORD_MS = 5000;
/** Why a mic test ended, for telemetry. */
export type MicTestEnd = 'stop' | 'played' | 'panel' | 'mute' | 'leave' | 'hidden' | 'failed';

/** My own share as the sharer sees it: total upload, the distinct encoded formats, how many watch, and each viewer's stream in the order they came. */
export type OutgoingShare = { kbps: number; formats: VideoFormat[]; viewers: number; each: ViewerStream[] };
/** What my share sends one viewer. */
export type ViewerStream = { publicKey: string; kbps: number; format: VideoFormat | null };

/** Snapshot for problem reports (ticket 12): states and counters, no names, no message texts. */
export type PeerDiagnostics = {
  fingerprint: string | null; polite: boolean; restarts: number; relayOnly: boolean; viewsMyShare: boolean; viewerScale: number; asksLowVoice: boolean; voiceBufferMs: number | null;
  /** My voice to them goes as RED, or with Opus FEC: their description, as applied, lists RED first, or asks for FEC (ticket 34). */
  sendsRed: boolean;
  sendsFec: boolean;
  /** The buffer that follows the line (ticket 34): what it asks for now, and the last 5 s window it judged. */
  voiceBuffer: { adaptiveMs: number | null; level: number; lastWindow: VoiceWindow | null };
  view: Pick<PeerView, 'conn' | 'watching' | 'shareLive' | 'shareKbps' | 'shareFormat' | 'serverLost' | 'volume' | 'shareVolume' | 'rttMs'>;
  pc: { connection: RTCPeerConnectionState; ice: RTCIceConnectionState; signaling: RTCSignalingState; gathering: RTCIceGatheringState; transceivers: number };
  shareTrack: { readyState: string; muted: boolean } | null;
  inboundVideo: Record<string, unknown> | null;
  outboundVideo: Record<string, unknown> | null;
  /** The voice both ways (ticket 27): what arrives and how it plays, what I send and what the other side says of it. */
  inboundVoice: Record<string, unknown> | null;
  outboundVoice: Record<string, unknown> | null;
  pair: { local: string; remote: string; state: string; rttMs: number | null; outgoingKbps: number | null } | null;
  /**
   * How their voice plays here (reports of 2026-11-22): its gain, and how long since their voice was last loud as it arrived
   * (what lights their ring). Where it plays from an element of its own (`voiceElements`), that element's state, and the
   * error it last failed with, kept after playing it again; elsewhere it goes into the call's one output, whose state is in
   * `CallDiagnostics`, and these are null.
   */
  playback: { gain: number | null; loudMs: number | null; paused: boolean | null; error: number | null; restarts: number | null; lastError: number | null };
};
export type CallDiagnostics = {
  inCall: boolean; muted: boolean; microphone: boolean; micTest: MicTest | null; joinSeq: number | null; sharing: Record<string, unknown> | null; outgoing: Omit<OutgoingShare, 'each'> | null;
  shareSettings: unknown; viewerSettings: unknown; audioProcessing: unknown; lowBandwidthVoice: boolean; voiceRepair: VoiceRepair; ice: { servers: number; turn: boolean; ageMinutes: number | null };
  /**
   * The call's AudioContext, whether the browser held the call's sound back until a click, and what plays every friend
   * (reports of 2026-11-22 and 11-26): the context itself, or one element (`via`, ticket 96). How long its place in the stream
   * (the context's clock) has stood still, whether it has any sound yet (none until a friend's first arrives), whether a
   * speaker was chosen for it (not which: a device id stays here), and for an element: paused, ended, how often it was found
   * stopped or failed and played again, and the error it last failed with (gone from the element once its stream is given
   * again).
   */
  playback: {
    via: 'context' | 'element'; context: AudioContextState | null; blocked: boolean; attached: boolean;
    paused: boolean | null; ended: boolean | null; readyState: number | null; error: number | null; stillMs: number | null; restarts: number; lastError: number | null; speaker: 'default' | 'chosen';
  };
  peers: PeerDiagnostics[];
};
/** Whether a published view still says what a peer's view says now, field for field. */
const sameView = (a: PeerView, b: PeerView): boolean => (Object.keys(b) as (keyof PeerView)[]).every((k) => a[k] === b[k]);
const sameFormat = (a: VideoFormat | null, b: VideoFormat | null): boolean => a === b || (!!a && !!b && a.width === b.width && a.height === b.height && Math.round(a.fps) === Math.round(b.fps));

/** What the UI shows per remote participant. Plain data mirrored from WebRTC events (spec §2.1). */
export type PeerView = {
  publicKey: string; name: string; conn: ConnState; speaking: boolean; serverLost: boolean; audioBytesIn: number;
  /** Their share as I see it: whether I asked for it, whether frames have arrived, the inbound rate and format. */
  watching: boolean; shareLive: boolean; shareKbps: number; shareFormat: VideoFormat | null;
  /** How loud this participant is for me, 0 to 1. Local only. */
  volume: number;
  /** How loud their share's sound is for me, on top of their volume. Local only. */
  shareVolume: number;
  /**
   * Sound of the share I watch has arrived: a share without sound (a window, Firefox) sends none. False until a stats window
   * confirms it, then true until I stop watching or the share ends, so the slider it enables does not flicker.
   */
  shareSound: boolean;
  /** Round trip to them in ms, the larger of ICE's and RTCP's latest measurement; null until one exists (ticket 27). */
  rttMs: number | null;
};

type Peer = {
  key: string;
  name: string;
  pc: RTCPeerConnection;
  polite: boolean;
  tx: RTCRtpTransceiver[];
  makingOffer: boolean;
  ignoreOffer: boolean;
  srdAnswerPending: boolean;
  /** Their join sequence when presence last listed them: a new one means their server socket came back (see resendOffer). */
  joinSeq: number | null;
  /** How often their server socket came back while this connection lasted (see resendOffer). */
  returns: number;
  /**
   * This connection's id, and theirs once a description of theirs is applied. Every description carries both, so one
   * meant for a connection that is gone is told apart (onSignalNow).
   */
  id: string;
  remoteId: string | null;
  /** Offers made on this connection; each goes out with its number, and an answer repeats the number it answers. */
  offerN: number;
  /** The number of the offer of theirs last applied, repeated in my answer to it. */
  answerN: number | undefined;
  /** The offer that last went out: its number, on which of my sockets, and after how many returns of theirs (resendOffer). */
  offerSent: { n: number; socket: number; returns: number } | null;
  /**
   * Chrome only feeds a remote track into WebAudio while some media element plays it, so the raw track stays attached
   * here: muted, or, where friends' voices play from elements (`voiceElements`), playing their voice at its gain.
   */
  keepAlive: HTMLAudioElement;
  /** Whether their voice plays from that element (`voiceElements`) rather than through the call's mix; undefined until it arrives. */
  ownOutput?: boolean;
  /** How often their voice element was found stopped or failed and played again (playbackTimer), and its last error. */
  voiceRestarts: number;
  voiceLastError: number | null;
  analyser?: AnalyserNode;
  voiceGain?: GainNode;
  shareGain?: GainNode;
  audioNodes: AudioNode[];
  /** Its recovery (core/recovery.ts, spec §8.2 "Recovery rules"), and the timers that recovery runs (`recover`). */
  link: Link;
  timers: Partial<Record<Timer, ReturnType<typeof setTimeout>>>;
  /** What a rebuild after a failure saw when it began, for its `peer_never_connected` (R10). */
  rebuildFacts?: Record<string, unknown>;
  /** ICE restarts of this connection so far (dev hook). */
  iceRestarts: number;
  /** Built with iceTransportPolicy "relay": a rebuild after a stalled attempt (ticket 22). */
  relayOnly: boolean;
  /** When the TURN credentials the connection holds were issued: those it was built with, or set at a restart. */
  iceIssuedAt: number;
  /** Which RTCPeerConnection of this tab this is (dev hook). */
  generation: number;
  /** Settles when closePeer closes the connection; see `unlessClosed`. */
  closed: Promise<void>;
  markClosed: () => void;
  view: PeerView;
  /** They asked to receive my share (they are a Viewer of it). */
  viewsMyShare: boolean;
  /** Whether my share was last set to go to them (applyShareEncoding): read against sendsShareTo, it says when to set it again. */
  shareActive: boolean;
  remoteShare: MediaStream;
  videoBytesIn: number;
  /** Bytes of their share's sound received so far, as refreshStats last read them, and when that read began. */
  shareSoundBytesIn: number;
  shareSoundReadAt: number;
  /** When I last started or stopped watching their share: only a sound count read after it may enable the slider. */
  watchedAt: number;
  /** Stats windows that could have enabled the slider since then, for the dev hook (e2e: a share without sound stays so). */
  shareSoundChecks: number;
  videoBytesAt: number;
  /** The share video's frames decoded at the last stats read, and when that count last grew (the invariant watchdog). */
  framesDecoded: number | null;
  framesGrewAt: number | null;
  /** The e2e suite's stand-in for the tile that stayed on "Opening…" (problem report of Oct 3): the share never shows live (hook only). */
  holdOpening: boolean;
  /** My share as sent to this peer: bytes so far, rate and encoded format from the last stats read. */
  videoBytesOut: number;
  outKbps: number;
  outFormat: VideoFormat | null;
  /** Serialises setParameters calls on this connection so a late subscribe cannot collide with an earlier one. */
  encodingChain: Promise<void>;
  /** Downscale this Viewer asked for (small screen), 1 = none. */
  viewerScale: number;
  /** Their last description asked for low bandwidth voice (ticket 27). Reports only: my side follows it by itself. */
  asksLowVoice: boolean;
  /** Their description as applied lists RED first, or asks for Opus FEC: my encoder obeys it (ticket 34). Reports only. */
  sendsRed: boolean;
  sendsFec: boolean;
  /** The voice receiver's counters at the last 5 s sample and at the last `voice_quality` event (ticket 34). */
  voiceLast: VoiceCounters | null;
  voiceReported: VoiceCounters | null;
  voiceSamples: number;
  /** The buffer that follows the line, and the window it last judged. */
  buffer: BufferState;
  lastWindow: VoiceWindow | null;
  /** Outgoing ICE candidates are batched for a moment to cut message count (each is a relay request). */
  outgoingCandidates: unknown[];
  candidateTimer?: ReturnType<typeof setTimeout>;
};
const CANDIDATE_BATCH_MS = 60;
/** How often a hidden tab reads its connections' stats (statsTimer). */
const HIDDEN_STATS_MS = 10_000;

/** How often `voice_send` reports how the voice I send keeps time (ticket 37). */
const VOICE_SEND_EVERY_MS = 30_000;

const SPEAK_THRESHOLD = 0.02;
const SPEAK_HOLD_MS = 300;
/** How much sound the ring looks at ten times a second, in samples: 85 ms at 48 kHz, as good as all of it. A short sound falls between two looks at less (ticket 115). */
const SPEAK_WINDOW = 4096;
/** How often the element that plays the call is checked for having stopped or failed (playbackTimer). */
const PLAYBACK_CHECK_MS = 1_000;
/**
 * Where the call's context plays the call, how long after a join's answer a suspended context counts as held back for a
 * click: choosing its speaker suspends it for a few ms.
 */
const CONTEXT_BLOCKED_AFTER_MS = 1_000;
/** How many of its stops go to PostHog in one call: enough to tell a few from a loop. */
const PLAYBACK_RESTARTS_REPORTED = 3;

/** A setting signal that also persists: [read, write]. */
function persisted<K extends 'shareSettings' | 'volumes' | 'shareVolumes' | 'viewerSettings'>(key: K): [() => LocalValue<K>, (next: LocalValue<K>) => void] {
  const [get, set] = createSignal<LocalValue<K>>(local.read(key) as Exclude<LocalValue<K>, Function>);
  return [get, (next) => { set(() => next); local.set(key, JSON.stringify(next)); }];
}

/**
 * The audio settings, a setting signal that persists under two keys (ticket 104, core/settings.ts `noiseRemovalFrom`):
 * the `audioSettings` blob, whose noise removal stays the on or off the app before ticket 104 reads and changes only
 * with a pick in the panel, and the pick of three under `noiseRemovalChoice`, stored on the first read (the one-time switch
 * to the 8-bit Light) and with every pick. One copy per browser that every room's call shares, as the volumes are: a call's own
 * copy, written back whole, would put back an on or off picked in another room, which reads as a rollback's change.
 */
let audioStore: [() => AudioSettings, (next: AudioSettings) => void] | null = null;
/** The calls alive that share it: once none is (a tab that stepped back), it is read from storage again, as another tab may have changed it since. */
let audioUsers = 0;
const sharedAudio = () => { audioUsers++; return (audioStore ??= persistedAudio()); };
const leaveSharedAudio = () => { if (--audioUsers === 0) audioStore = null; };
function persistedAudio(): [() => AudioSettings, (next: AudioSettings) => void] {
  const stored = local.read('audioSettings');
  let oldOn = stored.noiseRemoval;
  const first = noiseRemovalFrom(oldOn, local.read('noiseRemovalChoice'));
  if (first.store) local.set('noiseRemovalChoice', JSON.stringify(first.store));
  let mode = first.mode;
  const [get, set] = createSignal<AudioSettings>({ ...stored, noiseRemoval: mode });
  return [get, (next) => {
    set(() => next);
    if (next.noiseRemoval !== mode) {
      mode = next.noiseRemoval;
      oldOn = mode !== 'off';
      local.set('noiseRemovalChoice', JSON.stringify({ mode, oldOn }));
    }
    local.set('audioSettings', JSON.stringify({ ...next, noiseRemoval: oldOn }));
  }];
}

/**
 * The saved volumes, one copy per browser that every room's call shares. With a copy per call, read at its start and
 * written back whole, a volume set in one room dropped the one set in another (Grumpy Friend review, Oct 17).
 */
const volumeStores = new Map<'volumes' | 'shareVolumes', unknown>();
function sharedVolumes<K extends 'volumes' | 'shareVolumes'>(key: K): [() => LocalValue<K>, (next: LocalValue<K>) => void] {
  if (!volumeStores.has(key)) volumeStores.set(key, persisted(key));
  return volumeStores.get(key) as [() => LocalValue<K>, (next: LocalValue<K>) => void];
}

/**
 * The Call from this browser's point of view (ADR 0001): one RTCPeerConnection per other
 * participant, three fixed transceivers, perfect negotiation with polite = lower key,
 * newcomer initiates, all control over the room socket. Voice and one Share per participant.
 */
export function createCall(room: ReturnType<typeof createRoom>, identity: LocalIdentity, opts: { mayRejoin: boolean } = { mayRejoin: true }) {
  const myKey = identity.publicKey;
  const [inCall, setInCallSignal] = createSignal(false);
  // Solid 2 stages signal writes to a microtask, so code that runs right after a write still reads the old
  // value. Internal logic therefore uses this plain mirror; the signal is for rendering only.
  let joined = false;
  const setInCall = (v: boolean) => { joined = v; setInCallSignal(v); };
  const [muted, setMutedSignal] = createSignal(local.read('muted'));
  const [views, setViews] = createSignal<PeerView[]>([]);
  const [speakingSelf, setSpeakingSelf] = createSignal(false);
  const [joinError, setJoinError] = createSignal<string | null>(null);
  /** Why I am in the call without a microphone: none found, access denied. I listen, shown muted; Unmute asks again. */
  const [micProblem, setMicProblem] = createSignal<string | null>(null);
  const [sharing, setSharing] = createSignal<MediaStream | null>(null);
  const [shareError, setShareError] = createSignal<string | null>(null);
  /** Remote share streams by participant key, as a signal so tiles re-read them when a connection is rebuilt. */
  const [shareStreams, setShareStreams] = createSignal<Map<string, MediaStream>>(new Map());
  let shareVideo: MediaStreamTrack | null = null;
  let shareAudio: MediaStreamTrack | null = null;
  /** What my share currently costs and looks like across all viewers (spec §6.5); null while not sharing. */
  const [outgoing, setOutgoing] = createSignal<OutgoingShare | null>(null);
  /** Subscribe requests that arrived before the connection to that participant existed. */
  const earlyViewers = new Map<string, number>();
  /** Sharers whose share I have asked to watch. Kept apart from any one peer so a rebuild or a reconnect re-asserts it. */
  const watchIntent = new Set<string>();

  // ---- Rejoin (ticket 24): a marker kept fresh while in the Call, read once when the page loads
  const REJOIN_KEY = 'rejoin';
  const writeRejoinMarker = () => {
    const m: RejoinMarker = { room: room.roomId, at: Date.now(), watching: [...watchIntent] };
    local.set(REJOIN_KEY, JSON.stringify(m));
  };
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  /**
   * Written at every heartbeat and on pagehide: Android kills a background app without any page event. A page held for
   * an opening update (update.ts) never joins, and its reload can come after the marker it read had run out: its Rejoin
   * is passed on fresh, so the next page still makes it (report of 2026-10-16).
   */
  const onPageHide = () => {
    if (joined) writeRejoinMarker();
    else if (pendingRejoin && holding()) local.set(REJOIN_KEY, JSON.stringify({ ...pendingRejoin, at: Date.now() }));
  };
  window.addEventListener('pagehide', onPageHide);
  /** Read at load: another tab superseding this one clears the marker, so a later read could miss it. A tab that waited
   * behind another open tab is not a reload and never rejoins (ticket 25): that tab may have just left the call by closing. */
  let pendingRejoin = opts.mayRejoin ? rejoinFor(local.read(REJOIN_KEY), room.roomId, Date.now()) : null;
  /** Remote audio the browser refused to start without a gesture (a Rejoin normally avoids it by taking the mic first). */
  const [audioBlocked, setAudioBlocked] = createSignal(false);

  // ---- settings (spec §6.1, §6.3), remembered per browser
  const [shareSettings, storeShareSettings] = persisted('shareSettings');
  /** Local volume per participant public key, remembered per browser. */
  const [volumes, storeVolumes] = sharedVolumes('volumes');
  /** Local volume of a participant's share sound, set from the share tile, so it never quiets their voice. */
  const [shareVolumes, storeShareVolumes] = sharedVolumes('shareVolumes');
  const [audioSettings, storeAudioSettings] = sharedAudio();
  onCleanup(leaveSharedAudio);
  const [viewerSettings, storeViewerSettings] = persisted('viewerSettings');
  /**
   * Plain mirror of the low bandwidth voice setting (ticket 27), read while descriptions go out and come in. Like the two
   * below, read again on every join: the settings are every room's, and may have changed in another room's call since.
   */
  let lowVoiceOn = untrack(audioSettings).lowBandwidthVoice;
  let voiceRepair = untrack(audioSettings).voiceRepair;
  /** Plain mirror of the master volume, which the gains follow at once, ahead of the queued settings changes. */
  let masterVolume = untrack(audioSettings).masterVolume;
  const mirrorAudioSettings = () => ({ lowBandwidthVoice: lowVoiceOn, voiceRepair, masterVolume } = untrack(audioSettings));
  /** Every description crosses this on its way out and on its way in: low bandwidth voice (ticket 27), voice repair (ticket 34), then 10 ms packets where neither asks otherwise (ticket 96). */
  const voiceSdp = (sdp: string): string => shortPacketsSdp(voiceRepairSdp(lowVoiceOn ? lowVoiceSdp(sdp) : sdp, voiceRepair));
  const [devices, setDevices] = createSignal<{ microphones: MediaDeviceInfo[]; speakers: MediaDeviceInfo[] }>({ microphones: [], speakers: [] });
  const canPickSpeaker = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
  /**
   * Whether the call's AudioContext plays the call itself, to its own output: where the browser can choose a context's
   * speaker (Chromium 110 on). Elsewhere (Firefox, Safari) an element plays the context's mix, for its setSinkId. Ticket 96:
   * that element is a second output after the context's, with a buffer of its own, and made a friend's voice reach the
   * speaker some 100 ms later than the context does by itself.
   */
  const contextPlays = typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
  /**
   * Whether each friend's voice plays from an element of its own, the one that plays the arriving track anyway
   * (`keepAlive`), rather than through the call's context: on desktop Chromium. Chrome plays every arriving track through
   * the one output WebRTC has (WebRtcAudioRenderer), so these cost no output of their own, and they skip the context's
   * input and output: some 30 ms sooner in the latency rig (report of 2026-11-29, ticket 96). Volumes stop at 100 %, an
   * element's most. That output mixes every arriving track, however many friends talk at once (the latency rig's
   * many-voices; libwebrtc's mixer took only the three loudest until Chrome 117, report of 2026-11-30). Android keeps
   * the mix (#201): its few outputs were the trouble there, and nothing was measured on it. Not on an iPhone or iPad (an iPad
   * says Macintosh, with touch), whose elements ignore their volume, should Safari ever let a context choose its speaker.
   */
  const voiceElements = contextPlays && typeof navigator !== 'undefined' && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const smallScreen = () => typeof matchMedia !== 'undefined' && matchMedia(SMALL_SCREEN_QUERY).matches;

  const peers = new Map<string, Peer>();
  /**
   * Per participant, across their connections: stalled attempts (the watchdog's delay, the relay fallback) and failed
   * rebuilds (their back-off). Cleared when a connection to them comes up, when their socket is lost (core/recovery.ts),
   * when they leave, and at my Leave.
   */
  const attempts = new Map<string, Counts>();
  const countsOf = (key: string): Counts => { let c = attempts.get(key); if (!c) attempts.set(key, (c = freshCounts())); return c; };
  let localStream: MediaStream | null = null;
  let voiceTrack: MediaStreamTrack | null = null;
  let iceServers: IceServer[] = [];
  let iceIssuedAt = 0;
  /** Counts RTCPeerConnections built in this tab; the dev hook shows it so a driver can tell a rebuild from a renegotiation. */
  let generation = 0;
  /** Asks the server for the join in flight once more; null while none is waiting for its answer. */
  let joinAgain: (() => void) | null = null;
  const hasTurn = () => iceServers.some((s) => [s.urls].flat().some((u) => String(u).startsWith('turn')));
  let myJoinSeq: number | null = null;
  let audioCtx: AudioContext | null = null;
  /** How the call's context is started, here and on a click: after a failure a plain resume() may not (audiofailure.ts). */
  let audioRestart: ContextStarter | null = null;
  /** The call's one AudioContext: friends' voices and shares, the speaking meters, the mic test. Started again when the audio device fails under it. */
  function callContext(): AudioContext {
    if (!audioCtx) {
      audioCtx = new AudioContext();
      audioRestart = restartOnFailure(audioCtx, 'call', () => { if (joined) setAudioBlocked(true); });
      if (contextPlays) {
        // Where it plays the call, a context that runs is the call's sound playing: nothing is left for a click to start.
        // A speaker change or a restart after a device failure holds it back for a moment, and may meet the check after a join.
        const ctx = audioCtx;
        ctx.addEventListener('statechange', () => { if (ctx.state === 'running') setAudioBlocked(false); });
        void applyContextSink();
      }
    }
    return audioCtx;
  }
  let localAnalyser: AnalyserNode | null = null;
  /** The request of each kind waiting for its answer: one at a time per kind, a newer one takes the slot. */
  const pending = new Map<'call' | 'ice', { id: number; answered: (m: ServerMessage) => void; cancel: () => void }>();
  /** Numbers this call's requests, so an answer is taken only by the request it answers (protocol.ts, RequestId). */
  let lastRequestId = 0;
  /**
   * Send a request and wait for the one reply type that answers it, or null once the server has had `timeoutMs` without
   * answering, or at once when `cancel` is called. `again` sends it once more, with the same id, on a socket that came
   * back after the first was lost with the request, and gives the server the full time from then.
   */
  function askServer<K extends 'call' | 'ice'>(kind: K, request: (id: number) => void, timeoutMs: number): { reply: Promise<Extract<ServerMessage, { t: K }> | null>; again: () => void; cancel: () => void } {
    const id = ++lastRequestId;
    let again = () => {};
    let cancel = () => {};
    const reply = new Promise<Extract<ServerMessage, { t: K }> | null>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      // A later request of the same kind may have taken the slot meanwhile: this one's end must not end that one's wait.
      const done = (m: Extract<ServerMessage, { t: K }> | null) => { clearTimeout(timer); if (pending.get(kind)?.id === id) pending.delete(kind); resolve(m); };
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => done(null), timeoutMs); };
      cancel = () => done(null);
      pending.set(kind, { id, answered: (m) => done(m as Extract<ServerMessage, { t: K }>), cancel });
      again = () => { if (pending.get(kind)?.id !== id) return; arm(); request(id); };
      arm();
      request(id);
    });
    return { reply, again, cancel };
  }
  const awaitReply = <K extends 'call' | 'ice'>(kind: K, request: (id: number) => void, timeoutMs: number) => askServer(kind, request, timeoutMs).reply;
  /** An answer goes to the request it names. One without an id, from a server older than request ids, goes to the one waiting. */
  function onAnswer(m: Extract<ServerMessage, { t: 'call' | 'ice' }>): void {
    const waiting = pending.get(m.t);
    if (waiting && (m.id === undefined || m.id === waiting.id)) waiting.answered(m);
  }
  const sources = new Map<string, MediaStreamAudioSourceNode>();

  const me = (): Person | null => room.people().find((p) => p.publicKey === myKey) ?? null;
  // A friend's view that did not change since the last copy stays that copy, and an unchanged list the same list: what
  // reads them is not told of a change that changed nothing (Solid's UNSTABLE_MEMO_OUTPUT), on every stats tick.
  const publish = () => setViews((was) => {
    const next = [...peers.values()].map((p) => { const old = was.find((v) => v.publicKey === p.key); return old && sameView(old, p.view) ? old : { ...p.view }; });
    return next.length === was.length && next.every((v, i) => v === was[i]) ? was : next;
  });
  const setView = (p: Peer, patch: Partial<PeerView>) => {
    if (patch.conn && patch.conn !== p.view.conn) posthog.capture('peer_connection_state', { state: patch.conn, previous: p.view.conn, peers: peers.size });
    // A connection that was up and is no longer: counted for the time away under way (client/away.ts).
    if ((patch.conn === 'reconnecting' || patch.conn === 'unreachable') && (p.view.conn === 'direct' || p.view.conn === 'relayed')) awayLost('peer');
    if (patch.shareLive && p.holdOpening) patch = { ...patch, shareLive: false };
    Object.assign(p.view, patch);
    publish();
  };

  // ---- media
  /** Takes the settings explicitly where they were just written: a signal written in this run still reads the old value. */
  function microphoneConstraints(a: AudioSettings = untrack(audioSettings)): MediaTrackConstraints {
    const c: MediaTrackConstraints = captureProcessing(a, a.noiseRemoval !== 'off' && canRemoveNoise() && !removalUnavailable);
    // Hearing myself live, echo cancellation would take my own voice for an echo and cut it in and out; no friend plays to cancel.
    if (testing === 'live') c.echoCancellation = false;
    // `ideal`, not `exact`: a remembered microphone that is unplugged must not lock anyone out of the call.
    if (a.microphoneId) c.deviceId = { ideal: a.microphoneId };
    return c;
  }
  /** The constraints the live microphone was opened with, to tell whether the settings now ask for another. */
  let micOpenedWith = '';
  const capture = async (c: MediaTrackConstraints): Promise<MediaStream | null> => {
    try { return await navigator.mediaDevices.getUserMedia({ audio: c }); } catch (e) { console.warn('microphone reopen failed', e); return null; }
  };
  const PROCESSING = ['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const;
  /** Whether a capture runs the processing `c` asked for, where the browser says. */
  const takes = (stream: MediaStream, c: MediaTrackConstraints): boolean => {
    const got = stream.getAudioTracks()[0]?.getSettings() ?? {};
    return PROCESSING.every((k) => c[k] === undefined || got[k] === undefined || got[k] === c[k]);
  };
  /**
   * Opens the microphone again with `c` and swaps it in. Chromium keeps the processing a track was opened with, whatever
   * applyConstraints says (2026-10-04, Chrome 153). A second capture of the same device gets its own processing switched
   * off, but not back on while the first runs without: then the first is stopped before the second, a moment of silence.
   * False when the browser refused, or the microphone was closed or replaced meanwhile.
   */
  async function reopenMicrophone(c: MediaTrackConstraints): Promise<boolean> {
    const old = voiceTrack;
    if (!old) return false;
    let stream = await capture(c);
    if (stream && voiceTrack === old && !takes(stream, c)) {
      stream.getTracks().forEach((t) => t.stop());
      old.stop();
      stream = await capture(c) ?? await capture(JSON.parse(micOpenedWith) as MediaTrackConstraints);
      if (!stream) posthog.capture('microphone_reopen_failed');
    }
    if (!stream) return false;
    const track = stream.getAudioTracks()[0];
    if (!track || voiceTrack !== old) { stream.getTracks().forEach((t) => t.stop()); return false; }
    track.enabled = micLive();
    voiceTrack = track;
    watchMicrophone(track);
    localStream = stream;
    micOpenedWith = JSON.stringify(c);
    voice?.setInput(stream); // the processed track stays the same; only while the microphone goes out as it is does a sender change
    await sendVoice();
    old.stop();
    localAnalyser = analyserFor('me', stream);
    return true;
  }
  /** Brings the live microphone in line with the settings and the mic test: opened again only when they ask for something else. */
  async function syncMicrophone(a: AudioSettings = untrack(audioSettings)): Promise<void> {
    if (!voiceTrack) return;
    const c = microphoneConstraints(a);
    if (JSON.stringify(c) !== micOpenedWith) await reopenMicrophone(c);
  }
  /**
   * A microphone that ends under the call is opened again (ticket 112): Chrome for Android ended it once the phone had
   * frozen the browser in the background for some minutes, and friends got silence until a rejoin; an unplugged headset
   * ends it anywhere. A hidden page may be refused a capture: then it tries again once shown. Refused there too, the call
   * goes on as one joined without a microphone, and Unmute asks again.
   */
  let micReopening = false;
  function watchMicrophone(track: MediaStreamTrack): void {
    // The property, not a listener: Firefox hands an `ended` dispatched by a script (the hook below does) to it alone.
    track.onended = () => { if (track === voiceTrack) void microphoneEnded(track); };
  }
  async function microphoneEnded(track: MediaStreamTrack): Promise<void> {
    if (micReopening) return;
    micReopening = true;
    const hidden = document.hidden;
    let reopened = false;
    try { reopened = await reopenMicrophone(microphoneConstraints()); } finally { micReopening = false; }
    posthog.capture('microphone_ended', { hidden, reopened });
    if (reopened || voiceTrack !== track) return;
    if (document.hidden) return; // again once shown
    if (hidden) { void microphoneEnded(track); return; } // asked while hidden and shown since: ask again now
    stopMicTest('failed', true);
    closeMicrophone();
    setMicProblem('The microphone stopped.');
    room.declare({ t: 'mute', muted: true });
  }
  const onMicShown = () => { if (!document.hidden && voiceTrack?.readyState === 'ended') void microphoneEnded(voiceTrack); };
  document.addEventListener('visibilitychange', onMicShown);
  const micProblemOf = (e: unknown): string =>
    e instanceof Error && e.name === 'NotAllowedError' ? 'Microphone access was denied.'
    : e instanceof Error && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'No microphone found.'
    : `Could not open the microphone: ${e instanceof Error ? e.message : String(e)}`;
  async function openMicrophone(): Promise<void> {
    if (voiceTrack) return;
    const c = microphoneConstraints();
    localStream = await navigator.mediaDevices.getUserMedia({ audio: c });
    micOpenedWith = JSON.stringify(c);
    voiceTrack = localStream.getAudioTracks()[0] ?? null;
    if (voiceTrack) { voiceTrack.enabled = !muted(); watchMicrophone(voiceTrack); }
    const ctx = callContext();
    // With the microphone live, Chromium and Firefox let the context run without a gesture (research: rejoin without a click).
    if (ctx.state === 'suspended') audioRestart!.startAgain();
    localAnalyser = analyserFor('me', localStream);
    sendVoice();
    void startNoiseRemoval(); // not awaited: the microphone goes out as it is until noise removal runs
    void refreshDevices();
  }

  // ---- noise removal (ticket 26)
  let voice: VoiceProcessor | null = null;
  let voiceReady = false;
  /** Bumped by every start and stop, so a setup that finishes after a newer one gives up. */
  let voiceGeneration = 0;
  /** Once it failed in this tab the browser's own noise suppression stays in charge, until noise removal is picked again. */
  let removalUnavailable = false;
  let lastLevel: VoiceLevel = { voice: 0, open: false };
  const [noiseRemoval, setNoiseRemoval] = createSignal<NoiseRemovalState>('off');
  const [noiseRemovalStop, setNoiseRemovalStop] = createSignal<NoiseRemovalStop | null>(null);
  /** How the worker kept up over the last second of audio (frames path only). */
  let voiceLoad: VoiceLoad | null = null;
  /** A reading arrived since the guard last looked: each one counts once, though ticks and readings both come about once a second. */
  let loadFresh = false;
  const [voiceLevel, setVoiceLevel] = createSignal<VoiceLevel>(lastLevel);
  const onVoiceLevel = (l: VoiceLevel) => { lastLevel = l; setVoiceLevel(l); };

  /** What peers get: the processed voice once noise removal runs and its context plays, the microphone's own track until then. */
  const outgoingVoice = (): MediaStreamTrack | null => (voice && voiceReady && voice.running() ? voice.track : voiceTrack);
  /** My voice as friends get it, a mic test aside: what the test plays back, the guard measures and my ring follows. */
  let sentVoice: MediaStreamTrack | null = null;
  /** What the voice senders carry: `sentVoice`, or silence while a mic test runs. */
  let wiredVoice: MediaStreamTrack | null = null;
  const wireFor = (track: MediaStreamTrack | null): MediaStreamTrack | null => (testing && track ? silence() : track);
  function sendVoice(): Promise<unknown> {
    const track = outgoingVoice();
    if (track !== sentVoice) { sentVoice = track; followMonitor(); }
    const wire = wireFor(track);
    if (wire === wiredVoice) return Promise.resolve();
    wiredVoice = wire;
    return Promise.all([...peers.values()].map((p) => p.tx[SLOT_INDEX.voice]?.sender.replaceTrack(wire).catch((e) => console.warn('replaceTrack voice', e))));
  }
  const showRemoval = () => setNoiseRemoval(voice && voiceReady ? (voice.running() ? 'on' : 'starting') : untrack(noiseRemoval));

  /** Takes the settings explicitly where they were just written. */
  async function startNoiseRemoval(a: AudioSettings = untrack(audioSettings)): Promise<void> {
    if (a.noiseRemoval === 'off' || !localStream || voice) return;
    const generation = ++voiceGeneration;
    const input = localStream;
    const kind = a.noiseRemoval;
    if (!canRemoveNoise()) { removalFailed('unsupported', kind); return; }
    setNoiseRemoval('starting');
    // The context can report its state while it is still being set up, before `v` is assigned.
    let v: VoiceProcessor | null = null;
    const onRunning = () => { if (v && voice === v) { sendVoice(); showRemoval(); } };
    try {
      v = await createVoiceProcessor(input, kind, a.voiceThreshold, { level: onVoiceLevel, running: onRunning, load: (l) => { voiceLoad = { pct: l.pct, droppedMs: l.droppedMs, ...loadOverride }; loadFresh = true; } });
      if (generation !== voiceGeneration) { v.close(); return; }
      voice = v;
      if (localStream && localStream !== input) v.setInput(localStream); // the microphone was opened again meanwhile
      guard = createVoiceGuard(v.path);
      v.track.enabled = micLive();
      await v.ready;
      if (generation !== voiceGeneration) return;
      voiceReady = true;
      sendVoice();
      showRemoval();
    } catch (e) {
      if (generation === voiceGeneration) removalFailed(e instanceof Error ? e.message : String(e), kind);
    }
  }
  function dropVoice(): void {
    voiceGeneration++;
    voiceReady = false;
    const v = voice;
    voice = null;
    sendVoice(); // back to the microphone before the processed track goes away
    v?.close();
    voiceLoad = null;
    guard.reset();
    onVoiceLevel({ voice: 0, open: false });
  }
  function stopNoiseRemoval(): void {
    dropVoice();
    setNoiseRemoval('off');
  }
  /** `kind`: the noise removal that failed, Full or Light (ticket 104: stops are compared per kind). */
  function removalFailed(reason: string, kind: NoiseRemovalKind, props: Record<string, unknown> = {}): void {
    dropVoice();
    removalUnavailable = true;
    setNoiseRemoval('unavailable');
    posthog.capture('noise_removal_unavailable', { reason, mode: kind, ...props });
    // It was off for noise removal: the browser's own noise suppression takes over again.
    queueMicSync();
  }
  // ---- mic test (ticket 40)
  const [micTest, setMicTestSignal] = createSignal<MicTest | null>(null);
  /** Plain mirror of `micTest`, read on the way to the senders. */
  let testing: MicTest | null = null;
  const setTesting = (t: MicTest | null) => {
    const live = testing === 'live' || t === 'live';
    testing = t;
    setMicTestSignal(t);
    if (live) queueMicSync(); // echo cancellation off while I hear myself, back after
  };
  /** My microphone's tracks run while unmuted, and during a mic test even when muted: the test plays what friends would get. */
  const micLive = (): boolean => !untrack(muted) || testing !== null;
  /** Plays my live voice or the recording, on the chosen speaker. */
  const testOut = new Audio();
  /** The last recording, for Play until the call ends. */
  let clip: string | null = null;
  const [hasClip, setHasClip] = createSignal(false);
  let recorder: MediaRecorder | null = null;
  let recordTimer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped whenever what plays or records stops, so a play() refused for that reason ends nothing newer. */
  let testMedia = 0;
  let testStarted = 0, testChanges = 0, testRecordings = 0, testUsedLive = false;
  /** Disabled, so friends get what a muted microphone sends. */
  let silent: MediaStreamTrack | null = null;
  function silence(): MediaStreamTrack {
    if (!silent) { silent = audioCtx!.createMediaStreamDestination().stream.getAudioTracks()[0]!; silent.enabled = false; }
    return silent;
  }
  /** `sentVoice` copied into the call's context, so what plays and what records follow it when it changes mid-test. */
  let monitor: { source: MediaStreamAudioSourceNode | null; track: MediaStreamTrack | null; dest: MediaStreamAudioDestinationNode; analyser: AnalyserNode } | null = null;
  function monitorStream(): MediaStream {
    if (!monitor) {
      monitor = { source: null, track: null, dest: audioCtx!.createMediaStreamDestination(), analyser: audioCtx!.createAnalyser() };
      monitor.analyser.fftSize = 32768; // the dev hook's level: most of a second, so a short beep from a fake microphone is not missed
      followMonitor();
    }
    return monitor.dest.stream;
  }
  function followMonitor(): void {
    if (!monitor) return;
    monitor.source?.disconnect();
    monitor.track = sentVoice;
    monitor.source = sentVoice ? audioCtx!.createMediaStreamSource(new MediaStream([sentVoice])) : null;
    monitor.source?.connect(monitor.dest);
    monitor.source?.connect(monitor.analyser);
  }
  function stopTestMedia(): void {
    testMedia++;
    clearTimeout(recordTimer);
    const r = recorder;
    recorder = null; // a recording stopped here is dropped, see its onstop
    if (r && r.state !== 'inactive') r.stop();
    testOut.onended = null;
    testOut.pause();
    testOut.srcObject = null;
    testOut.removeAttribute('src');
    monitor?.source?.disconnect();
    monitor?.dest.stream.getTracks().forEach((t) => t.stop());
    monitor = null;
  }
  const canTest = (): boolean => joined && !!voiceTrack && !!audioCtx;
  /** Takes me out of the call for the test: friends get silence and see me muted, I hear nobody. One thing plays or records at a time. */
  function cutCall(phase: MicTest): void {
    stopTestMedia();
    if (testing) { setTesting(phase); return; }
    testStarted = Date.now(); testChanges = 0; testRecordings = 0; testUsedLive = false;
    setTesting(phase);
    if (voiceTrack) voiceTrack.enabled = true;
    if (voice) { voice.track.enabled = true; voice.resume(); }
    void sendVoice();
    for (const p of peers.values()) applyGain(p);
    if (!untrack(muted)) room.declare({ t: 'mute', muted: true });
    if (audioCtx?.state === 'suspended') audioRestart?.startAgain();
  }
  function playTest(src: { stream: MediaStream } | { url: string }): void {
    if ('stream' in src) testOut.srcObject = src.stream; else testOut.src = src.url;
    void applySink(testOut);
    const media = testMedia;
    testOut.play().catch(() => { if (media === testMedia) stopMicTest('failed'); });
  }
  /** Hear my voice as friends would get it, live, while the settings change. */
  function hearYourself(): void {
    if (!canTest()) return;
    cutCall('live');
    testUsedLive = true;
    playTest({ stream: monitorStream() });
  }
  /** Record MIC_TEST_RECORD_MS of my voice as friends would get it, then play it back. */
  function recordMicTest(): void {
    if (!canTest() || typeof MediaRecorder === 'undefined') return;
    cutCall('recording');
    testRecordings++;
    const r = new MediaRecorder(monitorStream());
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      if (recorder !== r) return; // cancelled
      recorder = null;
      if (clip) URL.revokeObjectURL(clip);
      clip = URL.createObjectURL(new Blob(chunks, { type: r.mimeType }));
      setHasClip(true);
      playMicTest();
    };
    recorder = r;
    r.start();
    recordTimer = setTimeout(() => r.stop(), MIC_TEST_RECORD_MS);
  }
  /** Play the last recording; the test ends when it has played. */
  function playMicTest(): void {
    if (!joined || !clip) return;
    cutCall('playing');
    testOut.onended = () => stopMicTest('played');
    playTest({ url: clip });
  }
  /** Ends a test and puts the call back as it was; `mutedAfter` is the state Mute or Unmute is about to set, so friends see no flicker. */
  function stopMicTest(end: MicTestEnd = 'stop', mutedAfter = untrack(muted)): void {
    if (!testing) return;
    stopTestMedia();
    setTesting(null);
    if (voiceTrack) voiceTrack.enabled = !mutedAfter;
    if (voice) voice.track.enabled = !mutedAfter;
    void sendVoice();
    for (const p of peers.values()) applyGain(p);
    if (joined && !mutedAfter) room.declare({ t: 'mute', muted: false });
    posthog.capture('mic_test', {
      end, seconds: Math.round((Date.now() - testStarted) / 1000), live: testUsedLive, recordings: testRecordings, changes: testChanges, noise_removal: untrack(noiseRemoval),
    });
  }
  /** A phone put away mid-test would leave me silent and deaf in the call. */
  const onTestHidden = () => { if (document.hidden) stopMicTest('hidden'); };
  document.addEventListener('visibilitychange', onTestHidden);

  // ---- the sent voice against the clock (ticket 37)
  /** Audio the track has handed on so far, ms, where the browser counts it (Chromium's MediaStreamTrack stats). */
  const deliveredMs = (t: MediaStreamTrack | null): number | null => {
    const v = (t as (MediaStreamTrack & { stats?: { deliveredFramesDuration?: number } }) | null)?.stats?.deliveredFramesDuration;
    return typeof v === 'number' ? v : null;
  };
  type LatencyStats = { averageLatency?: number; resetLatency?: () => void };
  /** The microphone's own delay, from capture to the page, averaged since the last call, ms (Chromium's MediaStreamTrack stats). */
  let micMeasured: MediaStreamTrack | null = null;
  const micLatencyMs = (): number | null => {
    const st = (voiceTrack as (MediaStreamTrack & { stats?: LatencyStats }) | null)?.stats;
    const v = st?.averageLatency;
    try { st?.resetLatency?.(); } catch { /* unsupported */ }
    // Another microphone since the last call (switched under the same processed voice): its average is not this window's.
    const same = micMeasured === voiceTrack;
    micMeasured = voiceTrack;
    return same && typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  };
  let guard = createVoiceGuard('context');
  /** The e2e suite's stand-ins for a device whose voice runs off real time, and for a worker that cannot keep up (hook only). */
  let clockSkew = 1;
  let loadOverride: Partial<VoiceLoad> = {};
  /** The start of the current `voice_send` window, and the track it measures. */
  let sendMark: (ClockSample & { track: MediaStreamTrack }) | null = null;
  let sendLoads: VoiceLoad[] = [];
  /**
   * Once a second while in a call with a friend: the processed voice goes to the guard, which stops noise removal when
   * it runs off real time or the device cannot keep up; every 30 s `voice_send` says how the voice I send keeps time.
   */
  function clockTick(): void {
    const track = sentVoice;
    const audioMs = deliveredMs(track);
    // Muted, a track delivers nothing: neither the guard nor `voice_send` measures that time.
    if (!joined || !track || audioMs === null || peers.size === 0 || !micLive()) { guard.reset(); sendMark = null; return; }
    const fresh = loadFresh;
    loadFresh = false;
    const now: ClockSample = { at: Date.now(), audioMs: audioMs * clockSkew, loadPct: voiceLoad?.pct, droppedMs: voiceLoad?.droppedMs };
    const processed = !!voice && track === voice.track;
    if (processed) {
      // The worklet path is judged by the clock, every tick; the worker path by the worker's readings, each one once.
      const fault = voice!.path === 'context' || fresh ? guard.feed(now) : null;
      if (fault) {
        removalFailed(fault.reason, voice!.kind, { path: voice!.path, rate_pct: fault.ratePct, load_pct: fault.loadPct, dropped_ms: fault.droppedMs, mic_rate: voiceTrack?.getSettings().sampleRate ?? null });
        setNoiseRemovalStop(fault.reason);
        return;
      }
      if (voiceLoad !== null && fresh) sendLoads.push(voiceLoad);
    } else guard.reset();
    if (!sendMark || sendMark.track !== track) { sendMark = { ...now, track }; sendLoads = []; micLatencyMs(); return; }
    if (now.at - sendMark.at < VOICE_SEND_EVERY_MS) return;
    posthog.capture('voice_send', {
      rate_pct: sendRatePct(sendMark, now), seconds: Math.round((now.at - sendMark.at) / 1000),
      noise_removal: untrack(noiseRemoval), mode: processed ? voice!.kind : untrack(audioSettings).noiseRemoval, path: processed ? voice!.path : null,
      load_pct: sendLoads.length ? Math.round((sendLoads.reduce((a, l) => a + l.pct, 0) / sendLoads.length) * 10) / 10 : null,
      load_max_pct: sendLoads.length ? Math.max(...sendLoads.map((l) => l.pct)) : null,
      dropped_ms: sendLoads.length ? sendLoads.reduce((a, l) => a + l.droppedMs, 0) : null,
      mic_rate: voiceTrack?.getSettings().sampleRate ?? null, peers: peers.size, mic_ms: micLatencyMs(),
    });
    sendMark = { ...now, track };
    sendLoads = [];
  }
  const clockTimer = setInterval(clockTick, 1000);

  async function refreshDevices(): Promise<void> {
    try {
      // Chrome lists pseudo-devices "default" (and "communications" on Windows) that mirror a real entry;
      // the panel's own "Default" option already means the browser default, so drop them.
      const real = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications');
      setDevices({ microphones: real.filter((d) => d.kind === 'audioinput'), speakers: real.filter((d) => d.kind === 'audiooutput') });
    } catch { /* enumeration unavailable */ }
  }
  const onDeviceChange = () => {
    void refreshDevices();
    // A chosen speaker plugged in again: the context, unlike an element, outlives the call and would stay on the default.
    if (mixing && untrack(audioSettings).speakerId) {
      void applyContextSink();
      if (voiceElements) for (const p of peers.values()) void applySink(p.keepAlive);
    }
  };
  navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);

  async function applySink(el: HTMLMediaElement): Promise<void> {
    const id = untrack(audioSettings).speakerId; // a snapshot: sinks are re-applied explicitly when the setting changes
    if (!canPickSpeaker) return;
    try { await (el as HTMLMediaElement & { setSinkId(id: string): Promise<void> }).setSinkId(id); } catch { /* device gone: browser default */ }
  }
  /**
   * The chosen speaker for the call's context, where it plays the call ('' is the browser's default). One at a time, each
   * taking the setting as it is when its turn comes: the context's sinkId changes only once a change has landed, so a
   * comparison with it, or a change overtaking one under way, could leave the call on a speaker since changed back.
   */
  let contextSinkChain: Promise<void> = Promise.resolve();
  function applyContextSink(): Promise<void> {
    contextSinkChain = contextSinkChain.then(async () => {
      const ctx = audioCtx as (AudioContext & { setSinkId(id: string): Promise<void> }) | null;
      if (!contextPlays || !ctx || ctx.state === 'closed') return;
      try { await ctx.setSinkId(untrack(audioSettings).speakerId); } catch { /* device gone: browser default */ }
    });
    return contextSinkChain;
  }
  /** The speaker the call's sound goes to, '' for the browser's default. */
  const callSink = (): string => {
    const sink = contextPlays ? (audioCtx as (AudioContext & { sinkId?: unknown }) | null)?.sinkId : (output as HTMLAudioElement & { sinkId?: string }).sinkId;
    return typeof sink === 'string' ? sink : '';
  };
  /** Firefox exposes output devices through a picker rather than enumeration. Chrome lists them instead. */
  const canPickSpeakerDialog = typeof navigator !== 'undefined' && typeof (navigator.mediaDevices as MediaDevices & { selectAudioOutput?: unknown })?.selectAudioOutput === 'function';
  async function pickSpeaker(): Promise<void> {
    const md = navigator.mediaDevices as MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> };
    if (!md.selectAudioOutput) return;
    try {
      const device = await md.selectAudioOutput();
      await changeAudio({ speakerId: device.deviceId });
      void refreshDevices();
    } catch { /* dismissed */ }
  }

  /**
   * A friend's voice waits at least LOW_VOICE_BUFFER_MS while either of us asks for low bandwidth voice (ticket 28), and
   * at least what the buffer that follows the line asks for (ticket 34); the larger of the two.
   */
  function applyVoiceBuffer(peer: Peer): void {
    const receiver = peer.pc.getTransceivers()[SLOT_INDEX.voice]?.receiver;
    if (!receiver) return;
    const ms = Math.max(lowVoiceOn || peer.asksLowVoice ? LOW_VOICE_BUFFER_MS : 0, bufferMs(peer.buffer) ?? 0) || null;
    const r = receiver as RTCRtpReceiver & { jitterBufferTarget?: number | null };
    try { if (r.jitterBufferTarget !== ms) r.jitterBufferTarget = ms; } catch { /* unsupported */ }
  }

  function applyJitterTarget(receiver: RTCRtpReceiver): void {
    const ms = untrack(viewerSettings).jitterBufferTargetMs; // a snapshot: receivers are re-applied explicitly on change
    try { (receiver as RTCRtpReceiver & { jitterBufferTarget: number | null }).jitterBufferTarget = ms > 0 ? ms : null; } catch { /* unsupported */ }
  }

  /**
   * Change audio settings live: processing via constraints, a new microphone via re-capture and
   * replaceTrack, speaker via setSinkId. A microphone switch is persisted only once it succeeded;
   * switches are serialised so a slow one cannot stop a newer track.
   */
  let audioChain: Promise<void> = Promise.resolve();
  function changeAudio(change: Partial<AudioSettings>): Promise<void> {
    // The master volume takes effect at once: every step of a drag would otherwise wait for the changes queued before it.
    if (change.masterVolume !== undefined && change.masterVolume !== masterVolume) {
      masterVolume = change.masterVolume;
      storeAudioSettings({ ...untrack(audioSettings), masterVolume });
      for (const p of peers.values()) applyGain(p);
    }
    const { masterVolume: _, ...rest } = change;
    if (Object.keys(rest).length === 0) return audioChain;
    audioChain = audioChain.then(() => changeAudioNow(change)).catch((e) => console.warn('audio settings', e));
    return audioChain;
  }
  /** For what changes the microphone's constraints outside the settings: noise removal giving up, the live mic test. */
  function queueMicSync(): void {
    audioChain = audioChain.then(() => syncMicrophone()).catch((e) => console.warn('microphone sync', e));
  }
  async function changeAudioNow(change: Partial<AudioSettings>): Promise<void> {
    const prev = audioSettings();
    const next = { ...prev, ...change, masterVolume }; // never an older master volume than changeAudio set
    if (testing) testChanges++;
    if (voiceTrack && next.microphoneId !== prev.microphoneId) {
      storeAudioSettings(next); // the id is selected now; rolled back if the capture fails: the old microphone stays live and selected
      if (!(await reopenMicrophone(microphoneConstraints(next)))) { storeAudioSettings({ ...prev, masterVolume }); return; }
    } else {
      storeAudioSettings(next);
      if (next.noiseRemoval !== prev.noiseRemoval) {
        removalUnavailable = false; // a pick tries again, after a stop too
        setNoiseRemovalStop(null);
        // Another kind starts afresh: the microphone goes out as it is for the moment it takes.
        if (next.noiseRemoval !== 'off') { dropVoice(); void startNoiseRemoval(next); } else stopNoiseRemoval();
      }
      if (next.voiceThreshold !== prev.voiceThreshold) voice?.setThreshold(next.voiceThreshold);
      // Echo cancellation, noise suppression and automatic gain, live. Reopens only if the constraints differ from those
      // the microphone was opened with, so any other setting passes straight through.
      await syncMicrophone(next);

    }
    if (next.speakerId !== prev.speakerId) {
      void applyContextSink();
      void applySink(output);
      void applySink(testOut);
      if (voiceElements) for (const p of peers.values()) void applySink(p.keepAlive);
    }
    if (next.lowBandwidthVoice !== lowVoiceOn) {
      lowVoiceOn = next.lowBandwidthVoice;
      posthog.capture('low_bandwidth_voice_toggled', { on: lowVoiceOn, peers: peers.size });
      for (const p of peers.values()) { applyVoiceBuffer(p); renegotiateVoice(p); }
    }
    if (next.voiceRepair !== voiceRepair) {
      voiceRepair = next.voiceRepair;
      posthog.capture('voice_repair_changed', { mode: voiceRepair, peers: peers.size });
      for (const p of peers.values()) renegotiateVoice(p);
    }
  }

  /**
   * What a participant's gain nodes are set to: the master volume times their own local volume, for the share also
   * times its share volume; nothing during a mic test.
   */
  const effectiveGain = (peer: Peer, kind: 'voice' | 'share'): number =>
    gainFor(kind, { master: masterVolume, volume: peer.view.volume, shareVolume: peer.view.shareVolume, micTest: testing !== null });
  function applyGain(peer: Peer): void {
    if (peer.voiceGain) peer.voiceGain.gain.value = effectiveGain(peer, 'voice');
    if (peer.voiceGain && voiceElements) peer.keepAlive.volume = Math.min(1, peer.voiceGain.gain.value);
    if (peer.shareGain) peer.shareGain.gain.value = effectiveGain(peer, 'share');
  }

  /** Change share settings live: track constraints and content hint on the capture, encodings per Viewer. */
  function setShareSettings(next: ShareSettings): void {
    storeShareSettings(next);
    if (shareVideo) {
      shareVideo.applyConstraints(trackConstraints(next)).catch((e) => console.warn('applyConstraints share', e));
      shareVideo.contentHint = contentHint(next);
    }
    reapplyShareEncodings();
  }
  const changeShare = (change: Partial<ShareSettings>) => setShareSettings(withChange(shareSettings(), change));

  /** Set how loud one participant is for me: their voice, not their share, nothing sent anywhere (ticket 08). */
  function setVolume(key: string, value: number): void {
    const v = clampVolume(value);
    const peer = peers.get(key);
    if (peer) {
      setView(peer, { volume: v });
      applyGain(peer);
    }
    const next = { ...untrack(volumes) };
    if (v === 1) delete next[key]; else next[key] = v;
    storeVolumes(next);
  }

  /** Set how loud one participant's share sound is for me, leaving their voice as it is (report of Oct 3). */
  function setShareVolume(key: string, value: number): void {
    const v = clampVolume(value);
    const peer = peers.get(key);
    if (peer) {
      setView(peer, { shareVolume: v });
      applyGain(peer);
    }
    const next = { ...untrack(shareVolumes) };
    if (v === 1) delete next[key]; else next[key] = v;
    storeShareVolumes(next);
  }

  function setViewerSettings(next: ViewerSettings): void {
    storeViewerSettings(next);
    for (const p of peers.values()) for (const slot of [SLOT_INDEX.shareVideo, SLOT_INDEX.shareAudio]) { const r = p.tx[slot]?.receiver; if (r) applyJitterTarget(r); }
  }
  function analyserFor(key: string, stream: MediaStream): AnalyserNode {
    const ctx = audioCtx!;
    sources.get(key)?.disconnect();
    const src = ctx.createMediaStreamSource(stream);
    sources.set(key, src);
    const an = ctx.createAnalyser();
    an.fftSize = SPEAK_WINDOW;
    src.connect(an);
    return an;
  }
  const levelOf = (an: AnalyserNode): number => {
    const buf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    return Math.sqrt(sum / buf.length);
  };
  const lastLoud = new Map<string, number>();
  const speakingTimer = setInterval(() => {
    if (!audioCtx) return;
    const now = Date.now();
    const loud = (key: string, an: AnalyserNode | null | undefined, gate: boolean) => {
      if (an && gate && levelOf(an) > SPEAK_THRESHOLD) lastLoud.set(key, now);
      return now - (lastLoud.get(key) ?? 0) < SPEAK_HOLD_MS;
    };
    // While the processed voice goes out, my ring shows what friends hear: the gate being open. A mic test, nothing.
    const heard = !muted() && testing === null;
    setSpeakingSelf(voice && sentVoice === voice.track ? heard && lastLevel.open : loud('me', localAnalyser, heard));
    let changed = false;
    for (const p of peers.values()) {
      const s = loud(p.key, p.analyser, true);
      if (s !== p.view.speaking) { p.view.speaking = s; changed = true; }
    }
    if (changed) publish();
  }, 100);

  /**
   * Every friend's voice and share sound, each through its own gain, mixed into one output (reports of 2026-11-26). Chrome
   * gives each element playing a mixed stream an audio output of its own (TrackAudioRenderer): with an element per voice and
   * per share sound, a call of six asked a phone for ten, and the phone's output for the friend who joined last failed,
   * silent while its element said it played. The call's context plays the mix where it can (`contextPlays`); elsewhere one
   * element, sink-selectable, plays it. Either is one output however many friends are in the call.
   */
  const output = new Audio();
  output.autoplay = true;
  /** The mix: to the context's own output where it plays the call, otherwise into `mix`, which `output` plays. */
  let bus: GainNode | null = null;
  let mix: MediaStreamAudioDestinationNode | null = null;
  /** Whether a friend's sound has reached the mix in this call. */
  let mixing = false;
  /** Where the call's sound was when last looked at (`output` in its stream, or the context's clock), and when that last moved on (playbackTimer). */
  let outputTime = 0;
  let outputMovedAt = 0;
  /** How often `output` was found stopped or failed and played again in this call (playbackTimer). */
  let outputRestarts = 0;
  /** Listens to the mix for the `loudestOutput` dev hook, once asked. */
  let outputMeter: { mix: number; elements: number; timer: ReturnType<typeof setInterval> } | null = null;
  /** The error code it last failed with in this call, kept after the element's own is cleared by playing it again. */
  let outputLastError: number | null = null;
  /** Where a friend's sound goes: the mix, which plays from the first friend of a call on. */
  function mixIn(ctx: AudioContext): GainNode {
    if (!bus) {
      bus = ctx.createGain();
      if (contextPlays) bus.connect(ctx.destination); else bus.connect((mix = ctx.createMediaStreamDestination()));
    }
    // The speaker again at every call's first friend, as the element gets it: one missing at the last call may be back.
    if (!mixing && contextPlays) void applyContextSink();
    mixing = true;
    if (mix && output.srcObject !== mix.stream) {
      output.srcObject = mix.stream;
      void applySink(output);
      output.play().catch(refused); // the join click, or on a Rejoin the live microphone, normally suffices
    }
    return bus;
  }
  /** Ends the call's playback at a Leave: the next call's first friend starts it again. */
  function stopOutput(): void {
    mixing = false;
    output.pause();
    output.srcObject = null;
    outputTime = 0;
    outputMovedAt = 0;
    outputRestarts = 0;
    outputLastError = null;
  }

  /**
   * The element that plays the call, found stopped while the call plays (reports of 2026-11-22: a friend on Android saw
   * another's ring light up and heard nothing, until several reloads; the ring measures the voice as it arrives, so it got
   * that far), or with its sound output failed (error 3 while it "plays", reports of 2026-11-26), is played again: a failed
   * output is opened anew by giving the element its stream again. Each time is counted for the report and, the first few,
   * sent as `voice_playback_restarted`. Not while the browser holds the sound back for a click: that has its own button.
   * Also follows how far the element has played, for the report's `stillMs`. Where the context plays the call, there is
   * no element: its clock is followed instead, and a failed audio device is restartOnFailure's.
   */
  const playbackTimer = setInterval(() => {
    if (!joined || untrack(audioBlocked)) return;
    const now = Date.now();
    if (contextPlays) {
      if (bus && audioCtx && (audioCtx.currentTime !== outputTime || !outputMovedAt)) { outputTime = audioCtx.currentTime; outputMovedAt = now; }
      // A friend's voice element, found stopped or failed, is played again as `output` is below.
      if (voiceElements) {
        for (const p of peers.values()) {
          const el = p.keepAlive, stream = el.srcObject, error = el.error?.code ?? null;
          if (!p.ownOutput || !stream || (!el.paused && !el.ended && error === null)) continue;
          if (++p.voiceRestarts <= PLAYBACK_RESTARTS_REPORTED) posthog.capture('voice_playback_restarted', { restarts: p.voiceRestarts, ended: el.ended, ready_state: el.readyState, error, peers: peers.size, visible: document.visibilityState === 'visible', element: 'voice' });
          if (error !== null) { p.voiceLastError = error; el.srcObject = null; el.srcObject = stream; }
          el.play().catch(refused);
        }
      }
      return;
    }
    if (!mix || output.srcObject !== mix.stream) return;
    if (output.currentTime !== outputTime || !outputMovedAt) { outputTime = output.currentTime; outputMovedAt = now; }
    const error = output.error?.code ?? null;
    if (!output.paused && !output.ended && error === null) return;
    if (++outputRestarts <= PLAYBACK_RESTARTS_REPORTED) posthog.capture('voice_playback_restarted', { restarts: outputRestarts, ended: output.ended, ready_state: output.readyState, error, peers: peers.size, visible: document.visibilityState === 'visible' });
    if (error !== null) { outputLastError = error; output.srcObject = null; output.srcObject = mix.stream; }
    output.play().catch(refused);
  }, PLAYBACK_CHECK_MS);

  // ---- peers
  function createPeer(key: string, name: string, initiator: boolean): Peer {
    // After a stalled attempt the rebuild goes relay-only (ticket 22): ICE had found a direct path that never carried
    // encryption, so the retry avoids it. My relay candidates suffice; every pair then passes through the TURN server.
    const relayOnly = transportPolicyFor(countsOf(key).stalled, hasTurn()) === 'relay';
    const pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: relayOnly ? 'relay' : 'all' });
    const keepAlive = new Audio();
    keepAlive.autoplay = true;
    keepAlive.muted = true;
    if (voiceElements) void applySink(keepAlive);
    const { closed, close: markClosed } = closeLatch();
    const peer: Peer = {
      key, name, pc, closed, markClosed, polite: isPolite(myKey, key), tx: [], makingOffer: false, ignoreOffer: false, srdAnswerPending: false, joinSeq: untrack(room.people).find((p) => p.publicKey === key && p.role === 'participant')?.joinSeq ?? null,
      returns: 0, id: crypto.randomUUID().replaceAll('-', ''), remoteId: null, offerN: 0, answerN: undefined, offerSent: null, keepAlive, voiceRestarts: 0, voiceLastError: null, audioNodes: [], relayOnly, generation: ++generation, link: newLink(initiator, countsOf(key)), timers: {}, iceRestarts: 0, iceIssuedAt,
      view: { publicKey: key, name, conn: 'connecting', speaking: false, serverLost: false, audioBytesIn: 0, watching: false, shareLive: false, shareKbps: 0, shareFormat: null, volume: untrack(volumes)[key] ?? 1, shareVolume: untrack(shareVolumes)[key] ?? 1, shareSound: false, rttMs: null },
      viewsMyShare: earlyViewers.has(key), shareActive: false, viewerScale: earlyViewers.get(key) ?? 1, asksLowVoice: false, sendsRed: false, sendsFec: true, voiceLast: null, voiceReported: null, voiceSamples: 0, buffer: INITIAL_BUFFER, lastWindow: null, remoteShare: new MediaStream(), videoBytesIn: 0, shareSoundBytesIn: 0, shareSoundReadAt: 0, watchedAt: 0, shareSoundChecks: 0, videoBytesAt: 0, framesDecoded: null, framesGrewAt: null, holdOpening: false, videoBytesOut: 0, outKbps: 0, outFormat: null, encodingChain: Promise.resolve(),
      outgoingCandidates: [],
    };
    earlyViewers.delete(key);
    setShareStreams((m) => new Map(m).set(key, peer.remoteShare));
    if (initiator) {
      // Only the offering side pre-adds transceivers (ADR 0001, spike finding).
      peer.tx = [pc.addTransceiver('audio', { direction: 'sendrecv' }), pc.addTransceiver('video', { direction: 'sendrecv' }), pc.addTransceiver('audio', { direction: 'sendrecv' })];
      attachLocalTracks(peer);
    }
    pc.onnegotiationneeded = () => void offer(peer);
    pc.onicecandidate = ({ candidate }) => {
      peer.outgoingCandidates.push(candidate ? candidate.toJSON() : null);
      peer.candidateTimer ??= setTimeout(() => flushCandidates(peer), CANDIDATE_BATCH_MS);
    };
    pc.oniceconnectionstatechange = () => {
      // A path that falters may be the network changing under the server socket too (a router's reconnect, ticket 78):
      // asked now rather than at the restart, a dead socket is given up seconds sooner, the texts written into it with it.
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') room.probe();
      recover(peer, { on: 'ice', ice: pc.iceConnectionState, connection: pc.connectionState });
    };
    pc.onconnectionstatechange = () => recover(peer, { on: 'connection', ice: pc.iceConnectionState, connection: pc.connectionState });
    pc.ontrack = ({ track, transceiver }) => {
      // Fires inside setRemoteDescription, before the answerer has recorded its transceivers,
      // so identify the slot by position in the connection's transceiver list, not via peer.tx.
      const slot = pc.getTransceivers().indexOf(transceiver);
      if (track.kind === 'audio' && slot === SLOT_INDEX.voice) {
        wireRemoteAudio(peer, 'voice', new MediaStream([track]));
        applyVoiceBuffer(peer);
      } else if (slot === SLOT_INDEX.shareVideo || slot === SLOT_INDEX.shareAudio) {
        // Share tracks exist from join time, muted and empty until the sharer sends. "Live" follows the
        // unmute/mute events, which is how a viewer knows frames are actually arriving (spec §6.5), or arriving
        // video where no unmute fires (refreshStats).
        peer.remoteShare.addTrack(track);
        applyJitterTarget(transceiver.receiver);
        if (slot === SLOT_INDEX.shareVideo) {
          track.onunmute = () => setView(peer, { shareLive: true });
          track.onmute = () => setView(peer, { shareLive: false, shareKbps: 0, shareFormat: null, shareSound: false });
        } else {
          // The tile's video element is muted (autoplay), so share audio plays with the voices, gain-adjusted.
          wireRemoteAudio(peer, 'share', new MediaStream([track]));
        }
      }
    };
    peers.set(key, peer);
    recover(peer, { on: 'built' });
    // A rebuilt connection lost the sharer's subscription; re-assert mine before the first publish, so a tile that
    // was live never reads "closed" in between, which would end its fullscreen (spec §6.5, §8.1).
    if (watchIntent.has(key) && sendSubscribe(key, true)) peer.view.watching = true;
    publish();
    return peer;
  }

  /** How loud a friend's voice plays: its element's volume where that plays it, otherwise its gain into the mix. */
  const heardGain = (p: Peer): number | null => (p.ownOutput ? p.keepAlive.volume : p.voiceGain?.gain.value ?? null);

  /**
   * Remote audio path (ticket 08): raw track -> gain (master times the participant's voice or share volume, local only) -> the
   * call's mix, which the context plays on the chosen speaker, or one normal audio element where only an element's speaker
   * can be chosen (`mixIn`). The raw voice track also stays attached to an element, which Chrome requires before it feeds
   * remote audio into WebAudio at all; those cost no output of their own, Chrome plays every remote track through one
   * (WebRtcAudioRenderer). Where voices play from elements (`voiceElements`) that element plays the voice, at the gain as
   * its volume, and the gain goes nowhere.
   */
  function wireRemoteAudio(peer: Peer, kind: 'voice' | 'share', stream: MediaStream): void {
    const ctx = callContext();
    if (kind === 'voice') { peer.keepAlive.srcObject = stream; peer.keepAlive.play().catch(refused); }
    const source = ctx.createMediaStreamSource(stream);
    const gain = ctx.createGain();
    gain.gain.value = effectiveGain(peer, kind);
    source.connect(gain);
    if (kind === 'share') gain.connect(mixIn(ctx));
    peer.audioNodes.push(source, gain);
    if (kind === 'voice') {
      peer.voiceGain = gain;
      peer.ownOutput = voiceElements;
      if (voiceElements) { peer.keepAlive.volume = Math.min(1, gain.gain.value); peer.keepAlive.muted = false; }
      else gain.connect(mixIn(ctx));
      const an = ctx.createAnalyser();
      an.fftSize = SPEAK_WINDOW;
      source.connect(an); // speaking detection measures the friend's real level, before your local gain
      peer.analyser = an;
      peer.audioNodes.push(an);
    } else {
      peer.shareGain = gain;
    }
  }

  const refused = (e: unknown) => { if (e instanceof Error && e.name === 'NotAllowedError') setAudioBlocked(true); };
  /** The click behind "Click to hear the call": replay every remote element and resume the context inside the gesture. */
  function unblockAudio(): void {
    setAudioBlocked(false);
    audioRestart?.startAgain();
    voice?.resume();
    for (const el of [output, ...[...peers.values()].map((p) => p.keepAlive)]) if (el.srcObject) el.play().catch(refused);
  }

  function attachLocalTracks(peer: Peer): void {
    const voiceSender = peer.tx[SLOT_INDEX.voice]?.sender;
    const voiceOut = wireFor(outgoingVoice());
    if (voiceSender && voiceOut) voiceSender.replaceTrack(voiceOut).catch((e) => console.warn('replaceTrack voice', e));
    if (shareVideo) {
      // A share flows to nobody until they subscribe: deactivate both share senders as soon as the
      // answer has produced encodings. Both replaceTrack calls settle before the encoding is applied.
      const video = peer.tx[SLOT_INDEX.shareVideo]?.sender.replaceTrack(shareVideo);
      const audio = shareAudio ? peer.tx[SLOT_INDEX.shareAudio]?.sender.replaceTrack(shareAudio) : undefined;
      Promise.all([video, audio]).then(() => applyShareEncoding(peer)).catch((e) => console.warn('replaceTrack share', e));
    }
  }

  /**
   * Sender-side toggle for one Viewer: active follows their subscription, bitrate follows the budget rule
   * (spec §6.4). Retries every 100 ms until the answer has produced encodings, for as long as the share
   * and the connection live (ADR 0001: deactivation must wait for the answer, never give up).
   */
  function applyShareEncoding(peer: Peer, staleRetries = 0): Promise<void> {
    peer.encodingChain = peer.encodingChain.then(() => applyShareEncodingNow(peer, staleRetries)).catch((e) => console.warn('setParameters share', e));
    return peer.encodingChain;
  }
  /** How often parameters changed underneath a setParameters are read again before giving up with a warning. */
  const STALE_PARAMETER_RETRIES = 5;
  /**
   * A Viewer my share goes to: subscribed, and not over the relay while it is saved for voice (client/relay.ts). One whose
   * connection goes through it stays subscribed and gets the share again once it no longer does, or the month is over.
   * A relay-only connection (ticket 22) goes through it from the start, before the stats say so.
   */
  const sendsShareTo = (p: Peer): boolean => p.viewsMyShare && !((p.view.conn === 'relayed' || p.relayOnly) && untrack(relaySaving));
  async function applyShareEncodingNow(peer: Peer, staleRetries: number): Promise<void> {
    if (!shareVideo || peer.pc.connectionState === 'closed') return;
    const viewers = [...peers.values()].filter(sendsShareTo).length;
    const enc = shareEncoding(shareSettings(), viewers, peer.viewerScale);
    peer.shareActive = sendsShareTo(peer);
    for (const slot of [SLOT_INDEX.shareVideo, SLOT_INDEX.shareAudio]) {
      const sender = peer.tx[slot]?.sender;
      if (!sender?.track) continue;
      const params = sender.getParameters();
      if (!params.encodings?.length) {
        setTimeout(() => void applyShareEncoding(peer), 100);
        return;
      }
      params.encodings[0]!.active = peer.shareActive;
      if (slot === SLOT_INDEX.shareVideo) {
        Object.assign(params.encodings[0]!, { maxBitrate: enc.maxBitrate, maxFramerate: enc.maxFramerate, scaleResolutionDownBy: enc.scaleResolutionDownBy });
        (params as RTCRtpSendParameters & { degradationPreference?: string }).degradationPreference = enc.degradationPreference;
      }
      try {
        await sender.setParameters(params);
      } catch (e) {
        // A negotiation changed the sender between getParameters and setParameters (seen when a participant rejoins
        // mid-share, found by the e2e suite): read the parameters again shortly. A few times only, so an error that
        // keeps coming back ends in the usual warning instead of a silent loop.
        if ((e as DOMException).name !== 'InvalidModificationError' || staleRetries >= STALE_PARAMETER_RETRIES) throw e;
        setTimeout(() => void applyShareEncoding(peer, staleRetries + 1), 100);
        return;
      }
    }
  }

  /** Re-apply the budget split to every current Viewer when the viewer set changes. */
  function reapplyShareEncodings(): void {
    for (const p of peers.values()) if (p.viewsMyShare) void applyShareEncoding(p);
  }

  /** Perfect negotiation's offering side: on negotiationneeded, and when low bandwidth voice is switched. */
  async function offer(peer: Peer): Promise<void> {
    try {
      peer.makingOffer = true;
      peer.outgoingCandidates.length = 0; // gathered before this offer: its description carries those still current
      await peer.pc.setLocalDescription();
      peer.offerN++;
      await sendDescription(peer);
    } catch (e) {
      console.warn('negotiationneeded failed', e);
    } finally {
      peer.makingOffer = false;
    }
  }

  /**
   * Low bandwidth voice switched mid-call (ticket 27): offer again, so the other side reads the new ask and its answer
   * reaches my encoder rewritten. A negotiation already under way is waited out; it carried the old setting.
   */
  function renegotiateVoice(peer: Peer): void {
    if (peers.get(peer.key) !== peer || peer.pc.connectionState === 'closed') return;
    if (peer.pc.signalingState !== 'stable' || peer.makingOffer) { setTimeout(() => renegotiateVoice(peer), 500); return; }
    void offer(peer);
  }

  /**
   * Signals travel over the room sockets, and one in flight when a socket drops is gone: mine on the way out, or on the
   * way in to them. An offer of mine still unanswered then is never answered, and the connection stays out of "stable"
   * for good: no later negotiation starts (renegotiateVoice waits forever, an ICE restart never goes out), though the
   * voice keeps flowing on what was agreed before. Seen on nightly (2026-10-08): the Room dropped both sockets the moment
   * Alice switched low bandwidth voice off, and her voice stayed low. So the offer is sent again once both sockets can
   * carry it: after my own reconnect, and when they come back (presence lists them again, or with a new join sequence:
   * the last to join gets the same one back); not twice on one socket of mine between two returns of theirs (both
   * happen in one reconnect when both sockets dropped). An offer they did get,
   * whose answer was lost, is applied again and answered again: its answers carry its number, and one that comes when
   * a newer offer waits is dropped in onSignalNow. One that reaches a page of theirs that reloaded meanwhile is dropped
   * there too: it names a connection of theirs that is gone.
   */
  function resendOffer(peer: Peer, why: 'own_reconnect' | 'their_return'): void {
    if (peers.get(peer.key) !== peer || peer.makingOffer || peer.pc.signalingState !== 'have-local-offer') return;
    const sent = peer.offerSent;
    if (sent && sent.n === peer.offerN && sent.socket === room.welcomes() && sent.returns === peer.returns) return;
    posthog.capture('offer_resent', { why });
    sendDescription(peer).catch((e) => console.warn('offer resend failed', e));
  }

  /**
   * Send my current local description with its DTLS fingerprints signed by my identity key, bound to this peer (ADR 0004).
   * The copy sent asks for low bandwidth voice and the voice repair chosen here; my own connection keeps the description as the browser made it.
   */
  async function sendDescription(peer: Peer): Promise<void> {
    const own = peer.pc.localDescription;
    if (!own) return;
    const n = own.type === 'offer' ? peer.offerN : peer.answerN;
    const description = { type: own.type, sdp: voiceSdp(own.sdp) };
    const sig = await signDescription({ privateKey: identity.keys.privateKey, from: myKey, to: peer.key, sdp: description.sdp });
    if (!sig) {
      // Never happens with a real browser description; if it did, the other side would refuse it anyway.
      console.warn('local description carries no DTLS fingerprint; not sent');
      posthog.capture('signal_unsignable', { type: description.type });
      return;
    }
    const went = sendSignal(peer.key, {
      description: { type: description.type, sdp: description.sdp }, sig, conn: peer.id, ...(peer.remoteId ? { forConn: peer.remoteId } : {}), ...(n !== undefined ? { n } : {}),
    });
    if (own.type === 'offer') peer.offerSent = went && n !== undefined ? { n, socket: room.welcomes(), returns: peer.returns } : null;
    if (own.type === 'offer' && went) peer.candidateTimer ??= setTimeout(() => flushCandidates(peer), 0); // the ones held for it
  }

  /**
   * My offer is made but has not reached them yet: being signed, held back while my socket comes back (sendSignal), or
   * sent on a socket of mine or theirs that dropped since. In each case it goes (again) before its candidates do: the
   * same test as resendOffer's.
   */
  function offerPending(peer: Peer): boolean {
    if (peer.makingOffer) return true;
    const sent = peer.offerSent;
    return peer.pc.signalingState === 'have-local-offer' && !(sent && sent.n === peer.offerN && sent.socket === room.welcomes() && sent.returns === peer.returns);
  }

  /**
   * A signal goes out only on a socket the server has me in the call on. One that comes back is open before the server
   * lets me in, and I am a visitor to it until my join: a signal written meanwhile was refused as "not in the call" (nightly,
   * 2026-10-10), and an offer refused so counted as sent. Held back here it is lost as on a dropped socket, and made up
   * for the same way: my offer still unanswered is sent again once my join is answered (redeclareAfterReconnect), with
   * the candidates gathered so far in its description, and their offer I would have answered comes again when presence
   * lists me back (their resendOffer). Frames on one socket are handled in order, so a signal written after the join
   * finds me in the call. The same holds for a request for fresh TURN credentials (requestIce).
   */
  function sendSignal(to: string, data: SignalData): boolean {
    return room.inCall() && room.send({ t: 'signal', to, data });
  }

  function flushCandidates(peer: Peer): void {
    peer.candidateTimer = undefined;
    // Candidates go after the offer they belong to. Ahead of it, they name ICE credentials the other side does not know yet:
    // after an ICE restart held back while my socket came back, the new candidates went out once my join did, the offer only
    // once the join was answered, and Firefox refused them with "Unknown ufrag" (nightly, 2026-10-10). Held, they go
    // when the offer has gone (sendDescription).
    if (peers.get(peer.key) !== peer || !peer.outgoingCandidates.length || offerPending(peer)) return;
    const candidates = peer.outgoingCandidates.splice(0, 64);
    if (candidates.some((c) => typeof (c as { candidate?: string } | null)?.candidate === 'string' && (c as { candidate: string }).candidate.includes(' relay '))) posthog.capture('relay_candidate_gathered');
    sendSignal(peer.key, { candidates });
    if (peer.outgoingCandidates.length) peer.candidateTimer = setTimeout(() => flushCandidates(peer), 0);
  }

  /** Signals from one participant are applied in arrival order, one at a time, keyed by identity (core/signalchain.ts). */
  const signalChain = keyedChain((e) => console.warn('signal handling failed', e));
  const onSignal = (from: string, data: SignalData): void => void signalChain(from, () => onSignalNow(from, data));

  async function onSignalNow(from: string, data: SignalData): Promise<void> {
    if (!joined) return;
    const isOffer = (data.description as RTCSessionDescriptionInit | undefined)?.type === 'offer';
    if (data.description) {
      // The server only attributes this description to `from`; the signature proves that identity produced
      // the DTLS fingerprints inside it, for me (ADR 0004). Checked before anything is torn down or created.
      const verdict = await verifyDescription({ from, to: myKey, sdp: (data.description as RTCSessionDescriptionInit).sdp ?? '', signature: data.sig });
      if (verdict !== 'ok') {
        console.warn('description rejected:', verdict, 'from', peers.get(from)?.view.name ?? from.slice(0, 8));
        posthog.capture('signal_rejected', { reason: verdict, offer: isOffer });
        return;
      }
    }
    let peer = peers.get(from);
    const self = untrack(room.people).find((p) => p.publicKey === myKey);
    const them = untrack(room.people).find((p) => p.publicKey === from && p.role === 'participant');
    if (isOffer) {
      // Where their offer goes (spec §8.2, O1 to O5; core/recovery.ts offerPath):
      // - O1, a renegotiation of a connection of mine that is gone: an offer sent again (resendOffer) that reached this
      //   page after a reload, or my connection was rebuilt since. Taken up, it would tie my connection to one of theirs
      //   that is closed; their new connection, or mine, offers afresh. With no connection to them and not the one to
      //   offer, I take it up as before (an ICE restart of theirs after mine failed): nobody else would offer.
      // - O2, both of us hold a connection that offered and got nothing back: one first offer is left over from before a
      //   reload or a reconnect of the other. Presence says who offers first now; politeness would not do, as the polite
      //   side would take up the stale one. The one to offer drops theirs; the other starts over from it.
      // - O3, mine never connected and waits for its rebuild, or the offer restarts its ICE (an app from before ticket
      //   63): applied in place it is the restart that left Firefox one-way, and answered from a fresh connection it
      //   gives their live one a certificate it never saw. Dropped, and mine rebuilt now: my fresh offer reaches them as
      //   one.
      // - O4, their old connection is dead, they vanished and came back, or they built a new connection (their watchdog
      //   or a rejoin, told by a new DTLS certificate, ticket 22): start over. Applied to the old connection it would
      //   renegotiate a link the other side has already torn down.
      const offerSdp = (data.description as RTCSessionDescriptionInit).sdp ?? '';
      const ufrag = (sdp: string | undefined) => /a=ice-ufrag:(\S+)/.exec(sdp ?? '')?.[1];
      const held = peer?.pc.remoteDescription;
      const { go, row } = offerPath(peer?.link, {
        held: !!peer,
        namesGone: data.forConn !== undefined && (!peer || peer.id !== data.forConn),
        bothFirstOffers: !!peer && data.forConn === undefined && !held && !!peer.pc.localDescription,
        iOfferFirst: iOfferTo(from),
        theyOfferFirst: !!self && !!them && initiatesTo(them, { ...self, joinSeq: myJoinSeq }),
        fresh: !!peer && isFreshConnection(held?.sdp, offerSdp),
        restartsIce: !!held && ufrag(held.sdp) !== ufrag(offerSdp),
        iceFailed: peer?.pc.iceConnectionState === 'failed',
        closed: peer?.pc.connectionState === 'closed',
      });
      const reason = { O1: 'stale offer', O2: 'offer to the offerer', O3: 'offer to a connection that never connected' }[row as 'O1' | 'O2' | 'O3'];
      if (go === 'drop') { posthog.capture('signal_dropped', { reason, offer: true }); return; }
      if (go === 'drop-rebuild' && peer) {
        posthog.capture('signal_dropped', { reason, offer: true });
        peer.ignoreOffer = true; // its candidates, trailing in signals of their own, fail quietly as after an offer ignored in glare
        recover(peer, { on: 'rebuild-now' });
        return;
      }
      if (go === 'fresh') { closePeer(from); peer = undefined; }
    }
    if (!peer) {
      // Candidates come after the description they belong to, in order: without one they are left over from a
      // connection the sender has torn down (a reload served by the service worker is quick enough to meet them).
      if (!data.description) return;
      // Match the participant entry: a ghost of the same identity may still be listed as a visitor.
      const person = room.people().find((p) => p.publicKey === from && p.role === 'participant');
      if (!person) { posthog.capture('signal_dropped', { reason: 'sender not a participant', offer: isOffer }); return; }
      peer = createPeer(from, person.name, false);
    }
    const { pc } = peer;
    try {
      if (data.description) {
        const description = data.description as RTCSessionDescriptionInit;
        // An answer counts only for the offer it answers: one to an older offer (a second answer to an offer sent again,
        // resendOffer) would put stale ICE credentials on the newer one, and the real answer would then find no offer.
        // An answer without a number comes from a build before numbers and is taken as before.
        if (description.type === 'answer' && (pc.signalingState !== 'have-local-offer' || (data.n !== undefined && data.n !== peer.offerN) || (data.forConn !== undefined && data.forConn !== peer.id))) {
          posthog.capture('signal_dropped', { reason: 'stale answer', offer: false });
          return;
        }
        const collision = description.type === 'offer' && (peer.makingOffer || (pc.signalingState !== 'stable' && !peer.srdAnswerPending));
        peer.ignoreOffer = !peer.polite && collision;
        if (peer.ignoreOffer) return;
        peer.srdAnswerPending = description.type === 'answer';
        if (data.conn) peer.remoteId = data.conn;
        if (description.type === 'offer') peer.answerN = data.n;
        peer.asksLowVoice = asksLowVoice(description.sdp ?? '');
        // My encoder reads its bitrate, packet length, FEC flag and codec order from this description: rewritten, it obeys my settings too.
        const applied = { type: description.type, sdp: voiceSdp(description.sdp ?? '') };
        await unlessClosed(peer.closed, pc.setRemoteDescription(applied));
        peer.sendsRed = sendsRed(applied.sdp);
        peer.sendsFec = asksFec(applied.sdp);
        applyVoiceBuffer(peer); // they may have switched low bandwidth voice on or off
        peer.srdAnswerPending = false;
        if (description.type === 'offer') {
          if (peer.tx.length === 0) {
            // The answerer adopts the offered transceivers and makes them bidirectional before answering.
            peer.tx = pc.getTransceivers().slice(0, 3);
            for (const t of peer.tx) t.direction = 'sendrecv';
            attachLocalTracks(peer);
          }
          await unlessClosed(peer.closed, pc.setLocalDescription());
          await sendDescription(peer);
        }
      }
      if (data.candidates) {
        if (!pc.remoteDescription) return; // left over from their torn-down connection, as above
        const current = /a=ice-ufrag:(\S+)/.exec(pc.remoteDescription.sdp)?.[1];
        for (const c of data.candidates) {
          // Gathered for credentials I no longer hold: their answer to an offer of mine taken back before it came (an ICE
          // restart, restartIce). Firefox would refuse it with "Unknown ufrag".
          const ufrag = (c as RTCIceCandidateInit | null)?.usernameFragment;
          if (ufrag && current && ufrag !== current) continue;
          try {
            await unlessClosed(peer.closed, pc.addIceCandidate((c as RTCIceCandidateInit | null) ?? undefined));
          } catch (e) {
            if (e === CLOSED || !peer.ignoreOffer) throw e;
          }
        }
      }
    } catch (e) {
      if (e === CLOSED) return; // closed on purpose; what follows belongs to the next connection
      console.warn('signal handling failed', e);
    }
  }

  /**
   * Tells a connection's recovery what happened and carries out what it says (core/recovery.ts, spec §8.2 "Recovery
   * rules", ADR 0008). Not for a connection already replaced or closed, but for the end of its own rebuild (R10).
   */
  function recover(peer: Peer, event: RecoveryEvent): void {
    if (peers.get(peer.key) !== peer && event.on !== 'rebuilt') return;
    const ctx = { get iOfferFirst() { return iOfferTo(peer.key); } };
    for (const action of step(peer.link, countsOf(peer.key), event, ctx)) act(peer, action);
  }

  function act(peer: Peer, a: RecoveryAction): void {
    const { pc } = peer;
    switch (a.do) {
      case 'badge':
        // Up: direct until the stats tell the pair (refreshStats). The badge turns green only on the full connection
        // state, which includes the DTLS handshake: ICE alone can succeed one-sidedly (ticket 14).
        if (a.badge !== 'up') setView(peer, { conn: a.badge });
        else if (peer.view.conn === 'connecting' || peer.view.conn === 'reconnecting' || peer.view.conn === 'unreachable') setView(peer, { conn: 'direct' });
        break;
      case 'arm':
        clearTimeout(peer.timers[a.timer]);
        peer.timers[a.timer] = setTimeout(() => {
          peer.timers[a.timer] = undefined;
          recover(peer, { on: 'timer', timer: a.timer, ice: pc.iceConnectionState, connection: pc.connectionState });
        }, a.ms);
        break;
      case 'cancel':
        clearTimeout(peer.timers[a.timer]);
        peer.timers[a.timer] = undefined;
        break;
      case 'restart':
        void restartIce(peer);
        break;
      case 'rebuild':
        if (a.why === 'stuck') { void stuckRebuild(peer, a.stalled); break; }
        peer.rebuildFacts = { relay_only: peer.relayOnly, ice: pc.iceConnectionState, connection: pc.connectionState };
        void rebuildPeer(peer, a.stalled, () => stillRebuild(peer.link, 'failed', pc.connectionState)).then((done) => recover(peer, { on: 'rebuilt', why: 'failed', done }));
        break;
      case 'close':
        closePeer(peer.key);
        break;
      case 'up':
        // Ask again now the link is up. The ask sent when this connection was built can reach the sharer while they still
        // hold the old one, which their fresh-offer path then closes along with the subscription (a Rejoin, a rebuild).
        // A repeated subscribe is harmless on the sharer's side.
        if (watchIntent.has(peer.key) && sendSubscribe(peer.key, true) && !peer.view.watching) { peer.watchedAt = Date.now(); peer.shareSoundChecks = 0; setView(peer, { watching: true }); }
        void refreshStats(peer);
        break;
      case 'resend':
        resendOffer(peer, 'their_return');
        break;
      case 'report':
        posthog.capture(a.event, { rebuilds: a.rebuilds, ...peer.rebuildFacts });
        break;
    }
  }

  /** Whether presence makes me the one to offer to them first (core/mesh.ts); false while either is unknown. */
  function iOfferTo(key: string): boolean {
    const self = untrack(room.people).find((p) => p.publicKey === myKey);
    const them = untrack(room.people).find((p) => p.publicKey === key && p.role === 'participant');
    return !!self && !!them && initiatesTo({ ...self, joinSeq: myJoinSeq }, them);
  }

  /** One peer as a problem report sees it: states, the share track, decoder and encoder counters, the selected pair (ticket 12). */
  async function peerDiag(peer: Peer): Promise<PeerDiagnostics> {
    const { inboundVideo, outboundVideo, inboundVoice, outboundVoice, pair } = await reportStats(peer.pc, peer.tx[SLOT_INDEX.voice]);
    const track = peer.remoteShare.getVideoTracks()[0];
    const { conn, watching, shareLive, shareKbps, shareFormat, serverLost, volume, shareVolume, rttMs } = peer.view;
    return {
      fingerprint: untrack(room.people).find((p) => p.publicKey === peer.key)?.fingerprint ?? null, polite: peer.polite, restarts: peer.link.restarts, relayOnly: peer.relayOnly, viewsMyShare: peer.viewsMyShare, viewerScale: peer.viewerScale, asksLowVoice: peer.asksLowVoice, sendsRed: peer.sendsRed, sendsFec: peer.sendsFec,
      voiceBufferMs: (peer.pc.getTransceivers()[SLOT_INDEX.voice]?.receiver as (RTCRtpReceiver & { jitterBufferTarget?: number | null }) | undefined)?.jitterBufferTarget ?? null,
      voiceBuffer: { adaptiveMs: bufferMs(peer.buffer), level: peer.buffer.level, lastWindow: peer.lastWindow },
      view: { conn, watching, shareLive, shareKbps, shareFormat, serverLost, volume, shareVolume, rttMs },
      pc: { connection: peer.pc.connectionState, ice: peer.pc.iceConnectionState, signaling: peer.pc.signalingState, gathering: peer.pc.iceGatheringState, transceivers: peer.pc.getTransceivers().length },
      shareTrack: track ? { readyState: track.readyState, muted: track.muted } : null,
      inboundVideo, outboundVideo, inboundVoice, outboundVoice, pair,
      playback: {
        gain: heardGain(peer), loudMs: lastLoud.has(peer.key) ? Date.now() - lastLoud.get(peer.key)! : null,
        ...(peer.ownOutput ? { paused: peer.keepAlive.paused, error: peer.keepAlive.error?.code ?? null, restarts: peer.voiceRestarts, lastError: peer.voiceLastError } : { paused: null, error: null, restarts: null, lastError: null }),
      },
    };
  }

  /** The voice receiver's cumulative counters, or null before their voice arrives or once the connection is closed. */
  async function readVoice(peer: Peer): Promise<VoiceCounters | null> {
    const receiver = peer.pc.getTransceivers()[SLOT_INDEX.voice]?.receiver;
    if (!receiver || peer.pc.connectionState === 'closed') return null;
    return voiceCounters(receiver);
  }
  const fingerprintOf = (peer: Peer) => untrack(room.people).find((p) => p.publicKey === peer.key)?.fingerprint ?? null;
  /**
   * Every VOICE_SAMPLE_MS per friend (ticket 34): the window since the last sample feeds the buffer that follows the
   * line, and every VOICE_REPORT_EVERY samples the window since the last event goes to PostHog as `voice_quality`, so a
   * stuttering voice is measured without anyone filing a report. Silence between samples (no packet) says nothing.
   */
  async function sampleVoice(peer: Peer): Promise<void> {
    const cur = await readVoice(peer);
    if (!cur || peers.get(peer.key) !== peer) return;
    if (peer.voiceLast) {
      const w = voiceWindow(peer.voiceLast, cur);
      if (w) {
        peer.lastWindow = w;
        const next = nextBuffer(peer.buffer, w);
        const changed = bufferMs(next) !== bufferMs(peer.buffer);
        peer.buffer = next;
        if (changed) {
          applyVoiceBuffer(peer);
          posthog.capture('voice_buffer_adapted', { peer: fingerprintOf(peer), adaptive_ms: bufferMs(next), ...windowProps(w) });
        }
      }
    }
    peer.voiceLast = cur;
    peer.voiceReported ??= cur;
    if (++peer.voiceSamples % VOICE_REPORT_EVERY === 0) {
      const w = voiceWindow(peer.voiceReported, cur);
      peer.voiceReported = cur;
      if (w) {
        const target = (peer.pc.getTransceivers()[SLOT_INDEX.voice]?.receiver as (RTCRtpReceiver & { jitterBufferTarget?: number | null }) | undefined)?.jitterBufferTarget ?? null;
        posthog.capture('voice_quality', { peer: fingerprintOf(peer), conn: peer.view.conn, rtt_ms: peer.view.rttMs, buffer_target_ms: target, adaptive_ms: bufferMs(peer.buffer), low_voice: lowVoiceOn || peer.asksLowVoice, voice_repair: voiceRepair, sends_red: peer.sendsRed, sends_fec: peer.sendsFec, ...contextLatency(), speaker: callSink() ? 'chosen' : 'default', output: peer.ownOutput ? 'track' : contextPlays ? 'context' : 'element', ...windowProps(w) });
      }
    }
  }
  const voiceTimer = setInterval(() => { for (const p of peers.values()) void sampleVoice(p); }, VOICE_SAMPLE_MS);
  /**
   * The call's context, which friends' voices pass through (wireRemoteAudio), ms: its processing buffer, and the delay of
   * its own output (ticket 96), which plays them where it plays the call (`output: 'context'`), and plays nothing on the
   * default device otherwise. None while it is not running: a suspended context may say 0.
   */
  const contextLatency = () => {
    const running = audioCtx?.state === 'running';
    const ms = (s: number | undefined) => (running && typeof s === 'number' && Number.isFinite(s) && s > 0 ? Math.round(s * 1000) : null);
    return { context_base_ms: ms(audioCtx?.baseLatency), context_output_ms: ms((audioCtx as (AudioContext & { outputLatency?: number }) | null)?.outputLatency) };
  };

  /** Everything a problem report wants to know about the call (ticket 12). */
  async function diagnostics(): Promise<CallDiagnostics> {
    const a = untrack(audioSettings);
    const { echoCancellation, noiseSuppression, autoGainControl, voiceThreshold } = a;
    return {
      inCall: joined, muted: untrack(muted), microphone: !!voiceTrack, micTest: testing, joinSeq: myJoinSeq,
      sharing: shareVideo ? { ...shareVideo.getSettings(), readyState: shareVideo.readyState, contentHint: shareVideo.contentHint } : null,
      outgoing: untrack(() => { const o = outgoing(); return o && { kbps: o.kbps, formats: o.formats, viewers: o.viewers }; }), // without who watches: a report names friends by fingerprint only
      shareSettings: untrack(shareSettings), viewerSettings: untrack(viewerSettings), audioProcessing: { echoCancellation, noiseSuppression, autoGainControl, noiseRemoval: untrack(noiseRemoval), mode: a.noiseRemoval, voiceThreshold, path: voice?.path ?? null, stop: untrack(noiseRemovalStop), load: voiceLoad, micRate: voiceTrack?.getSettings().sampleRate ?? null }, lowBandwidthVoice: lowVoiceOn, voiceRepair,
      ice: { servers: iceServers.length, turn: hasTurn(), ageMinutes: iceIssuedAt ? Math.round((Date.now() - iceIssuedAt) / 60000) : null },
      playback: contextPlays ? {
        via: 'context', context: audioCtx?.state ?? null, blocked: untrack(audioBlocked), attached: mixing,
        paused: null, ended: null, readyState: null, error: null,
        stillMs: outputMovedAt ? Date.now() - outputMovedAt : null, restarts: 0, lastError: null, speaker: callSink() ? 'chosen' : 'default',
      } : {
        via: 'element', context: audioCtx?.state ?? null, blocked: untrack(audioBlocked), attached: output.srcObject !== null,
        paused: output.paused, ended: output.ended, readyState: output.readyState, error: output.error?.code ?? null,
        stillMs: outputMovedAt ? Date.now() - outputMovedAt : null, restarts: outputRestarts, lastError: outputLastError, speaker: callSink() ? 'chosen' : 'default',
      },
      peers: await Promise.all([...peers.values()].map(peerDiag)),
    };
  }

  /** What the invariant watchdog compares (quality ticket 04): each peer as the UI shows them and as the browser has them. */
  function invariantFacts(): CallFacts | null {
    if (!joined) return null;
    const people = untrack(room.people);
    return {
      at: Date.now(), master: untrack(audioSettings).masterVolume, micTest: testing !== null, relaySaved: untrack(relaySaving),
      peers: [...peers.values()].map((p) => ({
        key: p.key, conn: p.view.conn, watching: p.view.watching, shareLive: p.view.shareLive, volume: p.view.volume, shareVolume: p.view.shareVolume,
        sharing: people.some((q) => q.publicKey === p.key && q.sharing),
        voiceGain: heardGain(p), shareGain: p.shareGain?.gain.value ?? null, framesGrewAt: p.framesGrewAt,
        connection: p.pc.connectionState, ice: p.pc.iceConnectionState,
      })),
    };
  }
  const invariants = createInvariantWatchdog(invariantFacts, (key) => {
    const p = peers.get(key);
    return p ? { fingerprint: fingerprintOf(p), relayOnly: p.relayOnly, restarts: p.link.restarts, serverLost: p.view.serverLost, signaling: p.pc.signalingState } : {};
  });

  /**
   * A watched share whose tile shows nothing after a few seconds although bytes arrive (reported by
   * friends). Record what the decoder and the element say, then ask for the share again: the sharer
   * deactivates and reactivates the encoding, which starts it with a fresh key frame.
   */
  async function reportBlackShare(key: string, element: Record<string, unknown>): Promise<void> {
    const peer = peers.get(key);
    if (!peer || !peer.view.watching) return;
    const diag = await peerDiag(peer);
    posthog.capture('share_black', { element: JSON.stringify(element), peer: JSON.stringify(diag), attempt: element['attempt'] });
    if (!peers.has(key) || !peer.view.watching) return;
    watch(key, false);
    watch(key, true);
  }

  /**
   * Stuck-connecting watchdog (spec §8.2, R11). A connection that never left "connecting" gets reported with everything
   * the browser knows, then torn down and offered again by whoever noticed: perfect negotiation sorts out the collision if
   * both do. This is what a page reload used to achieve by hand.
   */
  async function stuckRebuild(peer: Peer, stalled: number): Promise<void> {
    const still = () => peers.get(peer.key) === peer && stillRebuild(peer.link, 'stuck', peer.pc.connectionState);
    const counts = await candidateCounts(peer.pc);
    posthog.capture('peer_connecting_slow', {
      attempt: stalled - 1, initiator: peer.link.initiator, polite: peer.polite, relay_only: peer.relayOnly, signaling: peer.pc.signalingState, ice: peer.pc.iceConnectionState, gathering: peer.pc.iceGatheringState,
      remote_description: peer.pc.remoteDescription !== null, local_description: peer.pc.localDescription !== null, peers: peers.size, ...counts,
    });
    if (!still()) return;
    await rebuildPeer(peer, stalled, still);
  }

  /**
   * Tears the connection down and offers again from a fresh one, with `stalled` attempts counted (ticket 22: from one on,
   * relay-only), once `still()` holds after the wait. With TURN credentials about to expire, fresh ones first: a
   * relay-only connection gathers nothing with dead ones, and fails again. Whether it rebuilt; a connection to a friend
   * no longer in the call is closed all the same.
   */
  async function rebuildPeer(peer: Peer, stalled: number, still: () => boolean): Promise<boolean> {
    await freshenIce();
    if (peers.get(peer.key) !== peer || !still()) return false;
    const person = untrack(room.people).find((p) => p.publicKey === peer.key && p.role === 'participant');
    closePeer(peer.key);
    if (!joined || !person) return false;
    countsOf(peer.key).stalled = stalled;
    createPeer(peer.key, person.name, true);
    return true;
  }

  async function restartIce(peer: Peer): Promise<void> {
    if (peer.pc.connectionState === 'closed') return;
    posthog.capture('ice_restart', { attempt: peer.link.restarts, ice_state: peer.pc.iceConnectionState });
    // A path that went may have taken the server socket with it, silently (a router's reconnect, ticket 78): the restart's
    // offer would go into it and be lost until the heartbeat tells, a minute or more. Asked now, a dead one is given up
    // within seconds, and the offer goes again on the next (resendOffer).
    room.probe();
    await freshenIce();
    if (peer.pc.signalingState === 'closed') return; // closed while the credentials were asked for
    // Only credentials about to expire are replaced, as before; the tab's may be fresher than these, fetched by another
    // connection's rebuild or restart. The policy is repeated, or it would go back to `all`.
    if (Date.now() - peer.iceIssuedAt > ICE_REFRESH_AFTER_MS && iceIssuedAt !== peer.iceIssuedAt) {
      try {
        peer.pc.setConfiguration({ iceServers, iceTransportPolicy: peer.relayOnly ? 'relay' : 'all' });
        peer.iceIssuedAt = iceIssuedAt;
      } catch (e) { console.warn('setConfiguration', e); } // the restart still goes, on the credentials it holds
    }
    // An offer of mine still waits for its answer (ticket 78, PR #118): lost on the way, or in a socket the network took.
    // A restart asked for now is held by the browser until that answer, which may never come, and the connection stays
    // as it is. The waiting offer is taken back, and the restart offers afresh; a late answer to the old one carries its
    // number and is dropped (onSignalNow). On the signal chain, so the answer is never half applied around the rollback.
    await signalChain(peer.key, async () => {
      if (peer.pc.signalingState === 'closed') return;
      if (peer.pc.signalingState === 'have-local-offer' && !peer.makingOffer) {
        try {
          // Settles even if the connection is closed meanwhile: one that never would holds every later signal of theirs.
          await unlessClosed(peer.closed, peer.pc.setLocalDescription({ type: 'rollback' }));
        } catch (e) {
          if (e === CLOSED) return;
          console.warn('rollback before an ICE restart', e); // the restart still asked for, held as before
        }
      }
      peer.iceRestarts++;
      peer.pc.restartIce();
    });
  }

  /**
   * Asks for fresh TURN credentials once the ones held are about to expire; whether it got them. Connections that fail
   * together share one ask: the server answers one of each kind at a time, and a second ask would void the first.
   */
  let freshening: Promise<boolean> | null = null;
  /** When an ask went unanswered: the next waits 15 s, so that each rebuild and restart does not wait 5 s for nothing. */
  let iceAskFailedAt = 0;
  function freshenIce(): Promise<boolean> {
    // Out of the call no ask goes out (requestIce), so none went unanswered either.
    if (Date.now() - iceIssuedAt <= ICE_REFRESH_AFTER_MS || Date.now() - iceAskFailedAt < 15_000 || !room.inCall()) return Promise.resolve(false);
    return (freshening ??= requestIce().then((fresh) => {
      if (!fresh) { iceAskFailedAt = Date.now(); return false; }
      iceServers = fresh.iceServers;
      iceIssuedAt = fresh.issuedAt;
      return true;
    }).finally(() => { freshening = null; }));
  }

  /** Only in the call on this socket, as signals (sendSignal); otherwise the old credentials do until the next restart. */
  const requestIce = () => (room.inCall() ? awaitReply('ice', (id) => room.send({ t: 'ice', id }), 5000) : Promise.resolve(null));

  async function refreshStats(peer: Peer): Promise<void> {
    if (peer.pc.connectionState === 'closed') return;
    // Read whether I watch or not, and compared only against a count read since I started watching: sound that arrived as
    // the last share ended would otherwise count for the next one, a share without sound.
    const readAt = Date.now();
    const soundRx = peer.tx[SLOT_INDEX.shareAudio]?.receiver;
    const [stats, shareSoundIn] = await Promise.all([peer.pc.getStats(), soundRx ? bytesIn(soundRx) : 0]);
    const { audioBytesIn, videoBytesIn, videoBytesOut, inFormat, outFormat, framesDecoded, rttMs, relayed } = summarise(stats);
    if (audioBytesIn !== peer.view.audioBytesIn) peer.view.audioBytesIn = audioBytesIn;
    const now = Date.now();
    if (framesDecoded !== null && peer.framesDecoded !== null && framesDecoded > peer.framesDecoded) peer.framesGrewAt = now;
    peer.framesDecoded = framesDecoded;
    // Only rate over a meaningful window; a connection coming up (recover) and the 2 s timer can call this back to back.
    if (peer.videoBytesAt && now - peer.videoBytesAt >= 500) {
      const kbps = Math.round(((videoBytesIn - peer.videoBytesIn) * 8) / (now - peer.videoBytesAt));
      // The remote track can stay unmuted when the sharer only stops sending, so a share started again fires no
      // unmute: video arriving on an unmuted track marks a watched share live as well (problem report of Oct 3).
      if (peer.view.watching && !peer.view.shareLive && kbps > 0 && peer.remoteShare.getVideoTracks()[0]?.muted === false) setView(peer, { shareLive: true, shareKbps: kbps, shareFormat: inFormat });
      else if (peer.view.shareLive && (kbps !== peer.view.shareKbps || !sameFormat(inFormat, peer.view.shareFormat))) setView(peer, { shareKbps: kbps, shareFormat: inFormat });
      // The share's sound slot carries packets only when the sharer captured sound, and then without pause, silence too
      // (no DTX there): bytes that grew over the window enable the tile's volume slider.
      if (peer.view.watching && peer.shareSoundReadAt >= peer.watchedAt) {
        peer.shareSoundChecks++;
        if (!peer.view.shareSound && shareSoundIn > peer.shareSoundBytesIn) setView(peer, { shareSound: true });
      }
      peer.shareSoundBytesIn = shareSoundIn;
      peer.shareSoundReadAt = readAt;
      peer.outKbps = Math.max(0, Math.round(((videoBytesOut - peer.videoBytesOut) * 8) / (now - peer.videoBytesAt)));
      peer.outFormat = outFormat;
      peer.videoBytesIn = videoBytesIn;
      peer.videoBytesOut = videoBytesOut;
      peer.videoBytesAt = now;
      updateOutgoing();
    } else if (!peer.videoBytesAt) {
      peer.videoBytesIn = videoBytesIn;
      peer.shareSoundBytesIn = shareSoundIn;
      peer.shareSoundReadAt = readAt;
      peer.videoBytesOut = videoBytesOut;
      peer.videoBytesAt = now;
    }
    if (rttMs !== peer.view.rttMs) setView(peer, { rttMs });
    if (relayed !== null && peer.pc.connectionState === 'connected' && peer.view.conn !== (relayed ? 'relayed' : 'direct')) setView(peer, { conn: relayed ? 'relayed' : 'direct' });
    // Onto the relay or off it, by whatever way the badge got there (a restart that came back direct sets it on its own):
    // the share stops or goes again, and the budget splits anew.
    if (shareVideo && peer.viewsMyShare && sendsShareTo(peer) !== peer.shareActive) reapplyShareEncodings();
  }
  /**
   * Every 2 s while the tab shows; hidden, every 10 s is enough for what nobody sees (badges, rates, the round trip), and
   * the next read after the tab is back comes within 2 s.
   */
  let statsAt = 0;
  const statsTimer = setInterval(() => {
    const now = Date.now();
    if (document.visibilityState === 'hidden' && now - statsAt < HIDDEN_STATS_MS) return;
    statsAt = now;
    for (const p of peers.values()) void refreshStats(p);
  }, 2000);

  /** Who the Room last heard watches my share, joined; null before the share declared any. */
  let declaredViewers: string | null = null;
  /**
   * Sum my share's upload over its viewers and list the encoded formats, largest first (spec §6.5), and each viewer's part.
   * Who watches goes to the Room too, whenever it changes: a viewer's subscribe reaches only me, and the others see who
   * watches with them through presence.
   */
  function updateOutgoing(): void {
    if (!shareVideo) { if (untrack(outgoing)) setOutgoing(null); return; }
    const viewers = [...peers.values()].filter((p) => p.viewsMyShare);
    const next: OutgoingShare = {
      kbps: viewers.reduce((sum, p) => sum + p.outKbps, 0),
      formats: distinctFormats(viewers.map((p) => p.outFormat).filter((f): f is VideoFormat => f !== null)),
      viewers: viewers.length,
      each: viewers.map((p) => ({ publicKey: p.key, kbps: p.outKbps, format: p.outFormat })),
    };
    const prev = untrack(outgoing);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(next)) setOutgoing(next);
    const keys = viewers.map((p) => p.key);
    if (keys.join(',') !== declaredViewers) { declaredViewers = keys.join(','); room.declare({ t: 'share', on: true, viewers: keys }); }
  }

  function closePeer(key: string): void {
    const peer = peers.get(key);
    if (!peer) return;
    for (const t of Object.values(peer.timers)) clearTimeout(t);
    clearTimeout(peer.candidateTimer);
    peer.pc.close();
    peer.markClosed();
    peer.keepAlive.srcObject = null;
    for (const n of peer.audioNodes) n.disconnect();
    sources.get(key)?.disconnect();
    sources.delete(key);
    peers.delete(key);
    // The signal chain stays: it is keyed by identity, and a restart from inside a handler (a fresh offer) must keep
    // the candidates behind that offer queued until setRemoteDescription on the new connection has finished (ticket 22).
    lastLoud.delete(key);
    setShareStreams((m) => { const n = new Map(m); n.delete(key); return n; });
    publish();
    if (peer.viewsMyShare) { reapplyShareEncodings(); updateOutgoing(); } // the budget re-splits among the remaining Viewers, who are shown
  }

  /** Server presence is authoritative for membership; media follows it (spec §8.2). */
  function reconcile(people: Person[]): void {
    const self = people.find((p) => p.publicKey === myKey);
    if (!joined || !self || self.role !== 'participant') return;
    for (const p of people) {
      if (p.publicKey === myKey || p.role !== 'participant') continue;
      const existing = peers.get(p.publicKey);
      if (existing) {
        // Their socket came back: what I sent while it was down never reached them.
        const back = existing.link.lost || (existing.joinSeq !== null && existing.joinSeq !== p.joinSeq);
        const wasLost = existing.link.lost;
        existing.joinSeq = p.joinSeq;
        // R14: what I sent while it was down is sent again, or a failed one that never connected, whose rebuild was
        // declined while they were away, is rebuilt.
        if (back) { existing.returns++; recover(existing, { on: 'back' }); }
        if (wasLost) setView(existing, { serverLost: false, name: p.name });
        // Their share ended: my subscription is void, the tile goes back to "click to watch" (spec §6.5).
        if (!p.sharing) { watchIntent.delete(p.publicKey); if (existing.view.watching) setView(existing, { watching: false, shareLive: false, shareKbps: 0, shareFormat: null, shareSound: false }); }
        continue;
      }
      if (initiatesTo({ ...self, joinSeq: myJoinSeq }, p)) createPeer(p.publicKey, p.name, true);
    }
    for (const peer of peers.values()) {
      const person = people.find((p) => p.publicKey === peer.key);
      if (person && person.role === 'participant') continue;
      // Vanished, or reappeared as a visitor while their rejoin is still in flight: their server socket dropped.
      // A deliberate leave arrives as an explicit `left` and closes at once; here we keep media for a grace period.
      if (!peer.link.lost) {
        posthog.capture('peer_server_lost', { ice: peer.pc.iceConnectionState });
        // R12. The attempt counts go with them: a friend who comes back later gets a fresh first attempt on every path. A
        // connection that works is kept however long their socket stays away (ticket 31): the voice never needed the
        // server. It ends when the browser says the link is gone (R5, R7), or when it still is not up after the grace.
        recover(peer, { on: 'lost', ice: peer.pc.iceConnectionState });
        if (peer.link.lost) setView(peer, { serverLost: true });
      }
    }
  }
  // The relay saved for voice, or no longer: shares stop or go again to Viewers over it.
  createEffect(relaySaving, () => { reapplyShareEncodings(); });
  createEffect(() => room.people(), (people) => { reconcile(people); }); // block body: never return a value from an effect callback

  // Re-declare after our own server reconnect (spec §8.1): peer connections stay, join sequence is fresh.
  createEffect(() => room.status().kind, (kind, prev) => {
    if (kind === 'connected' && prev !== undefined && prev !== 'connected' && joined) void redeclareAfterReconnect();
    if (kind === 'elsewhere' && joined) leave(); // another tab took over; this one is no longer in the call, and the marker goes
    if (kind === 'connected' && pendingRejoin) { const r = pendingRejoin; pendingRejoin = null; void join(r); }
    // A join (or Rejoin) still unanswered was lost with the socket it went out on, or never went out: ask on the one
    // now let in, unless it already went out there. A friend already in the call declares again above instead, and one who
    // left meanwhile is asking nothing (ticket 47).
    if (kind === 'connected' && prev !== undefined && prev !== 'connected' && joining && !room.inCall()) joinAgain?.();
  });

  /** Not a Rejoin: the page never reloaded, only the server socket came back. */
  async function redeclareAfterReconnect(): Promise<void> {
    const reply = await declareJoin();
    if (!reply) return;
    // Peers that kept their connection to us stay. Any connection that died while we were away is
    // rebuilt: we now hold the highest join sequence, so dropping it makes reconcile re-initiate.
    for (const peer of [...peers.values()]) {
      const s = peer.pc.iceConnectionState;
      if (s === 'failed' || s === 'disconnected' || s === 'closed') closePeer(peer.key);
    }
    reconcile(room.people());
    for (const peer of peers.values()) resendOffer(peer, 'own_reconnect'); // an offer on my old socket may be lost with it
    reassertSubscriptions(); // the room said every ask again with the join's answer; a tile still at "click to watch" shows it
  }

  async function declareJoin(): Promise<Extract<ServerMessage, { t: 'call' }> | null> {
    const ask = askServer('call', (id) => room.join(id), 8000); // muted and sharing as declared last (client/room.ts)
    joinAgain = ask.again;
    const m = await ask.reply;
    if (joinAgain === ask.again) joinAgain = null;
    if (m) { myJoinSeq = m.joinSeq; iceServers = m.iceServers; iceIssuedAt = m.issuedAt; }
    return m;
  }

  const unsubscribe = room.subscribe((m) => {
    switch (m.t) {
      case 'call': case 'ice': onAnswer(m); return;
      case 'signal': onSignal(m.from, m.data); return;
      case 'left': watchIntent.delete(m.publicKey); attempts.delete(m.publicKey); closePeer(m.publicKey); return;
      case 'subscribe': {
        const peer = peers.get(m.from);
        if (!peer) { if (m.on) earlyViewers.set(m.from, m.scale ?? 1); else earlyViewers.delete(m.from); return; }
        peer.viewsMyShare = m.on;
        peer.viewerScale = m.scale ?? 1;
        if (!m.on) { peer.outKbps = 0; peer.outFormat = null; }
        updateOutgoing();
        reapplyShareEncodings();
        if (!m.on) void applyShareEncoding(peer); // the one leaving must be deactivated too
        return;
      }
    }
  });

  // ---- shares (spec §6.2, §6.5)
  async function startShare(): Promise<void> {
    if (!joined || shareVideo) return;
    setShareError(null);
    let stream: MediaStream;
    try {
      const fps = shareSettings().frameRate;
      const constraints: DisplayMediaStreamOptions & Record<string, unknown> = {
        video: { frameRate: { ideal: fps, max: fps } },
        audio: true,
        systemAudio: 'include',
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'include',
      };
      stream = await navigator.mediaDevices.getDisplayMedia(constraints);
    } catch (e) {
      if (!(e instanceof Error && e.name === 'NotAllowedError')) setShareError(`Could not start sharing: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    shareVideo = stream.getVideoTracks()[0] ?? null;
    shareAudio = stream.getAudioTracks()[0] ?? null;
    if (!shareVideo) return;
    shareVideo.contentHint = contentHint(shareSettings());
    shareVideo.applyConstraints(trackConstraints(shareSettings())).catch(() => {});
    shareVideo.onended = () => stopShare(); // the browser's own "stop sharing" control
    for (const peer of peers.values()) attachLocalTracks(peer);
    setSharing(stream);
    declaredViewers = null;
    updateOutgoing(); // declares the share, with whoever asked to watch already
    posthog.capture('screen_share_started');
  }

  /**
   * Stop sharing. `announce` is false when leaving, where the server clears the flag itself.
   * Everything the UI reads changes synchronously; detaching from the senders is not awaited because
   * Firefox never settles replaceTrack once the connection closes underneath it (leave), which used to
   * leave the "sharing" state stuck until a reload.
   */
  function stopShare(announce = true): void {
    if (!shareVideo) return;
    shareVideo.stop();
    shareAudio?.stop();
    shareVideo = null;
    shareAudio = null;
    earlyViewers.clear();
    setSharing(null);
    setOutgoing(null);
    declaredViewers = null;
    if (announce) room.declare({ t: 'share', on: false });
    posthog.capture('screen_share_stopped');
    for (const peer of peers.values()) {
      peer.viewsMyShare = false;
      peer.outKbps = 0; peer.outFormat = null;
      for (const slot of [SLOT_INDEX.shareVideo, SLOT_INDEX.shareAudio]) void peer.tx[slot]?.sender.replaceTrack(null).catch(() => {});
    }
  }

  /** Send one subscribe/unsubscribe frame; a small screen asks for a downscaled encoding (spec §6.4). Returns whether it reached the socket. */
  function sendSubscribe(key: string, on: boolean): boolean {
    return room.declare(smallScreen() ? { t: 'subscribe', to: key, on, scale: 2 } : { t: 'subscribe', to: key, on });
  }

  /**
   * Re-assert my intent to watch one peer whose connection just (re)appeared. The sharer keeps each
   * subscription in memory only, so a rebuilt connection or a rejoin after a server reconnect drops it even
   * though the sharing flag survives; re-asking from my own intent brings the picture back without a click
   * (spec §6.5, §8.1). A peer already marked watching keeps a live subscription and is left untouched.
   */
  function assertWatch(peer: Peer): void {
    if (watchIntent.has(peer.key) && !peer.view.watching && sendSubscribe(peer.key, true)) { peer.watchedAt = Date.now(); peer.shareSoundChecks = 0; setView(peer, { watching: true }); }
  }

  /** Re-ask for every share I still intend to watch, e.g. after a reconnect, so a picture live before does not stay dark. */
  function reassertSubscriptions(): void {
    for (const peer of peers.values()) assertWatch(peer);
  }

  /** Viewer side: ask the sharer to start or stop sending me their share. */
  function watch(key: string, on: boolean): void {
    const peer = peers.get(key);
    if (!peer || peer.view.watching === on) return;
    if (on) watchIntent.add(key); else watchIntent.delete(key);
    if (joined) writeRejoinMarker();
    const asked = sendSubscribe(key, on);
    posthog.capture('screen_watch_toggled', { watching: on, asked });
    // Show a watched tile only once the sharer has been asked. A frame dropped while the socket is down keeps
    // the intent and re-asserts on reconnect; until then the tile stays "click to watch" rather than promise a
    // picture nobody was asked for (spec §6.5). Stopping always takes effect at once.
    if (on && !asked) return;
    peer.watchedAt = Date.now(); peer.shareSoundChecks = 0;
    setView(peer, { watching: on, shareKbps: 0, shareFormat: null, shareSound: false });
  }

  /** Fullscreen on one share unsubscribes every other (spec §6.5); leaving fullscreen does nothing. */
  function watchOnly(key: string): void {
    for (const p of peers.values()) if (p.key !== key && p.view.watching) watch(p.key, false);
    watch(key, true);
  }

  const shareStreamOf = (key: string): MediaStream | undefined => shareStreams().get(key);

  // ---- actions
  let joining = false;
  /** Leave came while the join was under way: it is to end without a call (ticket 47, another room's call was joined meanwhile). */
  let joinAbandoned = false;
  /** Join from the button, or as a Rejoin from the marker a reload left behind: the same steps without the click. */
  async function join(rejoin?: RejoinMarker): Promise<void> {
    // A join left while its microphone opens is still under way, and wanted again: it goes on. Left later, while it waits
    // for its answer, it has already ended by the next click (the wait ends at once, the rest follows in a microtask).
    if (joining && joinAbandoned) { joinAbandoned = false; return; }
    if (joined || joining) return;
    joining = true;
    joinAbandoned = false;
    mirrorAudioSettings();
    setJoinError(null);
    setMicProblem(null);
    try {
      try {
        await openMicrophone(); // first: a live capture is what lets the audio below start without a gesture
      } catch (e) {
        // No microphone, or none allowed: join anyway, to listen. The join click lets the call's sound play; a Rejoin may need one.
        setMicProblem(micProblemOf(e));
        posthog.capture('microphone_unavailable', { error: e instanceof Error ? e.name : 'unknown', rejoin: !!rejoin });
        const ctx = callContext();
        if (ctx.state === 'suspended') audioRestart!.startAgain();
      }
      if (joinAbandoned) { endJoinWithoutCall(); return; }
      if (rejoin) tryUnlockSound();
      room.declare({ t: 'mute', muted: muted() || !voiceTrack }); // the join says it, and every join again after a reconnect
      const reply = await declareJoin();
      if (joinAbandoned) { endJoinWithoutCall(); return; }
      if (!reply) {
        // The server may have taken the join and lost only its answer: Leave, so it does not list me in a call I am not in.
        endJoinWithoutCall();
        setJoinError('The server did not answer the join request.');
        posthog.capture('join_error', { reason: 'server_no_answer' });
        return;
      }
      if (rejoin) {
        // Watched shares come back: intents set before reconcile builds the connections are subscribed as each one appears.
        // Only for friends still sharing, or a later share of theirs would start flowing to me without a click.
        const sharing = new Set(untrack(room.people).filter((p) => p.sharing).map((p) => p.publicKey));
        for (const key of rejoin.watching) if (sharing.has(key)) watchIntent.add(key);
        if (audioCtx?.state === 'suspended') setAudioBlocked(true);
      } else if (contextPlays) {
        // No element's play() can be refused where the context plays the call, which is what showed "Click to hear the
        // call" after a join: a context the browser still holds back is the sign instead.
        const seq = myJoinSeq;
        setTimeout(() => { if (joined && myJoinSeq === seq && !untrack(audioBlocked) && audioCtx?.state === 'suspended') setAudioBlocked(true); }, CONTEXT_BLOCKED_AFTER_MS);
      }
      setInCall(true);
      invariants.start();
      writeRejoinMarker();
      heartbeat = setInterval(writeRejoinMarker, REJOIN_HEARTBEAT_MS);
      exposeDevHook();
      posthog.capture('call_joined', { rejoin: !!rejoin, microphone: !!voiceTrack });
      reconcile(untrack(room.people));
    } finally {
      joining = false;
    }
  }

  /**
   * A join that ends without a call leaves nothing behind: no question to the server still open or asked again, no Leave
   * missing where the join already went out (the server may have me in its call, its answer only slow), no microphone.
   */
  function endJoinWithoutCall(): void {
    joinAgain = null;
    pending.get('call')?.cancel();
    room.leave();
    setMicProblem(null);
    closeMicrophone();
  }

  function leave(): void {
    // A Rejoin still waiting for its socket, or under way, is not wanted either, nor on the next reload.
    if (pendingRejoin || (joining && !joined)) { pendingRejoin = null; if (rejoinFor(local.read(REJOIN_KEY), room.roomId, Date.now())) local.remove(REJOIN_KEY); }
    // A join under way ends where it stands: its answer, however late, finds nobody waiting (ticket 47).
    if (joining && !joined) { joinAbandoned = true; joinAgain = null; pending.get('call')?.cancel(); return; }
    if (!joined) return;
    posthog.capture('call_left');
    stopShare(false); // the server clears the sharing flag on leave
    room.leave();
    // A declaration after a reconnect may still wait for its answer: nobody wants it now, nor to have it asked again
    // while the next join opens the microphone, nor its late answer.
    joinAgain = null;
    pending.get('call')?.cancel();
    pending.get('ice')?.cancel(); // fresh credentials for peers about to close: the server sends no answer after the Leave
    for (const key of [...peers.keys()]) closePeer(key);
    stopOutput();
    attempts.clear();
    watchIntent.clear(); // joining again starts with every tile at "click to watch", not with yesterday's subscriptions
    clearInterval(heartbeat);
    local.remove(REJOIN_KEY); // a deliberate Leave (or another tab taking over) means no Rejoin
    setAudioBlocked(false);
    setInCall(false);
    invariants.stop();
    myJoinSeq = null;
    setMicProblem(null);
    closeMicrophone();
  }

  function closeMicrophone(): void {
    stopMicTest('leave');
    if (clip) URL.revokeObjectURL(clip);
    clip = null;
    setHasClip(false);
    stopNoiseRemoval();
    sentVoice = null;
    wiredVoice = null;
    voiceTrack?.stop();
    localStream?.getTracks().forEach((t) => t.stop());
    sources.get('me')?.disconnect(); sources.delete('me');
    voiceTrack = null; localStream = null; localAnalyser = null;
    setSpeakingSelf(false);
  }

  /** Unmute in a call without a microphone: ask for one again, inside the click. */
  let micRetry = false;
  async function retryMicrophone(): Promise<boolean> {
    if (micRetry) return false;
    micRetry = true;
    try {
      await openMicrophone();
    } catch (e) {
      setMicProblem(micProblemOf(e));
      return false;
    } finally {
      micRetry = false;
    }
    if (!joined) { closeMicrophone(); return false; } // left while the browser asked
    setMicProblem(null);
    posthog.capture('microphone_opened_later');
    return true;
  }

  async function setMuted(m: boolean): Promise<void> {
    stopMicTest('mute', m);
    if (!m && joined && !voiceTrack && !(await retryMicrophone())) return;
    setMutedSignal(m);
    local.set('muted', String(m));
    if (voiceTrack) voiceTrack.enabled = !m;
    if (voice) voice.track.enabled = !m;
    room.declare({ t: 'mute', muted: m }); // the room says it once I am in the call, or my join does
    posthog.capture('mute_toggled', { muted: m });
  }

  onCleanup(() => {
    unsubscribe();
    window.removeEventListener('pagehide', onPageHide);
    navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    document.removeEventListener('visibilitychange', onTestHidden);
    document.removeEventListener('visibilitychange', onMicShown);
    clearInterval(statsTimer);
    clearInterval(voiceTimer);
    clearInterval(clockTimer);
    clearInterval(speakingTimer);
    clearInterval(playbackTimer);
    if (outputMeter) clearInterval(outputMeter.timer);
    invariants.stop();
    leave();
    silent?.stop();
    audioCtx?.close();
  });

  // Inspection hook for the Playwright suite (e2e/) and the dev server. Absent in the builds friends get.
  // Every room has a call object; the hook follows the one you joined last.
  const exposeDevHook = () => {
    if (!exposeHooks) return;
    (window as unknown as { __dave?: unknown }).__dave = {
      peers: () => [...peers.values()].map((p) => ({ name: p.name, ice: p.pc.iceConnectionState, conn: p.view.conn, relayOnly: p.relayOnly, generation: p.generation, iceRestarts: p.iceRestarts, stuck: attempts.get(p.key)?.stalled ?? 0, audioBytesIn: p.view.audioBytesIn, speaking: p.view.speaking, videoBytesIn: p.videoBytesIn, watching: p.view.watching, shareLive: p.view.shareLive, subscribedToMe: p.viewsMyShare, transceivers: p.pc.getTransceivers().length, rttMs: p.view.rttMs, asksLowVoice: p.asksLowVoice, sendsRed: p.sendsRed,
        signaling: p.pc.signalingState, remoteUfrag: /a=ice-ufrag:(\S+)/.exec(p.pc.remoteDescription?.sdp ?? '')?.[1] ?? null,
        voiceBufferMs: (p.pc.getTransceivers()[SLOT_INDEX.voice]?.receiver as (RTCRtpReceiver & { jitterBufferTarget?: number | null }) | undefined)?.jitterBufferTarget ?? null, adaptiveMs: bufferMs(p.buffer), lastWindow: p.lastWindow })),
      share: () => untrack(() => ({
        settings: shareSettings(),
        outgoing: outgoing(),
        track: shareVideo ? { ...shareVideo.getSettings(), contentHint: shareVideo.contentHint } : null,
        senders: [...peers.values()].map((p) => { const params = p.tx[SLOT_INDEX.shareVideo]?.sender.getParameters(); const e = params?.encodings?.[0]; return { name: p.name, active: e?.active, maxBitrate: e?.maxBitrate, maxFramerate: e?.maxFramerate, scale: e?.scaleResolutionDownBy, degradation: (params as { degradationPreference?: string } | undefined)?.degradationPreference }; }),
      })),
      audio: () => untrack(() => ({
        settings: audioSettings(), track: voiceTrack?.getSettings() ?? null, noiseRemoval: noiseRemoval(), mode: audioSettings().noiseRemoval, kind: voice?.kind ?? null, path: voice?.path ?? null, stop: noiseRemovalStop(), load: voiceLoad, deliveredMs: deliveredMs(sentVoice),
        sending: !sentVoice ? null : sentVoice === voice?.track ? 'processed' : 'microphone', level: lastLevel,
      })),
      micTest: () => ({
        phase: testing, clip: !!clip, playing: !testOut.paused, sink: (testOut as HTMLAudioElement & { sinkId?: string }).sinkId ?? '',
        follows: !monitor?.track ? null : monitor.track === voice?.track ? 'processed' : 'microphone', level: monitor ? levelOf(monitor.analyser) : null, wire: !wiredVoice ? null : wiredVoice === silent ? 'silence' : 'voice',
      }),
      /** The last recording decoded: how long, and how loud at its loudest 100 ms. */
      micTestClip: async () => {
        if (!clip || !audioCtx) return null;
        const buf = await audioCtx.decodeAudioData(await (await fetch(clip)).arrayBuffer());
        const data = buf.getChannelData(0), step = Math.round(buf.sampleRate / 10);
        let peak = 0;
        for (let i = 0; i + step <= data.length; i += step) { let sum = 0; for (let j = i; j < i + step; j++) sum += data[j]! * data[j]!; peak = Math.max(peak, Math.sqrt(sum / step)); }
        return { seconds: buf.duration, peak };
      },
      playback: () => untrack(() => ({ context: audioCtx?.state ?? null, clock: audioCtx?.currentTime ?? null, cues: cueState(), blocked: audioBlocked(), via: contextPlays ? 'context' : 'element', output: output.srcObject ? !output.paused : null, paused: [...peers.values()].map((p) => ({ name: p.name, keepAlive: p.keepAlive.paused })) })),
      /**
       * The loudest the call's mix has been since first asked, as what plays the call gets it (reports of 2026-11-26), and
       * the voices that play from elements of their own (`voiceElements`) at their gains, which are their volumes: the louder
       * of the two, or with 'mix' the mix alone; `fresh` starts both over.
       */
      loudestOutput: (part?: 'mix', fresh = false) => {
        if (!bus || !audioCtx) return null;
        if (!outputMeter) {
          const mixed = audioCtx.createAnalyser(), voices = audioCtx.createAnalyser();
          mixed.fftSize = voices.fftSize = 512;
          bus.connect(mixed);
          const own = new Map<GainNode, Peer>();
          const meter = { mix: 0, elements: 0, timer: setInterval(() => {
            for (const p of peers.values()) {
              const g = p.voiceGain;
              if (!g || !!p.ownOutput === own.has(g)) continue;
              if (p.ownOutput) { own.set(g, p); g.connect(voices); } else { own.delete(g); g.disconnect(voices); }
            }
            meter.mix = Math.max(meter.mix, levelOf(mixed));
            meter.elements = Math.max(meter.elements, levelOf(voices));
          }, 20) };
          outputMeter = meter;
        }
        if (fresh) outputMeter.mix = outputMeter.elements = 0;
        return part === 'mix' ? outputMeter.mix : Math.max(outputMeter.mix, outputMeter.elements);
      },
      /** Pauses the element that plays the call, or `name`'s voice where an element of its own plays it, as a browser that stops it on its own does (reports of 2026-11-22). */
      pauseOutput: (name?: string) => {
        const el = name === undefined ? output : [...peers.values()].find((p) => p.name === name && p.ownOutput)?.keepAlive;
        if (!el?.srcObject) return 'nothing plays';
        el.pause();
        return 'paused';
      },
      volumes: () => ({ master: untrack(audioSettings).masterVolume, peers: [...peers.values()].map((p) => ({ name: p.name, voiceGain: heardGain(p), shareGain: p.shareGain?.gain.value ?? null, view: p.view.volume, shareView: p.view.shareVolume, shareSoundChecks: p.shareSoundChecks })), sink: callSink() }),
      dropSocket: () => room.dropSocket(),
      /** Fails the call's AudioContext ('call') or the cues' ('cues') as Chromium does when the audio device errs; `stuck`, as after a start that failed again (hooks.ts). */
      failAudio: async (which: 'call' | 'cues', stuck = false) => {
        const c = which === 'call' ? audioCtx : cueContext();
        if (!c) return 'no context';
        await failAudioContext(c, stuck);
        return 'failed';
      },
      /** Asks the Worker for the relay's usage now, rather than on the next round (client/relay.ts). */
      refreshRelayUsage: () => refreshRelayUsage(),
      /** What the stuck-connecting watchdog does, on demand (ticket 22): tear the connection to `name` down and offer again from a fresh one; `stalled` attempts already counted make the rebuild relay-only. */
      rebuild: async (name: string, stalled = 0) => {
        const peer = [...peers.values()].find((p) => p.name === name);
        if (!peer) return 'no such peer';
        if (!await rebuildPeer(peer, stalled, () => true)) return peers.has(peer.key) ? 'not rebuilt' : 'closed, not rebuilt';
        return `rebuilt ${name}, relayOnly=${peers.get(peer.key)?.relayOnly}`;
      },
      /** The end of the grace period for a friend who lost the server (ticket 31), on demand instead of after PEER_GRACE_MS: 'kept' or 'closed'. */
      expireGrace: (name: string) => {
        const peer = [...peers.values()].find((p) => p.name === name);
        if (!peer?.link.lost) return 'not lost';
        act(peer, { do: 'cancel', timer: 'grace' });
        recover(peer, { on: 'timer', timer: 'grace', ice: peer.pc.iceConnectionState, connection: peer.pc.connectionState });
        return peers.has(peer.key) ? 'kept' : 'closed';
      },
      /** Makes the sent voice read `factor` of real time from now on, as a USB-C headset did (ticket 37). */
      skewVoiceClock: (factor: number) => { clockSkew = factor; },
      /** Makes the worker's readings say it loses frames (or carries a load) from now on (ticket 37 follow-up); `{}` stops it. */
      strainVoice: (load: Partial<VoiceLoad>) => { loadOverride = load; },
      diagnostics,
      /** An ICE restart toward `name` now, as after a failed or long-disconnected path: a new offer on the same connection. */
      restartIce: (name: string) => {
        const peer = [...peers.values()].find((p) => p.name === name);
        if (!peer) return 'no such peer';
        void restartIce(peer);
        return 'restarting';
      },
      /** My share ends as from the browser's own "stop sharing" control, which no frozen room can hold back. */
      endShare: () => { if (!shareVideo) return 'not sharing'; shareVideo.dispatchEvent(new Event('ended')); return 'ended'; },
      /** My microphone ends under the call, as Chrome's on Android once the phone froze it in the background (ticket 112). */
      endMicrophone: () => { const t = voiceTrack; if (!t) return 'no microphone'; t.stop(); t.dispatchEvent(new Event('ended')); return 'ended'; },
      /** What the invariant watchdog reported in this tab (quality ticket 04). */
      invariants: () => invariants.violations(),
      /** Sets a gain node of `name` off what their controls say, as a path that forgot applyGain would: 'voice' or 'share'. */
      detuneGain: (name: string, kind: 'voice' | 'share', value: number) => {
        const peer = [...peers.values()].find((p) => p.name === name);
        const node = kind === 'voice' ? peer?.voiceGain : peer?.shareGain;
        if (!node) return 'no such gain';
        node.gain.value = value;
        if (kind === 'voice' && peer!.ownOutput) peer!.keepAlive.volume = Math.min(1, value);
        return 'detuned';
      },
      /** Brings back the tile that stayed on "Opening…" (problem report of Oct 3) for `name`'s share: it never shows live again. */
      holdOpening: (name: string) => {
        const peer = [...peers.values()].find((p) => p.name === name);
        if (!peer) return 'no such peer';
        peer.holdOpening = true;
        setView(peer, { shareLive: false });
        return 'holding';
      },
      /** Tells the call the handshake with `name` failed while ICE stays connected, as a browser would; returns the badge's state right after. */
      failHandshake: (name: string) => {
        const peer = [...peers.values()].find((p) => p.name === name);
        if (!peer) return 'no such peer';
        Object.defineProperty(peer.pc, 'connectionState', { get: () => 'failed', configurable: true });
        try { recover(peer, { on: 'connection', ice: peer.pc.iceConnectionState, connection: peer.pc.connectionState }); } finally { delete (peer.pc as { connectionState?: unknown }).connectionState; }
        return peer.view.conn;
      },
      /** Closes the connection to `name` underneath the call, as a path that forgot closePeer would: no state event fires, the badge stays. */
      closeQuietly: (name: string) => {
        const peer = [...peers.values()].find((p) => p.name === name);
        if (!peer) return 'no such peer';
        peer.pc.close();
        return 'closed';
      },
      state: () => ({ inCall: joined, joining, joinError: untrack(joinError), myJoinSeq, role: untrack(me)?.role ?? null, participants: untrack(room.people).filter((p) => p.role === 'participant').map((p) => `${p.name}#${p.joinSeq}`) }),
    };
  };
  exposeDevHook();

  return {
    inCall, muted: () => muted() || micProblem() !== null, micProblem, views, speakingSelf, joinError, join: () => join(), leave, setMuted, myJoinSeq: () => myJoinSeq, audioBlocked, unblockAudio,
    noiseRemoval, noiseRemovalStop, voiceLevel,
    micTest, hasMicTestClip: hasClip, canRecordMicTest: typeof MediaRecorder !== 'undefined', hearYourself, recordMicTest, playMicTest, stopMicTest,
    sharing, shareError, outgoing, startShare, stopShare, watch, watchOnly, shareStreamOf,
    shareSettings, changeShare, audioSettings, changeAudio, viewerSettings, setViewerSettings, devices, refreshDevices, canPickSpeaker,
    setVolume, setShareVolume, canPickSpeakerDialog, pickSpeaker,
    diagnostics, reportBlackShare,
  };
}
