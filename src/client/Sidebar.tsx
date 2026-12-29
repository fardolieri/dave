import { createSignal, createEffect, For, Show, untrack, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import posthog from './posthog';
import { contactOf, setNickname } from './contacts';
import { MAX_NAME_LENGTH, normaliseName, type Identity } from '../core/protocol';
import { knownAgo } from '../core/names';
import { EmojiPicker } from './EmojiPicker';
import { place } from './place';
import { THEME_GROUPS, setRoomTheme, theme, themeOf } from './theme';
import { Icon } from './icons';
import { backCloses } from './back';

/** How a friend is shown here, computed by the Workspace from the address book and who else is around. */
export type Label = { shown: string; known: boolean; title: string; picture?: string };
export const sameLabel = (a: Label | undefined, b: Label | undefined): boolean => a === b || (!!a && !!b && a.shown === b.shown && a.known === b.known && a.title === b.title && a.picture === b.picture);

/**
 * The avatar is the way into our private conversation with a friend, and mine to my own page. It shows the profile picture
 * (issue #8), else the initial. With no `onOpen` its click is for the row it is in.
 */
export function Avatar(props: { initial: string; picture?: string; speaking?: boolean; title: string; onOpen?: () => void }) {
  // Out of PostHog's autocapture (`ph-no-capture`): a friend's avatar opens our private conversation, and whom I write to
  // privately is mine.
  return <button class={['avatar ph-no-capture', { pic: !!props.picture, speaking: !!props.speaking }]} title={props.title} aria-label={props.title} onClick={(e) => { if (!props.onOpen) return; e.stopPropagation(); props.onOpen(); }}>{props.picture ?? props.initial}</button>;
}

/**
 * A menu of the sidebar's: a popover hanging from its button, on the side of it with more room (below it on a tie), right
 * edges aligned, never past the window. Placed before it shows, so it never paints elsewhere first. Open, it follows its
 * button: a turned phone, the column scrolled, a row added above it (a friend joins the call), a theme picked and its fonts
 * arriving. Placing only sets the menu's own style, which none of these watch, so it cannot loop; once a frame at most.
 * `beside`: next to the sidebar where the window has room for it, so the sidebar stays in sight, one edge level with its
 * button's: down from its top, or up from its foot, whichever has more room. Without that room it hangs as the others do.
 */
export function sidebarMenu(opts: { width: number; beside?: boolean; onOpen?: () => void }) {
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
    const edge = opts.beside ? anchor.closest('.side')?.getBoundingClientRect().right : undefined;
    const beside = edge !== undefined && edge + 8 + width + 8 <= innerWidth;
    // The button's edges the menu keeps clear of; beside the sidebar it may take the button's own height too.
    const top = beside ? a.bottom + 8 : a.top;
    const bottom = beside ? a.top - 8 : a.bottom;
    const above = top - 16;
    const below = innerHeight - bottom - 16;
    menu.style.width = `${width}px`;
    menu.style.left = `${beside ? edge + 8 : Math.max(8, Math.min(a.right - width, innerWidth - width - 8))}px`;
    if (above > below) {
      menu.style.top = 'auto';
      menu.style.bottom = `${Math.max(8, innerHeight - top + 8)}px`;
      menu.style.maxHeight = `${Math.max(0, Math.min(above, innerHeight - 16))}px`;
    } else {
      menu.style.bottom = 'auto';
      menu.style.top = `${Math.max(8, bottom + 8)}px`;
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
    const side = shownAnchor()?.closest('.side, .strip-box');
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
 * Every look of dave in one card, for one room, beside the sidebar: that room's look checked.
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

/**
 * Who someone is, and the edits that fit: a friend gets a nickname only this browser shows; I change the name everyone
 * sees and pick my profile picture. Follows presence live, so a friend renaming themselves shows up. `where`: what is first
 * on the line of facts under the name.
 */
function Profile(props: { where?: JSX.Element; person: Identity; me: string; label: (id: Identity) => Label; onRenameSelf: (name: string) => void; onPictureSelf: (picture: string | null) => void }) {
  let input: HTMLInputElement | undefined;
  let ownAvatar: HTMLButtonElement | undefined;
  let pencil: HTMLButtonElement | undefined;
  const isMe = () => props.person.publicKey === props.me;
  const contact = () => contactOf(props.person.publicKey);
  const [editing, setEditing] = createSignal(false);
  /** The field goes, and the focus to the pencil it came from. */
  const endEdit = () => { setEditing(false); queueMicrotask(() => pencil?.focus()); };
  backCloses(editing, endEdit);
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
    endEdit();
  };
  const useOwnName = () => {
    const p = untrack(() => props.person);
    setNickname(p.publicKey, p.name, null);
    posthog.capture('friend_renamed', { cleared: true });
    endEdit();
  };
  const editTitle = () => (isMe() ? 'Change your name' : contact()?.nick ? 'Change nickname' : 'Give a nickname');
  const picture = () => props.label(props.person).picture;
  const face = () => picture() ?? props.label(props.person).shown[0];
  // The name turns into its field where it stands, and the line under it into who will see it: nothing else moves.
  return (
    <>
      <Show when={isMe()} fallback={<span class={['avatar big', { pic: !!picture() }]}>{face()}</span>}>
        <span class="own-avatar">
          <button class={['avatar big own', { pic: !!picture() }]} ref={ownAvatar} popovertarget="profile-emoji" title="Choose a profile picture" aria-label="Choose a profile picture">{face()}<Icon name="pencil" class="own-edit" /></button>
          <Show when={picture()}><button class="remove-picture" type="button" title="Remove the picture" aria-label="Remove the picture" onClick={() => { props.onPictureSelf(null); ownAvatar?.focus(); }}><Icon name="close" /></button></Show>
        </span>
        <EmojiPicker id="profile-emoji" anchor={() => ownAvatar} onPick={(c) => props.onPictureSelf(c)} closeOnPick />
      </Show>
      <Show when={editing()} fallback={<>
        <div class="profile-name">
          <strong>{props.label(props.person).shown}<Show when={isMe()}><span class="you"> (you)</span></Show></strong>
          <button class="edit" ref={pencil} title={editTitle()} aria-label={editTitle()} onClick={startEdit}><Icon name="pencil" /></button>
        </div>
        <Show when={!isMe() && contact()?.nick}><p class="profile-aka">calls themselves {props.person.name}</p></Show>
        <div class="profile-facts">
          {props.where}
          <span class="profile-key">
            <span title="Fingerprint"><Icon name="fingerprint" /><code>{props.person.fingerprint}</code></span>
            <Show when={!isMe()}><span title={contact() ? new Date(contact()!.since).toLocaleString() : undefined}>met {knownAgo(contact()) ?? 'today'}</span></Show>
          </span>
        </div>
      </>}>
        <form class="profile-edit" onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); endEdit(); } }}>
          <div class="profile-name">
            <button type="button" title="Cancel" aria-label="Cancel" onClick={endEdit}><Icon name="close" /></button>
            <input ref={input} value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} maxlength={MAX_NAME_LENGTH} placeholder={isMe() ? 'Your name' : props.person.name} aria-label={editTitle()} />
            <button class="on" disabled={isMe() && normaliseName(draft()) === null} title="Save" aria-label="Save"><Icon name="check" /></button>
          </div>
          <Show when={!isMe() && contact()?.nick}><p class="profile-aka"><button type="button" class="link" onClick={useOwnName}>Use their own name</button></p></Show>
          <p class="profile-facts">{isMe() ? 'everyone sees this' : 'only you see this'}</p>
        </form>
      </Show>
    </>
  );
}

/**
 * The head of somebody's page: who they are, over a glow of their picture's colours, and the way back to the room it is
 * over. On its own it is my page, which has my name and picture to change and no chat.
 */
export function ProfileHead(props: { person: Identity; me: string; label: (id: Identity) => Label; back: string; onBack: () => void; onRenameSelf: (name: string) => void; onPictureSelf: (picture: string | null) => void; where?: JSX.Element; children?: JSX.Element }) {
  return (<>
    <div class="aura ph-no-capture" aria-hidden="true" data-face={props.label(props.person).picture ?? ''} />
    <header class="private-head ph-no-capture">
      <button type="button" class="chat-back" onClick={props.onBack} title={`Back to ${props.back}`} aria-label={`Back to ${props.back}`}><Icon name="arrow-left" /></button>
      <div class="private-who">
        {/* Keyed by the friend: another conversation starts out not editing, so a nickname typed for one is never saved on another */}
        <Show when={props.person.publicKey} keyed>{(_key) => <Profile person={props.person} me={props.me} label={props.label} where={props.where} onRenameSelf={props.onRenameSelf} onPictureSelf={props.onPictureSelf} />}</Show>
      </div>
      {props.children}
    </header>
  </>);
}

/**
 * The head of a private conversation (ADR 0007), above its log: who it is with, as their profile shows them, and where
 * they are now, the rooms we share, or why I cannot write to them. The friend's own profile, at the top of the page,
 * is what tells a conversation from a room at a glance.
 */
export function PrivateHead(props: { friend: Identity; me: string; label: (id: Identity) => Label; where: string[]; blocked: string | null; back: string; onBack: () => void; onForget: () => void; /** Whether their messages notify me; null where this browser shows no notifications. */ notes: boolean | null; onNotes: () => void }) {
  return (
    <ProfileHead person={props.friend} me={props.me} label={props.label} back={props.back} onBack={props.onBack} onRenameSelf={() => {}} onPictureSelf={() => {}}
      where={<span class={['private-where', { on: props.where.length > 0 && !props.blocked }]}>
        {props.blocked ? `Can't write now: ${props.blocked}` : props.where.length ? `In ${props.where.join(', ')}` : 'Your rooms with them are reconnecting'}
      </span>}>
      {/* Its notifications, where this browser shows any (ADR 0017) */}
      <Show when={props.notes !== null}>
        <button type="button" class="notes-bell" aria-haspopup="dialog" title={props.notes ? 'Notifications' : 'Notifications off'} aria-label={props.notes ? 'Notifications' : 'Notifications off'} onClick={() => props.onNotes()}><Icon name={props.notes ? 'bell' : 'bell-off'} /></button>
      </Show>
      <button type="button" class="forget" title="Delete conversation" aria-label="Delete conversation" onClick={() => props.onForget()}><Icon name="bin" /></button>
    </ProfileHead>
  );
}

/** The two of us in a conversation with nothing in it yet, leaning together. */
export function JustUs(props: { me: Label; friend: Label }) {
  const face = (label: Label) => <span class={['avatar', { pic: !!label.picture }]}>{label.picture ?? label.shown[0]}</span>;
  return <span class="just-us" aria-hidden="true">{face(props.me)}{face(props.friend)}</span>;
}
