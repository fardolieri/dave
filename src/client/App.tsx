import { createSignal, Switch, Match, createMemo, createEffect, For, Show, untrack, onCleanup, onSettled, mapArray } from 'solid-js';
import './styles.css';
import posthog, { consent, isTestAccount, setConsent, telemetryOn } from './posthog';
import { loadIdentity, type LocalIdentity } from './identity';
import { getName, getPicture, inviteLinkFor, setName, setPicture, takeInviteLink } from './invite';
import { addRoom, forgetRoom, getSelectedRoom, loadRooms, setSelectedRoom, type SavedRoom, moveRoom } from './rooms';
import { newRoomSecret, normaliseRoomName, type InviteLink } from '../core/rooms';
import { createRoom, prepareFile, type PreparedFile, type ServerStatus } from './room';
import { createPrivates } from './privates';
import { type VideoCard } from '../core/youtube';
import { rollOf } from '../core/roll';
import { searchVideo, videoCard } from './youtube';
import { gifFile, searchGif } from './gif';
import { createCall, type PeerView } from './call';
import { createAttention, type RoomLink } from './attention';
import { watchAway } from './away';
import { createParty, type PartyHandle } from './party';
import { listenForStag } from './grove';
import { createGame, type GameHandle } from './game';
import { GameTile } from './Game';
import { contactOf, isKnown, markKnown } from './contacts';
import { MAX_NAME_LENGTH, identityOf, type Identity, type Person } from '../core/protocol';
import { displayName, knownAgo } from '../core/names';
import { collectReport } from './diagnostics';
import { ReportDialog, VersionDialog } from './Dialogs';
import { createTabLock } from './tablock';
import { dropGone } from './storage';
import { THEMES, adoptOldTheme, forgetRoomTheme, lookApart, showTopTheme, theme, themeOf } from './theme';
import { closeOverlay, openOverlay, overlayRoom, overlaySupported } from './overlay';
import { topMenu } from './layout';
import type { OverlayModel, OverlayRow } from '../core/overlay';
import { downloadProgress, holding, tabSettled, updateReady } from './update';
import { sameLabel, Avatar, sidebarMenu, ThemesCard, ProfileCard, PrivateHead, type Label } from './Sidebar';
import { ParticipantRow } from './CallPanels';
import { ShareTile, PartyTile, ShareFaces } from './ShareTile';
import { sameItems } from './same';
import { ChatLog } from './ChatLog';
import { settled, thumbnailUrl, Composer, type Staged } from './Composer';
import { UpdateBar, UpdateLine, Notice, NameForm, JoinLinkForm, Banner, TelemetryNotice } from './Notices';
import { ClearDialog, CallControls, InvitePanel, type ClearAsk } from './RoomControls';
import { Icon } from './icons';
import { moveStrip } from './stripmove';

export default function App() {
  // An invite link is consumed before anything else renders, so it never stays in the address bar.
  const invite = takeInviteLink();
  const [rooms, setRooms] = createSignal<SavedRoom[] | null>(null);
  const [selected, setSelected] = createSignal<string | null>(getSelectedRoom());
  /** The room started in this browser during this visit, if any: its link still has to be sent around. */
  const [created, setCreated] = createSignal<string | null>(null);
  const [name, setNameSignal] = createSignal(getName());
  const [identity, setIdentity] = createSignal<LocalIdentity | null>(null);
  const [identityError, setIdentityError] = createSignal<string | null>(null);
  const [roomsError, setRoomsError] = createSignal<string | null>(null);

  loadIdentity().then(setIdentity, (e: unknown) => setIdentityError(e instanceof Error ? e.message : String(e)));
  /** Only the tab holding the lock opens sockets; another tab of this browser shows a notice (ticket 25). */
  const tab = createTabLock();
  createEffect(() => tab.state().kind, (kind) => { if (kind !== 'checking') tabSettled(kind === 'held'); });

  const select = (secret: string) => { setSelectedRoom(secret); setSelected(secret); };
  /** The room from a link joins the list (or takes the link's name if already known) and comes on screen. */
  const enter = async (list: SavedRoom[], link: InviteLink, via: 'opened' | 'pasted'): Promise<SavedRoom[]> => {
    const known = list.some((r) => r.secret === link.secret);
    const next = await addRoom(list, link);
    select(link.secret);
    posthog.capture('room_entered_by_link', { known, via });
    return next;
  };
  loadRooms().then(async (list) => setRooms(invite ? await enter(list, invite, 'opened') : list), (e: unknown) => setRoomsError(e instanceof Error ? e.message : String(e)));
  // What no app reads any more goes from this browser: the conversations from before rooms of two, say (server-history ticket 05).
  void dropGone().catch((e: unknown) => console.warn('old keys not deleted', e));
  // A link opened in a tab that already shows the app only changes the fragment: no load, so it is read here.
  window.addEventListener('hashchange', () => {
    const link = takeInviteLink();
    const list = rooms();
    if (link && list) void enter(list, link, 'opened').then(setRooms);
  });
  // What another tab of this browser writes: the tab on the notice screen still takes invite links, and the tab that
  // runs the app shows the room at once.
  window.addEventListener('storage', (e) => {
    if (e.key === 'dave.rooms') {
      void loadRooms().then(setRooms); // rooms already here keep their sockets: the workspace keys them by secret
    }
    if (e.key === 'dave.room' && e.newValue) setSelected(e.newValue);
    if (e.key === 'dave.name' && e.newValue) setNameSignal(e.newValue);
  });
  // A link pasted in. A home-screen web app on iOS never receives a tapped link (Safari opens it, in its own
  // storage), so pasting is the only way a room reaches such an app.
  const join = (link: InviteLink) => { void enter(rooms() ?? [], link, 'pasted').then(setRooms); };
  const create = async (roomName: string): Promise<SavedRoom> => {
    const list = await addRoom(rooms() ?? [], { secret: newRoomSecret(), name: roomName });
    const room = list[list.length - 1]!;
    select(room.secret);
    setCreated(room.secret);
    setRooms(list);
    posthog.capture('room_created');
    return room;
  };
  const forget = (secret: string) => {
    const list = forgetRoom(rooms() ?? [], secret);
    if (selected() === secret && list[0]) select(list[0].secret);
    setRooms(list);
    posthog.capture('room_left');
  };
  const rename = (n: string) => { setName(n); setNameSignal(n); };
  const move = (from: number, to: number) => { setRooms(moveRoom(rooms() ?? [], from, to)); posthog.capture('room_moved'); };

  const ready = createMemo(() => {
    const list = rooms();
    const t = tab.state();
    return list && list.length > 0 && name() && identity() && t.kind === 'held' ? { rooms: list, selected: selected(), created: created(), name: name()!, identity: identity()!, mayRejoin: t.mayRejoin } : null;
  });

  return (
    <>
      <Show when={updateReady() && tab.state().kind === 'held'}><UpdateBar /></Show>
      <Show when={downloadProgress() && tab.state().kind !== 'waiting'}><UpdateLine /></Show>
      <Switch>
        <Match when={roomsError()}>
          <Notice title="Your rooms could not be loaded">This browser could not read the rooms it saved ({roomsError()}). Blocked site data or an old browser cause this.</Notice>
        </Match>
        <Match when={rooms() === null}>{null}</Match>
        <Match when={rooms()?.length === 0}>
          <main class="notice">
            <h1>dave</h1>
            <h2>You need an invite link</h2>
            <p>Open the link a friend sent you, or paste it here. Nothing else gets you in.</p>
            <JoinLinkForm autofocus onJoin={join} />
            <VersionDialog />
          </main>
        </Match>
        <Match when={!name()}>
          <NameForm onSubmit={rename} />
        </Match>
        <Match when={identityError()}>
          <Notice title="No identity key">This browser could not create or load an identity key ({identityError()}). Private windows and blocked site data cause this.</Notice>
        </Match>
        <Match when={!identity()}>{null}</Match>
        <Match when={tab.state().kind === 'checking'}>{null}</Match>
        <Match when={tab.state().kind === 'waiting'}>
          <main class="notice">
            <h1>dave</h1>
            <h2>Dave is already open in another tab</h2>
            <p>That tab keeps working. {invite ? `${invite.name} was added to it. ` : ''}This one connects by itself once the other closes.</p>
            <p><button onClick={tab.takeOver}>Use it here instead</button></p>
          </main>
        </Match>
        <Match when={ready()}>{(r) => <Workspace {...r()} onStepBack={tab.onStepBack} onSelect={select} onCreate={create} onJoin={join} onForget={forget} onRename={rename} onMove={move} />}</Match>
      </Switch>
    </>
  );
}

/** One room this browser is in: what was saved about it, its socket, and its call. */
type Link = RoomLink & { saved: SavedRoom; party: PartyHandle; game: GameHandle };

type WorkspaceProps = {
  rooms: SavedRoom[]; selected: string | null; created: string | null; name: string; identity: LocalIdentity;
  /** The tab lock came at load, as after a reload: a call this browser was just in may be rejoined. */
  mayRejoin: boolean;
  /** Registers what to do when another tab takes over, before this workspace goes away. */
  onStepBack: (fn: () => void) => () => void;
  onSelect: (secret: string) => void; onCreate: (name: string) => Promise<SavedRoom>; onJoin: (link: InviteLink) => void; onForget: (secret: string) => void; onRename: (name: string) => void; onMove: (from: number, to: number) => void;
};

/**
 * Owns the sockets: one connection and one call object per room, created when the room joins the list and
 * disposed when it is left. One room is on screen (its chat, its composer); at most one call is joined,
 * and it stays joined while you read another room.
 */
function Workspace(props: WorkspaceProps) {
  // Pseudonymous identity for analytics: the public key, nothing personal. The fingerprint is the
  // same code the profile card shows, so a report's person can be matched to a friend by eye. A
  // driver-seeded browser marks its person for the project's test-account filter. One-time read on purpose.
  // Kept in memory; it reaches PostHog only once this browser opts in (ticket 32).
  const identity = untrack(() => props.identity);
  /** The mascot asks again, from the sidebar, so the answer is changed with what is sent in view. */
  const [askingConsent, setAskingConsent] = createSignal(false);
  const me = identity.publicKey;
  // The theme too, so the person says which one a friend has also when it was picked before PostHog was told of picks.
  posthog.identify(me, { fingerprint: identity.fingerprint, theme: untrack(theme) || 'default', ...(isTestAccount ? { $internal_or_test_user: true } : {}) });
  // Keyed by secret, not by the saved object: an invite link that renames a room already here (in this tab, or in a
  // waiting one, ticket 25) replaces the object, and must not rebuild the room and drop its call. The name is read live.
  const links = mapArray(() => props.rooms.map((r) => r.secret), (secret): Link => {
    let last = untrack(() => props.rooms.find((r) => r.secret === secret)!);
    // A deliberate one-time snapshot of name and picture: the socket is created once; changes go through `rename` and `setPicture`.
    const shown = () => current()?.room === room && privates.openWith() === null;
    // On a hidden page the rooms out of sight wait to try again (ticket 111), but not the one whose call I am in.
    const room: ReturnType<typeof createRoom> = createRoom({ identity, roomId: last.id, authKey: last.authKey, textKey: last.textKey, pieceKey: last.pieceKey, name: untrack(() => props.name), picture: getPicture(), hold: holding, shown, eager: () => shown() || call.inCall() });
    const call = createCall(room, identity, { mayRejoin: untrack(() => props.mayRejoin) });
    const party = createParty(room, identity, last.textKey, call.inCall);
    const game = createGame(room, identity, last.textKey, call.inCall);
    posthog.capture('room_entered');
    // The latest saved entry; the last one seen while the room is being forgotten and its link disposed.
    return { get saved() { return (last = props.rooms.find((r) => r.secret === secret) ?? last); }, room, call, party, game };
  });
  onSettled(() => props.onStepBack(() => { for (const l of untrack(links)) l.call.leave(); })); // a join under way too
  /** The room on screen. Null only for the moment between leaving the last room and the workspace going away. */
  const current = createMemo(() => links().find((l) => l.saved.secret === props.selected) ?? links()[0] ?? null);
  /** The room whose call I am in, if any. */
  const active = createMemo(() => links().find((l) => l.call.inCall()) ?? null);
  /** Whose shares are on screen: the call I am in, else the room I am reading. */
  const stage = () => active() ?? current();
  /** Everyone online in any of my rooms, once each; a participant anywhere is listed as one. */
  const everyone = createMemo(() => {
    const byKey = new Map<string, Person>();
    for (const l of links()) for (const p of l.room.people()) {
      const prev = byKey.get(p.publicKey);
      if (!prev || (p.role === 'participant' && prev.role !== 'participant')) byKey.set(p.publicKey, p);
    }
    return [...byKey.values()];
  }, { equals: sameItems });
  /** A friend's current presence entry, from any room; a chat line keeps the name and picture they had when they wrote it. */
  const present = (publicKey: string): Person | undefined => everyone().find((p) => p.publicKey === publicKey);
  /** How this browser shows a friend: the name, the picture, and the hover title with the rest. The fingerprint is in the title and the profile card, never beside the name. */
  const labelOf = (id: Identity): Label => {
    const c = contactOf(id.publicKey);
    const isMe = id.publicKey === me;
    const now = present(id.publicKey);
    const own = now?.name ?? id.name;
    const shown = displayName(own, c);
    const known = isMe || c !== undefined;
    const ago = knownAgo(c);
    const title = [c?.nick ? `calls themselves ${own}` : null, `fingerprint ${id.fingerprint}`, isMe ? null : ago ? `known since ${ago}` : 'first time this key shows up here'].filter(Boolean).join(' · ');
    return { shown, known, title, picture: now ? now.picture : id.picture };
  };
  /**
   * The label of the friend a row of the sidebar is, kept while it says the same: each read of `labelOf` looks through
   * everyone and makes a new one, and a row reads it for its picture, name and title on every presence frame.
   */
  const labelFor = (id: () => Identity) => createMemo(() => labelOf(id()), { equals: sameLabel });
  /** My private conversations (ADR 0007), one per friend, whichever rooms we share. */
  // Each conversation its own room of two (ADR 0011): made as a room is, under my name and picture as they are then.
  const privates = createPrivates({
    identity, rooms: () => links().map((l) => ({ room: l.room, name: l.saved.name })),
    makeRoom: (o) => createRoom({ ...o, name: untrack(() => props.name), picture: getPicture(), hold: holding, allNews: true }),
  });
  const dmsUnread = createMemo(() => privates.threads().reduce((n, t) => n + privates.unread(t.friend.publicKey), 0));
  createAttention(links, me, privates.onText, dmsUnread);
  // What a time hidden did to the rooms, private conversations' too, and the call (client/away.ts): rooms refused or
  // another tab's are not waited for.
  onCleanup(watchAway(() => untrack(() => {
    const rooms = [...links().map((l) => l.room), ...privates.rooms()].filter((r) => r.status().kind !== 'refused' && r.status().kind !== 'elsewhere');
    const views = active()?.call.views() ?? [];
    return {
      rooms: rooms.length, roomsIn: rooms.filter((r) => r.status().kind === 'connected').length, inCall: active() !== null,
      peers: views.length, peersUp: views.filter((v) => v.conn === 'direct' || v.conn === 'relayed').length,
    };
  })));
  // The profile card, and the row or avatar it hangs from: mine, or a friend's, whose card has the way to our private
  // conversation. Opening a friend's acknowledges their key. The row it hangs from clicked again puts it away: light
  // dismiss closes it during that input, before the click, and reopening it there would only make it flicker. What was
  // open is taken at pointerdown, which comes before light dismiss for a mouse and a finger alike, and dropped in a task
  // after the click's (a microtask would run before the row's own handler), so a click by keyboard (no pointerdown) or a
  // later one opens it again.
  let openAtDown: { publicKey: string; anchor: HTMLElement } | null = null;
  const takeOpen = () => { openAtDown = untrack(profile); };
  const dropOpen = () => setTimeout(() => { openAtDown = null; });
  // A press that ends with no click (it became a scroll, it was released elsewhere) drops it too, a moment later: a
  // tap's click comes well after its pointerup, and must still find it.
  const dropOpenLater = () => setTimeout(() => { openAtDown = null; }, 700);
  onSettled(() => {
    document.addEventListener('pointerdown', takeOpen, true);
    document.addEventListener('click', dropOpen, true);
    for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, dropOpenLater, true);
    return () => {
      document.removeEventListener('pointerdown', takeOpen, true);
      document.removeEventListener('click', dropOpen, true);
      for (const t of ['pointerup', 'pointercancel']) document.removeEventListener(t, dropOpenLater, true);
    };
  });
  // A profile card opened from a room's lists wears that room's look (`roomId`); from my row or a conversation, the page's.
  const [profile, setProfile] = createSignal<{ publicKey: string; anchor: HTMLElement; roomId?: string } | null>(null);
  // A room moved in the list (to the top, as its call is joined). The room on screen stays on screen: one not chosen
  // (none yet, or one since forgotten) is the first, which a move could change, so it is chosen first.
  const moveRooms = (from: number, to: number) => untrack(() => {
    const on = current();
    if (on && props.selected !== on.saved.secret) props.onSelect(on.saved.secret);
    props.onMove(from, to);
  });
  // The page (the sidebar, its menus, the cards, the shares) wears the look of the top room, the first in the list: the
  // one whose call I am in, if I am in one. Each room's box wears its own; the chat of the room on screen wears that
  // room's, marked only where it is not the page's (a mark of the page's own would cover the page's scenery behind it).
  // A private conversation belongs to no room: the page's.
  adoptOldTheme(untrack(() => links().map((l) => l.saved.id)));
  // The top room's look on the page, again when its look changes in another tab
  createEffect(() => { const id = links()[0]?.saved.id; return id ? `${id} ${themeOf(id)}` : ''; }, (key) => { if (key) showTopTheme(key.split(' ')[0]!); });
  /** A room's look where it is not the page's, for what wears it apart from the page: its chat, a card opened from it. */
  const lookOf = (roomId: string | undefined) => (roomId !== undefined && lookApart(roomId) ? themeOf(roomId) || 'default' : undefined);
  const chatLook = () => lookOf(current()?.saved.id ?? '');
  // Joining or leaving a call changes who can summon the stag, not its walk through the grove.
  const grove = createMemo(() => theme() === 'fd-pixel-grove' ? { origin: 0 } : null);
  createEffect(() => ({ clock: grove(), call: active() }), ({ clock, call }) => {
    if (clock) return listenForStag(call?.room ?? null, () => !call || untrack(current) === call, clock);
  });
  /**
   * The room on screen folded in the sidebar by a click on its box. Whichever way another room came on screen (a click, a
   * room just made, an invite link, another tab), it is open; back from a private conversation too, however I got back.
   */
  const [folded, setFolded] = createSignal(() => { current(); privates.openWith(); return false; });
  /** The room open in the sidebar: the room on screen, unless I folded it, or a private conversation is on screen in its place. */
  const expandedRoom = createMemo(() => (folded() || privates.openWith() ? null : current()));
  // The themes card, opened from the ⋯ menu of the room open in the sidebar for that room's look, hanging beside the
  // sidebar as a profile card does. That ⋯ gone (folded, another room on screen, from a link or another tab too), the
  // card goes with it.
  const [themesAt, setThemesAt] = createSignal<{ anchor: HTMLElement; roomId: string } | null>(() => { expandedRoom(); return null; });
  const openThemes = (anchor: HTMLElement, roomId: string) => setThemesAt({ anchor, roomId });
  const openProfile = (p: Person, anchor: HTMLElement, roomId?: string) => {
    if (openAtDown?.publicKey === p.publicKey && openAtDown.anchor === anchor) { openAtDown = null; setProfile(null); return; }
    if (p.publicKey !== me && !isKnown(p.publicKey)) { markKnown(p.publicKey, p.name); posthog.capture('new_key_acknowledged'); }
    setProfile({ publicKey: p.publicKey, anchor, roomId });
    posthog.capture('profile_opened', { own: p.publicKey === me });
  };
  const openPrivate = (friend: Identity) => {
    if (!isKnown(friend.publicKey)) { markKnown(friend.publicKey, friend.name); posthog.capture('new_key_acknowledged'); }
    privates.open(friend);
    setMenuOpen(false);
    setPrivateJump((n) => n + 1);
    // On a phone the log is below the lists, in the one column that scrolls: the conversation comes into view.
    queueMicrotask(() => document.querySelector('.private-head')?.scrollIntoView({ block: 'start' }));
  };
  // Online: friends who are in none of the calls, across all rooms; you are listed last (spec §7.1).
  // Friends in the order they came, the newest on top: each one slides in from above and pushes the rest down. One who
  // leaves the list (offline, or into a call) and comes back counts as new.
  // Your own row follows this browser's call state, not the server's echo of it: a Leave moves you in one step, not two.
  // Until the server's first presence it is drawn from what this browser knows, so it is on screen from the start.
  const localSelf = (): Person => ({ publicKey: me, fingerprint: identity.fingerprint, name: props.name, ...(getPicture() ? { picture: getPicture()! } : {}), role: 'visitor', joinSeq: null, sharing: false, muted: false });
  const selfLabel = labelFor(localSelf);
  /** Everyone, and you before the server has you: what the lists and the profile card show. */
  const withMe = createMemo(() => (everyone().some((p) => p.publicKey === me) ? everyone() : [...everyone(), localSelf()]), { equals: sameItems });
  const cameAt = new Map<string, number>();
  /** When each came online (or out of a call), to slide in only then: a row moved to another list by a room switch does not. */
  const arrivedAt = new Map<string, number>();
  const justCame = (key: string): boolean => Date.now() - (arrivedAt.get(key) ?? 0) < ARRIVE_MS;
  let came = 0;
  const online = createMemo(() => {
    const others = withMe().filter((p) => p.role === 'visitor' && p.publicKey !== me);
    for (const key of cameAt.keys()) if (!others.some((p) => p.publicKey === key)) { cameAt.delete(key); arrivedAt.delete(key); }
    for (const p of others) if (!cameAt.has(p.publicKey)) { cameAt.set(p.publicKey, came++); arrivedAt.set(p.publicKey, Date.now()); }
    others.sort((a, b) => cameAt.get(b.publicKey)! - cameAt.get(a.publicKey)!);
    const self = withMe().find((p) => p.publicKey === me)!;
    return !active() ? [...others, self] : others;
  }, { equals: sameItems });
  /**
   * Who is in a room and not in its call, ready to join: listed at the top of the room on screen, above its call; me
   * first, as in the call's list, unless I am in a call. A friend in a call of another room of mine is here too, and listed (`callElsewhere`): being
   * in a call there is no reason to leave them out here (report of 2026-10-23: a friend in both rooms showed for a split
   * second, until the other room's presence came). In the order they came, the newest on top, those in a call elsewhere
   * after them. Not me while this tab holds no place there (another tab has it, or the Room refused it). Another room
   * shows who is in it as faces beside its name.
   */
  const hereIn = (l: Link): Person[] => {
    const holds = !['elsewhere', 'refused'].includes(l.room.status().kind);
    const shown = online(); // keeps `cameAt`, and me as this browser knows me
    const others = l.room.people().filter((p) => p.publicKey !== me && p.role !== 'participant');
    others.sort((a, b) => (cameAt.get(b.publicKey) ?? -1) - (cameAt.get(a.publicKey) ?? -1));
    const self = holds ? shown.find((p) => p.publicKey === me) : undefined;
    return self ? [self, ...others] : others;
  };
  /** The other room of mine whose call a friend is in, if any: said beside their row in a room where they are not in it. */
  const callElsewhere = (l: Link, key: string): Link | undefined =>
    links().find((o) => o !== l && o.room.people().some((p) => p.publicKey === key && p.role === 'participant'));
  let menuOpenings = 0;
  /**
   * The ⚙ menu opens above the gear, by its bottom edge, so it grows upward as a form in it opens (New room, Join by link).
   * Below it instead when there is more room there: on a phone the gear can be near the top of the screen.
   */
  const gearMenu = sidebarMenu({ width: MENU_W, prefer: 'above', onOpen: () => menuOpenings++ });
  /** The ⚙ menu is put away by what moves the sidebar under it (a new room, one joined or left): it would cover it. */
  const closeMenu = gearMenu.close;
  const viewOf = (l: Link, key: string): PeerView | undefined => l.call.views().find((v) => v.publicKey === key);
  const [panel, setPanel] = createSignal<'audio' | 'share' | null>(null);
  // Sharers, from the staged room's presence (tiles render from signaling state, never from track events).
  const sharers = createMemo(() => stage()?.room.people().filter((p) => p.role === 'participant' && p.sharing) ?? [], { equals: sameItems });
  // Tiles are keyed by public key, not by Person object: every presence frame (a join, a leave, a mute, a rename)
  // replaces every Person, and a tile recreated for that would lose its video element and its fullscreen.
  // The rows of the room on screen are keyed the same way (`hereKeys`), so a friend's row is made once, when they come online, and slides in then.
  const sharerKeys = createMemo<string[]>(() => sharers().map((p) => p.publicKey), { equals: sameItems });
  const sharerOf = (key: string): Person => sharers().find((p) => p.publicKey === key) ?? sharers()[0]!;
  const canShare = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
  const connected = () => current()?.room.status().kind === 'connected';
  // A text can be written while the socket is away and coming back (a first attempt that failed included): it waits,
  // shown as such, and goes out once the Room lets this browser in (quality ticket 10). Not during the first attempt, nor
  // while the room was refused or stepped back for another tab.
  const writable = () => { const k = current()?.room.status().kind; return k === 'connected' || k === 'reconnecting' || k === 'unavailable'; };
  // The room is on screen; friends arriving now let the phone's splash fade first. The first connection gets a moment
  // before the pill says so: the room's box, dimmed until it is connected, already tells.
  onSettled(() => { roomShownAt = performance.now(); });
  const [firstConnect, setFirstConnect] = createSignal(true);
  // Counted from when the rooms may connect: not while they wait for a new version found as the app opened (ticket 36).
  createEffect(() => holding(), (held) => {
    if (held) return;
    const quiet = setTimeout(() => setFirstConnect(false), QUIET_CONNECT_MS);
    return () => clearTimeout(quiet);
  });
  const bannerStatus = (room: Link['room']): ServerStatus => (firstConnect() && room.status().kind === 'connecting' ? { kind: 'connected' } : room.status());
  // Bumped when I send or switch rooms: the log jumps to the newest line (the composer and the log are separate grid items).
  const [jumpToken, setJumpToken] = createSignal(0);
  // The same for a private conversation: its own, so the room's log behind it keeps its place.
  const [privateJump, setPrivateJump] = createSignal(0);
  // Files waiting above the composer for Send, from a paste, the attach button or a drop. Like the typed text, they go
  // with Send to the room on screen then. Each is made ready to send at once (a pasted picture's original fetched, the
  // file hashed), and Send waits for all of them: nothing slow is left for the room, which keeps them and the text in
  // the order handed over. A reload drops them.
  // Like the composer's draft, the room's wait while a private conversation is on screen and come back after. Files staged
  // in a conversation are its own, and go as it leaves the screen, so a Send in the room cannot take them to everyone.
  const [roomStaged, setRoomStaged] = createSignal<Staged[]>([]);
  const [privateStaged, setPrivateStaged] = createSignal<Staged[]>(() => { privates.openWith(); return []; });
  const staged = () => (privates.openWith() ? privateStaged() : roomStaged());
  const setStaged = (change: (all: Staged[]) => Staged[]) => (privates.openWith() ? setPrivateStaged : setRoomStaged)(change);
  // A thumbnail's URL is let go once no list has its file: sent, taken off, replaced by its original, or left behind in a
  // conversation that closed.
  createEffect(() => [...roomStaged(), ...privateStaged()].flatMap((x) => (x.url ? [x.url] : [])), (now, prev) => {
    for (const url of prev ?? []) if (!now.includes(url)) URL.revokeObjectURL(url);
  });
  let stagedIds = 0;
  /** Changes a staged file wherever it is by then: on screen, or set aside with the room's while a conversation is. */
  const updateStaged = (id: number, change: (x: Staged) => Staged) => {
    for (const set of [setRoomStaged, setPrivateStaged]) set((all) => (all.some((x) => x.id === id) ? all.map((x) => (x.id === id ? change(x) : x)) : all));
  };
  const dropStaged = (id: number) => { for (const set of [setRoomStaged, setPrivateStaged]) set((all) => all.filter((x) => x.id !== id)); };
  /** Makes a staged file ready to send, as `picked`: hashed, and its preview made. */
  const prepareStaged = async (id: number, picked: File, youtube?: VideoCard) => {
    try {
      const prepared = await prepareFile(picked, youtube);
      updateStaged(id, (x) => ({ ...x, state: 'ready', prepared }));
    } catch {
      updateStaged(id, (x) => ({ ...x, state: 'unreadable' })); // gone from the disk since it was picked, say
    }
  };
  const stageFile = (file: File, original?: Promise<File | null>) => {
    const id = ++stagedIds;
    setStaged((all) => [...all, { id, file, url: thumbnailUrl(file), state: original ? 'original' : 'preparing', prepared: null }]);
    void (async () => {
      const picked = (await original) ?? file;
      updateStaged(id, (x) => (picked === file ? { ...x, state: 'preparing' } : { ...x, file: picked, url: thumbnailUrl(picked), state: 'preparing' }));
      await prepareStaged(id, picked);
    })();
  };
  // A YouTube link put in waits above the composer as its video's card (client/youtube.ts), a picture that goes before
  // the text as any other; taken off, the link goes alone. YouTube out of reach, the card takes itself off. A video staged
  // already is not staged again.
  const stageVideo = (video: string) => {
    if (staged().some((x) => x.youtube?.id === video)) return;
    const id = ++stagedIds;
    setStaged((all) => [...all, { id, file: new File([], `youtube-${video}.jpg`, { type: 'image/jpeg' }), url: null, state: 'original', prepared: null, youtube: { id: video } }]);
    void (async () => {
      const made = await videoCard(video);
      if (!made) { dropStaged(id); return; }
      updateStaged(id, (x) => ({ ...x, file: made.picture, url: thumbnailUrl(made.picture), youtube: made.card, state: 'preparing' }));
      await prepareStaged(id, made.picture, made.card);
    })();
  };
  const unstageFile = dropStaged;
  /** The cards of the videos the composer's text links to (Composer, `onVideos`): those of other videos go. */
  const stageVideos = (videos: string[]) => untrack(() => {
    for (const x of staged()) if (x.youtube && !videos.includes(x.youtube.id)) dropStaged(x.id);
    for (const video of videos) stageVideo(video);
  });
  // A file dropped anywhere on the page waits above the composer, as a picked one does: friends drop it on the text
  // field or the sidebar as often as on the log. It is never left to the browser, which would open it in place of the
  // app; it is staged only while something can be sent.
  const [dragging, setDragging] = createSignal(false);
  /** Enters minus leaves: a drag across the page enters and leaves every element, and Safari gives no relatedTarget to tell them apart. */
  let depth = 0;
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  // A leave can go missing: an element taken away under the pointer (a friend's row as they go offline) gets its
  // dragleave while detached, and it never reaches the page. A drag over the page brings a dragover every 350 ms or
  // so, even standing still (the HTML spec; maybe not every engine), so none for 3 s means it has gone.
  let lapse: ReturnType<typeof setTimeout> | undefined;
  const endDrag = () => { clearTimeout(lapse); depth = 0; setDragging(false); };
  const overPage = () => { clearTimeout(lapse); lapse = setTimeout(endDrag, 3000); setDragging(privateFriend() ? !privateFriend()!.blocked : writable()); };
  onCleanup(() => clearTimeout(lapse));
  // Not over an open dialog or popover (Report a problem, a profile card) or a share in fullscreen: those sit above the
  // frame, so a file staged from there would be staged unseen, to go with the next Enter. The cursor says no instead.
  const onTop = (t: EventTarget | null) => t instanceof Element && !!(t.closest('dialog[open], :popover-open') || document.fullscreenElement?.contains(t));
  // Another room put on screen (a click, an invite link) ends the conversation on screen; the room behind it going away
  // (left, forgotten) does not: another simply takes its place behind.
  createEffect(() => current(), (now, prev) => { if (prev && now !== prev && untrack(links).includes(prev)) privates.close(); });
  // Direct messages unfolds for the conversation on screen, online friend or not: its row there is the one highlighted.
  // Unfolded so, it folds again once the conversation closes; one I unfolded myself stays as I left it.
  let dms: HTMLDetailsElement | undefined;
  let unfoldedForIt = false;
  const unfoldDms = createMemo(() => { const k = privates.openWith(); return k && privates.threads().some((t) => t.friend.publicKey === k) ? k : null; });
  createEffect(unfoldDms, (k) => {
    if (!dms?.isConnected) return;
    if (k && !dms.open) { dms.open = true; unfoldedForIt = true; }
    else if (!k && unfoldedForIt) { dms.open = false; unfoldedForIt = false; }
  });
  /** The same order as Direct messages, newest first. */
  const threadKeys = createMemo<string[]>(() => privates.threads().map((t) => t.friend.publicKey), { equals: sameItems });
  const unreadKeys = createMemo(() => threadKeys().filter((key) => privates.unread(key) > 0), { equals: sameItems });
  /** Both ways into a conversation show the friend as presence has them now, else as I last saw them. */
  const threadFriend = (key: string) => {
    let last = untrack(() => privates.threads().find((t) => t.friend.publicKey === key)!.friend);
    return () => (last = present(key) ?? privates.threads().find((t) => t.friend.publicKey === key)?.friend ?? last);
  };
  /** The private conversation on screen: the friend as presence has them now, else as I last saw them. */
  const privateFriend = createMemo(() => {
    const key = privates.openWith();
    if (!key) return null;
    const friend = present(key) ?? privates.threads().find((t) => t.friend.publicKey === key)?.friend;
    return friend ? { key, friend: identityOf(friend), blocked: privates.blocked(key) } : null;
  });
  // The files in the order shown, then the text, as a message with pictures reads: handed to the room together, which
  // sends them in that order. One that could not be read is dropped; its chip said so.
  /** Hands the composer's text and files to the room on screen; false when they stay in the composer. */
  const send = (text: string): boolean => {
    const room = current()?.room;
    const files = staged();
    if (!room || !files.every(settled)) return false;
    const priv = privateFriend();
    if (priv) {
      // Files first, then the text, as in a room; each goes to the friend alone. One a room would not take stays staged.
      const kept = files.filter((x) => x.prepared && !privates.sendFile(priv.key, x.prepared));
      setStaged(() => kept);
      const sent = text ? privates.send(priv.key, text) : false;
      if (sent !== false || kept.length < files.length) setPrivateJump((n) => n + 1);
      const rolled = typeof sent === 'string' ? rollOf(text) : null;
      if (rolled && typeof sent === 'string') roll(rolled, (p) => privates.sendFile(priv.key, p), (note) => privates.rollEnded(priv.key, note, sent));
      // True when the text went, so the field empties: the files no room took stay staged, and the conversation says why.
      return text ? sent !== false : kept.length === 0;
    }
    setStaged(() => []);
    for (const x of files) if (x.prepared) room.sendPrepared(x.prepared);
    const sent = text ? room.sendText(text) : null;
    setJumpToken((n) => n + 1);
    const rolled = rollOf(text);
    if (rolled && sent !== null) roll(rolled, (p) => { room.sendPrepared(p); return true; }, (note) => room.rollEnded(note, sent));
    return true;
  };
  /** The Room's clock now, as the room on screen last heard it: every Room's is Cloudflare's. */
  const roomNow = () => current()?.room.roomNow() ?? Date.now();
  /**
   * `/yt rick roll`, sent as it is: then the first video YouTube finds for it goes after it, as its card, from this app
   * (core/youtube.ts, `videoSearchOf`); `/gif rick roll` the first GIF Tenor finds, as a picture (core/gif.ts). Nobody
   * knows which until it comes, the sender neither. None found, or YouTube or Tenor out of reach, this browser alone is
   * told; a page closed meanwhile sends none.
   */
  const roll = ({ kind, search }: NonNullable<ReturnType<typeof rollOf>>, sendCard: (p: PreparedFile) => boolean, note: (text: string) => void) => {
    const found: Promise<{ answer: string | null; prepared: PreparedFile | null }> = kind === 'video'
      ? searchVideo(search).then(async (id) => {
        const made = id && id !== 'none' ? await videoCard(id) : null;
        return { answer: id, prepared: made ? await prepareFile(made.picture, made.card).catch(() => null) : null };
      })
      : searchGif(search).then(async (url) => {
        const gif = url && url !== 'none' ? await gifFile(url) : null;
        return { answer: url, prepared: gif ? await prepareFile(gif, undefined, true).catch(() => null) : null };
      });
    const [what, where] = kind === 'video' ? (['video', 'YouTube'] as const) : (['GIF', 'Tenor'] as const);
    // The searches go at once, the files in the order of their texts: each after the one before it.
    rolling = rolling.then(() => found).then(({ answer, prepared }) => {
      if (prepared && sendCard(prepared)) return;
      note(`No ${what} sent: ${answer === 'none' ? `${where} found none for “${search}”` : prepared ? 'the conversation took no file' : `${where} did not answer`}.`);
    }).catch((e: unknown) => console.error(`a /${kind === 'video' ? 'yt' : 'gif'} roll failed`, e)); // one that throws leaves the next their turn
  };
  let rolling: Promise<void> = Promise.resolve();
  // When the room on screen came on screen: texts from well before then start out folded away (ticket 38). The same for
  // a private conversation.
  const openedAt = createMemo(() => (current(), Date.now()));
  const privateOpenedAt = createMemo(() => (privates.openWith(), Date.now()));
  // The room on screen has nothing unread: it is read as it comes on screen, and what arrives while it is up is read as
  // it comes (`shown`, client/room.ts). What was unread stays in its log until it comes on screen the next time
  // (`readFrom`): `readIn` is the opening it was last read in.
  let readIn: { link: unknown; at: number } | null = null;
  createEffect(() => ({ link: current(), at: openedAt(), away: privates.openWith() !== null }), ({ link, at, away }, prev) => {
    if (!away && link) {
      link.room.markRead(readIn?.link !== link || readIn.at !== at);
      readIn = { link, at };
    }
    if (prev && prev.link !== link) setJumpToken((n) => n + 1);
  });
  /**
   * At most one call at a time: joining here leaves the call in every other room first, and a join there still waiting
   * for its answer, or a Rejoin waiting for its socket: either would put me in two calls (ticket 47).
   */
  // The room whose call I am in goes to the top of the list, however I got into it (Join, a rejoin after a reload), and
  // stays there in the stored order. The rest sit at the bottom of the sidebar, above Direct messages (styles.css).
  createEffect(() => active(), (a) => {
    if (!a) return;
    const i = untrack(links).indexOf(a);
    if (i > 0) moveRooms(i, 0);
  });
  const joinCall = (l: Link) => {
    for (const o of untrack(links)) if (o !== l) o.call.leave();
    void l.call.join();
  };
  const renameSelf = (n: string) => { for (const l of links()) l.room.rename(n); privates.rename(n); props.onRename(n); posthog.capture('name_changed'); };
  const pictureSelf = (pic: string | null) => { for (const l of links()) l.room.setPicture(pic); privates.setPicture(pic); setPicture(pic); posthog.capture('picture_changed', { cleared: pic === null }); };
  // Sidebar footer forms: a new room, a room from a pasted link, and the invite link of the room on screen.
  const [creating, setCreating] = createSignal(false);
  const [joining, setJoining] = createSignal(false);
  // The room whose invite panel is open. A room started in this browser opens with it: sending the link is the next step.
  const [inviteFor, setInviteFor] = createSignal<string | null>(untrack(() => props.created));
  const toggleInvite = (l: Link) => setInviteFor(inviteFor() === l.saved.secret ? null : l.saved.secret);
  // The phone layout (client/layout.ts). The sidebar is its menu: put away, it comes down from the top
  // over the page, which steps back a little; a room picked in it, a conversation opened or a tap on the page behind
  // puts it away again. Out of the page's flow as a popover (styles.css), shown and hidden from here, so its slide can
  // finish before it goes.
  const [menuOpen, setMenuOpen] = createSignal(() => { topMenu(); return false; });
  /**
   * The call's row under the room's name, opened into the room's lists and controls. Shut whenever another room comes on
   * screen; open for a room whose invite link is being shown, as that is where the link shows. The room's saved entry
   * is read apart: it follows the room list, which a join reorders, and the box must not shut under the call it began.
   */
  const [stripOpen, setStripOpen] = createSignal(() => { const c = current(); topMenu(); privates.openWith(); const asked = inviteFor(); return !!c && asked !== null && untrack(() => c.saved.secret) === asked; });
  /** Puts the box away, and the invite link it showed with it: with the box shut nothing shows it, and ⚙ would still offer to hide it. */
  const shutStrip = () => { const c = current(); if (c && inviteFor() === c.saved.secret) setInviteFor(null); setStripOpen(false); };
  let app: HTMLDivElement | undefined;
  let side: HTMLElement | undefined;
  let menuButton: HTMLButtonElement | undefined;
  let topGear: HTMLButtonElement | undefined;
  let sliding: Animation | null = null;
  createEffect(() => topMenu() && menuOpen(), (open) => {
    const menu = side;
    if (!open || !menu) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    sliding?.cancel(); // one still on its way out stays
    sliding = null;
    if (!menu.matches(':popover-open')) menu.showPopover();
    menu.scrollTop = 0;
    if (!still) menu.animate([{ transform: 'translateY(-100%)' }, { transform: 'none' }], { duration: MENU_IN_MS, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    // The page behind takes no key and no click while the menu is over it: a tap there only puts the menu away.
    const behind = [...(app?.querySelectorAll<HTMLElement>(':scope > :is(.topbar, .callstrip, .unread-direct, .chat-input), :scope > .scroll > :is(.chat, .shares, .banner)') ?? [])];
    for (const el of behind) el.inert = true;
    menu.focus({ preventScroll: true }); // off the composer, so a phone's keyboard goes too
    const away = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('aside.side, [popover], dialog')) return;
      e.preventDefault(); e.stopPropagation();
      setMenuOpen(false);
    };
    document.addEventListener('click', away, true);
    // Escape and a phone's back button put it away, after whatever is open over it (a profile card): the browser's
    // close watcher does both in that order; without one, Escape alone.
    const Watcher = (window as unknown as { CloseWatcher?: new () => { onclose: (() => void) | null; destroy: () => void } }).CloseWatcher;
    const watcher = Watcher ? new Watcher() : null;
    if (watcher) watcher.onclose = () => setMenuOpen(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector(':popover-open:not(aside.side), dialog[open]')) setMenuOpen(false); };
    if (!watcher) document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', away, true);
      document.removeEventListener('keydown', onKey);
      watcher?.destroy();
      for (const el of behind) el.inert = false;
      if (menu.contains(document.activeElement)) menuButton?.focus({ preventScroll: true });
      // My card, open from my row in the menu, goes with it: a swipe is no tap, which would have put it away first.
      setProfile((p) => (p && menu.contains(p.anchor) ? null : p));
      if (!menu.matches(':popover-open')) return; // the layout itself went (a turned phone): hidden with it
      if (still) { menu.hidePopover(); return; }
      const out = menu.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: MENU_OUT_MS, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
      sliding = out;
      out.finished.then(() => { if (sliding === out) sliding = null; if (menu.matches(':popover-open')) menu.hidePopover(); out.cancel(); }, () => {});
    };
  });
  // A swipe up over the menu puts it away, once its own list has no further to scroll.
  let swipe: { y: number; atEnd: boolean } | null = null;
  const swipeStart = (e: TouchEvent) => { const t = e.touches[0]; swipe = t && side && topMenu() ? { y: t.clientY, atEnd: side.scrollTop + side.clientHeight >= side.scrollHeight - 1 } : null; };
  const swipeEnd = (e: TouchEvent) => { const t = e.changedTouches[0]; if (swipe?.atEnd && t && t.clientY - swipe.y < -SWIPE_UP_PX) setMenuOpen(false); swipe = null; };
  // The box under the call's row is put away by a tap on, or the keyboard's way into, anything but itself: the chat,
  // the composer. Not by what opened from it and lies over the page: a profile card, a menu, a dialog (a popover
  // while it is open: a video in the chat is one put away, its player a tap on the chat).
  // A tap puts it away once the tap is over, its click delivered (the menu's button, a button in the chat): the view
  // transition that shuts it (stripmove.ts) would take that click, as until it has its picture of the page the browser
  // hit-tests the page whole. A drag (a scroll) puts it away as it starts; a press with no click after it, a moment on.
  // Under what the tap opened over the page (the menu, ⚙'s, a picture made big) it goes at once (stripmove.ts): a view
  // transition is drawn over everything, the box would fold away over them.
  createEffect(() => topMenu() && stripOpen(), (open) => {
    if (!open) return;
    let tap = false;
    let late: ReturnType<typeof setTimeout> | undefined;
    const outside = (e: Event) => e.target instanceof Element && !e.target.closest('.callstrip, :popover-open, dialog');
    const shut = () => { if (stripOpen()) moveStrip(false, shutStrip); };
    const down = (e: Event) => { if (outside(e)) tap = true; };
    const over = () => { if (!tap) return; tap = false; clearTimeout(late); setTimeout(shut); };
    const up = () => { if (tap) late = setTimeout(over, TAP_CLICK_MS); };
    const focus = (e: Event) => { if (!tap && outside(e)) shut(); }; // a tap's focus waits for the tap
    const on: Array<[string, (e: Event) => void]> = [['pointerdown', down], ['pointerup', up], ['pointercancel', over], ['click', over], ['focusin', focus]];
    for (const [type, f] of on) document.addEventListener(type, f, true);
    return () => { for (const [type, f] of on) document.removeEventListener(type, f, true); clearTimeout(late); };
  });
  /** The menu counts rooms only. Private messages have their own buttons in view. */
  const menuUnread = createMemo(() => links().reduce((n, l) => n + l.room.unread(), 0));
  /** The room whose call I am in while something else is on screen: said on the menu's button, its controls on its row in the menu. */
  const callAway = () => { const a = active(); return a && (a !== current() || privates.openWith() !== null) ? a : null; };
  const [roomDraft, setRoomDraft] = createSignal('');
  const createRoomFromDraft = (e: Event) => {
    e.preventDefault();
    const n = normaliseRoomName(roomDraft());
    if (!n) return;
    const opening = menuOpenings;
    void props.onCreate(n).then((room) => {
      setCreating(false); setRoomDraft(''); setInviteFor(room.secret); // the new room needs its link sent around
      if (menuOpenings === opening) closeMenu(); // not a menu opened again since, for something else
    });
  };
  /** The Clear dialog's question, while it is open (`ClearDialog`). */
  const [clearAsk, setClearAsk] = createSignal<ClearAsk | null>(null);
  const leaveRoom = (l: Link) => {
    if (!confirm(`Leave ${l.saved.name}? This browser forgets the room and its chat history. The invite link gets you back in.`)) return;
    if (untrack(active) === l) l.call.leave(); // say goodbye while the socket is still open, so nobody waits out the grace period
    forgetRoomTheme(l.saved.id);
    l.room.forgetUnread();
    closeMenu();
    props.onForget(l.saved.secret); // disposing the room closes its socket
  };
  /**
   * Who is in a room's call: its box in the sidebar lists them, the faces beside its name show them, and so does its row
   * in the phone layout.
   */
  const callOf = (l: Link) => {
    // Call list: you first, then by join order. Participants whose server socket dropped stay listed, dimmed, for the grace period.
    // You are listed from this browser's call state, like in Online, so your row and the buttons change together.
    const participants = createMemo(() => {
      const all = l.room.people().filter((p) => p.role === 'participant');
      const self = l.call.inCall() ? all.find((p) => p.publicKey === me) ?? l.room.people().find((p) => p.publicKey === me) : undefined;
      const others = all.filter((p) => p.publicKey !== me).sort((a, b) => (a.joinSeq ?? 0) - (b.joinSeq ?? 0));
      return { self, others };
    });
    // Apart from the call's views, which change with every stats tick and with the presence they follow (call.ts)
    const lost = createMemo(() => l.call.views().filter((v) => v.serverLost && !participants().others.some((p) => p.publicKey === v.publicKey)), { equals: sameItems });
    // Who is in the call but me, by key: the call box's rows are keyed by friend, as a row made anew on each presence
    // frame would lose focus, its tooltip, its open slider and the card it holds open.
    const faceKeys = createMemo<string[]>(() => participants().others.map((p) => p.publicKey), { equals: sameItems });
    return { participants, lost, faceKeys };
  };
  type CallOf = ReturnType<typeof callOf>;
  /**
   * One of a room's faces, beside its name or in its call's row: a green ring for one in its call. Out of PostHog's
   * recordings with its name (its list is `ph-no-capture`); a picture, no
   * button: a click on it is a click on what it is in. `speaking`: where the call's row shows who talks. `vt`: the name
   * it flies to its row in the box under the call's row by (stripmove.ts).
   */
  const roomFace = (l: Link, key: string, faces: () => Person[], speaking?: () => boolean, vt?: () => string | undefined) => {
    let last = untrack(() => faces().find((p) => p.publicKey === key)!);
    const p = () => (last = faces().find((q) => q.publicKey === key) ?? last);
    const label = labelFor(p);
    const inCall = () => p().role === 'participant' || (key === me && l.call.inCall());
    return (
      <span class={['face', { 'in-call': inCall() }]} style={{ '--vt': vt?.() }}>
        <span class={['avatar', { pic: !!label().picture, speaking: !!speaking?.() }]} title={`${label().shown}${key === me ? ' (you)' : ''}${inCall() ? ', in the call' : ''}${label().known || key === me ? '' : ', a new key'}`}>{label().picture ?? label().shown[0]}</span>
        <Show when={!label().known}><b class="newdot" title="new" /></Show>
      </span>
    );
  };
  /**
   * What the room on screen lists and offers: its invite link while that is asked for, who is here and not in its call,
   * its call in full, and the call's controls. In its box in the sidebar; in the phone layout, in the box that opens
   * under its call's row (`strip`), which has Join, Mute, Leave and what went wrong with them: the box has the rest, and
   * `strip.vt` names the rows whose faces fly there from the row (stripmove.ts).
   */
  const roomBody = (l: Link, call: CallOf, here: () => Person[], hereKeys: () => string[], strip?: { vt: (key: string) => string | undefined }) => {
    const vt = strip?.vt;
    const { participants, lost, faceKeys } = call;
    const inThis = () => l.call.inCall();
    const elsewhere = () => { const a = active(); return a && a !== l ? a : null; };
    return (
      <>
        <Show when={inviteFor() === l.saved.secret}><InvitePanel link={inviteLinkFor(l.saved)} name={l.saved.name} onClose={() => setInviteFor(null)} /></Show>
        {/* Who is here and not in the call, me too, ready to join: at the top of the room on screen */}
        <Show when={hereKeys().length > 0}>
          <ul class="plist visitors here">
            {/* Keyed by friend: a presence frame replaces every Person, and a row made anew slides in again */}
            <For each={hereKeys()}>{(key) => {
              let last = untrack(() => here().find((p) => p.publicKey === key)!);
              const p = () => (last = here().find((q) => q.publicKey === key) ?? last);
              const label = labelFor(p);
              return <PersonRow p={p()} vt={vt?.(key)} isMe={key === me} label={label()} arrive={key !== me && justCame(key)} onProfile={(el) => openProfile(p(), el, l.saved.id)} unread={privates.unread(key)} onUnread={() => openPrivate(p())} inCallOf={callElsewhere(l, key)?.saved.name} />;
            }}</For>
          </ul>
        </Show>
        {/* The room on screen: its call in full, in a box of its own */}
        <ul class={['plist', { callbox: !!participants().self || participants().others.length > 0 || lost().length > 0 }]}>
          <Show when={participants().self}>{(s) => { const label = labelFor(s); return <ParticipantRow p={s()} vt={vt?.(me)} isMe label={label()} onProfile={(el) => openProfile(s(), el, l.saved.id)} speaking={l.call.speakingSelf()} />; }}</Show>
          {/* Keyed by friend: a row made anew on each presence frame would lose its open slider, and the card it holds open */}
          <For each={faceKeys()}>{(key) => {
            let last = untrack(() => participants().others.find((p) => p.publicKey === key)!);
            const p = () => (last = participants().others.find((q) => q.publicKey === key) ?? last);
            const label = labelFor(p);
            return <ParticipantRow p={p()} vt={vt?.(key)} isMe={false} label={label()} onProfile={(el) => openProfile(p(), el, l.saved.id)} unread={privates.unread(key)} onUnread={() => openPrivate(p())} view={inThis() ? viewOf(l, key) : undefined} speaking={viewOf(l, key)?.speaking ?? false} onVolume={inThis() ? (v) => l.call.setVolume(key, v) : undefined} />;
          }}</For>
          <For each={lost()}>{(v) => <li class="lost"><span class="avatar">{displayName(v.name, contactOf(v.publicKey))[0]}</span><span class="pname">{displayName(v.name, contactOf(v.publicKey))} <em>connection to server lost</em></span></li>}</For>
          <Show when={!participants().self && participants().others.length === 0 && lost().length === 0}><li class="dim">nobody in the call</li></Show>
        </ul>
        <Show when={!strip || inThis()}>
          <div class="actions">
            <Show when={!inThis()} fallback={<CallControls call={l.call} game={l.game} panel={panel()} onPanel={setPanel} canShare={canShare} onRow={!!strip} />}>
              <button class="join" disabled={l.room.status().kind !== 'connected'} title={holding() ? 'A new version of dave is loading' : elsewhere() ? `Leaves the call in ${elsewhere()!.saved.name}` : undefined} onClick={() => joinCall(l)}>Join</button>
            </Show>
            <Show when={!strip && l.call.joinError()}>{(e) => <div class="warn">{e()}</div>}</Show>
            <Show when={!strip && l.call.shareError()}>{(e) => <div class="warn">{e()}</div>}</Show>
          </div>
        </Show>
      </>
    );
  };
  /** Opens or closes each room's overlay, as its box in the sidebar knows how: that box is the look the overlay wears. */
  const overlays = new Map<Link, () => void>();
  /**
   * What a room's menu offers: behind its ⋯ in the sidebar, and first behind ⚙ in the phone layout.
   * `close` puts that menu away; `themesFrom` is the button the themes card hangs from, given the one clicked.
   */
  const roomItems = (l: Link, close: () => void, themesFrom: (clicked: HTMLElement) => HTMLElement) => (
    <>
      {/* Every room but the top one: up to the top, its look the page's. Not while in a call: the call's room
          is the top one */}
      <Show when={links()[0] !== l}>
        <button class="link" disabled={!!active()} title={active() ? 'The room of your call stays on top while you are in the call' : `Put ${l.saved.name} on top`}
          onClick={() => { close(); const i = links().indexOf(l); if (i > 0) moveRooms(i, 0); }}>Put on top</button>
      </Show>
      <button class="link" title="The link that gets a friend into this room" onClick={() => { close(); toggleInvite(l); }}>{inviteFor() === l.saved.secret ? 'Hide invite link' : 'Invite'}</button>
      <Show when={overlaySupported}>
        <button class="link" title="Who is here and who is in the call, in a small window over other apps"
          onClick={() => { close(); overlays.get(l)?.(); }}>{overlayRoom() === l.saved.id ? 'Close overlay' : 'Overlay'}</button>
      </Show>
      <Show when={THEMES.length > 0}><button class="link" title="This room's look, in this browser" onClick={(e) => { close(); openThemes(themesFrom(e.currentTarget), l.saved.id); }}>Themes</button></Show>
      <button class="link" title="This browser's copy, and if you like, what you wrote from the server" onClick={() => {
        close();
        setClearAsk({
          title: `Clear chat history of ${l.saved.name}?`, action: 'Clear',
          text: "This browser's copy goes, and the server does not bring it back here. Friends keep theirs.",
          onConfirm: (mine) => { if (mine) l.room.forgetMine(); void l.room.clearHistory(); posthog.capture('history_cleared', { mine }); },
        });
      }}>Clear chat history</button>
      <button class="link danger" title="Forget this room in this browser" onClick={() => { close(); leaveRoom(l); }}>Leave {l.saved.name}</button>
    </>
  );
  /**
   * The phone layout: the call of the room on screen as one row under its name. Who is here as faces, those in its
   * call with a green ring, brighter while they talk, and the one thing to do next: Join, or Mute and Leave, which stay
   * on the row. A tap on the row opens the box under it, over the chat: the lists and the rest of the controls as the
   * sidebar has them. The faces go down into it, each to its row there, and come back up as it shuts (stripmove.ts):
   * the row shows nobody the box has, and its faces are in the order of the box's rows, so none crosses another.
   */
  const callStrip = (l: Link) => {
    const call = callOf(l);
    const inThis = () => l.call.inCall();
    const here = createMemo(() => hereIn(l), { equals: sameItems });
    const hereKeys = createMemo<string[]>(() => here().map((p) => p.publicKey), { equals: sameItems });
    const inCall = createMemo(() => { const { self, others } = call.participants(); return self ? [self, ...others] : others; }, { equals: sameItems });
    // As the box lists them, top to bottom: who else is here and in no call, the newest first, then the call, me first
    // in it. Not me while I am in no call: my row in the box is no face to fly there. More than the row has room for,
    // those in the call keep theirs, and the count says how many more are here.
    const rest = createMemo(() => here().filter((p) => p.publicKey !== me), { equals: sameItems });
    const faces = createMemo(() => [...rest(), ...inCall()], { equals: sameItems });
    const shown = createMemo<string[]>(() => [...rest().slice(0, Math.max(0, STRIP_FACES - inCall().length)), ...inCall().slice(0, STRIP_FACES)].map((p) => p.publicKey), { equals: sameItems });
    // A face on the row and its friend's row in the box, by one name: by its place on the row, the first one going first
    const vt = (key: string) => { const i = shown().indexOf(key); return i < 0 ? undefined : `strip-face-${i}`; };
    const toggle = () => { const open = !stripOpen(); moveStrip(open, () => (open ? setStripOpen(true) : shutStrip())); };
    const elsewhere = () => { const a = active(); return a && a !== l ? a : null; };
    const note = () => (inCall().length === 0 ? 'nobody in the call' : `${inCall().length} in the call`);
    return (
      <section class={['callstrip', { open: stripOpen(), 'in-call': inThis(), frozen: l.room.status().kind !== 'connected' }]} data-theme={chatLook()} aria-label={`The call in ${l.saved.name}`}>
        <div class="strip-row">
          <button class="strip-who" aria-expanded={stripOpen() ? 'true' : 'false'} title={`${stripOpen() ? 'Hide' : 'Show'} who is here and the call's controls`} onClick={toggle}>
            {/* Open, they are in their rows in the box */}
            <Show when={!stripOpen() && shown().length > 0}>
              {/* The names are on the faces, out of PostHog's recordings and of what it reads from a tap (`ph-no-capture`), as the
                  sidebar's are: the row around them names nobody. */}
              <span class="roomfaces ph-no-capture" title={faces().map((p) => `${labelOf(p).shown}${p.role === 'participant' || p.publicKey === me ? ' (in the call)' : ''}`).join(', ')}>
                <For each={shown()}>{(key) => roomFace(l, key, faces, () => (key === me ? l.call.speakingSelf() : viewOf(l, key)?.speaking ?? false), () => vt(key))}</For>
                <Show when={faces().length > STRIP_FACES}><span class="more">+{faces().length - STRIP_FACES}</span></Show>
              </span>
            </Show>
            <span class="strip-note"><span>{note()}</span></span>
            <Icon name="chevron-down" class="strip-fold" />
          </button>
          <Show when={inThis()} fallback={
            <button class="join" disabled={l.room.status().kind !== 'connected'} title={holding() ? 'A new version of dave is loading' : elsewhere() ? `Leaves the call in ${elsewhere()!.saved.name}` : undefined} onClick={() => joinCall(l)}>Join</button>
          }>
            <Show when={l.call.audioBlocked()}><button class="room-hear" title="The browser held back the call's sound until you click" onClick={() => l.call.unblockAudio()}>Hear</button></Show>
            <button class={['strip-mute', { on: l.call.muted() }]} onClick={() => void l.call.setMuted(!l.call.muted())}>{l.call.muted() ? 'Unmute' : 'Mute'}</button>
            <button class="room-leave" title={`Leave the call in ${l.saved.name}`} onClick={() => l.call.leave()}>Leave</button>
          </Show>
        </div>
        {/* A join or a share that failed says why under the row, the box open or not */}
        <Show when={l.call.joinError() || l.call.shareError()}>{(e) => <div class="warn">{e()}</div>}</Show>
        <Show when={stripOpen()}><div class="strip-box">{roomBody(l, call, here, hereKeys, { vt })}</div></Show>
      </section>
    );
  };

  return (
    <Show when={current()}>{(cur) => (
      <div ref={app} class={['app', { split: sharers().length > 0 || !!stage()?.party.now() || !!stage()?.game.names().length, dropping: dragging(), topmenu: topMenu(), 'menu-open': topMenu() && menuOpen() }]}
           onDragEnter={(e) => { if (hasFiles(e)) { depth++; if (!onTop(e.target)) overPage(); } }}
           onDragOver={(e) => {
             if (!hasFiles(e)) return;
             e.preventDefault();
             // Over a dialog, or a conversation with a friend I cannot write to now: the cursor says no.
             if (!onTop(e.target) && !privateFriend()?.blocked) overPage();
             else { e.dataTransfer!.dropEffect = 'none'; clearTimeout(lapse); setDragging(false); }
           }}
           onDragLeave={(e) => { if (hasFiles(e) && --depth <= 0) endDrag(); }}
           onDrop={(e) => { endDrag(); if (!hasFiles(e)) return; e.preventDefault(); if ((privateFriend() ? !privateFriend()!.blocked : writable()) && !onTop(e.target)) for (const f of e.dataTransfer?.files ?? []) stageFile(f); }}>
        {/* The phone layout (client/layout.ts): at the top left, the way to the menu, with what waits
            there on it; the room on screen named between it and ⚙ (a conversation by its friend, out of PostHog's
            recordings); under them the room's call in one row. They wear the room's look, as its chat does. */}
        <Show when={topMenu()}>
          <header class="topbar side-top" data-theme={privateFriend() ? undefined : chatLook()}>
            <button class="menu-button" ref={menuButton} aria-expanded={menuOpen() ? 'true' : 'false'} title="Rooms, direct messages and you"
              aria-label={`Rooms and direct messages${menuUnread() > 0 ? `, ${menuUnread()} new messages` : ''}${callAway() ? `, in the call in ${callAway()!.saved.name}` : ''}`} onClick={() => setMenuOpen(true)}>
              <Icon name="menu" />
              <Show when={menuUnread() > 0}><b class="unread" title="New messages in another room">{menuUnread()}</b></Show>
              <Show when={callAway()}>{(a) => <i class="in-call-dot" title={`You are in the call in ${a().saved.name}`} />}</Show>
            </button>
            <span class={['room-title', { 'ph-no-capture person': !!privateFriend() }]}>{privateFriend() ? labelOf(privateFriend()!.friend).shown : cur().saved.name}</span>
            <button class="gear" ref={(el) => { topGear = el; gearMenu.anchor(el); }} popovertarget="side-menu" title="This room's invite link, look and history, new room, join by link, report a problem, and more" aria-label="Settings and more"><Icon name="gear" /></button>
          </header>
          <Show when={privates.openWith() === null ? cur() : null} keyed>{(l) => callStrip(l)}</Show>
        </Show>
        {/* Outside the scrolling area and the phone menu. Announce the sender and count, never the text. */}
        <div class="unread-direct ph-no-capture" aria-live="polite">
          <For each={unreadKeys()}>{(key) => {
            const friend = threadFriend(key);
            const label = labelFor(friend);
            const count = () => privates.unread(key);
            const what = () => count() === 1 ? 'Private message' : 'Private messages';
            return (
              <button title={label().title} aria-label={`${count()} ${what().toLowerCase()} from ${label().shown}${label().known ? '' : ', new key'}`} onClick={() => openPrivate(friend())}>
                <span class={['avatar', { pic: !!label().picture }]}>{label().picture ?? label().shown[0]}</span>
                <span class="sender">
                  <span><strong>{label().shown}</strong><Show when={!label().known}><span class="new">new</span></Show></span>
                  <small>{what()}</small>
                </span>
                <b>{count()}</b><Icon name="arrow-left" />
              </button>
            );
          }}</For>
        </div>
        <div class="scroll">
          {/* In the phone layout it is the menu: a popover, out of the page until it is opened (styles.css) */}
          <aside class="side" ref={side} popover={topMenu() ? 'manual' : undefined} tabindex={topMenu() ? -1 : undefined} aria-label={topMenu() ? 'Rooms, direct messages and you' : undefined} onTouchStart={swipeStart} onTouchEnd={swipeEnd}>
            {/* The phone's menu is headed by the button that puts it away, where the one that brought it down is: its two
                lines, crossed (styles.css) */}
            <Show when={topMenu()}>
              <div class="side-top">
                <button class="menu-button menu-close" title="Put the menu away" aria-label="Close the menu" onClick={() => setMenuOpen(false)}><i /><i /></button>
              </div>
            </Show>
            <For each={links()}>{(l) => {
              const selected = () => l === cur();
              // The first in the list: its look is the page's
              const top = () => links()[0] === l;
              // Open in the sidebar. Never in the phone layout: there every room is a row of the menu,
              // and the lists of the room on screen are under its call's row.
              const expanded = () => !topMenu() && expandedRoom() === l;
              const inThis = () => l.call.inCall();
              const call = callOf(l);
              const { participants, lost } = call;
              // Only the room on screen lists them: the others need not work them out on every presence frame.
              const here = createMemo(() => (expanded() ? hereIn(l) : []), { equals: sameItems });
              const hereKeys = createMemo<string[]>(() => here().map((p) => p.publicKey), { equals: sameItems });
              // Another room, beside its name: everyone in it as faces, those in its call first (a green ring), then the rest (a
              // plain one). Me only when I am in its call: a room not on screen is folded even then, its controls on screen in it.
              // At most FACES_SHOWN, then a count of the rest, so a busy room keeps its name. Only rooms not on screen need them.
              const faces = createMemo(() => {
                if (expanded()) return [];
                const people = l.room.people().filter((p) => p.publicKey !== me);
                const self = participants().self;
                const inCall = self ? [self, ...participants().others] : participants().others;
                // The rest in the order they came, the newest first, as the lists of the room on screen (online() keeps `cameAt`;
                // one in a call elsewhere is not in it, and comes last).
                online();
                const rest = people.filter((p) => p.role !== 'participant').sort((a, b) => (cameAt.get(b.publicKey) ?? -1) - (cameAt.get(a.publicKey) ?? -1));
                return [...inCall, ...rest];
              }, { equals: sameItems });
              const roomFaceKeys = createMemo<string[]>(() => faces().slice(0, FACES_SHOWN).map((p) => p.publicKey), { equals: sameItems });
              // The room's ⋯ menu: below its button, else above it when there is more room there.
              const menuId = `room-menu-${++roomMenus}`;
              const roomMenu = sidebarMenu({ width: ROOM_MENU_W, prefer: 'below' });
              // The overlay (overlay.ts): who is here and who is in the call, as the room on screen lists them, in a
              // picture-in-picture window. Worked out from the room, not from the lists on screen: it stays open with the room folded.
              let box: HTMLElement | undefined;
              const overlayModel = (): OverlayModel => {
                const row = (p: Person, speaking: boolean): OverlayRow => {
                  const label = labelOf(p);
                  return { key: p.publicKey, name: label.shown, face: label.picture ?? label.shown[0] ?? '?', pic: !!label.picture, you: p.publicKey === me, speaking, muted: p.muted };
                };
                const { self, others } = participants();
                return {
                  room: l.saved.name,
                  here: hereIn(l).map((p) => row(p, false)),
                  call: [
                    ...(self ? [row(self, l.call.speakingSelf())] : []),
                    ...others.map((p) => row(p, viewOf(l, p.publicKey)?.speaking ?? false)),
                    ...lost().map((v): OverlayRow => {
                      const name = displayName(v.name, contactOf(v.publicKey));
                      return { key: v.publicKey, name, face: name[0] ?? '?', pic: false, you: false, speaking: false, muted: false, lost: true };
                    }),
                  ],
                };
              };
              overlays.set(l, () => { if (overlayRoom() === l.saved.id) closeOverlay(); else void openOverlay(l.saved.id, overlayModel, () => box ?? null); });
              onCleanup(() => { overlays.delete(l); if (untrack(overlayRoom) === l.saved.id) closeOverlay(); }); // the room forgotten
              return (
                <section ref={box} data-theme={themeOf(l.saved.id) || 'default'} data-apart={lookApart(l.saved.id) ? '' : undefined} class={['room', { selected: selected(), folded: !expanded(), 'in-call': inThis(), behind: selected() && !!privates.openWith(), frozen: l.room.status().kind !== 'connected' }]}>
                  {/* The top row is the room's handle (the area its hover shades the box for, styles.css): its name (a button,
                      for the keyboard) and its faces included, it opens the room, back from a private conversation too, or
                      folds the room on screen. The ⋯ and its menu do their own. */}
                  <div class="room-head" onClick={(e) => {
                    if ((e.target as Element).closest('.room-more, .room-leave, .room-hear, .room-unmute, .room-menu')) return; // not `[popover]`: the phone's menu is one, around every row
                    if (expanded()) { setFolded(true); return; }
                    privates.close(); setFolded(false); props.onSelect(l.saved.secret);
                    setMenuOpen(false); // the phone's menu: the room picked is on screen
                  }}>
                    <button class="room-name" aria-expanded={expanded() ? 'true' : 'false'}>
                      <span class="room-title">{l.saved.name}</span>
                      <Show when={l.room.unread() > 0}><b class="unread" title="new messages">{l.room.unread()}</b></Show>
                    </button>
                    <Show when={!expanded() && roomFaceKeys().length > 0}>
                      {/* Out of PostHog's recordings with its names (`ph-no-capture`).
                          Only pictures, no buttons: a click on them is a click on the room, which opens it */}
                      <div class="roomfaces ph-no-capture" title={faces().map((p) => `${labelOf(p).shown}${p.role === 'participant' ? ' (in the call)' : ''}`).join(', ')}>
                        <For each={roomFaceKeys()}>{(key) => roomFace(l, key, faces)}</For>
                        <Show when={faces().length > FACES_SHOWN}><span class="more">+{faces().length - FACES_SHOWN}</span></Show>
                      </div>
                    </Show>
                    {/* The room of my call, folded: leaving it is one click from its row, without opening it */}
                    <Show when={inThis() && !expanded()}>
                      {/* The browser held the call's sound back (a reload, a tab woken up): without this, nothing here would say so */}
                      {/* Muted, unmuting is one click from here too; muting is not, the call's room opened for that */}
                      <Show when={l.call.muted()}><button class="room-unmute" title="Unmute your microphone" onClick={() => void l.call.setMuted(false)}>Unmute</button></Show>
                      <Show when={l.call.audioBlocked()}><button class="room-hear" title="The browser held back the call's sound until you click" onClick={() => l.call.unblockAudio()}>Hear</button></Show>
                      <button class="room-leave" title={`Leave the call in ${l.saved.name}`} onClick={() => l.call.leave()}>Leave</button>
                    </Show>
                    {/* The ⋯ of the room open on screen, the top one or not: folded, a room's row is its handle (and, for my
                        call's room, its Unmute, Hear and Leave). Its menu wears the room's look, as everything in its box */}
                    <Show when={expanded()}>
                      <button class="room-more" ref={roomMenu.anchor} popovertarget={menuId} title={`${top() ? 'Invite' : 'Put on top, invite'}${overlaySupported ? ', overlay' : ''}, themes, clear chat history, leave`} aria-label={`More for ${l.saved.name}`}><Icon name="more" /></button>
                      <div class="room-menu" id={menuId} popover="auto" ref={roomMenu.menu} onBeforeToggle={roomMenu.beforeToggle} onToggle={roomMenu.toggle}>
                        {roomItems(l, roomMenu.close, (clicked) => clicked.closest('section.room')?.querySelector<HTMLElement>('.room-more') ?? clicked)}
                      </div>
                    </Show>
                  </div>
                  <Show when={expanded()}>{roomBody(l, call, here, hereKeys)}</Show>
                </section>
              );
            }}</For>
            {/* Everyone I have a private conversation with, folded away: the way back to older texts, to a friend offline too.
                Each row has its friend's unread count, as their row in a room does; folded, the heading has them all. */}
            <Show when={privates.threads().length > 0}>
              {/* Unfolded for the conversation on screen: its row here is the one highlighted, wherever else the friend is listed */}
              <details class="dms ph-no-capture" ref={(el) => { dms = el; unfoldedForIt = false; if (untrack(unfoldDms)) { el.open = true; unfoldedForIt = true; } }} onToggle={(e) => { if (!e.currentTarget.open) unfoldedForIt = false; }}>
                <summary>Direct messages<Show when={dmsUnread() > 0}><b class="unread" title="New private messages">{dmsUnread()}</b></Show></summary>
                <ul class="away" aria-label="Direct messages">
                  {/* Keyed by friend: a conversation whose list entry is made anew (its texts still waiting) keeps its row, and the focus in it */}
                  <For each={threadKeys()}>{(key) => {
                    const friend = threadFriend(key);
                    const label = labelFor(friend);
                    return (
                    <li class={{ offline: !present(key), on: privates.openWith() === key }} onClick={() => openPrivate(friend())}>
                      <Avatar initial={label().shown[0]!} picture={label().picture} title={`Your private conversation with ${label().shown}`} onOpen={() => openPrivate(friend())} />
                      <Show when={privates.unread(key) > 0}><b class="unread" title="New private messages">{privates.unread(key)}</b></Show>
                      <span class="pname" title={label().title}><span class="tname">{label().shown}</span>
                        <Show when={!label().known}><b class="new">new</b></Show>
                      </span>
                    </li>
                    );
                  }}</For>
                </ul>
              </details>
            </Show>
            {/* Me, and what is mine to do: my profile from my avatar, the rest behind ⚙ */}
            <div class="side-me">
              {/* Picture and name are one handle, as a person's row in a room: my profile card */}
              <span class="who" title="Your profile" onClick={(e) => openProfile(withMe().find((p) => p.publicKey === me)!, e.currentTarget)}>
                <Avatar initial={selfLabel().shown[0]!} picture={selfLabel().picture} title="Your profile" onOpen={(el) => openProfile(withMe().find((p) => p.publicKey === me)!, el.parentElement ?? el)} />
                <span class={['nm', { pending: !connected() }]} title={connected() ? undefined : 'Connecting…'}>{selfLabel().shown}</span>
              </span>
              <button class="gear" ref={gearMenu.anchor} popovertarget="side-menu" title="New room, join by link, report a problem, and more" aria-label="Settings and more"><Icon name="gear" /></button>
            </div>
          </aside>
          {/* The ⚙ menu, beside the sidebar and not in it: the phone layout opens it from the bar at the
              top while the sidebar, its menu, is put away */}
          <div class="side-foot" id="side-menu" popover="auto" ref={gearMenu.menu} onBeforeToggle={gearMenu.beforeToggle} onToggle={(e) => {
            gearMenu.toggle(e);
            const open = (e as ToggleEvent).newState === 'open';
            // Put away, a half-filled form goes with it: opened again for something else, it would take the focus (and a phone's keyboard).
            if (!open) { setCreating(false); setJoining(false); }
          }}>
            {/* The phone layout: what the room on screen offers comes first, under its name, as its ⋯
                is gone with its box; a line, then what is the app's */}
            <Show when={topMenu() && privates.openWith() === null ? cur() : null} keyed>{(l) => (
              <>
                <div class="menu-head">{l.saved.name}</div>
                {roomItems(l, closeMenu, (clicked) => topGear ?? clicked)}
                <div class="menu-line" role="separator" />
              </>
            )}</Show>
            <Show when={creating()} fallback={<button class="link" onClick={() => setCreating(true)}>New room</button>}>
              <form class="newroom" onSubmit={createRoomFromDraft}>
                <input value={roomDraft()} onInput={(e) => setRoomDraft(e.currentTarget.value)} maxlength={MAX_NAME_LENGTH} autofocus placeholder="Room name" aria-label="Name of the new room" />
                <button class="on" disabled={normaliseRoomName(roomDraft()) === null}>Start</button>
                <button type="button" onClick={() => setCreating(false)}>Cancel</button>
              </form>
            </Show>
            <Show when={joining()} fallback={<button class="link" title="Enter a room from a pasted invite link" onClick={() => setJoining(true)}>Join by link</button>}>
              <JoinLinkForm autofocus onJoin={(link) => { setJoining(false); closeMenu(); props.onJoin(link); }} onCancel={() => setJoining(false)} />
            </Show>
            <button class={['link', { on: askingConsent() }]} title={telemetryOn() ? 'This browser sends usage events, errors and a masked screen recording to PostHog. Click to read what is sent, or to stop.' : 'Send usage events, errors and a masked screen recording to PostHog, so bugs can be found. Click to read what is sent.'} onClick={() => { setAskingConsent((a) => !a); closeMenu(); }}>{telemetryOn() ? 'Stop helping find bugs' : 'Help find bugs'}</button>
            <ReportDialog collect={() => collectReport({ status: () => cur().room.status().kind, people: everyone, me: () => me, call: (active() ?? cur()).call.diagnostics })} />
            <VersionDialog />
          </div>
          {/* A card opened from a room wears that room's look, where it is not the page's (styles.css, `.look`) */}
          <div class="look" data-theme={lookOf(themesAt()?.roomId)} data-apart={lookOf(themesAt()?.roomId) ? '' : undefined}><ThemesCard open={themesAt()} onClose={() => setThemesAt(null)} /></div>
          <div class="look" data-theme={lookOf(profile()?.roomId)} data-apart={lookOf(profile()?.roomId) ? '' : undefined}><ProfileCard open={profile()} people={withMe()} me={me} label={labelOf} onClose={() => setProfile(null)} onRenameSelf={renameSelf} onPictureSelf={pictureSelf} onMessage={(p) => { setProfile(null); openPrivate(p); }} /></div>
          {/* The state of the room on screen; with a private conversation on screen, of the room that carries it, as its
              composer goes by: a room down behind it is not the conversation's */}
          <Banner status={bannerStatus((() => { const k = privates.openWith(); return (k ? privates.via(k) : null) ?? cur().room; })())} onTakeOver={() => { for (const l of links()) l.room.takeOver(); privates.takeOver(); }} />
          <Show when={(sharers().length > 0 || stage()?.party.now() || (stage()?.game.names().length ?? 0) > 0) && stage()}>{(s) => (
            <section class="shares" style={`grid-template-columns: repeat(${sharers().length + (s().party.now() ? 1 : 0) + s().game.names().length}, 1fr)`}>
              <For each={s().game.names()}>{(name) => (
                <GameTile name={name} game={s().game} inCall={s().call.inCall()}
                          faceOf={(k) => { if (k === me) return { name: props.name, picture: getPicture() }; const f = present(k); const l = f && labelOf(f); return { name: l?.shown ?? 'A friend', picture: l?.picture ?? null }; }}
                          faces={(keys) => <ShareFaces keys={keys()} label={(k) => { const p = present(k); return p && labelOf(p); }} />} />
              )}</For>
              <Show when={s().party.now()}>{(p) => (
                <PartyTile party={s().party} title={p().card?.youtube?.title ?? p().title} video={p().video} inCall={s().call.inCall()}
                           thumb={(() => { const card = p().card; if (!card) return undefined; const a = s().room.attachment(card.hash); return a?.status === 'ready' ? a.url : card.preview; })()}
                           faceOf={(k) => { const f = present(k); return f && labelOf(f); }}
                           queuedBy={(start) => (me.startsWith(start) ? me : everyone().find((f) => f.publicKey.startsWith(start))?.publicKey)} />
              )}</Show>
              <For each={sharerKeys()}>
                {(key) => (
                  <ShareTile
                    p={sharerOf(key)}
                    name={labelOf(sharerOf(key)).shown}
                    isMe={key === me}
                    inCall={s().call.inCall()}
                    view={viewOf(s(), key)}
                    stream={key === me ? s().call.sharing() ?? undefined : s().call.shareStreamOf(key)}
                    outgoing={key === me ? s().call.outgoing() : undefined}
                    faceOf={(k) => { const p = present(k); return p && labelOf(p); }}
                    connOf={(k) => viewOf(s(), k)?.conn}
                    onWatch={(on) => s().call.watch(key, on)}
                    onFullscreen={() => s().call.watchOnly(key)}
                    onVolume={s().call.inCall() ? (v) => s().call.setShareVolume(key, v) : undefined}
                    onBlack={(element) => void s().call.reportBlackShare(key, element)}
                  />
                )}
              </For>
            </section>
          )}</Show>
          {/* Kept while a conversation is on screen, hidden: back from it, the reader is where they were in the room */}
          <ChatLog me={me} now={roomNow} lines={cur().room.lines()} openedAt={openedAt()} readFrom={cur().room.readFrom()} jumpToken={jumpToken()} label={labelOf} hidden={!!privateFriend()} look={chatLook()}
                   party={active() === cur() ? cur().party : undefined}
                   holder={(from) => (from.publicKey === me ? null : labelOf(from).shown)}
                   attachment={(hash) => cur().room.attachment(hash)} onPull={(hash) => cur().room.pull(hash)} onCancel={(hash) => cur().room.cancelPull(hash)}
                   reactions={(line) => cur().room.reactions(line)} onReact={(line, emoji) => cur().room.react(line, emoji)} />
          <Show when={privateFriend()}>{(pf) => (
            <ChatLog me={me} now={() => privates.via(pf().key)?.roomNow() ?? roomNow()} lines={privates.lines(pf().key)} openedAt={privateOpenedAt()} readFrom={privates.readFrom(pf().key)} jumpToken={privateJump()} label={labelOf} private
                     empty={`Only ${labelOf(pf().friend).shown} gets what you write here.`}
                     attachment={(hash) => privates.attachment(hash, pf().key)} onPull={(hash) => privates.pull(hash, pf().key)} onCancel={(hash) => privates.cancelPull(hash, pf().key)}
                     reactions={(line) => privates.reactions(pf().key, line)} onReact={(line, emoji) => privates.react(pf().key, line, emoji)}
                     holder={(from) => (from.publicKey === me ? labelOf(pf().friend).shown : labelOf(from).shown)}
                     head={<PrivateHead friend={pf().friend} me={me} label={labelOf} where={privates.onlineIn(pf().key)} blocked={pf().blocked}
                                        back={cur().saved.name} onBack={() => privates.close()}
                                        onForget={() => {
                                          const key = pf().key;
                                          setClearAsk({
                                            title: `Delete your conversation with ${labelOf(pf().friend).shown}?`, action: 'Delete',
                                            text: "It goes from this browser, and the server does not bring it back here. They keep theirs.",
                                            onConfirm: (mine) => privates.forget(key, mine),
                                          });
                                        }} />} />
          )}</Show>
        </div>
        {/* In a private conversation it goes by the room that would carry the text, not the one on screen */}
        <Composer connected={privateFriend() ? privates.connected(privateFriend()!.key) : connected()} writable={privateFriend() ? true : writable()} roomName={cur().saved.name} onSend={send} look={privateFriend() ? undefined : chatLook()}
                  privateTo={privateFriend() ? { key: privateFriend()!.key, name: labelOf(privateFriend()!.friend).shown, blocked: privateFriend()!.blocked } : null}
                  staged={staged()} onStage={stageFile} onVideos={stageVideos} onUnstage={unstageFile}>
          {/* Anchored to the composer's top edge, whatever its height on this device (ticket 32) */}
          <Show when={consent() === null || askingConsent()}><TelemetryNotice onAnswer={(c) => { setConsent(c); setAskingConsent(false); }} /></Show>
        </Composer>
        {/* Over the page while the phone's menu is over it: it dims, and takes no tap (the menu's effect, above) */}
        <Show when={topMenu()}><div class="menu-scrim" /></Show>
        <Show when={dragging()}><div class="drop-hint">Drop to send to {privateFriend() ? labelOf(privateFriend()!.friend).shown : cur().saved.name}</div></Show>
        <Show when={clearAsk()}>{(ask) => <ClearDialog ask={ask()} onClose={() => setClearAsk(null)} />}</Show>
      </div>
    )}</Show>
  );
}

/** A friend's row slides in this soon after they came online (or out of a call); later, a row is only moving lists. */
const ARRIVE_MS = 1500;
/** The ⚙ menu's width, at most (the window's, less a margin, on a phone). */
const MENU_W = 260;
/** Faces beside the name of a room not on screen, at most; the rest are counted. */
const FACES_SHOWN = 6;
/** A room's ⋯ menu's width, at most. */
const ROOM_MENU_W = 200;
/** Faces in the call's row of the phone layout, at most; the rest are counted. */
const STRIP_FACES = 7;
/** The phone's menu comes down in this long and goes a little faster; a swipe up this far over it puts it away. */
const MENU_IN_MS = 340;
const MENU_OUT_MS = 220;
const SWIPE_UP_PX = 48;
/** A press outside the box under the call's row with no click this long after it is let go puts the box away all the same. */
const TAP_CLICK_MS = 400;
/** Numbers the rooms' ⋯ menus, for the ids their buttons point at (a room's secret is not for the page's markup). */
let roomMenus = 0;
/** How long the first connection may take before the room shows the "Connecting…" pill. */
const QUIET_CONNECT_MS = 2500;
/** Friends arriving as the room comes on screen wait this long, so they slide in after the phone's splash has faded. */
const SETTLE_MS = 400;
let roomShownAt = 0;
/** Rows arriving together follow each other this far apart; from the fifth on they come with the fourth. */
const STAGGER_MS = 160;
const MAX_STAGGER = 3;

/**
 * A row arriving in a list slides down into place, pushing the rows below it down, as if from above. Rows arriving
 * together come one after the other from the bottom up, so each lands on top of the one before; none comes before the
 * room has been on screen a moment.
 */
let arriving: HTMLElement[] = [];
function slideIn(el: HTMLElement): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  arriving.push(el);
  if (arriving.length > 1) return;
  // Measured once laid out. A hidden tab gets no frame until it is shown, and rows may come and go meanwhile: only
  // those still on screen open, the lowest first.
  requestAnimationFrame(() => {
    const rows = arriving.filter((r) => r.isConnected).sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1));
    arriving = [];
    const wait = Math.max(0, roomShownAt + SETTLE_MS - performance.now());
    rows.forEach((row, i) => open(row, wait + Math.min(i, MAX_STAGGER) * STAGGER_MS));
  });
}

/** The row opens, and what is in it comes down from behind the row above: it never covers the list's heading. */
function open(el: HTMLElement, delay: number): void {
  const list = el.parentElement;
  if (!list) return;
  const height = el.offsetHeight;
  const gap = parseFloat(getComputedStyle(list).rowGap) || 0; // taken back by the margin, so nothing moves before the slide
  const timing: KeyframeAnimationOptions = { duration: 460, delay, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' };
  el.style.overflow = 'hidden';
  const opening = el.animate([{ height: '0px', marginTop: `${-gap}px` }, { height: `${height}px`, marginTop: '0px' }], timing);
  for (const child of el.children) child.animate([{ transform: `translateY(${-height}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], timing);
  opening.finished.then(() => { el.style.overflow = ''; }, () => {});
}

/**
 * `unread`: private texts from this friend I have not read (ADR 0007); a click on their count is our conversation (`onUnread`).
 * `vt`: in the box under the phone's call row, the name its avatar shares with the friend's face on the row (stripmove.ts).
 */
function PersonRow(props: { p: Person; vt?: string; isMe: boolean; label: Label; onProfile: (anchor: HTMLElement) => void; pending?: boolean; arrive?: boolean; unread?: number; onUnread?: () => void; inCallOf?: string }) {
  // Who it is (picture, unread count, name) opens the profile card, beside the row (a friend's has the way to our
  // conversation), but for the count, which goes straight to the conversation it counts; the rest of the row is the
  // room's, as the rest of its box. One handler for both, as in a call's row (`ParticipantRow`).
  let row: HTMLLIElement | undefined;
  return (
    <li ref={(el) => { row = el; if (untrack(() => props.arrive)) slideIn(el); }} class={['ph-no-autocapture', { pending: !!props.pending }]} style={{ '--vt': props.vt }}>
      <span class="who" onClick={(e) => (props.onUnread && (e.target as Element).closest('.unread') ? props.onUnread() : props.onProfile(row!))} title={props.label.known ? props.label.title : `${props.label.title}. A new key: opening their card acknowledges it.`}>
        <Avatar initial={props.label.shown[0]!} picture={props.label.picture} title={props.isMe ? 'Your profile' : `${props.label.shown}'s profile`} onOpen={() => props.onProfile(row!)} />
        <Show when={props.unread}><b class="unread" title="New private messages: open the conversation">{props.unread}</b></Show>
        <span class="pname"><span class="nm">{props.label.shown}{props.isMe ? ' (you)' : ''}</span>
          <Show when={!props.label.known}><b class="new">new</b></Show>
        </span>
      </span>
      {/* In the call of another of my rooms: here too, and where they are talking */}
      <Show when={props.inCallOf}>{(room) => <span class="in-call-of" title={`In the call in ${room()}`}>in {room()}</span>}</Show>
    </li>
  );
}
