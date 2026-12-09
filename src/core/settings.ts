// Share, audio, and viewer settings (spec §6.1, §6.3, §6.4): plain data, defaults,
// and the WebRTC parameters derived from them. Runtime-neutral so it can be unit-tested.
import { SHARE_BUDGET_BPS, SHARE_CEILING_BPS, perViewerBitrate } from './mesh';
import { DEFAULT_VOICE_REPAIR, VOICE_REPAIRS, type VoiceRepair } from './voicerepair';

export type Degradation = 'balanced' | 'maintain-framerate' | 'maintain-resolution';
export type FrameRate = 15 | 30 | 60;
/** Maximum height in pixels; 0 means native. */
export type MaxHeight = 0 | 1080 | 720;

export type ShareSettings = {
  frameRate: FrameRate;
  maxHeight: MaxHeight;
  degradation: Degradation;
  /** Sharer upload budget across all viewers, bits per second. */
  budgetBps: number;
  /** Per-viewer ceiling, bits per second. */
  ceilingBps: number;
};

// Out of the box: native resolution at 60 fps, and under pressure the picture stays sharp rather than smooth.
// There are no named profiles; frame rate and resolution are set directly.
export const DEFAULT_SHARE: ShareSettings = { frameRate: 60, maxHeight: 0, degradation: 'maintain-resolution', budgetBps: SHARE_BUDGET_BPS, ceilingBps: SHARE_CEILING_BPS };

export function withChange(s: ShareSettings, change: Partial<ShareSettings>): ShareSettings {
  return { ...s, ...change };
}

/** Structural subset of MediaTrackConstraints, so this module needs no DOM types. */
export type TrackConstraints = { frameRate: { ideal: number; max: number }; height?: { max: number } };

/** Track constraints for the live display-capture track (applied with applyConstraints). */
export function trackConstraints(s: ShareSettings): TrackConstraints {
  const c: TrackConstraints = { frameRate: { ideal: s.frameRate, max: s.frameRate } };
  if (s.maxHeight) c.height = { max: s.maxHeight };
  return c;
}

/** The encoder's content hint follows the degradation choice: framerate-first means motion, anything else is detail. */
export function contentHint(s: ShareSettings): 'detail' | 'motion' {
  return s.degradation === 'maintain-framerate' ? 'motion' : 'detail';
}

/** Per-viewer encoding for one connection: active follows their subscription, bitrate the budget split, scale their request. */
export function shareEncoding(s: ShareSettings, viewers: number, viewerScale: number): { maxBitrate: number; maxFramerate: number; scaleResolutionDownBy: number; degradationPreference: Degradation } {
  return {
    maxBitrate: perViewerBitrate(viewers, s.budgetBps, s.ceilingBps),
    maxFramerate: s.frameRate,
    scaleResolutionDownBy: Math.max(1, viewerScale),
    degradationPreference: s.degradation,
  };
}

export type AudioSettings = {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  /** Device ids; empty means the browser default. */
  microphoneId: string;
  speakerId: string;
  /** Master volume for everyone's voice and share audio, 0 to MAX_VOLUME; multiplied with each participant's local volume. */
  masterVolume: number;
  /**
   * Noise removal on the outgoing voice, with the voice gate after it (ticket 26): Full is RNNoise on the float copies
   * of its weights, Light the same network on its 8-bit ones (ticket 106; a spectral filter from ticket 104 until then).
   * Stored in two places: on or off as a boolean in
   * `audioSettings`, which the app before ticket 104 reads, and the pick of the three under a key of its own
   * (`noiseRemovalFrom`).
   */
  noiseRemoval: NoiseRemovalMode;
  /** Voice probability at which the gate opens, 0 to MAX_VOICE_THRESHOLD; 0 lets everything through. */
  voiceThreshold: number;
  /** Voice at about a third of the data both ways, for a slow or overloaded line (ticket 27, core/lowvoice.ts). */
  lowBandwidthVoice: boolean;
  /** How lost voice packets are made up for, both ways (ticket 34, core/voicerepair.ts). */
  voiceRepair: VoiceRepair;
};
export const MAX_VOICE_THRESHOLD = 0.95;
export const DEFAULT_VOICE_THRESHOLD = 0.5;
export type NoiseRemovalMode = 'full' | 'light' | 'off';
export const NOISE_REMOVAL_MODES: readonly NoiseRemovalMode[] = ['full', 'light', 'off'];
/** What runs while noise removal is on. */
export type NoiseRemovalKind = Exclude<NoiseRemovalMode, 'off'>;
/**
 * Light since 2026-12-09 (Daniel's call): RNNoise on its 8-bit weights (ticket 106). Full from 2026-12-07, after the
 * spectral Light of ticket 104 let typing through.
 */
export const DEFAULT_NOISE_REMOVAL: NoiseRemovalMode = 'light';
export const DEFAULT_AUDIO: AudioSettings = {
  echoCancellation: true, noiseSuppression: true, autoGainControl: true, microphoneId: '', speakerId: '', masterVolume: 1, noiseRemoval: DEFAULT_NOISE_REMOVAL, voiceThreshold: DEFAULT_VOICE_THRESHOLD, lowBandwidthVoice: false, voiceRepair: DEFAULT_VOICE_REPAIR,
};
/** Noise removal stands in for the browser's own noise suppression, so either one counts. */
export const processingIsDefault = (a: AudioSettings): boolean => a.echoCancellation && a.autoGainControl && (a.noiseRemoval !== 'off' || a.noiseSuppression);
/**
 * The browser's capture processing for the microphone. Its noise suppression steps aside while noise removal runs:
 * both at once muffle the voice. `removing`: noise removal is on and this browser can run it.
 */
export const captureProcessing = (a: AudioSettings, removing: boolean): Pick<AudioSettings, 'echoCancellation' | 'noiseSuppression' | 'autoGainControl'> => ({
  echoCancellation: a.echoCancellation, noiseSuppression: a.noiseSuppression && !removing, autoGainControl: a.autoGainControl,
});

export type ViewerSettings = {
  /** Low latency: a small jitter buffer target in ms on share receivers; 0 means browser default. */
  jitterBufferTargetMs: number;
};
export const DEFAULT_VIEWER: ViewerSettings = { jitterBufferTargetMs: 0 };
export const LOW_LATENCY_MS = 100;

type Validators<T> = Partial<{ [K in keyof T]: (v: unknown) => v is T[K] }>;
const oneOf = <V,>(...allowed: readonly V[]) => (v: unknown): v is V => allowed.includes(v as V);
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Parse a stored JSON blob against defaults: unknown fields are dropped, ill-typed or invalid fields fall back to the default. */
export function parseSettings<T extends object>(defaults: T, raw: string | null, valid: Validators<T> = {}): T {
  if (!raw) return defaults;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out = { ...defaults } as Record<string, unknown>;
    for (const k of Object.keys(defaults) as Array<keyof T & string>) {
      if (!(k in v)) continue;
      const check = valid[k] as ((x: unknown) => boolean) | undefined;
      const ok = check ? check(v[k]) : typeof v[k] === typeof (defaults as Record<string, unknown>)[k];
      if (ok) out[k] = v[k];
    }
    return out as T;
  } catch {
    return defaults;
  }
}

export const parseShareSettings = (raw: string | null): ShareSettings =>
  parseSettings(DEFAULT_SHARE, raw, {
    frameRate: oneOf<FrameRate>(15, 30, 60),
    maxHeight: oneOf<MaxHeight>(0, 1080, 720),
    degradation: oneOf<Degradation>('balanced', 'maintain-framerate', 'maintain-resolution'),
    budgetBps: positive,
    ceilingBps: positive,
  });
/** What the `audioSettings` key holds: noise removal there is on or off, as the app before ticket 104 knows it. */
export type StoredAudioSettings = Omit<AudioSettings, 'noiseRemoval'> & { noiseRemoval: boolean };
const DEFAULT_STORED_AUDIO: StoredAudioSettings = { ...DEFAULT_AUDIO, noiseRemoval: true };
export const parseAudioSettings = (raw: string | null): StoredAudioSettings =>
  parseSettings(DEFAULT_STORED_AUDIO, raw, {
    masterVolume: (v): v is number => typeof v === 'number' && clampVolume(v) === v,
    voiceThreshold: (v): v is number => typeof v === 'number' && v >= 0 && v <= MAX_VOICE_THRESHOLD,
    voiceRepair: oneOf<VoiceRepair>(...VOICE_REPAIRS),
  });

/**
 * The `noiseRemovalChoice` key (`noiseRemovalPick` of 2026-12-07 and the `noiseRemoval` key of ticket 104 before it): the noise removal picked, and what `audioSettings` said of it (`oldOn`) when this
 * was written. The two are written together, so an `audioSettings` that says otherwise was changed since by the app
 * before ticket 104, after a rollback.
 */
export type NoiseRemovalPick = { mode: NoiseRemovalMode; oldOn: boolean };
export const parseNoiseRemovalPick = (raw: string | null): NoiseRemovalPick | null => {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<NoiseRemovalPick> | null;
    return v && NOISE_REMOVAL_MODES.includes(v.mode as NoiseRemovalMode) && typeof v.oldOn === 'boolean' ? { mode: v.mode!, oldOn: v.oldOn } : null;
  } catch {
    return null;
  }
};
/**
 * The noise removal to run, from `audioSettings`'s on or off (`oldOn`) and the `noiseRemovalChoice` key, and the pick
 * to store when it is not stored yet:
 * - nothing picked yet: Light, whatever `audioSettings` or the older keys (`noiseRemoval`, `noiseRemovalPick`) say,
 *   once (2026-12-09: everyone onto the 8-bit Light, the friends who had switched noise removal off or picked Full
 *   too). Stored at once, so a friend who picks something else afterwards keeps it.
 * - `audioSettings` changed by an older app since (a rollback): what it says, Light for on, off for off.
 * - otherwise the pick.
 * `audioSettings` keeps its on or off as it was: only a pick in the panel writes it, so a rollback finds what it left.
 */
export function noiseRemovalFrom(oldOn: boolean, pick: NoiseRemovalPick | null): { mode: NoiseRemovalMode; store: NoiseRemovalPick | null } {
  if (!pick) return { mode: DEFAULT_NOISE_REMOVAL, store: { mode: DEFAULT_NOISE_REMOVAL, oldOn } };
  if (pick.oldOn !== oldOn) { const mode = oldOn ? DEFAULT_NOISE_REMOVAL : 'off'; return { mode, store: { mode, oldOn } }; }
  return { mode: pick.mode, store: null };
}
export const parseViewerSettings = (raw: string | null): ViewerSettings =>
  parseSettings(DEFAULT_VIEWER, raw, { jitterBufferTargetMs: (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 });

/** Turn a typed-in megabit value into bits per second, clamped; NaN or nonsense keeps the previous value. */
export function mbpsToBps(input: string, previousBps: number, minMbps: number, maxMbps: number): number {
  if (input.trim() === '') return previousBps; // Number('') is 0, not NaN
  const n = Number(input);
  if (!Number.isFinite(n)) return previousBps;
  return Math.round(Math.min(maxMbps, Math.max(minMbps, n)) * 1_000_000);
}

/** Shared with the CSS breakpoint in styles.css (700px): phones ask for downscaled shares and stack the layout. */
export const SMALL_SCREEN_QUERY = '(max-width: 700px)';

/**
 * Local per-participant volume (spec §6.1 addition): 0 to MAX_VOLUME (100 percent), default 1. Clamps anything else: a
 * louder volume saved before the ceiling came down plays at 100 percent. Ticket 96: an element plays no louder, and a
 * friend's voice now plays from one, some 30 ms sooner than through the call's context.
 */
export const MAX_VOLUME = 1;
export function clampVolume(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_VOLUME, Math.max(0, n));
}

/** Parse the stored volume map (public key to volume), dropping junk. */
export function parseVolumes(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    if (typeof v === 'object' && v !== null) for (const [k, val] of Object.entries(v)) if (typeof val === 'number') out[k] = clampVolume(val);
    return out;
  } catch {
    return {};
  }
}

/**
 * The watch party's volume on this device, as YouTube's player takes it: 0 to 100 (client/party.ts). 100, the player's
 * own, until set; anything else stored reads as its nearest.
 */
export function parsePartyVolume(raw: string | null): number {
  const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : 100;
}
