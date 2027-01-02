/**
 * Everything this app keeps in a browser, in one place (quality ticket 02). Runtime-neutral: plain data and parsers.
 *
 * Stored state outlives a deploy. A changed default reaches only browsers that never stored the setting, and a changed
 * shape meets values written in the old one. So every key is listed here with the parser all its reads go through and
 * fixtures of what browsers hold, and test/storedstate.test.ts snapshots each key's default, the shape its parser
 * returns, and what every fixture parses to. Changing any of them fails that test, which says what to do next.
 *
 * - A new key: add it here first. `local`, `idbGet` and `idbSet` (client/storage.ts) only take keys listed here.
 * - A new stored shape: add a fixture in it, and keep the old fixtures: they are what browsers out there still hold. A
 *   shape the app before it cannot read goes under a new key, the old key left as it is, so a rollback finds its data.
 *
 * Not listed: what posthog-js stores itself (`ph_*`, removed when telemetry is off, client/posthog.ts) and the service
 * worker's caches, which are named per build (client/sw.ts).
 */
import { parseAtlas } from './haulatlas';
import { parsePerson } from './gloam';
import { parseOwnHart } from './gloamfriend';
import { parseSound } from './gloamloud';
import { parseGraphics } from './haulgraphics';
import { parseBuddy, parseChick, parseCups, parseOutfit, parseRun, parseSailor, parseSkipper, parseVolley, parseVoyage } from './haulsave';
import { parseRecentEmoji } from './emoji';
import { parseContacts } from './names';
import { normalisePicture } from './protocol';
import { parseRejoinMarker } from './rejoin';
import { parseStoredRooms } from './rooms';
import { parseHistory, parsePrivateThreads } from './chatlog';
import { parseRecentReactions, parseStoredReactions } from './reaction';
import { parseBigIndex, parseFileIndex, parsePartialPull } from './attachment';
import { parseUnsent } from './unsent';
import { parseStoredChanges, parseUnsentChanges } from './change';
import { parseCounts, parseOpenCalls, parseRoomThemes } from './unread';
import { parsePairKeys } from './pairs';
import { parsePushInbox, parsePushOpen, parsePushPlace, parsePushSetup, parsePushSub } from './push';
import { parseAudioSettings, parseNoiseRemovalPick, parsePartyVolume, parseShareSettings, parseViewerSettings, parseVolumes } from './settings';

/** A stored key: what it holds, the parser every read goes through, and stored values from the wild. */
export type StoredKey<Raw> = {
  /** What it holds and where it is read and written. */
  about: string;
  /** The parser every read goes through. None when the value is not ours to parse (see `about`). */
  parse: ((raw: Raw) => unknown) | null;
  /**
   * Values as browsers hold them, one per stored format, each named `YYYY-MM-DD, why`: the day the format began. The
   * newest date is today's format. Copied from the format of the time and never edited: a browser that last wrote one
   * still has it.
   */
  fixtures: Record<string, Raw>;
  /** The stored value is a map whose keys are data (friend keys), so its shape is that of its values. */
  map?: true;
};

/** A plain string, read as it is. */
export const text = (raw: string | null): string | null => raw;
/** A yes/no flag, stored as 'true'; anything else is no. */
export const flag = (raw: string | null): boolean => raw === 'true';
/** The answer to "Want to help me find bugs?"; null while not asked. */
export const consent = (raw: string | null): 'on' | 'off' | null => (raw === 'on' || raw === 'off' ? raw : null);
export const picture = (raw: string | null): string | null => (raw ? normalisePicture(raw) : null);

/** localStorage, through `local` in client/storage.ts, which adds the `dave.` prefix. A missing value reads as null. */
export const LOCAL = {
  haulAtlas: {
    about: "HAUL expedition checkpoints, current sea and forge level (client/haul.ts).",
    parse: parseAtlas,
    fixtures: { "2026-12-17, mid crossing": '{"route":12,"leg":2,"fish":4,"special":5,"forge":1,"sea":2}' },
  },
  haulSkipper: {
    about: 'My HAUL skipper since every day is a voyage of its own: the day’s boat, coins, charms and notices, and what stays of them (client/haul.ts).',
    parse: parseSailor,
    fixtures: { '2026-12-23, second voyage': '{"coins":1890,"hull":1,"net":2,"reel":1,"luck":0,"paid":1798012800000,"landed":57,"best":[12,30,0,0,14],"gold":[4],"shared":[1],"wrecks":["abcd1234/3"],"today":[0,1,30],"beta":true,"day":20810,"haul":4200,"charms":[2],"cards":[4,9,0],"done":[12,0,4,0,1],"dealt":false,"shells":6,"top":4,"log":[{"day":20809,"haul":812000,"hull":3,"shells":2}],"heard":[{"who":"abcd1234","name":"Bob","haul":9100,"hull":2}]}' },
  },
  haulExpedition: {
    about: 'My boat, earnings and discoveries in HAUL from the Atlas to the daily voyages. The first of those starts from its logbook and rank; left as it was (client/haul.ts).',
    parse: parseVoyage,
    fixtures: { '2026-12-18, second boat': '{"beta":true,"coins":1890,"hull":1,"net":2,"reel":1,"luck":0,"paid":1797600000000,"landed":7,"best":[12,30,0,0,14],"gold":[4],"shared":[1],"wrecks":["abcd1234/3"]}' },
  },
  haulCompanion: {
    about: 'The creature travelling with my HAUL boat since the Atlas, or -1 to sail alone (client/haul.ts).',
    parse: parseBuddy,
    fixtures: { '2026-12-18, a puffer': '2', '2026-12-18, sent home': '-1' },
  },
  haulOutfit: {
    about: 'What my HAUL skipper wears, as a place in OUTFITS (core/haul.ts). Missing until one is chosen (client/haul.ts).',
    parse: parseOutfit,
    fixtures: { '2026-12-18, party hat': '1' },
  },
  haulRun: {
    about: 'My longest run of catches in HAUL with no fish lost between them (client/haul.ts).',
    parse: parseRun,
    fixtures: { '2026-12-19, twelve in a row': '12' },
  },
  haulCups: {
    about: 'How many of HAUL’s derbies I have won (client/haul.ts).',
    parse: parseCups,
    fixtures: { '2026-12-23, three cups': '3' },
  },
  haulChick: {
    about: 'How many catches HAUL’s chick was there for, which is how far it has grown (client/haul.ts).',
    parse: parseChick,
    fixtures: { '2026-12-23, hatched and fed': '12' },
  },
  haulVolley: {
    about: 'The longest volley of HAUL’s beach ball I had a flipper in (client/haul.ts).',
    parse: parseVolley,
    fixtures: { '2026-12-24, twenty-three hits': '23' },
  },
  haulGraphics: {
    about: 'The graphics chosen for HAUL. Missing until then (client/haul.ts).',
    parse: parseGraphics,
    fixtures: { '2026-12-29, for a slow phone': 'low' },
  },
  gloamGraphics: {
    about: 'The graphics chosen for GLOAM. Missing until then (client/gloam.ts).',
    parse: parseGraphics,
    fixtures: { '2026-12-31, the first': 'high' },
  },
  gloamPerson: {
    about: 'Which of GLOAM’s people I chose to be. Missing until then: one that follows from my key (client/gloam.ts).',
    parse: parsePerson,
    fixtures: { '2027-01-01, the first choice': '3' },
  },
  gloamHart: {
    about: 'Which of GLOAM’s harts is my friend, by its number in the herds. Missing until one is (client/gloambond.ts).',
    parse: parseOwnHart,
    fixtures: { '2027-01-02, the first': '4' },
  },
  gloamSound: {
    about: 'How loud GLOAM is, where its slider stands from 0 to 1. Where the owner had it until it is moved (client/gloam.ts).',
    parse: parseSound,
    fixtures: { '2027-01-01, turned down': '0.65' },
  },
  gloamSteps: {
    about: 'Where the slider of GLOAM’s footsteps stood for the day it had one. They are as loud as the owner had them since; not read.',
    parse: text,
    fixtures: { '2027-01-01, nearly off': '0.1' },
  },
  haulBuddy: {
    about: 'The creature travelling with the boat in haulVoyage. Left as it was when everyone started over; not read.',
    parse: parseBuddy,
    fixtures: { '2026-12-17, a ray': '3', '2026-12-17, sent home': '-1' },
  },
  haulVoyage: {
    about: 'HAUL from the end of the beta to the Atlas. Left as it was when everyone started over; not read.',
    parse: parseVoyage,
    fixtures: { '2026-12-16, beta tester': '{"beta":true,"coins":42,"hull":1,"net":1,"reel":2,"luck":0,"paid":1797331000000,"landed":2,"best":[12,30],"gold":[1],"shared":[2],"wrecks":["abcd1234/1"]}' },
  },
  haul: {
    about: 'HAUL during its beta. Left as it was; whoever has one wears the beta star (client/haul.ts).',
    parse: parseSkipper,
    fixtures: { '2026-12-15, first boat': '{"coins":42,"hull":1,"net":1,"reel":2,"luck":0,"paid":1797331000000,"landed":2,"best":[12,30],"gold":[1],"shared":[2],"wrecks":["abcd1234/1"]}' },
  },
  name: { about: 'My display name (client/invite.ts).', parse: text, fixtures: { '2026-09-06': 'Daniel' } },
  picture: { about: 'My profile picture, one emoji (client/invite.ts).', parse: picture, fixtures: { '2026-09-10': '🦕' } },
  seenKeys: {
    about: 'The address book: keys I acknowledged, their name, since when, my nickname for them (client/contacts.ts).',
    parse: parseContacts,
    map: true,
    fixtures: {
      '2026-09-06, seen keys': '{"pkA":{"name":"Anna","since":1757160000000}}',
      '2026-09-09, nicknames': '{"pkA":{"name":"Anna","since":1757160000000,"nick":"Annie"},"pkB":{"name":"Ben","since":1757419200000}}',
    },
  },
  rooms: {
    about: 'The rooms this browser entered: secret, name, when (client/rooms.ts).',
    parse: parseStoredRooms,
    fixtures: { '2026-09-16, rooms': '[{"secret":"s3cr3t","name":"Friends","addedAt":1757930000000},{"secret":"0th3r","name":"Gaming","addedAt":1757940000000}]' },
  },
  room: { about: 'The secret of the selected room (client/rooms.ts).', parse: text, fixtures: { '2026-09-16, rooms': 's3cr3t' } },
  secret: { about: 'The one room secret from before rooms; folded into `rooms` on load and removed (client/rooms.ts).', parse: text, fixtures: { '2026-09-06': 's3cr3t' } },
  emojiRecent: { about: 'Emoji picked last, newest first (client/EmojiPicker.tsx).', parse: parseRecentEmoji, fixtures: { '2026-09-10': '["🎉","😀"]' } },
  reactionRecent: {
    about: "Emoji I reacted with last, newest first: a line's reaction bar shows the newest two not among its own (core/reaction.ts, client/reactions.ts).",
    parse: parseRecentReactions,
    fixtures: { '2026-12-11, reactions': '["🎉","👍","🙏"]' },
  },
  test: { about: 'Set by the e2e fixtures: this browser is a test account (client/posthog.ts).', parse: flag, fixtures: { '2026-09-10, e2e seed': 'true' } },
  unreadRooms: {
    about: "Texts that came while a room was not on screen, by room id, kept over a reload (core/unread.ts, client/room.ts).",
    parse: parseCounts,
    map: true,
    fixtures: { '2026-10-24, unread kept': '{"roomA":3}' },
  },
  unreadSince: {
    about: "When the oldest text counted in `unreadRooms` was written, by room id, the Room's clock: the log folds nothing from there on when the room is read (core/chatlog.ts, client/room.ts). A room of two is a room here.",
    parse: parseCounts,
    map: true,
    fixtures: { '2026-11-10, unread since': '{"roomA":1762700000000}' },
  },
  historyFrom: {
    about: "Where my history of a room starts, by room id, the Room's clock: when I joined it by its link (9007199254740991 until its first sync says when) or last cleared it. The server's history (ADR 0009) is asked for what came after it only (client/history.ts).",
    parse: parseCounts,
    map: true,
    fixtures: { '2026-11-07, history starts': '{"roomA":1762250000000,"roomB":9007199254740991}' },
  },
  historyForget: {
    about: "Rooms where what I wrote is to be deleted from the server's history (ADR 0009) and the server has not said all of it is gone, by room id: up to when, by the Room's clock, or 9007199254740991 for when the Room gets the ask (client/history.ts).",
    parse: parseCounts,
    map: true,
    fixtures: { '2026-11-07, deleting from the server': '{"roomA":9007199254740991,"roomB":1762250000000}' },
  },
  pairKeys: {
    about: "Friends' private text keys as they published them, signed and checked, by friend key, with their fingerprint: what each room of two is derived from, kept to reach a friend online in none of my rooms (ADR 0011, client/privates.ts).",
    parse: parsePairKeys,
    map: true,
    fixtures: { '2026-11-05, rooms of two': `{"${'A'.repeat(87)}":{"key":"${'k'.repeat(87)}","sig":"${'s'.repeat(86)}","fingerprint":"abc234"}}` },
  },
  historySynced: {
    about: "Up to when this browser had everything of a room, by room id, the Room's clock: a sync of the server's history (ADR 0009) asks from there (client/history.ts).",
    parse: parseCounts,
    map: true,
    fixtures: { '2026-11-04, server history': '{"roomA":1762250000000}' },
  },
  changesSynced: {
    about: "The same for an app that takes edits and deletes (ADR 0016): the app from before them moves `historySynced` alone, past changes it was never sent, and a sync asks from the earlier of the two (client/history.ts).",
    parse: parseCounts,
    map: true,
    fixtures: { '2026-12-25, edits and deletes': '{"roomA":1766650000000}' },
  },
  telemetry: { about: 'The telemetry answer (client/posthog.ts).', parse: consent, fixtures: { '2026-09-27, yes': 'on', '2026-09-27, no': 'off' } },
  muted: { about: 'My microphone was muted when last in a call (client/call.ts).', parse: flag, fixtures: { '2026-09-06, muted': 'true', '2026-09-06, unmuted': 'false' } },
  rejoin: {
    about: 'Rejoin marker, kept fresh while in a call (core/rejoin.ts, client/call.ts).',
    parse: parseRejoinMarker,
    fixtures: { '2026-09-24, rejoin': '{"room":"roomId","at":1758700000000,"watching":["pkB"]}' },
  },
  shareSetup: {
    about: 'My share settings since 2027-01-02: one upload budget for all viewers together (core/settings.ts, client/call.ts). Nothing stored is `shareSettings` with the budget back at its default, 50 Mbps for everyone (`shareSetupFrom`); stored with the first change in the panel.',
    parse: parseShareSettings,
    fixtures: { '2027-01-02, one budget': '{"frameRate":30,"maxHeight":1080,"degradation":"balanced","budgetBps":80000000}' },
  },
  shareSettings: {
    about: 'My share settings until 2027-01-02, with a limit per viewer (`ceilingBps`) beside the budget. Read only while nothing is under `shareSetup`, for all but the two bitrates, and left as it was, for a rollback (client/call.ts).',
    parse: parseShareSettings,
    fixtures: {
      '2026-09-06, profiles': '{"preset":"detail","frameRate":30,"maxHeight":0,"degradation":"maintain-resolution","budgetBps":8000000,"ceilingBps":2500000}',
      '2026-09-23, no profiles': '{"frameRate":30,"maxHeight":0,"degradation":"maintain-resolution","budgetBps":20000000,"ceilingBps":6000000}',
    },
  },
  volumes: { about: 'Local voice volume per friend key (client/call.ts).', parse: parseVolumes, map: true, fixtures: { '2026-09-07': '{"pkA":0.5,"pkB":2}' } },
  shareVolumes: { about: "Local volume of a friend's share sound, per key (client/call.ts).", parse: parseVolumes, map: true, fixtures: { '2026-10-05': '{"pkA":0,"pkB":1.5}' } },
  audioSettings: {
    about: 'My audio settings (core/settings.ts, client/call.ts).',
    parse: parseAudioSettings,
    fixtures: {
      '2026-09-06, devices': '{"echoCancellation":true,"noiseSuppression":false,"autoGainControl":true,"microphoneId":"mic1","speakerId":""}',
      '2026-09-22, master volume': '{"echoCancellation":true,"noiseSuppression":true,"autoGainControl":true,"microphoneId":"","speakerId":"spk1","masterVolume":1.5}',
      '2026-09-28, voice repair': '{"echoCancellation":true,"noiseSuppression":true,"autoGainControl":true,"microphoneId":"","speakerId":"","masterVolume":1,"noiseRemoval":false,"voiceThreshold":0.3,"lowBandwidthVoice":true,"voiceRepair":"red"}',
      '2026-12-25, no voice repair': '{"echoCancellation":true,"noiseSuppression":true,"autoGainControl":true,"microphoneId":"","speakerId":"","masterVolume":1,"noiseRemoval":true,"voiceThreshold":0.5,"lowBandwidthVoice":false}',
    },
  },
  noiseRemoval: {
    about: "The noise removal picked in the Audio panel, 'full', 'light' or 'off', with what `audioSettings` said of it (on or off) when it was written (ticket 104, read by the app of 2026-12-06 only: `noiseRemovalPick` since). Nothing stored was the one-time switch of ticket 104: Light for everyone, those who had it off in `audioSettings` too, stored at once. `audioSettings` keeps its own on or off, written only by a pick, for the app before it.",
    parse: parseNoiseRemovalPick,
    fixtures: { '2026-12-06, a pick of three': '{"mode":"full","oldOn":true}' },
  },
  noiseRemovalPick: {
    about: "The noise removal picked in the Audio panel, as `noiseRemoval` was, under a key of its own from 2026-12-07 (read by the app of 2026-12-07 to 2026-12-09 only: `noiseRemovalChoice` since). Nothing stored was the one-time switch back to Full: everyone, whatever `audioSettings` or `noiseRemoval` said, stored at once. `noiseRemoval` is left as it was, for a rollback to the app of the day on Light.",
    parse: parseNoiseRemovalPick,
    fixtures: { '2026-12-07, back to Full': '{"mode":"light","oldOn":true}' },
  },
  noiseRemovalChoice: {
    about: "The noise removal picked in the Audio panel, as `noiseRemovalPick` was, under a key of its own since 2026-12-09 (core/settings.ts `noiseRemovalFrom`, client/call.ts). Nothing stored is the one-time switch to Light, RNNoise on its 8-bit weights (ticket 106): everyone, whatever `audioSettings`, `noiseRemoval` or `noiseRemovalPick` say, stored at once. The older keys are left as they were, for a rollback.",
    parse: parseNoiseRemovalPick,
    fixtures: { '2026-12-09, onto the 8-bit Light': '{"mode":"full","oldOn":true}' },
  },
  unsent: {
    about: 'My own texts the Room has not brought back yet, per room id, sent again after a reload (core/unsent.ts, client/history.ts).',
    parse: parseUnsent,
    map: true,
    fixtures: { '2026-10-14, unsent texts': '{"roomA":[{"id":"0a1b2c3d4e5f60718293a4b5","text":"hi","at":1760450000000}]}' },
  },
  unsentChanges: {
    about: 'My edits and deletes the server has not said it made, per room id, one per line, sent again until it does (core/change.ts, client/changes.ts).',
    parse: parseUnsentChanges,
    map: true,
    fixtures: {
      '2026-12-25, edits and deletes':
        '{"roomA":[{"id":"1a1b2c3d4e5f60718293a4b5","on":"0a1b2c3d4e5f60718293a4b5","text":"hi there","at":1766650000000},{"id":"3a1b2c3d4e5f60718293a4b5","on":"2a1b2c3d4e5f60718293a4b5","text":null,"at":1766650001000,"hash":"n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg"}]}',
    },
  },
  theme: { about: 'The look picked before rooms had their own, a file name in client/themes/; none is the default look. Read once on the update: it becomes the pick of each room there is, in `roomThemes`, and is removed (client/theme.ts).', parse: text, fixtures: { '2026-10-15': 'fd-walkie' } },
  roomThemes: {
    about: "Each room's own look, by room id, picked from the ⚙ menu: a file name in client/themes/, '' for the default look (client/theme.ts).",
    parse: parseRoomThemes,
    map: true,
    fixtures: { '2026-10-24, a look per room': '{"roomA":"fd-walkie","roomB":""}' },
  },
  openCalls: {
    about: "The rooms whose call I left unfolded in the phone layout, by room id: who is in the call by name and its controls, under the call's row (client/layout.ts).",
    parse: parseOpenCalls,
    fixtures: { '2026-12-24, one room unfolded': '["roomA"]' },
  },
  viewerSettings: { about: 'Low latency for shares I watch (core/settings.ts, client/call.ts).', parse: parseViewerSettings, fixtures: { '2026-09-06, low latency': '{"jitterBufferTargetMs":100}' } },
  partyVolume: { about: "The watch party's volume, YouTube's 0 to 100, set by the slider under its player or by the player's own (core/settings.ts, client/party.ts).", parse: parsePartyVolume, fixtures: { '2026-12-04, the party\'s slider': '60' } },
  topMenu: {
    about: "The switch of the phone layout while it was tried out (2026-12-10): the layout is every phone's since, and nothing reads this. Left where it is, so a rollback to the app with the switch finds it; to be removed later.",
    parse: flag,
    fixtures: { '2026-12-10, switched on': 'true', '2026-12-10, switched off again': 'false' },
  },
  pushAsked: { about: 'I answered the question about notifications of private messages, either way: it is not asked again (ADR 0017, client/push.ts).', parse: flag, fixtures: { '2026-12-27, answered': 'true' } },
  pushSub: {
    about: "This browser's push subscription as last seen, and the name it goes by in the passes friends have (core/push.ts, `Given`): another endpoint is another subscription, and they get new passes (client/push.ts).",
    parse: parsePushSub,
    fixtures: { '2026-12-27, subscribed': '{"gen":"0a1b2c3d4e5f6071","endpoint":"https://fcm.googleapis.com/fcm/send/abc"}' },
  },
} satisfies Record<string, StoredKey<string | null>>;
export type LocalKey = keyof typeof LOCAL;

/** IndexedDB, database `dave`, store `kv`, through `idbGet` and `idbSet` in client/storage.ts. A missing value reads as undefined. */
export const IDB = {
  identity: {
    about: 'My identity keypair, a non-extractable CryptoKeyPair (client/identity.ts). Not parsed: a missing one means a new identity, by design.',
    parse: null,
    fixtures: {},
  },
  'pairIdentity:<friendKey>': {
    about: 'The key I go by in my room of two with a friend (ADR 0011), a non-extractable ECDSA CryptoKeyPair made for that conversation alone, so the server cannot tell it is me (client/privates.ts). Not parsed: a missing one means a new one, which only the friend learns.',
    parse: null,
    fixtures: {},
  },
  privateTextKey: {
    about: 'My private text key (ADR 0007), a non-extractable ECDH CryptoKeyPair (client/identity.ts). Not parsed: a missing one means a new key, which friends learn from presence.',
    parse: null,
    fixtures: {},
  },
  'history:<roomId>': {
    about: 'Chat history of one room, texts only (core/chatlog.ts, client/history.ts).',
    parse: parseHistory,
    fixtures: {
      '2026-09-16, with reconnect notes': [{ from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna' }, text: 'hi', at: 1757500000000 }, { note: 'Reconnected after 12 s', at: 1757500001000 }],
      '2026-09-20, texts only': [{ from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'hi', at: 1758300000000 }],
      '2026-10-14, text ids': [
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'hi', at: 1760450000000, id: '0a1b2c3d4e5f60718293a4b5' },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'from an old client', at: 1760450001000 },
      ],
      '2026-10-15, attachments': [
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'hi', at: 1760500000000, id: '0a1b2c3d4e5f60718293a4b5' },
        {
          from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna' }, text: 'cat.jpg', at: 1760500001000, id: '1a1b2c3d4e5f60718293a4b5',
          file: { name: 'cat.jpg', type: 'image/jpeg', size: 123456, hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', preview: 'data:image/webp;base64,UklGRg==', width: 4032, height: 3024 },
        },
        {
          from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'notes.zip', at: 1760500002000, id: '2a1b2c3d4e5f60718293a4b5',
          file: { name: 'notes.zip', type: 'application/zip', size: 2048, hash: 'AAAAgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg' },
        },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'from an old client', at: 1760500003000 },
      ],
      '2026-10-19, private texts': [
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'hi', at: 1760900000000, id: '0a1b2c3d4e5f60718293a4b5' },
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna' }, text: 'just between us', at: 1760900001000, id: '1a1b2c3d4e5f60718293a4b5', to: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' } },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'ok', at: 1760900001200, id: '5a1b2c3d4e5f60718293a4b5', to: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' } },
        {
          from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'cat.jpg', at: 1760900001500, id: '3a1b2c3d4e5f60718293a4b5',
          file: { name: 'cat.jpg', type: 'image/jpeg', size: 123456, hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', preview: 'data:image/webp;base64,UklGRg==', width: 4032, height: 3024 },
        },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'a stray to', at: 1760900002000, id: '2a1b2c3d4e5f60718293a4b5', to: { name: 'no key' } },
        {
          from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'notes.zip', at: 1760900003000, id: '4a1b2c3d4e5f60718293a4b5',
          file: { name: 'notes.zip', type: 'application/zip', size: 2048, hash: 'AAAAgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg' },
        },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'from an old client', at: 1760900004000 },
      ],
      '2026-11-13, YouTube cards': [
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'hi', at: 1760900000000, id: '0a1b2c3d4e5f60718293a4b5' },
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna' }, text: 'just between us', at: 1760900001000, id: '1a1b2c3d4e5f60718293a4b5', to: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' } },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'ok', at: 1760900001200, id: '5a1b2c3d4e5f60718293a4b5', to: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' } },
        {
          from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'cat.jpg', at: 1760900001500, id: '3a1b2c3d4e5f60718293a4b5',
          file: { name: 'cat.jpg', type: 'image/jpeg', size: 123456, hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', preview: 'data:image/webp;base64,UklGRg==', width: 4032, height: 3024 },
        },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'a stray to', at: 1760900002000, id: '2a1b2c3d4e5f60718293a4b5', to: { name: 'no key' } },
        {
          from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'notes.zip', at: 1760900003000, id: '4a1b2c3d4e5f60718293a4b5',
          file: { name: 'notes.zip', type: 'application/zip', size: 2048, hash: 'AAAAgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg' },
        },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'from an old client', at: 1760900004000 },
        {
          from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'youtube-rFZHOHl-L8A.jpg', at: 1763000000000, id: '6a1b2c3d4e5f60718293a4b5',
          file: {
            name: 'youtube-rFZHOHl-L8A.jpg', type: 'image/jpeg', size: 65324, hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', preview: 'data:image/webp;base64,UklGRg==', width: 1280, height: 720,
            youtube: { id: 'rFZHOHl-L8A', title: 'lofi hip hop radio 📚 beats to relax/study to', channel: 'Lofi Girl' },
          },
        },
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'https://www.youtube.com/watch?v=rFZHOHl-L8A', at: 1763000000001, id: '7a1b2c3d4e5f60718293a4b5' },
      ],
      '2026-11-19, GIFs': [
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'hi', at: 1760900000000, id: '0a1b2c3d4e5f60718293a4b5' },
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna' }, text: 'just between us', at: 1760900001000, id: '1a1b2c3d4e5f60718293a4b5', to: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' } },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'ok', at: 1760900001200, id: '5a1b2c3d4e5f60718293a4b5', to: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' } },
        {
          from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'cat.jpg', at: 1760900001500, id: '3a1b2c3d4e5f60718293a4b5',
          file: { name: 'cat.jpg', type: 'image/jpeg', size: 123456, hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', preview: 'data:image/webp;base64,UklGRg==', width: 4032, height: 3024 },
        },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'a stray to', at: 1760900002000, id: '2a1b2c3d4e5f60718293a4b5', to: { name: 'no key' } },
        {
          from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'notes.zip', at: 1760900003000, id: '4a1b2c3d4e5f60718293a4b5',
          file: { name: 'notes.zip', type: 'application/zip', size: 2048, hash: 'AAAAgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg' },
        },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'from an old client', at: 1760900004000 },
        {
          from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'youtube-rFZHOHl-L8A.jpg', at: 1763000000000, id: '6a1b2c3d4e5f60718293a4b5',
          file: {
            name: 'youtube-rFZHOHl-L8A.jpg', type: 'image/jpeg', size: 65324, hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', preview: 'data:image/webp;base64,UklGRg==', width: 1280, height: 720,
            youtube: { id: 'rFZHOHl-L8A', title: 'lofi hip hop radio 📚 beats to relax/study to', channel: 'Lofi Girl' },
          },
        },
        { from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, text: 'https://www.youtube.com/watch?v=rFZHOHl-L8A', at: 1763000000001, id: '7a1b2c3d4e5f60718293a4b5' },
        { from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: '/gif rick roll', at: 1763500000000, id: '8a1b2c3d4e5f60718293a4b5' },
        {
          from: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, text: 'rickroll-roll.webp', at: 1763500002000, id: '9a1b2c3d4e5f60718293a4b5',
          file: { name: 'rickroll-roll.webp', type: 'image/webp', size: 346970, hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', preview: 'data:image/webp;base64,UklGRg==', width: 498, height: 498, gif: true },
        },
      ],
    },
  },
  pushSetup: {
    about: 'What the service worker needs to make a notification of a private message (ADR 0017): my choices (on or off by my own word, or none; how much one says; the friends muted, by key), and each conversation with its keys, none while they are off. Written by the app, and the one place it has those choices (core/push.ts, client/push.ts). Its text keys are non-extractable CryptoKeys, stood for by {} here.',
    parse: parsePushSetup,
    fixtures: {
      '2026-12-27, two friends, one muted': {
        on: true, preview: 'full', muted: ['pkB'],
        pairs: [
          { friend: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Annie', picture: '🦕' }, roomId: 'roomA', authKey: 'authA', textKey: {} },
          { friend: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, roomId: 'roomB', authKey: 'authB', textKey: {} },
        ],
      },
    },
  },
  'pushPlace:<roomId>': {
    about: "Where the app stands in a private conversation, by the Room's clock, for the service worker: has everything up to `synced`, its history starts after `from`, read up to `read`. Written after the history it speaks of (core/push.ts, client/history.ts).",
    parse: parsePushPlace,
    fixtures: { '2026-12-27, notifications': { synced: 1766800000000, from: 0, read: 1766790000000 } },
  },
  'pushInbox:<roomId>': {
    about: 'What the service worker fetched of a private conversation for a notification, still sealed, and between when and when it is all there is. The app takes it as a sync of its own and lets it go (core/push.ts, client/room.ts).',
    parse: parsePushInbox,
    fixtures: {
      '2026-12-27, notifications': {
        since: 1766799700000, upTo: 1766800100000, ahead: -300,
        entries: [
          { t: 'sealed', from: { publicKey: 'pkA', fingerprint: 'ABC123', profile: 'c2VhbGVk' }, sealed: 'c2VhbGVk', at: 1766800050000, id: '0a1b2c3d4e5f60718293a4b5' },
          { t: 'change', from: { publicKey: 'pkA', fingerprint: 'ABC123' }, sealed: 'c2VhbGVk', at: 1766800060000, id: '1a1b2c3d4e5f60718293a4b5' },
        ],
      },
    },
  },
  pushOpen: {
    about: 'The notification I tapped, for the page it opens or finds: whose conversation, and when. Taken by the page at once (core/push.ts, client/push.ts).',
    parse: parsePushOpen,
    fixtures: { '2026-12-27, a tap': { friend: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Annie', picture: '🦕' }, at: 1766800070000 } },
  },
  privateThreads: {
    about: 'My private conversations, most recent first: the friend and when the last text came or went (core/chatlog.ts, client/history.ts).',
    parse: parsePrivateThreads,
    fixtures: {
      '2026-10-21, private conversations': [
        { friend: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, at: 1761000001000 },
        { friend: { publicKey: 'pkB', fingerprint: 'DEF456', name: 'Ben' }, at: 1760900000000 },
        { friend: { name: 'no key' }, at: 1 },
      ],
    },
  },
  'changes:<roomId>': {
    about: 'The newest edit or delete of each line of one room (ADR 0016), by `<writer key>:<text id>`, gone with the window after their lines are (core/change.ts, client/changes.ts).',
    parse: parseStoredChanges,
    fixtures: {
      '2026-12-25, edits and deletes': [
        { on: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB:0a1b2c3d4e5f60718293a4b5', text: 'hi there', at: 1766650000000, kept: 1766650000100 },
        { on: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB:2a1b2c3d4e5f60718293a4b5', text: null, at: 1766650001000, kept: 1766650001100 },
      ],
    },
  },
  'reactions:<roomId>': {
    about: "Friends' reactions to the lines of one room (ADR 0015): each friend's newest set on each line, a set taken back to none too, gone with the window as texts are (core/reaction.ts, client/history.ts).",
    parse: parseStoredReactions,
    fixtures: {
      '2026-12-11, reactions': [
        { from: { publicKey: 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', fingerprint: 'ABC123', name: 'Anna', picture: '🦕' }, on: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB:0a1b2c3d4e5f60718293a4b5', emoji: [['👍', 1765440000000], ['🎉', 1765440005000]], at: 1765440005000, kept: 1765440005100 },
        { from: { publicKey: 'BCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC', fingerprint: 'DEF456', name: 'Ben' }, on: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB:0a1b2c3d4e5f60718293a4b5', emoji: [], at: 1765440009000, kept: 1765440009100 },
      ],
    },
  },
  files: {
    about: 'The files this browser keeps, oldest first, with their size, within a budget (core/attachment.ts, client/files.ts).',
    parse: parseFileIndex,
    fixtures: { '2026-10-15, attachments': [{ hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', size: 123456, at: 1760500001000 }] },
  },
  bigFiles: {
    about: 'Large files complete in the Origin Private File System (directory `files`, one file `<hash>`, or segments `<hash>.<n>` of 16 MB from before 2026-10-17), outside the budget, gone after BIG_KEEP_MS (attachments ticket 03, client/files.ts).',
    parse: parseBigIndex,
    fixtures: { '2026-10-16, large files': [{ hash: 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg', size: 734003200, at: 1760600000000 }] },
  },
  'partial:<hash>': {
    about: 'How far a pull of a large file got: bytes on disk and checked, from the start (client/files.ts). A pull goes on from there.',
    parse: parsePartialPull,
    fixtures: { '2026-10-16, large files': { verified: 16777216, size: 734003200, at: 1760600000000 } },
  },
  'pieces:<hash>': {
    about: "A large file's list of piece hashes, a Uint8Array of 32 bytes each, checked against the file's hash as pulled (client/files.ts). Not parsed: it is checked where it is read.",
    parse: null,
    fixtures: {},
  },
  'file:<hash>': {
    about: "One file's bytes, a Blob, by the SHA-256 its announcement names (client/files.ts). Not parsed: the hash is checked as it is pulled.",
    parse: null,
    fixtures: {},
  },
  history: {
    about: 'The one chat history from before rooms; moved to `history:<roomId>` on load and removed (client/history.ts).',
    parse: parseHistory,
    fixtures: { '2026-09-08, before rooms': [{ from: { publicKey: 'pkA', fingerprint: 'ABC123', name: 'Anna' }, text: 'hi', at: 1757500000000 }] },
  },
} satisfies Record<string, StoredKey<unknown>>;
export type IdbKey = Exclude<keyof typeof IDB, 'history:<roomId>' | 'reactions:<roomId>' | 'changes:<roomId>' | 'file:<hash>' | 'partial:<hash>' | 'pieces:<hash>' | 'pairIdentity:<friendKey>' | 'pushPlace:<roomId>' | 'pushInbox:<roomId>'> | `pushPlace:${string}` | `pushInbox:${string}` | `history:${string}` | `reactions:${string}` | `changes:${string}` | `file:${string}` | `partial:${string}` | `pieces:${string}` | `pairIdentity:${string}`;

/**
 * Keys no app reads any more, deleted as the app starts (client/storage.ts, `dropGone`): listed here so the deletes are
 * in one place, not in the registry above, which is what is still read.
 * - `unsentPrivate`, `unreadPrivate` (localStorage) and `private:<friendKey>` (IndexedDB): private texts waiting to go,
 *   unread counts and conversations from before rooms of two (ADR 0011), from 2026-10-20 on. Nothing wrote them since
 *   #126 (2026-11-09), and four weeks later (HISTORY_KEEP_MS) every such conversation read as empty (server-history
 *   ticket 05).
 */
export const GONE = {
  local: ['unsentPrivate', 'unreadPrivate'],
  idbPrefixes: ['private:'],
} as const;

/** sessionStorage, per tab and gone with it, so a changed shape meets old values only across one reload. Read in place. */
export const SESSION = {
  'dave.tabHeld': { about: 'This tab held the tab lock, so its reload takes it back (client/tablock.ts).', parse: null, fixtures: {} },
  'dave.update-taken': { about: 'When this tab last took an update on open, to stop a reload loop (client/update.ts).', parse: null, fixtures: {} },
  'dave.update-taken-ms': { about: 'The ms from the load to its last take of an update on open, told to PostHog by the next page (client/update.ts).', parse: null, fixtures: {} },
  'dave.away': { about: 'When the time this tab is hidden began, and whether in a call, for the page loaded again after the browser discarded it; and its `page_discarded` until told, across a reload for an update (client/away.ts).', parse: null, fixtures: {} },
  'dave.load-retried': { about: 'How often this tab reloaded for an app script that failed to load, and when last, to stop a reload loop (index.html).', parse: null, fixtures: {} },
} satisfies Record<string, StoredKey<string | null>>;

/**
 * Field names and types of a value: `{ a: 'number', b: ['string'] }`. The items of a list (and the values of a `map`)
 * merge into one shape: a field only some of them have is marked optional (`nick?`), differing types join (`a|b`).
 */
export function shapeOf(v: unknown, map = false): unknown {
  if (v === null) return 'null';
  if (Array.isArray(v)) return v.length ? [mergeShapes(v.map((x) => shapeOf(x)))] : [];
  if (typeof v !== 'object') return typeof v;
  const values = Object.values(v as Record<string, unknown>);
  if (map) return values.length ? { '<key>': mergeShapes(values.map((x) => shapeOf(x))) } : {};
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, shapeOf((v as Record<string, unknown>)[k])]));
}

const isRecordShape = (s: unknown): s is Record<string, unknown> => typeof s === 'object' && s !== null && !Array.isArray(s);
function mergeShapes(shapes: unknown[]): unknown {
  if (shapes.length > 1 && shapes.every(isRecordShape)) {
    const fields = [...new Set(shapes.flatMap((s) => Object.keys(s).map((k) => k.replace(/\?$/, ''))))].sort();
    return Object.fromEntries(fields.map((f) => {
      const has = shapes.filter((s) => f in s || `${f}?` in s);
      const optional = has.length < shapes.length || has.some((s) => `${f}?` in s);
      return [optional ? `${f}?` : f, mergeShapes(has.map((s) => s[f] ?? s[`${f}?`]))];
    }));
  }
  const distinct = [...new Map(shapes.map((s) => [JSON.stringify(s), s])).values()];
  return distinct.length === 1 ? distinct[0] : distinct.map((s) => (typeof s === 'string' ? s : JSON.stringify(s))).sort().join('|');
}

/** Every key with its snapshot id and what a read gives with nothing stored: null for Web Storage, undefined for IndexedDB. */
export type ListedKey = { id: string; entry: StoredKey<unknown>; absent: null | undefined };
export function allStoredKeys(): ListedKey[] {
  const list = (prefix: string, keys: Record<string, unknown>, absent: null | undefined) =>
    Object.entries(keys).map(([k, entry]) => ({ id: `${prefix}${k}`, entry: entry as StoredKey<unknown>, absent }));
  return [...list('localStorage dave.', LOCAL, null), ...list('IndexedDB ', IDB, undefined), ...list('sessionStorage ', SESSION, null)];
}

/**
 * What test/storedstate.test.ts compares, per key: what a read gives with nothing stored (the default), the shape of
 * what the newest fixture parses to, and what each fixture parses to. Keys without a parser say so.
 */
export function storedStateSnapshot(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const { id, entry, absent } of allStoredKeys()) {
    const { parse, fixtures } = entry;
    if (!parse) { out[id] = 'not parsed'; continue; }
    const stored = Object.entries(fixtures);
    const newest = stored.reduce<[string, unknown] | undefined>((n, f) => (!n || f[0] > n[0] ? f : n), undefined); // names start with the date
    out[id] = {
      default: parse(absent) ?? null,
      shape: newest ? shapeOf(parse(newest[1]), !!entry.map) : 'no fixture',
      fixtures: Object.fromEntries(stored.map(([name, raw]) => [name, parse(raw) ?? null])),
    };
  }
  return out;
}
