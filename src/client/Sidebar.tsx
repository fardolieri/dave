import { createSignal, createMemo, createEffect, For, Show, untrack, onCleanup, onSettled } from 'solid-js';
import posthog from './posthog';
import { contactOf, setNickname } from './contacts';
import { MAX_NAME_LENGTH, normaliseName, type Identity, type Person } from '../core/protocol';
import { knownAgo } from '../core/names';
import { EmojiPicker } from './EmojiPicker';
import { place } from './place';
import { THEME_GROUPS, setRoomTheme, theme, themeOf } from './theme';
import { Icon } from './icons';

/** How a friend is shown here, computed by the Workspace from the address book and who else is around. */
export type Label = { shown: string; known: boolean; title: string; picture?: string };
export const sameLabel = (a: Label | undefined, b: Label | undefined): boolean => a === b || (!!a && !!b && a.shown === b.shown && a.known === b.known && a.title === b.title && a.picture === b.picture);

/**
 * The avatar is the way into a friend's profile card. It shows the profile picture (issue #8), else the initial. With no
 * `onOpen` its click is for the row it is in.
 */
export function Avatar(props: { initial: string; picture?: string; speaking?: boolean; title: string; onOpen?: (anchor: HTMLElement) => void }) {
  // Out of PostHog's autocapture (`ph-no-capture`): a friend's avatar opens their card, the way to our private
  // conversation, and whom I write to privately is mine.
  return <button class={['avatar ph-no-capture', { pic: !!props.picture, speaking: !!props.speaking }]} title={props.title} aria-label={props.title} onClick={(e) => { if (!props.onOpen) return; e.stopPropagation(); props.onOpen(e.currentTarget); }}>{props.picture ?? props.initial}</button>;
}

/**
 * A menu of the sidebar's: a popover hanging from its button, on the side of it with more room (below it on a tie), right
 * edges aligned, never past the window. Placed before it shows, so it never paints elsewhere first. Open, it follows its
 * button: a turned phone, the column scrolled, a row added above it (a friend joins the call), a theme picked and its fonts
 * arriving. Placing only sets the menu's own style, which none of these watch, so it cannot loop; once a frame at most.
 */
export function sidebarMenu(opts: { width: number; onOpen?: () => void }) {
  let menu: HTMLDivElement | undefined;
  // Its buttons: the one on screen is the one it hangs from (the ⚙ has one for a phone and one for a desktop).
  let anchors: HTMLElement[] = [];
  const shownAnchor = () => { anchors = anchors.filter((a) => a.isConnected); return anchors.find((a) => a.getClientRects().length > 0); }; // a button gone from the page is let go
  let changed: MutationObserver | undefined;
  let placing = 0;
  const isOpen = () => !!menu?.isConnected && menu.matches(':popover-open');
  const place = () => {
    const anchor = shownAnchor();
    if (!menu || !anchor) return;
    const a = anchor.getBoundingClientRect();
    const width = Math.min(opts.width, innerWidth - 16);
    const above = a.top - 16;
    const below = innerHeight - a.bottom - 16;
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(8, Math.min(a.right - width, innerWidth - width - 8))}px`;
    if (above > below) {
      menu.style.top = 'auto';
      menu.style.bottom = `${Math.max(8, innerHeight - a.top + 8)}px`;
      menu.style.maxHeight = `${Math.max(0, Math.min(above, innerHeight - 16))}px`;
    } else {
      menu.style.bottom = 'auto';
      menu.style.top = `${Math.max(8, a.bottom + 8)}px`;
      menu.style.maxHeight = `${Math.max(0, Math.min(below, innerHeight - 16))}px`;
    }
  };
  const follow = () => {
    // Gone from the page without a toggle (its +3 gone): nothing left to follow.
    if (!isOpen()) { watch(false); return; }
    if (!placing) placing = requestAnimationFrame(() => { placing = 0; place(); });
  };
  const watch = (open: boolean) => {
    changed?.disconnect();
    removeEventListener('resize', follow);
    removeEventListener('scroll', follow, true);
    document.fonts.removeEventListener('loadingdone', follow);
    if (!open) return;
    opts.onOpen?.();
    addEventListener('resize', follow);
    addEventListener('scroll', follow, true);
    document.fonts.addEventListener('loadingdone', follow);
    changed = new MutationObserver(follow);
    const side = shownAnchor()?.closest('.side');
    if (side) changed.observe(side, { childList: true, subtree: true, characterData: true });
    changed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  };
  onCleanup(() => { watch(false); cancelAnimationFrame(placing); });
  return {
    menu: (el: HTMLDivElement) => { menu = el; },
    anchor: (el: HTMLElement) => { if (!anchors.includes(el)) anchors.push(el); }, // refs run before the page has them: not filtered here
    close: () => { if (isOpen()) menu!.hidePopover(); },
    beforeToggle: (e: Event) => { if ((e as ToggleEvent).newState === 'open') place(); },
    toggle: (e: Event) => watch((e as ToggleEvent).newState === 'open'),
  };
}

/**
 * Every look of dave in one card, for one room, beside the sidebar where a profile card is: that room's look checked.
 * A click picks one for it and leaves the card open, so the next is a click away; Escape or a click outside puts it away.
 */
export function ThemesCard(props: { open: { anchor: HTMLElement; roomId: string } | null; onClose: () => void }) {
  let card: HTMLDivElement | undefined;
  const isOpen = () => card?.matches(':popover-open') ?? false;
  createEffect(() => props.open, (o) => {
    if (!card) return;
    if (!o) { if (isOpen()) card.hidePopover(); return; }
    if (!isOpen()) card.showPopover();
    place(card, o.anchor, 'beside', o.anchor.closest<HTMLElement>('aside.side') ?? undefined);
    card.querySelector<HTMLElement>('.theme-choice[aria-pressed="true"]')?.focus(); // by keyboard, the next look is a Tab away
  });
  // Beside ⚙, as the looks change under it: a pick re-themes the page, the room and the card (other
  // fonts, other padding) while the card stays open for the next try. Follow a scroll, and put the
  // card away when ⚙ goes (a turned phone).
  createEffect(() => props.open, (o) => {
    if (!o) return;
    let placing = 0;
    const follow = () => {
      if (placing) return; // once a frame at most
      placing = requestAnimationFrame(() => {
        placing = 0;
        if (!o.anchor.isConnected) props.onClose();
        else if (card && isOpen()) place(card, o.anchor, 'beside', o.anchor.closest<HTMLElement>('aside.side') ?? undefined);
      });
    };
    const moved = new MutationObserver(follow);
    moved.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (card?.parentElement) moved.observe(card.parentElement, { attributes: true, attributeFilter: ['data-theme'] }); // the card's own look
    addEventListener('scroll', follow, true);
    addEventListener('resize', follow);
    return () => { cancelAnimationFrame(placing); moved.disconnect(); removeEventListener('scroll', follow, true); removeEventListener('resize', follow); };
  });
  const picked = () => (props.open ? themeOf(props.open.roomId) : theme());
  const choice = (name: string, label: string) => (
    <button type="button" class="theme-choice" data-theme-name={name} aria-pressed={picked() === name ? 'true' : 'false'} onClick={() => { if (props.open) setRoomTheme(props.open.roomId, name); }}>
      <span class="check" aria-hidden="true"><Show when={picked() === name}><Icon name="check" /></Show></span>{label}
    </button>
  );
  return (
    <div class="themes" popover="auto" ref={card} aria-label="Themes" onToggle={(e) => { if ((e as ToggleEvent).newState === 'closed') props.onClose(); }}>
      <h3>Themes</h3>
      <div class="theme-list">
        {choice('', 'Default look')}
        <For each={THEME_GROUPS}>{(g) => <>
          <div class="theme-group">{g.label}</div>
          <For each={g.themes}>{(t) => choice(t.name, t.label)}</For>
        </>}</For>
      </div>
    </div>
  );
}

/** For each line of faces (client/Faces.tsx), where a card of someone on it hangs from now: their face, else its +3; null once they are not on it. */
export const cardAnchors = new WeakMap<Element, (publicKey: string) => HTMLElement | null>();

/**
 * The profile card (issues #6, #7, #8): a popover hanging from a person's row or avatar. Mine has my name, my fingerprint,
 * and the edits that are mine to make: the name everyone sees, and the profile picture from the emoji picker, which opens
 * from my big avatar. A friend's has their nickname and Message, the way to our private conversation, whose head shows
 * the same profile (`PrivateHead`). Out of PostHog's autocapture (`ph-no-autocapture`; recordings mask its text anyway):
 * whom I look up and write to is mine.
 */
export function ProfileCard(props: { open: { publicKey: string; anchor: HTMLElement } | null; people: Person[]; me: string; label: (id: Identity) => Label; onClose: () => void; onRenameSelf: (name: string) => void; onPictureSelf: (picture: string | null) => void; onMessage: (friend: Person) => void }) {
  let card: HTMLDivElement | undefined;
  const person = createMemo(() => (props.open ? props.people.find((p) => p.publicKey === props.open!.publicKey) ?? null : null));
  const isOpen = () => card?.matches(':popover-open') ?? false;
  createEffect(() => props.open, (o) => {
    if (!card) return;
    if (!o) { if (isOpen()) card.hidePopover(); return; }
    if (!isOpen()) card.showPopover();
    placeCard(o.anchor);
  });
  // Beside its face or row as the lists move (a friend comes online before it, the sidebar scrolls); its own gone (the
  // friend joined the call, left the room), put away: it would point at whoever is there now, unless they only went behind
  // their line's +3, which has it then: I may be typing their nickname. Mine goes along as my face
  // moves between Online and the call (a join that took its time, a rejoin by itself): I may be typing my name in it. In
  // the list it was in if I am still there, else wherever I am: the phone's bar and the row under it are two.
  createEffect(() => props.open, (o) => {
    if (!o) return;
    const lists = o.anchor.closest('.app');
    if (!lists) return;
    const line = o.anchor.closest('.faceline');
    const home = o.anchor.closest('aside.side, .callstrip, .topbar');
    const mine = () => [...home?.querySelectorAll<HTMLElement>('[data-me]') ?? [], ...lists.querySelectorAll<HTMLElement>('[data-me]')].find((el) => el.getClientRects().length > 0);
    let placing = 0;
    const follow = () => {
      if (placing) return; // once a frame at most
      placing = requestAnimationFrame(() => {
        placing = 0;
        // The same opening on another row: a new one would start out not editing
        if (!o.anchor.isConnected && line) o.anchor = cardAnchors.get(line)?.(o.publicKey) ?? o.anchor;
        if (!o.anchor.isConnected && o.publicKey === props.me) o.anchor = mine() ?? o.anchor;
        if (!o.anchor.isConnected) props.onClose(); else if (isOpen()) placeCard(o.anchor);
      });
    };
    const moved = new MutationObserver(follow);
    moved.observe(lists, { childList: true, subtree: true });
    moved.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    addEventListener('scroll', follow, true);
    addEventListener('resize', follow);
    return () => { cancelAnimationFrame(placing); moved.disconnect(); removeEventListener('scroll', follow, true); removeEventListener('resize', follow); };
  });
  // From the sidebar it opens beside it, in the chat area at the row's height, so the next row is still there to click;
  // on a phone, where the sidebar is the whole width, below the row.
  const placeCard = (anchor: HTMLElement) => { if (card) place(card, anchor, 'beside', anchor.closest<HTMLElement>('aside.side') ?? undefined); };
  // Placed again when it changes size (✎ makes it taller): from a row low in the sidebar it would grow past the
  // window. Placing moves it and does not resize it, so this cannot loop.
  onSettled(() => {
    const resized = new ResizeObserver(() => { if (card && props.open?.anchor.isConnected && isOpen()) placeCard(props.open.anchor); });
    if (card) resized.observe(card);
    return () => resized.disconnect();
  });
  // Gone from presence (the socket rebuilt it without me): nothing to show.
  createEffect(() => props.open !== null && person() === null, (gone) => { if (gone) props.onClose(); });
  // Light dismiss (click outside, Escape) closes the popover; the state follows. Clicking another avatar
  // dismisses and reopens in the same task, so only report a close that stuck.
  const onToggle = (e: Event) => { if ((e as ToggleEvent).newState === 'closed' && !isOpen()) props.onClose(); };
  return (
    <div class="profile ph-no-autocapture" popover="auto" ref={card} onToggle={onToggle}>
      {/* Keyed by the opening: each one starts out not editing */}
      <Show when={props.open} keyed>{(_opened) => (
        <Show when={person()}>{(p) => <>
          <Profile person={p()} me={props.me} label={props.label} onRenameSelf={props.onRenameSelf} onPictureSelf={props.onPictureSelf} />
          <Show when={p().publicKey !== props.me}><button class="on profile-message" onClick={() => props.onMessage(p())}>Message {props.label(p()).shown}</button></Show>
        </>}</Show>
      )}</Show>
    </div>
  );
}

/**
 * Who someone is, and the edits that fit: a friend gets a nickname only this browser shows; I change the name everyone
 * sees and pick my profile picture. Follows presence live, so a friend renaming themselves shows up.
 */
function Profile(props: { person: Identity; me: string; label: (id: Identity) => Label; onRenameSelf: (name: string) => void; onPictureSelf: (picture: string | null) => void }) {
  let input: HTMLInputElement | undefined;
  let ownAvatar: HTMLButtonElement | undefined;
  const isMe = () => props.person.publicKey === props.me;
  const contact = () => contactOf(props.person.publicKey);
  const [editing, setEditing] = createSignal(false);
  const [draft, setDraft] = createSignal('');
  const startEdit = () => {
    const p = untrack(() => props.person);
    setDraft(untrack(() => (p.publicKey === props.me ? p.name : contactOf(p.publicKey)?.nick ?? '')));
    setEditing(true);
    queueMicrotask(() => input?.select());
  };
  const save = (e: Event) => {
    e.preventDefault();
    const p = untrack(() => props.person);
    if (p.publicKey === props.me) {
      const name = normaliseName(draft());
      if (!name) return;
      if (name !== p.name) props.onRenameSelf(name);
    } else {
      setNickname(p.publicKey, p.name, draft());
      posthog.capture('friend_renamed', { cleared: draft().trim() === '' });
    }
    setEditing(false);
  };
  const useOwnName = () => {
    const p = untrack(() => props.person);
    setNickname(p.publicKey, p.name, null);
    posthog.capture('friend_renamed', { cleared: true });
    setEditing(false);
  };
  const editTitle = () => (isMe() ? 'Change your name' : contact()?.nick ? 'Change nickname' : 'Give a nickname');
  const picture = () => props.label(props.person).picture;
  const BigAvatar = () => <span class={['avatar big', { pic: !!picture() }]}>{picture() ?? props.label(props.person).shown[0]}</span>;
  return (
    <>
      <Show when={editing()} fallback={
        <div class="profile-head">
          <Show when={isMe()} fallback={<BigAvatar />}>
            <span class="own-avatar">
              <button class={['avatar big own', { pic: !!picture() }]} ref={ownAvatar} popovertarget="profile-emoji" title="Choose a profile picture" aria-label="Choose a profile picture">{picture() ?? props.label(props.person).shown[0]}<Icon name="pencil" class="own-edit" /></button>
              <Show when={picture()}><button class="remove-picture" type="button" title="Remove the picture" aria-label="Remove the picture" onClick={() => { props.onPictureSelf(null); ownAvatar?.focus(); }}><Icon name="close" /></button></Show>
            </span>
            <EmojiPicker id="profile-emoji" anchor={() => ownAvatar} onPick={(c) => props.onPictureSelf(c)} closeOnPick />
          </Show>
          <div class="profile-names">
            <span class="profile-name">
              <strong>{props.label(props.person).shown}{isMe() ? ' (you)' : ''}</strong>
              <button class="edit" title={editTitle()} aria-label={editTitle()} onClick={startEdit}><Icon name="pencil" /></button>
            </span>
            <Show when={!isMe() && contact()?.nick}><span class="dim">calls themselves {props.person.name}</span></Show>
          </div>
        </div>
      }>
        <form class="profile-edit" onSubmit={save}>
          <div class="profile-head">
            <BigAvatar />
            <input ref={input} value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} maxlength={MAX_NAME_LENGTH} placeholder={isMe() ? 'Your name' : props.person.name} aria-label={editTitle()} />
          </div>
          <p class="hint">{isMe() ? 'Everyone in the room sees this name, unless they gave you a nickname of their own.' : `Only this browser shows the name you pick. ${props.person.name} keeps their own name everywhere else.`}</p>
          <div class="row">
            <button class="on" disabled={isMe() && normaliseName(draft()) === null}>Save</button>
            <Show when={!isMe() && contact()?.nick}><button type="button" onClick={useOwnName}>Use their own name</button></Show>
            <button type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      </Show>
      <dl class="profile-facts">
        <dt>Fingerprint</dt><dd><code>{props.person.fingerprint}</code></dd>
        <Show when={!isMe()}>
          <dt>Known since</dt><dd title={contact() ? new Date(contact()!.since).toLocaleString() : undefined}>{knownAgo(contact()) ?? 'now'}</dd>
        </Show>
      </dl>
    </>
  );
}

/**
 * The head of a private conversation (ADR 0007), above its log: who it is with, as their profile shows them, and where
 * they are now, the rooms we share, or why I cannot write to them. The friend's own profile, at the top of the page,
 * is what tells a conversation from a room at a glance.
 */
export function PrivateHead(props: { friend: Identity; me: string; label: (id: Identity) => Label; where: string[]; blocked: string | null; back: string; onBack: () => void; onForget: () => void }) {
  return (
    <header class="private-head ph-no-capture">
      <button type="button" class="chat-back" onClick={props.onBack} title={`Back to ${props.back}`} aria-label={`Back to ${props.back}`}><Icon name="arrow-left" /></button>
      <div class="private-who">
        {/* Keyed by the friend: another conversation starts out not editing, so a nickname typed for one is never saved on another */}
        <Show when={props.friend.publicKey} keyed>{(_key) => <Profile person={props.friend} me={props.me} label={props.label} onRenameSelf={() => {}} onPictureSelf={() => {}} />}</Show>
      </div>
      <p class="private-where">
        <span class={['here', { on: props.where.length > 0 && !props.blocked }]}>
          {props.blocked ? `Can't write now: ${props.blocked}` : props.where.length ? `In ${props.where.join(', ')}` : 'Your rooms with them are reconnecting'}
        </span>
        <button type="button" class="link" onClick={() => props.onForget()}>Delete conversation</button>
      </p>
    </header>
  );
}
