import { createSignal, Switch, Match, createMemo, createEffect, For, Show, untrack, onCleanup, onSettled, mapArray, flush } from 'solid-js';
import './styles.css';
import posthog, { consent, isTestAccount, setConsent, telemetryOn } from './posthog';
import { loadIdentity, type LocalIdentity } from './identity';
import { getName, getPicture, inviteLinkFor, setName, setPicture, takeInviteLink } from './invite';
import { addRoom, forgetRoom, getSelectedRoom, loadRooms, setSelectedRoom, type SavedRoom } from './rooms';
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
import { THEMES, adoptOldTheme, forgetRoomTheme, lookApart, showPageTheme, theme, themeOf } from './theme';
import { closeOverlay, openOverlay, overlayRoom, overlaySupported } from './overlay';
import { callOpen, keepCallOpen, topMenu } from './layout';
import type { OverlayModel, OverlayRow } from '../core/overlay';
import { backCloses, CloseWatcher } from './back';
import { downloadProgress, holding, tabSettled, updateReady } from './update';
import { sameLabel, Avatar, sidebarMenu, ThemesCard, JustUs, ProfileHead, PrivateHead, type Label } from './Sidebar';
import { CONN_LABEL, ParticipantRow } from './CallPanels';
import { ShareTile, PartyTile, ShareFaces } from './ShareTile';
import { sameItems } from './same';
import { ChatLog } from './ChatLog';
import { settled, thumbnailUrl, Composer, type Staged } from './Composer';
import { UpdateBar, UpdateLine, Notice, NameForm, JoinLinkForm, Banner, TelemetryNotice } from './Notices';
import { createPushes } from './push';
import { createRoomPush } from './roompush';
import { NotesAsk, NotesSettings } from './NotesDialogs';
import { ClearDialog, CallControls, InvitePanel, type ClearAsk } from './RoomControls';
import { Icon } from './icons';
import { atEnd, rowFaces, stripFit } from './stripfit';
import { Face, FaceLine } from './Faces';
import { faceOf, moveFaces, placeFaces } from './faceflight';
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
        <Match when={ready()}>{(r) => <Workspace {...r()} onStepBack={tab.onStepBack} onSelect={select} onCreate={create} onJoin={join} onForget={forget} onRename={rename} />}</Match>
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
  onSelect: (secret: string) => void; onCreate: (name: string) => Promise<SavedRoom>; onJoin: (link: InviteLink) => void; onForget: (secret: string) => void; onRename: (name: string) => void;
};

/**
 * Owns the sockets: one connection and one call object per room, created when the room joins the list and
 * disposed when it is left. One room is on screen (its chat, its composer); at most one call is joined,
 * and it stays joined while you read another room.
 */
function Workspace(props: WorkspaceProps) {
  // Pseudonymous identity for analytics: the public key, nothing personal. The fingerprint is the
  // same code a friend's profile shows, so a report's person can be matched to a friend by eye. A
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
    const room: ReturnType<typeof createRoom> = createRoom({ identity, roomId: last.id, authKey: last.authKey, textKey: last.textKey, pieceKey: last.pieceKey, name: untrack(() => props.name), picture: getPicture(), hold: holding, shown, eager: () => shown() || call.inCall(), inCall: () => call.wantsIn() });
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
  const liveRooms = createMemo(() => links().filter((l) => l.room.hasPresence()), { equals: sameItems });
  /** A shared friend appears once, with the profile from their call if they are in one. */
  const livePeople = createMemo(() => {
    const byKey = new Map<string, Person>();
    for (const l of liveRooms()) for (const p of l.room.people()) {
      const prev = byKey.get(p.publicKey);
      if (!prev || (p.role === 'participant' && prev.role !== 'participant')) byKey.set(p.publicKey, p);
    }
    return [...byKey.values()];
  }, { equals: sameItems });
  /** A call can outlive its socket. Keep those profiles for its rows unless another room has a fresh one. */
  const everyone = createMemo(() => {
    if (liveRooms().length === links().length) return livePeople();
    const byKey = new Map(livePeople().map((p) => [p.publicKey, p]));
    for (const l of links()) if (!l.room.hasPresence()) {
      for (const p of l.room.people()) if (!byKey.has(p.publicKey)) byKey.set(p.publicKey, p);
    }
    return [...byKey.values()];
  }, { equals: sameItems });
  /** A friend's current presence entry, from any room; a chat line keeps the name and picture they had when they wrote it. */
  const present = (publicKey: string): Person | undefined => everyone().find((p) => p.publicKey === publicKey);
  /** How this browser shows a friend: the name, the picture, and the hover title with the rest. The fingerprint is in the title and the profile, never beside the name. */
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
  /** This browser's notifications of them (ADR 0017). */
  const pushes = createPushes({ nameOf: (friend, was) => { const id = privates.friendNow(friend, was); return { ...id, name: labelOf(id).shown }; } });
  onCleanup(pushes.stop);
  const privates = createPrivates({
    identity, rooms: () => links().map((l) => ({ room: l.room, name: l.saved.name })),
    makeRoom: ({ friend, ...o }) => createRoom({
      ...o, name: untrack(() => props.name), picture: getPicture(), hold: holding, allNews: true,
      push: (room) => {
        const push = createRoomPush(pushes, { friend, roomId: o.roomId, textKey: o.textKey, privateKey: o.identity.keys.privateKey, from: o.identity.publicKey, ...room });
        onCleanup(pushes.add(friend, { roomId: o.roomId, authKey: o.authKey, textKey: o.textKey, push }));
        return push;
      },
    }),
  });
  // A notification calls a friend what I see them called.
  createEffect(() => privates.friends().map((k) => labelOf(privates.friendNow(k)).shown).join('\n'), () => pushes.keepSetup());
  // Opened with no network, a conversation has no bell yet: asked again as it connects.
  createEffect(() => { const k = privates.conversation(); return !!k && privates.connected(k); }, (up) => { if (up) pushes.ask(); });
  /**
   * Whose notification I tapped, until their conversation opens or I go elsewhere, and what it still waits for: the list
   * of conversations, then its lines, those not for good.
   */
  const [tapped, setTapped] = createSignal<{ friend: Identity; wait: 'list' | 'lines' | null } | null>(null);
  createEffect(() => { const t = tapped(); return t && (!t.wait || (t.wait === 'lines' && privates.opened(t.friend.publicKey))) ? t.friend : null; }, (friend) => {
    if (friend) queueMicrotask(() => show(privates.friendNow(friend.publicKey, friend))); // as a tap on them would, not part of the effect
  });
  // Not while this page may still reload into a new version found as it opened (ticket 36): the next one opens it then.
  createEffect(() => holding(), (held) => {
    if (!held) pushes.onOpen((friend) => {
      const wait = (what: 'lines' | null) => setTapped((t) => (t?.friend === friend ? { friend, wait: what } : t));
      setTapped({ friend, wait: 'list' });
      privates.expect(friend.publicKey);
      void privates.loaded.then(() => { wait('lines'); setTimeout(wait, TAPPED_WAIT_MS, null); });
    });
  });
  /** My own page is on screen: who I am as others see it, to change. It is over the room or the conversation I was in, and has no chat. */
  const ownPage = () => privates.openWith() === me;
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
  // The page wears the look of the room of my call, whatever chat I read, else of the room on screen: the one open at the
  // top of the desktop's sidebar. On a phone that is always the one on screen; the call in the bar wears its own room's.
  // Every chat and room row keeps its own look.
  adoptOldTheme(untrack(() => links().map((l) => l.saved.id)));
  // That room's look on the page, again when its look changes in another tab
  createEffect(() => { const id = (topMenu() ? current() : stage())?.saved.id; return id ? `${id} ${themeOf(id)}` : ''; }, (key) => { if (key) showPageTheme(key.split(' ')[0]!); });
  /** A room's look where it is not the page's, for what wears it apart from the page: its chat, its themes card. */
  const lookOf = (roomId: string | undefined) => (roomId !== undefined && lookApart(roomId) ? themeOf(roomId) || 'default' : undefined);
  const chatLook = () => lookOf(current()?.saved.id ?? '');
  // Joining or leaving a call changes who can summon the stag, not its walk through the grove.
  const grove = createMemo(() => theme() === 'fd-pixel-grove' ? { origin: 0 } : null);
  createEffect(() => ({ clock: grove(), call: active() }), ({ clock, call }) => {
    if (clock) return listenForStag(call?.room ?? null, () => !call || untrack(current) === call, clock);
  });
  // The themes card is of the room on screen: another chat puts it away.
  const [themesAt, setThemesAt] = createSignal<{ anchor: HTMLElement; roomId: string } | null>(() => { current(); privates.openWith(); return null; });
  const openThemes = (anchor: HTMLElement, roomId: string) => setThemesAt({ anchor, roomId });
  /** Asking about notifications, once, on the first conversation I open; from then on what the bell of a friend's conversation opens. */
  const [notesDialog, setNotesDialog] = createSignal<{ friend: string; ask: boolean } | null>(null);
  /** A click on somebody: our private conversation, which acknowledges their key; on me, my own page. */
  const openPerson = (p: Identity) => {
    if (p.publicKey !== me && !isKnown(p.publicKey)) { markKnown(p.publicKey, p.name); posthog.capture('new_key_acknowledged'); }
    show(p);
    if (p.publicKey === me) return;
    void pushes.toAsk().then((ask) => { if (ask && untrack(privates.openWith) === p.publicKey && !document.querySelector('dialog[open]')) setNotesDialog({ friend: p.publicKey, ask: true }); });
  };
  /**
   * The same, without the question and with their key as new as it was: a notification's tap leads here too, and may not
   * have said whose it was.
   */
  const show = (p: Identity) => {
    setTapped(null);
    privates.open(p);
    setMenuOpen(false);
    if (p.publicKey !== me) { setPrivateJump((n) => n + 1); pushes.ask(); }
    // On a phone the log is below the lists, in the one column that scrolls: the conversation comes into view.
    queueMicrotask(() => document.querySelector('.chat:not([hidden]) > .private-head')?.scrollIntoView({ block: 'start' }));
  };
  /** Back to the room behind it, or to another: a conversation still waiting to open stays closed too. */
  const closePrivate = () => { setTapped(null); privates.close(); };
  const localSelf = (): Person => ({ publicKey: me, fingerprint: identity.fingerprint, name: props.name, ...(getPicture() ? { picture: getPicture()! } : {}), role: 'visitor', joinSeq: null, sharing: false, muted: false });
  /** Me as my rooms list me, and before the server has me: what my own page and the overlay show. */
  const myself = (): Person => present(me) ?? localSelf();
  const cameAt = new Map<string, number>();
  /** When each came online, to pop in only then: a face moved to another line by a room switch does not. */
  const arrivedAt = new Map<string, number>();
  const justCame = (key: string): boolean => Date.now() - (arrivedAt.get(key) ?? 0) < ARRIVE_MS;
  let came = 0;
  const arrivals = createMemo(() => {
    const others = livePeople().filter((p) => p.publicKey !== me);
    for (const key of cameAt.keys()) if (!others.some((p) => p.publicKey === key)) { cameAt.delete(key); arrivedAt.delete(key); }
    for (const p of others) if (!cameAt.has(p.publicKey)) { cameAt.set(p.publicKey, came++); arrivedAt.set(p.publicKey, Date.now()); }
    others.sort((a, b) => cameAt.get(b.publicKey)! - cameAt.get(a.publicKey)!);
    return others;
  }, { equals: sameItems });
  /** Who has a face on a room's line: by its presence, also while the room waits for a fresh one and its line is dimmed
      (not once it was refused, or is another tab's: that presence is never fresh again), and in my call also a friend the
      server lost, whose voice may go on. */
  const callers = createMemo(() => new Set([
    ...links().filter((l) => !['elsewhere', 'refused'].includes(l.room.status().kind))
      .flatMap((l) => l.room.people().filter((p) => p.role === 'participant').map((p) => p.publicKey)),
    ...(active()?.call.views() ?? []).filter((v) => v.serverLost).map((v) => v.publicKey),
  ]));
  /** The server has me in a room: until then, and while no room is connected, my face in Online is dimmed. */
  const meLive = createMemo(() => livePeople().some((p) => p.publicKey === me));
  const online = createMemo(() => {
    const others = arrivals().filter((p) => !callers().has(p.publicKey));
    // Me by this browser's own call, as my face on its line is. Connected or not: my face is the way to my profile.
    return active() ? others : [livePeople().find((p) => p.publicKey === me) ?? localSelf(), ...others];
  }, { equals: sameItems });
  const onlineKeys = createMemo(() => online().map((p) => p.publicKey), { equals: sameItems });
  /** Visitors in just this room, for its picture-in-picture overlay. */
  const hereIn = (l: Link): Person[] => {
    const holds = !['elsewhere', 'refused'].includes(l.room.status().kind);
    arrivals(); // keeps `cameAt`
    const others = l.room.people().filter((p) => p.publicKey !== me && p.role !== 'participant');
    others.sort((a, b) => (cameAt.get(b.publicKey) ?? -1) - (cameAt.get(a.publicKey) ?? -1));
    const self = holds && !active() ? myself() : undefined;
    return self ? [self, ...others] : others;
  };
  let menuOpenings = 0;
  /** The ⚙ menu hangs below the gear, at the top of the sidebar or of the phone's bar. */
  const gearMenu = sidebarMenu({ width: MENU_W, onOpen: () => menuOpenings++ });
  /** The ⚙ menu is put away by what moves the sidebar under it (a new room, one joined or left): it would cover it. */
  const closeMenu = gearMenu.close;
  const viewOf = (l: Link, key: string): PeerView | undefined => l.call.views().find((v) => v.publicKey === key);
  // Settings belong to this call. Switching calls closes them, reading another chat leaves them alone.
  const [panel, setPanel] = createSignal<'audio' | 'share' | null>(() => { active(); return null; });
  // Sharers, from the staged room's presence (tiles render from signaling state, never from track events).
  const sharers = createMemo(() => stage()?.room.people().filter((p) => p.role === 'participant' && p.sharing) ?? [], { equals: sameItems });
  // Tiles are keyed by public key, not by Person object: every presence frame (a join, a leave, a mute, a rename)
  // replaces every Person, and a tile recreated for that would lose its video element and its fullscreen.
  const sharerKeys = createMemo<string[]>(() => sharers().map((p) => p.publicKey), { equals: sameItems });
  const sharerOf = (key: string): Person => sharers().find((p) => p.publicKey === key) ?? sharers()[0]!;
  const canShare = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
  const connected = () => current()?.room.status().kind === 'connected';
  // A text can be written while the socket is away and coming back (a first attempt that failed included): it waits,
  // shown as such, and goes out once the Room lets this browser in (quality ticket 10). Not during the first attempt, nor
  // while the room was refused or stepped back for another tab.
  const writable = () => { const k = current()?.room.status().kind; return k === 'connected' || k === 'reconnecting' || k === 'unavailable'; };
  // The first connection gets a moment before the pill says so: the room's box, dimmed until it is connected, already tells.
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
  // in a conversation are its own, and go as it closes, so a Send in the room cannot take them to everyone.
  const withFriend = () => privates.conversation() !== null;
  const [roomStaged, setRoomStaged] = createSignal<Staged[]>([]);
  const [privateStaged, setPrivateStaged] = createSignal<Staged[]>(() => { privates.conversation(); return []; }, { equals: sameItems });
  const staged = () => (withFriend() ? privateStaged() : roomStaged());
  const setStaged = (change: (all: Staged[]) => Staged[]) => (withFriend() ? setPrivateStaged : setRoomStaged)(change);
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
  /** Whether a file dropped now has somewhere to go: not on my own page, nor in a conversation with a friend I cannot write to. */
  const takesFiles = () => !ownPage() && !editing() && (privateFriend() ? !privateFriend()!.blocked : writable());
  const overPage = () => { clearTimeout(lapse); lapse = setTimeout(endDrag, 3000); setDragging(takesFiles()); };
  onCleanup(() => clearTimeout(lapse));
  // Not over an open dialog or popover (Report a problem, the themes) or a share in fullscreen: those sit above the
  // frame, so a file staged from there would be staged unseen, to go with the next Enter. The cursor says no instead.
  const onTop = (t: EventTarget | null) => t instanceof Element && !!(t.closest('dialog[open], :popover-open') || document.fullscreenElement?.contains(t));
  /** The room whose call Leave ends, back behind the conversation on screen, if one is. */
  let leftFor: Link | null = null;
  // Another room put on screen (a click, an invite link) ends the conversation on screen; the room behind it going away
  // (forgotten) does not, nor does Leave: another simply takes its place behind.
  createEffect(() => current(), (now, prev) => { if (prev && now !== prev && now !== leftFor && untrack(links).includes(prev)) closePrivate(); leftFor = null; });
  // Direct messages unfolds for the conversation on screen, online friend or not: its row there is the one highlighted.
  // Unfolded so, it folds again once the conversation closes; one I unfolded myself stays as I left it.
  let dms: HTMLDetailsElement | undefined;
  let unfoldedForIt = false;
  const unfoldDms = createMemo(() => { const k = privates.conversation(); return k && privates.threads().some((t) => t.friend.publicKey === k) ? k : null; });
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
  /** The private conversation that is open, behind my own page too: the friend as presence has them now, else as I last saw them. */
  const openFriend = createMemo(() => {
    const key = privates.conversation();
    if (!key) return null;
    const friend = present(key) ?? privates.threads().find((t) => t.friend.publicKey === key)?.friend;
    return friend ? { key, friend: identityOf(friend), blocked: privates.blocked(key) } : null;
  });
  /** The one on screen. */
  const privateFriend = () => (ownPage() ? null : openFriend());
  // My page over the conversation, so Back goes from it to that, and then to the room.
  backCloses(privates.conversation, closePrivate);
  backCloses(ownPage, privates.closeOwn);
  // A text of mine in the composer again, to be changed (ADR 0016): of the chat on screen, and with it goes. It ends too
  // when its line does.
  const [edit, setEdit] = createSignal<{ line: string; text: string } | null>(() => { current(); privates.conversation(); return null; });
  const chatLines = () => { const key = privates.conversation(); return key ? privates.lines(key) : current()?.room.lines() ?? []; };
  const editing = createMemo(() => { const e = edit(); return e && chatLines().some((l) => l.id === e.line) ? e : null; });
  /** Puts a text of mine in the composer, or my last one there is; false when there is none. On the page at once: a phone brings its keyboard up only for a tap. */
  const startEdit = (line?: string): boolean => {
    const mine = untrack(chatLines).filter((l) => l.kind === 'text' && !l.pending && l.from.publicKey === me && (line === undefined || l.id === line)).at(-1);
    if (mine?.kind !== 'text') return false;
    setEdit({ line: mine.id, text: mine.text });
    flush();
    return true;
  };
  const endEdit = () => setEdit(null);
  const saveEdit = (text: string) => {
    const e = editing();
    const key = privates.conversation();
    if (e && key) privates.editText(key, e.line, text);
    else if (e) current()?.room.editText(e.line, text);
    endEdit();
  };
  backCloses(editing, endEdit);
  // The files in the order shown, then the text, as a message with pictures reads: handed to the room together, which
  // sends them in that order. One that could not be read is dropped; its chip said so.
  /** Hands the composer's text and files to the room on screen; false when they stay in the composer. */
  const send = (text: string): boolean => {
    const room = current()?.room;
    const files = staged();
    if (!room || !files.every(settled)) return false;
    const priv = openFriend(); // whose draft and files these are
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
  const privateOpenedAt = createMemo(() => (privates.conversation(), Date.now()));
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
  const joinCall = (l: Link) => {
    for (const o of untrack(links)) if (o !== l) o.call.leave();
    void l.call.join();
  };
  const renameSelf = (n: string) => { for (const l of links()) l.room.rename(n); privates.rename(n); props.onRename(n); posthog.capture('name_changed'); };
  const pictureSelf = (pic: string | null) => { for (const l of links()) l.room.setPicture(pic); privates.setPicture(pic); setPicture(pic); posthog.capture('picture_changed', { cleared: pic === null }); };
  // The ⚙ menu's forms, one at a time: a new room, and a room from a pasted link.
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
   * The call's row under the room's name, unfolded into who is in it by name and its controls: as I left it in that room
   * (client/layout.ts), and for a room whose invite link is being shown, as that is where the link shows.
   */
  const stripOpen = createMemo(() => { const c = current(); return !!c && (callOpen(c.saved.id) || inviteFor() === c.saved.secret); });
  /** Folded, the invite link it showed goes with it: with the box shut nothing shows it, and ⚙ would still offer to hide it. */
  const setStripOpen = (open: boolean) => {
    const c = current();
    if (!c) return;
    if (!open && inviteFor() === c.saved.secret) setInviteFor(null);
    keepCallOpen(c.saved.id, open);
  };
  /**
   * The room open at the top of the desktop's sidebar, everyone in its call by name and its controls under them: the one
   * whose call I am in, whatever chat I read, else the room on screen. The others wait at the bottom, a line each.
   */
  const topRoom = createMemo(() => (topMenu() ? null : stage()));
  const listed = createMemo(() => { const top = topRoom(); return top ? [top, ...links().filter((l) => l !== top)] : links(); }, { equals: sameItems });
  // It opens in view, under who is online as far as there is room: picked far down a long list, as each room's
  // first presence brings its people, unless I scrolled the list since, and as I join its call, which makes it longer.
  let listAt = 0;
  const topInView = () => {
    if (untrack(topMenu) || !roomList) return;
    roomList.querySelector('.room.top')?.scrollIntoView({ block: 'nearest' });
    listAt = roomList.scrollTop;
  };
  createEffect(topRoom, () => { if (!untrack(topMenu)) roomList?.scrollTo({ top: 0 }); topInView(); });
  const peopled = createMemo<number>((was) => Math.max(was ?? 0, liveRooms().length));
  createEffect(peopled, () => { if (roomList?.scrollTop === listAt) topInView(); });
  createEffect(active, (call) => { if (call) topInView(); });
  // Another room's invite link, shown while my call's room is open above it (a room just made), can be past the lower edge.
  createEffect(() => (inviteFor() === current()?.saved.secret && !privates.openWith() ? inviteFor() : null), (secret) => { if (secret && !untrack(topMenu)) requestAnimationFrame(() => side?.querySelector('.panel.invite')?.scrollIntoView({ block: 'nearest' })); });
  /**
   * A room's button that takes me to it, or that can come to be where such a one was. The room goes to the top and another
   * takes its place: the second click of a double click is not for what is under it by then.
   */
  const once = (go: () => void) => (e: MouseEvent) => { if (e.detail < 2) go(); };
  // The room goes to the top, and another comes to be under the pointer, which did not ask for it: it is not lit up as if
  // it was picked until the pointer moves (styles.css, `.moved`).
  const [roomsMoved, setRoomsMoved] = createSignal(false);
  createEffect(roomsMoved, (moved) => {
    if (!moved) return;
    const back = () => setRoomsMoved(false);
    document.addEventListener('pointermove', back, { once: true });
    return () => document.removeEventListener('pointermove', back);
  });
  const showChat = (l: Link) => {
    if (untrack(topRoom) && untrack(topRoom) !== l) setRoomsMoved(true);
    closePrivate();
    props.onSelect(l.saved.secret);
    setMenuOpen(false);
  };
  /**
   * Leave in the desktop's sidebar: whatever room I read meanwhile, I am back in the one I leave, which stays open at the
   * top. A private conversation stays on screen. On a phone, where the room on screen has its Join right there, Leave
   * leaves me in it.
   */
  const leaveCall = (l: Link) => {
    if (untrack(current) !== l) { leftFor = l; props.onSelect(l.saved.secret); }
    l.call.leave();
  };
  let app: HTMLDivElement | undefined;
  let side: HTMLElement | undefined;
  /** What scrolls in it: who is online, the rooms and Direct messages. ⚙ stays over them. */
  let roomList: HTMLDivElement | undefined;
  let menuButton: HTMLButtonElement | undefined;
  /** The phone's menu has the new room's name to type at its head, in place of its +, until it is put away. */
  const [naming, setNaming] = createSignal(() => { menuOpen(); return false; });
  let nameField: HTMLInputElement | undefined;
  /** ⚙: at the head of the desktop's sidebar, in the phone's bar. */
  let gear: HTMLButtonElement | undefined;
  let sliding: Animation | null = null;
  createEffect(() => topMenu() && menuOpen(), (open) => {
    const menu = side;
    if (!open || !menu) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    sliding?.cancel(); // one still on its way out stays
    sliding = null;
    if (!menu.matches(':popover-open')) menu.showPopover();
    if (roomList) roomList.scrollTop = 0;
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
    // Escape and a phone's back button put it away, after whatever is open over it (a line's +3): the browser's
    // close watcher does both in that order; without one, Escape alone.
    const watcher = CloseWatcher ? new CloseWatcher() : null;
    if (watcher) watcher.onclose = () => setMenuOpen(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector(':popover-open:not(aside.side), dialog[open]')) setMenuOpen(false); };
    if (!watcher) document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', away, true);
      document.removeEventListener('keydown', onKey);
      watcher?.destroy();
      for (const el of behind) el.inert = false;
      // The new room's name, typed in as it closes, is gone from the page by now, and the focus with it.
      if (menu.contains(document.activeElement) || document.activeElement === document.body) menuButton?.focus({ preventScroll: true });
      if (!menu.matches(':popover-open')) return; // the layout itself went (a turned phone): hidden with it
      if (still) { menu.hidePopover(); return; }
      const out = menu.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: MENU_OUT_MS, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
      sliding = out;
      out.finished.then(() => { if (sliding === out) sliding = null; if (menu.matches(':popover-open')) menu.hidePopover(); out.cancel(); }, () => {});
    };
  });
  // A swipe up over the menu puts it away, once its own list has no further to scroll.
  let swipe: { y: number; atEnd: boolean } | null = null;
  const swipeStart = (e: TouchEvent) => { const t = e.touches[0]; swipe = t && roomList && topMenu() ? { y: t.clientY, atEnd: roomList.scrollTop + roomList.clientHeight >= roomList.scrollHeight - 1 } : null; };
  const swipeEnd = (e: TouchEvent) => { const t = e.changedTouches[0]; if (swipe?.atEnd && t && t.clientY - swipe.y < -SWIPE_UP_PX) setMenuOpen(false); swipe = null; };
  // A game I start or join wants the phone's screen, its buttons above the message box: the call of the room on screen folds, the one I play in or not.
  // The game is what the page shows then, wherever it was scrolled to: its button is far down in a long box.
  createEffect(() => active()?.game.playing() ?? null, (game) => {
    if (!game || !untrack(topMenu)) return;
    untrack(() => setStripOpen(false));
    app?.querySelector(':scope > .scroll')?.scrollTo({ top: 0 });
    requestAnimationFrame(() => app?.querySelector(`.shares > [data-game="${game}"]`)?.scrollIntoView({ block: 'nearest' }));
  });
  // On the phone whoever joins or leaves the call on screen flies between Online and the call: where all are is noted as
  // Online changes, with the page still as it was, and what moved flies once it is as it will be.
  createEffect(() => { onlineKeys(); return untrack(topMenu) && app ? placeFaces(app) : null; }, (before) => { if (before && app) moveFaces(app, before); });
  /** The menu counts rooms only. Private messages have their own buttons in view. */
  const menuUnread = createMemo(() => links().reduce((n, l) => n + l.room.unread(), 0));
  /** My call's room while another chat is on screen: the phone has the call in the bar then, a desktop a way back to it over that chat. */
  const callAway = () => { const a = active(); return a && (a !== current() || privates.openWith() !== null) ? a : null; };
  const [roomDraft, setRoomDraft] = createSignal('');
  const createRoomFromDraft = (e: Event) => {
    e.preventDefault();
    const n = normaliseRoomName(roomDraft());
    if (!n) return;
    const opening = menuOpenings;
    void props.onCreate(n).then((room) => {
      setCreating(false); setRoomDraft(''); setInviteFor(room.secret); // the new room needs its link sent around
      if (untrack(naming)) setMenuOpen(false);
      if (menuOpenings === opening) closeMenu(); // not a menu opened again since, for something else
    });
  };
  const newRoomForm = (field: (el: HTMLInputElement) => void, onCancel?: () => void) => (
    <form class="newroom" onSubmit={createRoomFromDraft}>
      <input ref={field} value={roomDraft()} onInput={(e) => setRoomDraft(e.currentTarget.value)} maxlength={MAX_NAME_LENGTH} autofocus placeholder="Room name" aria-label="Name of the new room" />
      <button class="on" disabled={normaliseRoomName(roomDraft()) === null}>Start</button>
      {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
    </form>
  );
  /** The Clear dialog's question, while it is open (`ClearDialog`). */
  const [clearAsk, setClearAsk] = createSignal<ClearAsk | null>(null);
  const askForget = (l: Link) => {
    if (!confirm(`Forget ${l.saved.name}? Its chat history goes from this browser too. The invite link gets you back in.`)) return;
    if (untrack(active) === l) l.call.leave(); // say goodbye while the socket is still open, so nobody waits out the grace period
    forgetRoomTheme(l.saved.id);
    keepCallOpen(l.saved.id, false);
    l.room.forgetUnread();
    closeMenu();
    // Without a room dave shows no conversation, and no bell: no notification either, until there is one again.
    if (untrack(links).length === 1) pushes.leave();
    props.onForget(l.saved.secret); // disposing the room closes its socket
  };
  /** Who is in a room's call: for its line of faces, its list by name and the phone's row. */
  const callOf = (l: Link) => {
    // Call list: you first, then by join order. Participants whose server socket dropped stay listed, dimmed, for the grace period.
    // You are listed from this browser's call state, like in Online, so your row and the buttons change together.
    const participants = createMemo(() => {
      const all = l.room.people().filter((p) => p.role === 'participant');
      const self = l.call.inCall() ? all.find((p) => p.publicKey === me) ?? l.room.people().find((p) => p.publicKey === me) : undefined;
      const others = all.filter((p) => p.publicKey !== me).sort((a, b) => (a.joinSeq ?? 0) - (b.joinSeq ?? 0));
      return { self, others };
    });
    const people = createMemo<Person[]>(() => { const { self, others } = participants(); return self ? [self, ...others] : others; }, { equals: sameItems });
    // Apart from the call's views, which change with every stats tick and with the presence they follow (call.ts)
    const lost = createMemo(() => l.call.views().filter((v) => v.serverLost && !participants().others.some((p) => p.publicKey === v.publicKey)), { equals: sameItems });
    // Who is in the call but me, by key: the call's rows are keyed by friend, as a row made anew on each presence
    // frame would lose focus, its tooltip and its open slider.
    const faceKeys = createMemo<string[]>(() => participants().others.map((p) => p.publicKey), { equals: sameItems });
    return { participants, people, lost, faceKeys };
  };
  type CallOf = ReturnType<typeof callOf>;
  /**
   * A face in the phone's call row, with the green ring of one in a call, brighter while they talk. Out of PostHog's
   * recordings with its name (its list is `ph-no-capture`); a picture, no button (`Face` is one): a click on it is a
   * click on the row. `vt`: the name it flies to its row in the box under the call's row by (stripmove.ts).
   */
  const roomFace = (l: Link, key: string, faces: () => Person[], speaking: () => boolean, vt: () => string | undefined) => {
    let last = untrack(() => faces().find((p) => p.publicKey === key)!);
    const p = () => (last = faces().find((q) => q.publicKey === key) ?? last);
    const label = labelFor(p);
    return (
      <span class="face in-call" ref={(el) => faceOf(el, key)} data-me={key === me ? '' : undefined} data-conn={l.call.inCall() ? viewOf(l, key)?.conn : undefined} style={{ '--vt': vt() }}>
        <span class={['avatar', { pic: !!label().picture, speaking: speaking() }]} title={`${label().shown}${key === me ? ' (you)' : ''}, in the call${label().known || key === me ? '' : ', new key'}`}>{label().picture ?? label().shown[0]}</span>
        <Show when={!label().known}><b class="newdot" title="new" /></Show>
      </span>
    );
  };
  const lostRows = (lost: CallOf['lost']) => (
    <For each={lost()}>{(v) => <li class="lost"><span class="avatar">{displayName(v.name, contactOf(v.publicKey))[0]}</span><span class="pname">{displayName(v.name, contactOf(v.publicKey))} <em>connection to server lost</em></span></li>}</For>
  );
  /** Everybody of a line of faces by name, behind its +3. */
  const nameList = (label: string, people: () => Person[], keys: () => string[], close: () => void, room?: Link, lost?: CallOf['lost']) => (
    <ul class={['plist', { ringed: !!room }]} aria-label={label}>
      <For each={keys()}>{(key) => {
        let last = untrack(() => people().find((p) => p.publicKey === key)!);
        const p = () => (last = people().find((q) => q.publicKey === key) ?? last);
        const label = labelFor(p);
        return <PersonRow isMe={key === me} label={label()} unread={privates.unread(key)} onOpen={() => { close(); openPerson(p()); }} />;
      }}</For>
      {lost && lostRows(lost)}
    </ul>
  );
  /** Under Online while everybody is in a call. */
  const asleep = () => (
    <svg class="nobody" role="img" aria-label="Online: nobody free" viewBox="4 0 84 28" width="84" height="28"
         fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      {/* A sleeping stegosaurus, its tail where the first face would start */}
      <path fill="currentColor" fill-opacity=".12" d="M5 20Q11 22 17 16Q25 5 41 13L46 16Q47 11 53 11Q60 11 61 16Q68 16 66 21Q65 23 58 23H13Q7 23 5 20Z" />
      <path d="M16 17Q12 10 21 13Q18 4 28 10Q30 1 36 10Q44 4 43 14M51 16q2 2 4 0M62 19h.5M23 23q0-5 8-3l3 3m5 0q1-5 7-2l2 2" />
      <path stroke-width="1.25" d="M68 9h4l-4 4h4m3-10h6l-6 6h6" />
    </svg>
  );
  /** Who is online and in no call, on one line in the phone's bar. */
  const onlineLine = () => (
    <FaceLine class="online" label="Online" keys={onlineKeys()} empty={asleep()}
      face={(key) => {
        let last = untrack(() => online().find((p) => p.publicKey === key)!);
        const p = () => (last = online().find((q) => q.publicKey === key) ?? last);
        const label = labelFor(p);
        return <Face who={key} label={label()} isMe={key === me} arrive={key !== me && untrack(() => justCame(key))} pending={key === me && !meLive()}
          unread={privates.unread(key)} onOpen={() => openPerson(p())} />;
      }}
      rows={(close) => nameList('Everybody online', online, onlineKeys, close)} />
  );
  /**
   * The same on the desktop, each in a row of their own, by name. Out of PostHog's recordings and autocapture, as the line
   * is: whom I look up is mine.
   */
  const onlineRows = () => (
    <div class="online ph-no-capture">
      <ul class="plist" aria-label="Online">
        <For each={onlineKeys()}>{(key) => {
          let last = untrack(() => online().find((p) => p.publicKey === key)!);
          const p = () => (last = online().find((q) => q.publicKey === key) ?? last);
          const label = labelFor(p);
          return <PersonRow isMe={key === me} label={label()} arrive={key !== me && untrack(() => justCame(key))} pending={key === me && !meLive()}
            unread={privates.unread(key)} onOpen={() => openPerson(p())} />;
        }}</For>
      </ul>
      <Show when={onlineKeys().length === 0}>{asleep()}</Show>
    </div>
  );
  /** Who is in a room's call, on the room's own line: me first, then as they joined, then who the server lost. */
  const callersLine = (l: Link, { people, lost }: CallOf) => {
    const lostOf = (key: string) => lost().find((v) => v.publicKey === key);
    const keys = createMemo<string[]>(() => [...people(), ...lost()].map((p) => p.publicKey), { equals: sameItems });
    return (
      <FaceLine class="callers" label={`In the call in ${l.saved.name}`} keys={keys()} max={ROOM_FACES}
        face={(key) => {
          const find = (): Person | undefined => people().find((q) => q.publicKey === key);
          let last: Identity = untrack(find) ?? { publicKey: key, fingerprint: '', name: untrack(() => lostOf(key)?.name ?? '') };
          const p = () => (last = find() ?? last);
          const label = labelFor(p);
          const view = () => (l.call.inCall() ? viewOf(l, key) : undefined);
          const state = () => {
            if (lostOf(key)) return ['connection to server lost'];
            const conn = view()?.conn;
            return ['in the call', ...(find()?.muted ? ['muted'] : []), ...(find()?.sharing ? ['sharing'] : []), ...(conn && conn !== 'direct' ? [CONN_LABEL[conn]] : [])];
          };
          return <Face who={key} label={label()} isMe={key === me} inCall lost={!!lostOf(key)} state={state()} conn={view()?.conn}
            speaking={key === me ? l.call.speakingSelf() : view()?.speaking ?? false} unread={privates.unread(key)}
            onOpen={() => openPerson(p())} />;
        }}
        rows={(close) => nameList(`In the call in ${l.saved.name}`, people, () => people().map((p) => p.publicKey), close, l, lost)} />
    );
  };
  /** The call I am in, everyone by name with their connection and volume: in the desktop's top room, and in the box under the phone's call row. */
  const callList = (l: Link, call: CallOf, vt?: (key: string) => string | undefined) => {
    const { participants, lost, faceKeys } = call;
    const inThis = () => l.call.inCall();
    return (
      <ul aria-label={`In the call in ${l.saved.name}`} class={['plist', { callbox: !!participants().self || participants().others.length > 0 || lost().length > 0 }]}>
        <Show when={participants().self}>{(s) => { const label = labelFor(s); return <ParticipantRow p={s()} vt={vt?.(me)} isMe label={label()} onOpen={() => openPerson(s())} speaking={l.call.speakingSelf()} />; }}</Show>
        {/* Keyed by friend: a row made anew on each presence frame would lose its open slider */}
        <For each={faceKeys()}>{(key) => {
          let last = untrack(() => participants().others.find((p) => p.publicKey === key)!);
          const p = () => (last = participants().others.find((q) => q.publicKey === key) ?? last);
          const label = labelFor(p);
          return <ParticipantRow p={p()} vt={vt?.(key)} isMe={false} label={label()} onOpen={() => openPerson(p())} unread={privates.unread(key)} view={inThis() ? viewOf(l, key) : undefined} speaking={viewOf(l, key)?.speaking ?? false} onVolume={inThis() ? (v) => l.call.setVolume(key, v) : undefined} />;
        }}</For>
        {lostRows(lost)}
        <Show when={!participants().self && participants().others.length === 0 && lost().length === 0}><li class="dim">nobody in the call</li></Show>
      </ul>
    );
  };
  const invitePanel = (l: Link) => (
    <Show when={inviteFor() === l.saved.secret}><InvitePanel link={inviteLinkFor(l.saved)} name={l.saved.name} onClose={() => setInviteFor(null)} /></Show>
  );
  const controls = (l: Link, onRow: boolean) => (
    <CallControls call={l.call} game={l.game} panel={panel()} onPanel={setPanel} canShare={canShare} onRow={onRow} onLeave={() => leaveCall(l)} />
  );
  /** Opens or closes each room's overlay, as its box in the sidebar knows how: that box is the look the overlay wears. */
  const overlays = new Map<Link, () => void>();
  /**
   * What the ⚙ menu offers for the room on screen, before what is the app's: in no call, or in that room's.
   */
  const roomItems = (l: Link) => (
    <>
      <button class="link" onClick={() => { closeMenu(); toggleInvite(l); }}>{inviteFor() === l.saved.secret ? 'Hide invite link' : 'Invite'}</button>
      <Show when={overlaySupported}>
        <button class="link" title="A small window over other apps"
          onClick={() => { closeMenu(); overlays.get(l)?.(); }}>{overlayRoom() === l.saved.id ? 'Close overlay' : 'Overlay'}</button>
      </Show>
      <Show when={THEMES.length > 0}><button class="link" onClick={() => { closeMenu(); if (gear) openThemes(gear, l.saved.id); }}>Themes</button></Show>
      <button class="link" onClick={() => {
        closeMenu();
        setClearAsk({
          title: `Clear chat history of ${l.saved.name}?`, action: 'Clear',
          text: "This browser's copy goes, and the server does not bring it back here. Friends keep theirs.",
          onConfirm: (mine) => { if (mine) l.room.forgetMine(); void l.room.clearHistory(); posthog.capture('history_cleared', { mine }); },
        });
      }}>Clear chat history</button>
      <button class="link danger" onClick={() => { closeMenu(); askForget(l); }}>Forget {l.saved.name}</button>
    </>
  );
  /** Who is in a room's call as faces beside the room's name, as many as `row`, which holds both, has room for. `moves`: each has a name to move by (stripmove.ts). */
  const facesBeside = (l: Link, call: CallOf, moves = false) => {
    const inCall = call.people;
    const faces = rowFaces(ROOM_FACES);
    const shown = createMemo<string[]>(() => inCall().slice(0, faces.shown(inCall().length)).map((p) => p.publicKey), { equals: sameItems });
    // A face on the row and its friend's row in the box, by one name: by its place on the row, the first one going first
    const vt = (key: string) => { const i = moves ? shown().indexOf(key) : -1; return i < 0 ? undefined : `strip-face-${i}`; };
    const names = () => inCall().map((p) => labelOf(p).shown).join(', ');
    // The names are on the faces, out of PostHog's recordings and of what it reads from a tap (`ph-no-capture`), as the
    // sidebar's are: the row around them names nobody.
    const line = () => (
      <span class="roomfaces ph-no-capture" role="img" aria-label={`In the call: ${names()}`} title={names()}>
        <For each={shown()}>{(key) => roomFace(l, key, inCall, () => (key === me ? l.call.speakingSelf() : viewOf(l, key)?.speaking ?? false), () => vt(key))}</For>
        <Show when={inCall().length > shown().length}><span class="more">{shown().length > 0 ? '+' : ''}{inCall().length - shown().length}</span></Show>
      </span>
    );
    return { row: faces.row, inCall, vt, line };
  };
  /** The call I am in, in the phone's bar while another chat is on screen: its room's name and faces, and a tap goes back to it. */
  const callBar = (l: Link) => {
    const { row, line } = facesBeside(l, callOf(l));
    return (
      <button class="bar-call" ref={row} title={`Back to ${l.saved.name}`} onClick={() => showChat(l)}>
        <span class="room-title">{l.saved.name}</span>
        {line()}
      </button>
    );
  };
  /**
   * The phone layout: the room on screen as one row under the bar: its name, who is in its call as
   * faces, brighter while they talk, and the one thing to do next: Join, or Mute and Leave, which stay on the row. A tap
   * on the row unfolds the box under it, and another folds it: who is in the call by name, and the rest of the controls, as
   * the desktop's top room has them. Nothing else folds it but a game I start; it makes way only while I type and the chat has little
   * room left (stripfit.ts), and so do the shares. The faces go down into it, each to its row there, and come back up as it shuts (stripmove.ts):
   * the row shows nobody the box has, and its faces are in the order of the box's rows, so none crosses another.
   * With nobody in the call there is nothing to unfold: the name alone, with no arrow, and the box only for an invite link.
   * The row stays where it is; the box is the first of what scrolls under it, as tall as what is in it (owner, 2026-12-25).
   */
  const callStrip = (l: Link) => {
    const call = callOf(l);
    const inThis = () => l.call.inCall();
    const { row, inCall, vt, line } = facesBeside(l, call, true);
    /** The call has somebody in it, or somebody the server lost. How I left the box waits for them. */
    const anybody = createMemo(() => inThis() || inCall().length > 0 || call.lost().length > 0);
    const open = createMemo(() => (anybody() ? stripOpen() : inviteFor() === l.saved.secret));
    const fit = stripFit(() => app, open);
    const unfolded = createMemo(() => open() && !fit.makesWay());
    const toggle = () => { const open = !unfolded(); moveStrip(open, () => { if (open) fit.show(); setStripOpen(open); }); };
    // The invite link is at the head of the box, which may be scrolled away or out of the way of what I type.
    createEffect(() => inviteFor() === l.saved.secret, (shown) => { if (shown) fit.show(); });
    const strip = () => (
      <section class={['callstrip', { open: unfolded(), 'in-call': inThis(), frozen: !l.room.hasPresence() }]} aria-label={`The call in ${l.saved.name}`}>
        <div class="strip-row">
          <button class="strip-who" ref={row} disabled={!anybody()} aria-expanded={anybody() ? (unfolded() ? 'true' : 'false') : undefined} title={anybody() ? (unfolded() ? 'Hide the call' : 'Show the call') : undefined} onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
            <span class="room-title">{l.saved.name}</span>
            <Icon name="chevron-down" class="strip-fold" />
            {/* Open, they are in their rows in the box */}
            <Show when={!unfolded() && inCall().length > 0}>{line()}</Show>
          </button>
          <Show when={inThis()} fallback={
            // In another room's call it is there and off: Leave, in the bar then, comes first
            <button class="join" disabled={!!callAway() || l.room.status().kind !== 'connected'} title={callAway() ? 'Leave your call first' : holding() ? 'A new version of dave is loading' : undefined} onClick={once(() => joinCall(l))}>Join</button>
          }>
            <Show when={l.call.audioBlocked()}><button class="room-hear" title="Your browser muted the call" onClick={() => l.call.unblockAudio()}>Hear</button></Show>
            {/* Pressed while I type, it leaves me in the message box, the keyboard out */}
            <button class={['strip-mute', { on: l.call.muted() }]} onMouseDown={(e) => e.preventDefault()} onClick={() => void l.call.setMuted(!l.call.muted())}>{l.call.muted() ? 'Unmute' : 'Mute'}</button>
            <button class="room-leave" onClick={() => l.call.leave()}>Leave</button>
          </Show>
        </div>
        {/* A join or a share that failed says why under the row, the box open or not */}
        <Show when={l.call.joinError() || l.call.shareError()}>{(e) => <div class="warn">{e()}</div>}</Show>
      </section>
    );
    const box = () => (
      <Show when={unfolded()}>
        {/* Out of reach under the menu, as the rest of the page (the menu's effect): it can come back while that is open */}
        <div class={['strip-box', { frozen: !l.room.hasPresence() }]} ref={fit.box} inert={menuOpen()}>
          {invitePanel(l)}
          <Show when={anybody()}>{callList(l, call, vt)}</Show>
          <Show when={inThis()}><div class="actions">{controls(l, true)}</div></Show>
        </div>
      </Show>
    );
    return { strip, box, makesWay: fit.makesWay };
  };
  /** The room whose call the phone layout has under the bar: the one on screen; none in a private conversation. */
  const roomOnPhone = createMemo(() => (topMenu() && privates.openWith() === null ? current() : null));
  /** Its row, and the box, which is further down the page. */
  const callOnPhone = createMemo(() => { const l = roomOnPhone(); return l && untrack(() => callStrip(l)); });
  /** A conversation on the phone has no call's box; the shares of my call above it make way alone while I type. */
  const privateOnPhone = createMemo(() => topMenu() && privates.openWith() !== null);
  const privateFit = createMemo(() => (privateOnPhone() ? untrack(() => stripFit(() => app, () => false)) : null));
  // A conversation, or my own page, has the page without the call's box. Back from it in the same room, the page is where
  // it was, as the room's log is (ChatLog): at its end if it was there, whatever came above the chat meanwhile. Noted with
  // the page still as it was.
  let leftAt: { room: Link; top: number } | null = null;
  createEffect(() => {
    const page = app?.querySelector(':scope > .scroll');
    return { phone: topMenu(), away: privates.openWith() !== null, room: current(), top: !page ? 0 : atEnd(page) ? Infinity : page.scrollTop };
  }, ({ phone, away, room, top }, was) => {
    if (phone && away) { if (was?.phone && !was.away && was.room) leftAt = { room: was.room, top }; return; }
    const page = app?.querySelector(':scope > .scroll');
    if (phone && page && leftAt && leftAt.room === room) page.scrollTop = Math.min(leftAt.top, page.scrollHeight);
    leftAt = null; // a wide window has no such page: turned meanwhile, the phone starts at its top
  });

  return (
    <Show when={current()}>{(cur) => (
      <div ref={app} class={['app', { split: sharers().length > 0 || !!stage()?.party.now() || !!stage()?.game.names().length, dropping: dragging(), topmenu: topMenu(), 'menu-open': topMenu() && menuOpen() }]}
           onDragEnter={(e) => { if (hasFiles(e)) { depth++; if (!onTop(e.target)) overPage(); } }}
           onDragOver={(e) => {
             if (!hasFiles(e)) return;
             e.preventDefault();
             // Over a dialog, my own page, or a conversation with a friend I cannot write to now: the cursor says no.
             if (!onTop(e.target) && !ownPage() && !privateFriend()?.blocked) overPage();
             else { e.dataTransfer!.dropEffect = 'none'; clearTimeout(lapse); setDragging(false); }
           }}
           onDragLeave={(e) => { if (hasFiles(e) && --depth <= 0) endDrag(); }}
           onDrop={(e) => { endDrag(); if (!hasFiles(e)) return; e.preventDefault(); if (takesFiles() && !onTop(e.target)) for (const f of e.dataTransfer?.files ?? []) stageFile(f); }}>
        {/* The phone layout (client/layout.ts): at the top left, the way to the menu, with what waits
            there on it; who is online between it and ⚙; under them the room on screen in one row, with its call. They wear
            the page's look, which is that room's. While I am in another room's call, or read a private conversation in one, the
            bar has that call instead, in its room's look: the only one Leave there can be about. */}
        <Show when={topMenu()}>
          <header class={['topbar side-top', { 'in-call': !!callAway(), frozen: !!callAway() && !callAway()!.room.hasPresence() }]} data-theme={callAway() ? lookOf(callAway()!.saved.id) : undefined}>
            <button class="menu-button" ref={menuButton} aria-expanded={menuOpen() ? 'true' : 'false'} title="Rooms and direct messages"
              aria-label={`Rooms and direct messages${menuUnread() > 0 ? `, ${menuUnread()} new messages` : ''}`} onClick={() => setMenuOpen(true)}>
              <Icon name="menu" />
              <Show when={menuUnread() > 0}><b class="unread" title="New messages in another room">{menuUnread()}</b></Show>
            </button>
            <Show when={callAway()} keyed fallback={onlineLine()}>{(l) => callBar(l)}</Show>
            <Show when={callAway()}>{(a) => (
              <button class="room-leave" onClick={() => a().call.leave()}>Leave</button>
            )}</Show>
            <button class="gear" ref={(el) => { gear = el; gearMenu.anchor(el); }} popovertarget="side-menu" title="Settings" aria-label="Settings and more"><Icon name="gear" /></button>
          </header>
          <Show when={callOnPhone()} keyed>{(call) => call.strip()}</Show>
        </Show>
        {/* Outside the scrolling area and the phone menu. Announce the sender and count, never the text. */}
        <div class="unread-direct ph-no-capture" aria-live="polite">
          <For each={unreadKeys()}>{(key) => {
            const friend = threadFriend(key);
            const label = labelFor(friend);
            const count = () => privates.unread(key);
            const what = () => count() === 1 ? 'Private message' : 'Private messages';
            return (
              <button title={label().title} aria-label={`${count()} ${what().toLowerCase()} from ${label().shown}${label().known ? '' : ', new key'}`} onClick={() => openPerson(friend())}>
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
          <aside class="side" ref={side} popover={topMenu() ? 'manual' : undefined} tabindex={topMenu() ? -1 : undefined} aria-label={topMenu() ? 'Rooms and direct messages' : undefined} onTouchStart={swipeStart} onTouchEnd={swipeEnd}>
            {/* The phone's menu is headed by the button that puts it away, where the one that brought it down is: its two
                lines, crossed (styles.css); across from it, where the bar has ⚙, a new room. Who is online is the bar's to say. */}
            <Show when={topMenu()}>
              <div class="side-top">
                <button class="menu-button menu-close" title="Close" aria-label="Close the menu" onClick={() => setMenuOpen(false)}><i /><i /></button>
                <Show when={naming()} fallback={
                  // Into the field within the tap: an iPhone brings its keyboard for no later one. An empty one: Start comes
                  // to be under the finger, and a double tap must not start a room by a name left from the last time.
                  <button class="menu-button" title="New room" aria-label="New room" onClick={() => { setRoomDraft(''); setNaming(true); flush(); nameField?.focus(); }}><Icon name="new-room" /></button>
                }>{newRoomForm((el) => { nameField = el; })}</Show>
              </div>
            </Show>
            <Show when={!topMenu()}>
              {/* What is the app's is behind ⚙. The phone's is in the bar at the top. */}
              <div class="side-head">
                <h2 class="side-heading">Online</h2>
                <button class="gear" ref={(el) => { gear = el; gearMenu.anchor(el); }} popovertarget="side-menu" title="Settings" aria-label="Settings and more"><Icon name="gear" /></button>
              </div>
            </Show>
            <div class={['rooms', { moved: roomsMoved() }]} ref={roomList}>
              <Show when={!topMenu()}>{onlineRows()}</Show>
              <For each={listed()}>{(l) => {
                const selected = () => l === cur();
                const reading = () => selected() && !privates.openWith();
                const inThis = () => l.call.inCall();
                const top = () => topRoom() === l;
                const call = callOf(l);
                const { participants, lost } = call;
                // Join and the call's controls take each other's place, or another room's at the top: pressed by a key, the focus
                // goes on to the first one there.
                let byKey = false;
                createEffect(inThis, () => {
                  if (byKey && document.activeElement === document.body) roomList?.querySelector<HTMLElement>('.room.top .actions button')?.focus();
                  byKey = false;
                });
                // The overlay (overlay.ts): who is here and who is in the call, in a
                // picture-in-picture window. Worked out from the room, not from the lists on screen: it stays open when another chat is on screen.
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
                  <section ref={box} aria-label={l.saved.name} data-theme={themeOf(l.saved.id) || 'default'} data-apart={lookApart(l.saved.id) ? '' : undefined} data-nth={links().indexOf(l) % 5} class={['room', { top: top(), selected: selected(), 'in-call': inThis(), behind: selected() && !!privates.openWith(), frozen: !l.room.hasPresence() }]}>
                    <div class="room-head">
                      {/* `here`: a click would do nothing, so it is no button to look at, nor one Tab stops at. In the phone's menu it puts the menu away. */}
                      <button class={['room-name', { here: !topMenu() && reading() }]} tabindex={!topMenu() && reading() ? -1 : undefined} aria-current={reading() ? 'page' : undefined} title={l.saved.name} onClick={once(() => showChat(l))}>
                        <span class="room-title">{l.saved.name}</span>
                        <Show when={l.room.unread() > 0}><b class="unread" title="new messages">{l.room.unread()}</b></Show>
                      </button>
                      <Show when={!top()}>
                        {callersLine(l, call)}
                        {/* The phone's menu: my call's room, which has no controls in sight there. No room has a Join on its line:
                            a click opens it, and its Join is then at the top, or on the phone's row */}
                        <Show when={inThis() && l.call.muted()}><button class="room-unmute" onClick={() => void l.call.setMuted(false)}>Unmute</button></Show>
                        <Show when={inThis() && l.call.audioBlocked()}><button class="room-hear" title="Your browser muted the call" onClick={() => l.call.unblockAudio()}>Hear</button></Show>
                      </Show>
                    </div>
                    <Show when={!topMenu() && reading()}>{invitePanel(l)}</Show>
                    <Show when={top()}>
                      {callList(l, call)}
                      <div class="actions" onClick={(e) => { byKey = e.detail === 0; }}>
                        <Show when={!inThis()} fallback={controls(l, false)}>
                          <button class="join" disabled={l.room.status().kind !== 'connected'} title={holding() ? 'A new version of dave is loading' : undefined} onClick={once(() => joinCall(l))}>Join</button>
                        </Show>
                        <Show when={l.call.shareError()}>{(e) => <div class="warn">{e()}</div>}</Show>
                      </div>
                    </Show>
                    <Show when={!topMenu() && l.call.joinError()}>{(e) => <div class="warn">{e()}</div>}</Show>
                  </section>
                );
              }}</For>
              {/* Everyone I have a private conversation with, folded away: the way back to older texts, to a friend offline too.
                  Each row has its friend's unread count, as their face does; folded, the heading has them all. */}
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
                      <li class={{ offline: !present(key), on: privates.openWith() === key }} onClick={() => openPerson(friend())}>
                        <Avatar initial={label().shown[0]!} picture={label().picture} title={`Chat with ${label().shown}`} onOpen={() => openPerson(friend())} />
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
            {/* What the room on screen offers comes first, under its name; a line, then what is the app's. Only the
                app's while my call is in another room: which of the two it would set is a guess. */}
            <Show when={privates.openWith() === null && !callAway() ? cur() : null} keyed>{(l) => (
              <>
                <div class="menu-head">{l.saved.name}</div>
                {roomItems(l)}
                <div class="menu-line" role="separator" />
              </>
            )}</Show>
            <Show when={creating()} fallback={<button class="link" onClick={() => { setJoining(false); setCreating(true); }}>New room</button>}>
              {newRoomForm(() => {}, () => setCreating(false))}
            </Show>
            <Show when={joining()} fallback={<button class="link" onClick={() => { setCreating(false); setJoining(true); }}>Join by link</button>}>
              <JoinLinkForm autofocus onJoin={(link) => { setJoining(false); closeMenu(); props.onJoin(link); }} onCancel={() => setJoining(false)} />
            </Show>
            <button class={['link', { on: askingConsent() }]} title={telemetryOn() ? 'This browser sends usage events, errors and a masked screen recording to PostHog. Click to read what is sent, or to stop.' : 'Send usage events, errors and a masked screen recording to PostHog, so bugs can be found. Click to read what is sent.'} onClick={() => { setAskingConsent((a) => !a); closeMenu(); }}>{telemetryOn() ? 'Stop helping find bugs' : 'Help find bugs'}</button>
            <ReportDialog collect={() => collectReport({ status: () => cur().room.status().kind, people: everyone, me: () => me, call: (active() ?? cur()).call.diagnostics })} />
            <VersionDialog />
          </div>
          {/* A room's themes card wears that room's look, where it is not the page's (styles.css, `.look`) */}
          <div class="look" data-theme={lookOf(themesAt()?.roomId)} data-apart={lookOf(themesAt()?.roomId) ? '' : undefined}><ThemesCard open={themesAt()} onClose={() => setThemesAt(null)} /></div>
          {/* The state of the room on screen; with a private conversation on screen, of the room that carries it, as its
              composer goes by: a room down behind it is not the conversation's */}
          <Banner status={bannerStatus((() => { const k = privates.openWith(); return (k ? privates.via(k) : null) ?? cur().room; })())} onTakeOver={() => { for (const l of links()) l.room.takeOver(); privates.takeOver(); }} />
          <Show when={callOnPhone()} keyed>{(call) => call.box()}</Show>
          <Show when={(sharers().length > 0 || stage()?.party.now() || (stage()?.game.names().length ?? 0) > 0) && stage()}>{(s) => (
            <section class={['shares', { 'making-way': !!(callOnPhone() ?? privateFit())?.makesWay() }]}>
              <For each={s().game.names()}>{(name) => (
                <GameTile name={name} game={s().game} inCall={s().call.inCall()}
                          faceOf={(k) => { if (k === me) return { name: props.name, picture: getPicture() }; const f = present(k); const l = f && labelOf(f); return { name: l?.shown ?? 'A friend', picture: l?.picture ?? null }; }}
                          faces={(keys) => <ShareFaces keys={keys()} label={(k) => { const p = present(k); return p && labelOf(p); }} />} />
              )}</For>
              <Show when={s().party.now()}>{(p) => (
                <PartyTile party={s().party} title={p().card?.youtube?.title ?? p().title} video={p().video} tall={(p().card?.height ?? 0) > (p().card?.width ?? 0)} inCall={s().call.inCall()}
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
                    still={key === me ? undefined : s().call.stillOf(key)}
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
          {/* On a desktop, over another room's chat while I am in a call: back to the call's room. It is the page's, not that chat's, and
              wears its look. A conversation has its own way back, as my page has. */}
          <Show when={!topMenu() && !privateFriend() && !ownPage() && callAway()}>{(a) => (
            <button class="chat-back" title={`Back to ${a().saved.name}`} aria-label={`Back to ${a().saved.name}`}
              onClick={(e) => { showChat(a()); if (e.detail === 0) roomList?.querySelector<HTMLElement>('.room.top .actions button')?.focus(); }}><Icon name="arrow-left" /></button>
          )}</Show>
          {/* Kept while a conversation or my own page is on screen, hidden: back from it, the reader is where they were in the room.
              So is a conversation while my own page is over it. */}
          <ChatLog me={me} now={roomNow} lines={cur().room.lines()} openedAt={openedAt()} readFrom={cur().room.readFrom()} jumpToken={jumpToken()} label={labelOf} hidden={!!privateFriend() || ownPage()} look={chatLook()}
                   party={active() === cur() ? cur().party : undefined}
                   holder={(from) => (from.publicKey === me ? null : labelOf(from).shown)}
                   attachment={(hash) => cur().room.attachment(hash)} onPull={(hash) => cur().room.pull(hash)} onCancel={(hash) => cur().room.cancelPull(hash)}
                   reactions={(line) => cur().room.reactions(line)} onReact={(line, emoji) => cur().room.react(line, emoji)}
                   onEdit={writable() ? startEdit : undefined} onDelete={writable() ? (line) => cur().room.deleteLine(line) : undefined} editing={editing()?.line} />
          <Show when={openFriend()}>{(pf) => (
            <ChatLog me={me} now={() => privates.via(pf().key)?.roomNow() ?? roomNow()} lines={privates.lines(pf().key)} openedAt={privateOpenedAt()} readFrom={privates.readFrom(pf().key)} jumpToken={privateJump()} label={labelOf} private hidden={ownPage()}
                     empty={privates.opened(pf().key) ? () => <><JustUs me={labelOf(myself())} friend={labelOf(pf().friend)} />just you two</> : undefined}
                     attachment={(hash) => privates.attachment(hash, pf().key)} onPull={(hash) => privates.pull(hash, pf().key)} onCancel={(hash) => privates.cancelPull(hash, pf().key)}
                     reactions={(line) => privates.reactions(pf().key, line)} onReact={(line, emoji) => privates.react(pf().key, line, emoji)}
                     onEdit={pf().blocked ? undefined : startEdit} onDelete={pf().blocked ? undefined : (line) => privates.deleteLine(pf().key, line)} editing={editing()?.line}
                     holder={(from) => (from.publicKey === me ? labelOf(pf().friend).shown : labelOf(from).shown)}
                     head={<PrivateHead friend={pf().friend} me={me} label={labelOf} where={privates.onlineIn(pf().key)} blocked={pf().blocked}
                                        back={cur().saved.name} onBack={closePrivate}
                                        notes={pushes.offered() ? ['on', 'starting'].includes(pushes.state()) && !pushes.muted().includes(pf().key) : null} onNotes={() => setNotesDialog({ friend: pf().key, ask: false })}
                                        onForget={() => {
                                          const key = pf().key;
                                          setClearAsk({
                                            title: `Delete your conversation with ${labelOf(pf().friend).shown}?`, action: 'Delete',
                                            text: "It goes from this browser, and the server does not bring it back here. They keep theirs.",
                                            onConfirm: (mine) => privates.forget(key, mine),
                                          });
                                        }} />} />
          )}</Show>
          <Show when={ownPage()}>
            <div class="chat private own ph-no-capture">
              <ProfileHead person={myself()} me={me} label={labelOf} back={openFriend() ? labelOf(openFriend()!.friend).shown : cur().saved.name} onBack={() => privates.closeOwn()} onRenameSelf={renameSelf} onPictureSelf={pictureSelf} />
            </div>
          </Show>
        </div>
        {/* In a private conversation it goes by the room that would carry the text, not the one on screen. Under my own page it
            is the one's behind it: what I was writing there waits for me to come back. */}
        <Composer connected={openFriend() ? privates.connected(openFriend()!.key) : connected()} writable={openFriend() ? true : writable()} roomName={cur().saved.name} onSend={send} look={openFriend() ? undefined : chatLook()}
                  privateTo={openFriend() ? { key: openFriend()!.key, name: labelOf(openFriend()!.friend).shown, blocked: openFriend()!.blocked } : null}
                  editing={editing()} onEdited={saveEdit} onEditEnd={endEdit} onEditLast={startEdit}
                  bare={ownPage()} staged={staged()} onStage={stageFile} onVideos={stageVideos} onUnstage={unstageFile}>
          {/* Anchored to the composer's top edge, whatever its height on this device (ticket 32) */}
          <Show when={consent() === null || askingConsent()}><TelemetryNotice onAnswer={(c) => { setConsent(c); setAskingConsent(false); }} /></Show>
        </Composer>
        {/* Over the page while the phone's menu is over it: it dims, and takes no tap (the menu's effect, above) */}
        <Show when={topMenu()}><div class="menu-scrim" /></Show>
        <Show when={dragging()}><div class="drop-hint">Drop to send to {privateFriend() ? labelOf(privateFriend()!.friend).shown : cur().saved.name}</div></Show>
        <Show when={clearAsk()}>{(ask) => <ClearDialog ask={ask()} onClose={() => setClearAsk(null)} />}</Show>
        <Show when={notesDialog()}>{(of) => {
          const name = () => labelOf(privates.friendNow(of().friend)).shown;
          return (
            <Show when={of().ask} fallback={<NotesSettings pushes={pushes} friend={of().friend} name={name()} onClose={() => setNotesDialog(null)} />}>
              <NotesAsk pushes={pushes} name={name()} onClose={() => setNotesDialog(null)} />
            </Show>
          );
        }}</Show>
      </div>
    )}</Show>
  );
}

/** How long a tapped notification's conversation waits for its messages before it opens without them. */
const TAPPED_WAIT_MS = 2000;
/** A friend's face pops in this soon after they came online; later, a face is only moving lines. */
const ARRIVE_MS = 1500;
/** The ⚙ menu's width, at most (the window's, less a margin, on a phone). */
const MENU_W = 260;
/** Faces on a room's line, at most: with more in its call, the last place says how many. The room's name keeps the rest. */
const ROOM_FACES = 4;
/** The phone's menu comes down in this long and goes a little faster; a swipe up this far over it puts it away. */
const MENU_IN_MS = 340;
const MENU_OUT_MS = 220;
const SWIPE_UP_PX = 48;
/** How long the first connection may take before the room shows the "Connecting…" pill. */
const QUIET_CONNECT_MS = 2500;
/**
 * A person by name in a list: under Online, or behind a line's +3. `unread`: private texts from this friend I have not read
 * (ADR 0007). A click on who it is opens our conversation, on mine my own page. `arrive`: they just came online. `pending`: me, until
 * the server has me.
 */
function PersonRow(props: { isMe: boolean; label: Label; arrive?: boolean; pending?: boolean; unread?: number; onOpen: () => void }) {
  return (
    <li class={['ph-no-autocapture', { arrive: !!props.arrive, pending: !!props.pending }]} data-me={props.isMe ? '' : undefined}>
      {/* The second click of a double click does nothing, as on a face: on a room's name, the first can bring these rows under the pointer */}
      <span class="who" onClick={(e) => { if (e.detail < 2) props.onOpen(); }} title={props.pending ? 'Connecting…' : props.label.known ? props.label.title : `${props.label.title}, new key`}>
        <Avatar initial={props.label.shown[0]!} picture={props.label.picture} title={props.isMe ? 'Your profile' : `Chat with ${props.label.shown}`} />
        <Show when={props.unread}><b class="unread" title="New private messages">{props.unread}</b></Show>
        <span class="pname"><span class="nm">{props.label.shown}{props.isMe ? ' (you)' : ''}</span>
          <Show when={!props.label.known}><b class="new">new</b></Show>
        </span>
      </span>
    </li>
  );
}
